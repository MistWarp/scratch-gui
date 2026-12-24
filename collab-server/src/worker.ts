import {
    DurableObject, type DurableObjectState, type RoomSocket, type WebSocketRequestResponsePair
} from 'cloudflare:workers';
import {
    ASSET_ID, createFrameDecoder, encodeFrames, MAX_ASSET_BYTES, NO_MESSAGE, roomKey, type CollabRole,
    type CollabScope, type FrameDecoder,
    type HelloMessage
} from '../../src/modules/collab-protocol';
import {Room, type Connection} from './room';
import {SqlStore} from './store';

declare const WebSocketPair: new () => {0: WebSocket; 1: RoomSocket};
declare const WebSocketRequestResponsePair: new (request: string, response: string) => WebSocketRequestResponsePair;

interface Env {
    API_URL: string;
    ROOMS: {getByName(name: string): {fetch(request: Request): Promise<Response>}};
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
}

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400'
};
const WATCH_ROLES = new Set(['tester', 'viewer']);
const API_TIMEOUT_MS = 10000;

const reply = (status: number, body: BodyInit | null = null, headers: Record<string, string> = {}): Response =>
    new Response(body, {status, headers: {...CORS, 'Cache-Control': 'no-store', ...headers}});

const secret = (): string => Array.from(crypto.getRandomValues(new Uint8Array(24)),
    byte => byte.toString(16).padStart(2, '0')).join('');

const checkTeam = async (apiUrl: string, scope: CollabScope, authorization: string): Promise<CollabRole | null> => {
    const response = await fetch(`${apiUrl}/projects/${encodeURIComponent(scope.projectId)}/live`, {
        method: 'POST',
        headers: {'Authorization': authorization, 'Content-Type': 'application/json'},
        body: JSON.stringify({action: 'list', branch: scope.branch}),
        signal: AbortSignal.timeout(API_TIMEOUT_MS)
    });
    if ([401, 402, 403, 404].includes(response.status)) return null;
    if (!response.ok) throw new Error(`The project check failed with ${String(response.status)}`);
    const {myRole} = await response.json() as {myRole?: string};
    if (!myRole) return null;
    return WATCH_ROLES.has(myRole) ? 'watch' : 'edit';
};

export class CollabRoom extends DurableObject<Env> {
    private readonly store: SqlStore;
    private readonly room: Room;
    private readonly lines = new Map<RoomSocket, SocketLine>();

    constructor (ctx: DurableObjectState, env: Env) {
        super(ctx, env);
        this.store = new SqlStore(ctx.storage);
        this.room = new Room({
            store: this.store,
            now: Date.now,
            secret,
            schedule: at => {
                ctx.waitUntil(at === null ? ctx.storage.deleteAlarm() : ctx.storage.setAlarm(at));
            },
            checkTeam: (scope, authorization) => checkTeam(env.API_URL, scope, authorization)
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
            return reply(404);
        }
        return reply(200, found.body, {
            'Content-Type': 'application/octet-stream',
            'X-Asset-Size': String(found.size),
            'Access-Control-Expose-Headers': 'X-Asset-Size'
        });
    }

    async webSocketMessage (socket: RoomSocket, frame: ArrayBuffer | string): Promise<void> {
        const line = this.line(socket);
        line.incoming = line.incoming.then(async () => {
            const message = await line.decoder.push(frame);
            if (message === NO_MESSAGE) return;
            await this.room.receive(line.connection, this.attachment(socket).member, message);
        }).catch((error: unknown) => {
            console.error('Closing a connection after a message failed', error);
            socket.close(1011, 'message failed');
        });
        await line.incoming;
    }

    webSocketClose (socket: RoomSocket): void {
        this.drop(socket);
    }

    webSocketError (socket: RoomSocket): void {
        this.drop(socket);
    }

    alarm (): void {
        this.room.tick();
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
        const line: SocketLine = {connection, decoder: createFrameDecoder(), incoming: Promise.resolve()};
        this.lines.set(socket, line);
        return line;
    }
}

export default {
    fetch (request: Request, env: Env): Promise<Response> | Response {
        const {pathname} = new URL(request.url);
        if (request.method === 'OPTIONS') return reply(204);
        if (pathname === '/health') return reply(200, 'ok');
        const [, area, room = ''] = pathname.split('/');
        const name = roomKey(room);
        if (area !== 'rooms' || !name) return reply(404);
        return env.ROOMS.getByName(name).fetch(request);
    }
};
