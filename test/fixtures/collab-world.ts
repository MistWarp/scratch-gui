import * as webStreams from 'node:stream/web';
import {createFrameDecoder, encodeFrames, NO_MESSAGE, type CollabRole, type CollabScope, type Frame} from '../../src/modules/collab-protocol';
import {Session, type SessionEvents, type SessionOptions} from '../../src/modules/collab-client';
import type {JsonRecord, ProjectSnapshot, TargetSnapshot} from '../../src/modules/collab-document';
import {Room, type Connection, type RoomStore} from '../../collab-server/src/room';

export const makeBlock = (id: string, extra: JsonRecord = {}): JsonRecord => ({
    id, opcode: 'motion_movesteps', inputs: {}, fields: {}, next: null, parent: null, topLevel: true, shadow: false,
    x: 0, y: 0, ...extra
});

export const makeSprite = (name: string, extra: Partial<TargetSnapshot> = {}): TargetSnapshot => ({
    isStage: false, props: {name}, blocks: {}, variables: {}, comments: {}, frames: {}, costumes: {}, sounds: {},
    ...extra
});

export const makeProject = (targets: Record<string, TargetSnapshot> = {a: makeSprite('Cat')}): ProjectSnapshot => ({
    targets: {stage: makeSprite('Stage', {isStage: true}), ...targets},
    extensions: {},
    layout: {order: ['stage', ...Object.keys(targets)]}
});

const memoryStore = (): RoomStore => {
    let room: string | null = null;
    let saved = {seq: 0, snapshot: ''};
    let commits: string[] = [];
    return {
        read: () => (room === null ? null : {
            room: JSON.parse(room) as never, ...saved, commits: commits.map(text => JSON.parse(text) as never)
        }),
        writeRoom: record => {
            room = JSON.stringify(record);
        },
        writeSnapshot: (seq, snapshot) => {
            saved = {seq, snapshot};
            commits = [];
        },
        appendCommit: commit => {
            commits.push(JSON.stringify(commit));
        },
        clear: () => {
            room = null;
            commits = [];
        }
    };
};

interface Line {
    member: string | null;
    connection: Connection;
}

export const wait = (ms = 0): Promise<void> => new Promise(resolve => {
    setTimeout(resolve, ms);
});

const {CompressionStream, DecompressionStream, ReadableStream} = webStreams;
Object.assign(globalThis, {CompressionStream, DecompressionStream, ReadableStream});

export class World {
    now = 1_000_000;
    alarm: number | null = null;
    online = true;
    team: (scope: CollabScope, authorization: string) => Promise<CollabRole | null> = () => Promise.resolve(null);
    teamLimit: (scope: CollabScope, authorization: string) => Promise<number | null> = () => Promise.resolve(null);
    memberLimit: (authorization: string) => Promise<number | null> = () => Promise.resolve(null);
    store = memoryStore();
    room: Room;
    private made = 0;
    private readonly lines = new Map<FakeSocket, Line>();
    private readonly original = globalThis.WebSocket;

    constructor () {
        this.room = this.start();
        const world = this;
        globalThis.WebSocket = class extends FakeSocket {
            constructor () {
                super(world);
            }
        } as unknown as typeof WebSocket;
    }

    private start (): Room {
        return new Room({
            store: this.store,
            now: () => this.now,
            secret: () => `${String(++this.made).padStart(12, '0')}-pretend-secret`,
            schedule: at => {
                this.alarm = at;
            },
            checkTeam: async (scope, authorization) => {
                const role = await this.team(scope, authorization);
                if (!role) return null;
                const maxMembers = await this.teamLimit(scope, authorization);
                return {role, account: authorization, ...(maxMembers === null ? {} : {maxMembers})};
            },
            checkMemberLimit: authorization => this.memberLimit(authorization)
        });
    }

    sleepAndWake (): void {
        this.room = this.start();
        for (const {connection, member} of this.lines.values()) this.room.restoreConnection(connection, member);
        this.room.settle();
    }

    forgetEverything (): void {
        this.store = memoryStore();
        this.room = this.start();
        for (const socket of Array.from(this.lines.keys())) socket.lose();
    }

    pass (ms: number): void {
        const end = this.now + ms;
        while (this.alarm !== null && this.alarm <= end) {
            this.now = this.alarm;
            this.alarm = null;
            this.room.tick();
        }
        this.now = end;
    }

    open (socket: FakeSocket): void {
        let outgoing = Promise.resolve();
        const line: Line = {
            member: null,
            connection: {
                id: `socket-${String(++this.made)}`,
                send: message => {
                    const text = JSON.stringify(message);
                    outgoing = outgoing.then(async () => {
                        for (const frame of await encodeFrames(JSON.parse(text))) socket.deliver(frame);
                    });
                },
                close: () => {
                    outgoing = outgoing.then(() => {
                        socket.lose();
                    });
                },
                remember: member => {
                    line.member = member;
                }
            }
        };
        this.lines.set(socket, line);
    }

    async take (socket: FakeSocket, message: unknown): Promise<void> {
        const line = this.lines.get(socket);
        if (line) await this.room.receive(line.connection, line.member, message);
    }

    gone (socket: FakeSocket): void {
        const line = this.lines.get(socket);
        this.lines.delete(socket);
        if (line) this.room.disconnect(line.connection, line.member);
    }

    close (): void {
        globalThis.WebSocket = this.original;
    }
}

export class FakeSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSED = 3;
    readyState = FakeSocket.CONNECTING;
    onopen: (() => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onmessage: ((event: {data: unknown}) => void) | null = null;
    private readonly decoder = createFrameDecoder();
    private incoming = Promise.resolve();

    constructor (private readonly world: World) {
        setTimeout(() => {
            if (!world.online) {
                this.readyState = FakeSocket.CLOSED;
                this.onclose?.();
                return;
            }
            if (this.readyState !== FakeSocket.CONNECTING) return;
            this.readyState = FakeSocket.OPEN;
            world.open(this);
            this.onopen?.();
        });
    }

    send (frame: Frame): void {
        if (this.readyState !== FakeSocket.OPEN) return;
        if (frame === 'ping') {
            this.deliver('pong');
            return;
        }
        this.incoming = this.incoming.then(async () => {
            const message = await this.decoder.push(frame);
            if (message !== NO_MESSAGE) await this.world.take(this, message);
        });
    }

    deliver (frame: Frame): void {
        if (this.readyState === FakeSocket.OPEN) this.onmessage?.({data: frame});
    }

    close (): void {
        if (this.readyState === FakeSocket.CLOSED) return;
        this.readyState = FakeSocket.CLOSED;
        void this.incoming.then(() => {
            this.world.gone(this);
        });
    }

    lose (): void {
        if (this.readyState === FakeSocket.CLOSED) return;
        this.close();
        setTimeout(() => this.onclose?.());
    }
}

const EVENTS: (keyof SessionEvents)[] = ['admitted', 'rebase-refused', 'connection-failed', 'edit-refused', 'ended', 'joined', 'kicked',
    'left', 'presence', 'project', 'reconnected', 'reconnecting', 'request', 'request-cancelled', 'waiting'];

export class Person {
    readonly session: Session;
    readonly seen: [string, unknown][] = [];

    constructor (readonly name: string, options: Partial<SessionOptions> = {}) {
        this.session = new Session({
            server: 'http://collab.test',
            roomId: 'cool-cat',
            username: name,
            rebuild: () => ({files: {}, targets: [], snapshot: this.session.currentSnapshot()}),
            localAsset: () => null,
            onAssetTooLarge: () => undefined,
            ...options
        });
        for (const event of EVENTS) this.session.on(event, detail => this.seen.push([event, detail]));
    }

    saw (event: string): unknown[] {
        return this.seen.filter(([name]) => name === event).map(([, detail]) => detail);
    }

    addBlock (id: string, extra: JsonRecord = {}): void {
        this.session.submit([{k: 'blocks', t: 'a', i: id, v: makeBlock(id, extra)}]);
    }

    get blocks (): string[] {
        return Array.from(this.session.replica.state.targets.get('a')?.blocks.keys() ?? []).sort();
    }

    drop (): void {
        const {connection} = this.session as unknown as {
            connection: {socket: FakeSocket; drop(socket: FakeSocket): void};
        };
        connection.drop(connection.socket);
    }
}
