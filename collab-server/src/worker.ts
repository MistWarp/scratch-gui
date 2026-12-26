import {
    DurableObject, type DurableObjectState, type RoomSocket, type WebSocketRequestResponsePair
} from 'cloudflare:workers';
import {
    ASSET_ID, createFrameDecoder, encodeFrames, MAX_ASSET_BYTES, MAX_MESSAGE_BYTES, MessageTooLarge,
    NO_MESSAGE, roomKey, type CollabRole,
    type CollabScope, type FrameDecoder,
    type HelloMessage
} from '../../src/modules/collab-protocol';
import {Room, type Connection, type TeamMember} from './room';
import {SqlStore} from './store';

declare const WebSocketPair: new () => {0: WebSocket; 1: RoomSocket};
declare const WebSocketRequestResponsePair: new (request: string, response: string) => WebSocketRequestResponsePair;

interface Env {
    API_URL: string;
    ROOMS: {getByName(name: string): {fetch(request: Request): Promise<Response>}};
    CONNECTS?: {limit(options: {key: string}): Promise<{success: boolean}>};
}

interface Attachment {
    id: string;
    member: string | null;
    waiting?: HelloMessage;
}

interface SocketLine {
    connection: Connection;
    decoder: FrameDecoder;
    incoming: Promise<void>;
    heard: number;
}

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400'
};
const WATCH_ROLES = new Set(['tester', 'viewer']);
const API_TIMEOUT_MS = 10000;
const HELLO_TIMEOUT_MS = 20 * 1000;
const HELLO_CHECK_MS = 5 * 1000;
const MAX_STRANGERS = 32;
const MAX_HELD_BYTES = 32 * 1024 * 1024;
const STRANGER_LIMIT = 64 * 1024;

const reply = (status: number, body: BodyInit | null = null, headers: Record<string, string> = {}): Response =>
    new Response(body, {status, headers: {...CORS, 'Cache-Control': 'no-store', ...headers}});

const secret = (): string => Array.from(crypto.getRandomValues(new Uint8Array(24)),
    byte => byte.toString(16).padStart(2, '0')).join('');

const checkTeam = async (apiUrl: string, scope: CollabScope, authorization: string): Promise<TeamMember | null> => {
    const response = await fetch(`${apiUrl}/projects/${encodeURIComponent(scope.projectId)}/live`, {
        method: 'POST',
        headers: {'Authorization': authorization, 'Content-Type': 'application/json'},
        body: JSON.stringify({action: 'list', branch: scope.branch}),
        signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
    if ([401, 402, 403, 404].includes(response.status)) return null;
    if (!response.ok) throw new Error(`The project check failed with ${String(response.status)}`);
    const {myRole, maxMembers} = await response.json() as {myRole?: string; maxMembers?: number};
    if (!myRole) return null;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(authorization));
    const account = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    return {
        role: WATCH_ROLES.has(myRole) ? 'watch' : 'edit',
        account,
        ...(typeof maxMembers === 'number' ? {maxMembers} : {})
    };
};

const checkMemberLimit = async (apiUrl: string, authorization: string): Promise<number | null> => {
    const response = await fetch(`${apiUrl}/perks`, {
        method: 'GET',
        headers: {Authorization: authorization},
        signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
    if (!response.ok) return null;
    const body = await response.json() as {current?: {mistwarp?: {maxCollabUsers?: unknown}}};
    const limit = body.current?.mistwarp?.maxCollabUsers;
    return typeof limit === 'number' && Number.isFinite(limit) ? limit : null;
};

export class CollabRoom extends DurableObject<Env> {
    private readonly store: SqlStore;
    private readonly room: Room;
    private readonly lines = new Map<RoomSocket, SocketLine>();
    private strangerCheck: ReturnType<typeof setTimeout> | null = null;

    constructor (ctx: DurableObjectState, env: Env) {
        super(ctx, env);
        this.store = new SqlStore(ctx.storage, () => this.room.assetsInUse());
        this.room = new Room({
            store: this.store,
            now: Date.now,
            secret,
            schedule: at => {
                ctx.waitUntil(at === null ? ctx.storage.deleteAlarm() : ctx.storage.setAlarm(at));
            },
            checkTeam: (scope, authorization) => checkTeam(env.API_URL, scope, authorization),
            checkMemberLimit: authorization => checkMemberLimit(env.API_URL, authorization)
        });
        ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
        const sockets = ctx.getWebSockets();
        for (const socket of sockets) {
            const {member, waiting} = this.attachment(socket);
            this.room.restoreConnection(this.line(socket).connection, member, waiting);
        }
        this.room.settle();
    }

    async fetch (request: Request): Promise<Response> {
        const [, , , action, asset = ''] = new URL(request.url).pathname.split('/');
        if (action === 'socket') return this.openSocket(request);
        if (action !== 'assets' || !ASSET_ID.test(asset)) return reply(404);
        const [id = '', memberSecret = ''] = (request.headers.get('Authorization') ?? '')
            .replace(/^Bearer /, '').split(':');
        const role = this.room.memberAccess(id, memberSecret);
        if (!role) return reply(401);
        if (request.method === 'PUT') return this.putAsset(request, asset, role);
        const found = this.store.readAsset(asset);
        if (!found) {
            this.room.assetMissing(asset);
            return reply(404, null, this.store.isReceiving ? {
                'X-Files-Arriving': '1', 'Access-Control-Expose-Headers': 'X-Files-Arriving'
            } : {});
        }
        return reply(200, found.body, {
            'Content-Type': 'application/octet-stream',
            'X-Asset-Size': String(found.size),
            'Access-Control-Expose-Headers': 'X-Asset-Size'
        });
    }

    async webSocketMessage (socket: RoomSocket, frame: ArrayBuffer | string): Promise<void> {
        const line = this.line(socket);
        line.heard = Date.now();
        line.incoming = line.incoming.then(async () => {
            if (this.room.hasGone(line.connection)) return;
            const message = await line.decoder.push(frame);
            if (this.held() > MAX_HELD_BYTES) throw new Error('Too much is waiting to arrive');
            if (message === NO_MESSAGE) return;
            await this.room.receive(line.connection, this.attachment(socket).member, message);
        }).catch((error: unknown) => {
            if (error instanceof MessageTooLarge && this.attachment(socket).member === null) {
                this.room.refuseNewRoom(line.connection);
                line.decoder = createFrameDecoder();
                return;
            }
            console.error('Closing a connection after a message failed', error);
            line.decoder = createFrameDecoder(() => ({packed: 0, text: 0}));
            socket.close(1011, 'message failed');
        });
        await line.incoming;
    }

    webSocketClose (socket: RoomSocket): Promise<void> {
        return this.finish(socket);
    }

    webSocketError (socket: RoomSocket): Promise<void> {
        return this.finish(socket);
    }

    alarm (): void {
        this.room.tick();
    }

    private async finish (socket: RoomSocket): Promise<void> {
        const line = this.line(socket);
        if (this.attachment(socket).member === null) this.room.abandon(line.connection);
        line.incoming = line.incoming.then(() => {
            this.drop(socket);
        });
        await line.incoming;
    }

    private strangers (): [RoomSocket, SocketLine][] {
        return Array.from(this.lines).filter(([socket, line]) => {
            const {member, waiting} = this.attachment(socket);
            return member === null && !waiting && !this.room.hasGone(line.connection);
        });
    }

    private held (): number {
        return Array.from(this.lines.values()).reduce((sum, {decoder}) => sum + decoder.held, 0);
    }

    private turnAway (socket: RoomSocket): void {
        const line = this.line(socket);
        this.room.abandon(line.connection);
        line.decoder = createFrameDecoder();
        socket.close(1008, 'no hello');
    }

    private watchStrangers (): void {
        if (this.strangerCheck !== null) return;
        this.strangerCheck = setTimeout(() => {
            this.strangerCheck = null;
            const now = Date.now();
            for (const [socket, {heard}] of this.strangers()) {
                if (now - heard >= HELLO_TIMEOUT_MS) this.turnAway(socket);
            }
            if (this.strangers().length) this.watchStrangers();
        }, HELLO_CHECK_MS);
    }

    private drop (socket: RoomSocket): void {
        const line = this.line(socket);
        this.lines.delete(socket);
        this.room.disconnect(line.connection, this.attachment(socket).member);
        try {
            socket.close(1000, 'closed');
        } catch {
            return;
        }
    }

    private openSocket (request: Request): Response {
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return reply(426);
        const pair = new WebSocketPair();
        this.ctx.acceptWebSocket(pair[1]);
        const attachment: Attachment = {id: secret(), member: null};
        pair[1].serializeAttachment(attachment);
        const [oldest, ...others] = this.strangers();
        if (oldest && others.length >= MAX_STRANGERS - 1) this.turnAway(oldest[0]);
        this.line(pair[1]);
        this.watchStrangers();
        return new Response(null, {status: 101, webSocket: pair[0]} as ResponseInit);
    }

    private async putAsset (request: Request, asset: string, role: CollabRole): Promise<Response> {
        if (role !== 'edit') return reply(403);
        if (!request.body) return reply(400);
        const result = await this.store.storeAsset(asset, request.body, MAX_ASSET_BYTES);
        if (result === 'too-large') return reply(413);
        if (result === 'stored') this.room.assetStored(asset);
        return reply(204);
    }

    private attachment (socket: RoomSocket): Attachment {
        return socket.deserializeAttachment() as Attachment;
    }

    private line (socket: RoomSocket): SocketLine {
        const existing = this.lines.get(socket);
        if (existing) return existing;
        let outgoing = Promise.resolve();
        const queue = (work: () => Promise<void> | void): void => {
            outgoing = outgoing.then(work).catch(() => undefined);
        };
        const connection: Connection = {
            id: this.attachment(socket).id,
            send: message => {
                queue(async () => {
                    for (const frame of await encodeFrames(message)) socket.send(frame);
                });
            },
            close: () => {
                queue(() => {
                    socket.close(1000, 'closed');
                });
            },
            remember: (member, waiting) => {
                const attachment: Attachment = {id: connection.id, member};
                socket.serializeAttachment(waiting ? {...attachment, waiting} : attachment);
            }
        };
        const decoder = createFrameDecoder(() => {
            const {member, waiting} = this.attachment(socket);
            const limit = member !== null || (!waiting && !this.room.isInUse) ? MAX_MESSAGE_BYTES : STRANGER_LIMIT;
            return {packed: limit, text: limit};
        });
        const line: SocketLine = {connection, decoder, incoming: Promise.resolve(), heard: Date.now()};
        this.lines.set(socket, line);
        return line;
    }
}

export default {
    async fetch (request: Request, env: Env): Promise<Response> {
        const {pathname} = new URL(request.url);
        if (request.method === 'OPTIONS') return reply(204);
        if (pathname === '/health') return reply(200, 'ok');
        const [, area, room = '', action] = pathname.split('/');
        const name = roomKey(room);
        if (area !== 'rooms' || !name) return reply(404);
        if (action === 'socket' && env.CONNECTS) {
            const {success} = await env.CONNECTS.limit({key: request.headers.get('CF-Connecting-IP') ?? ''});
            if (!success) return reply(429);
        }
        return env.ROOMS.getByName(name).fetch(request);
    }
};
