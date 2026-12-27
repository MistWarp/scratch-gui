import type {Edit, JsonRecord, ProjectSnapshot, Touched} from '../collab-document';
import type {CollabRole, CollabUser} from '../collab-protocol';
import type {FrameGuest, FrameGuestOptions} from '../frame-link';
import {Emitter} from './emitter';
import {Replica} from './replica';
import type {RelayProject, RelayRoom} from './page-relay';
import type {PresenceEnvelope} from './session';

const PARALLEL_FILES = 8;

export interface FrameSessionEvents {
    'changed': Touched;
    'ended': null;
    'follow': null;
    'left': CollabUser;
    'presence': {from: string; envelope: PresenceEnvelope};
    'room': null;
}

export interface FrameSessionOptions {
    link: (options: Pick<FrameGuestOptions, 'events' | 'onDisconnect'>) => FrameGuest;
    localAsset: (id: string) => Uint8Array | null;
}

interface Changes {
    edits: Edit[];
    hash: string;
    upTo: number;
}

export class FrameSession extends Emitter<FrameSessionEvents> {
    readonly replica = new Replica();
    readonly privacy = 'private';
    readonly assets = {
        download: (id: string): Promise<Uint8Array> => this.download(id),
        provide: (id: string, bytes: Uint8Array): void => {
            this.link.send('file', {id, bytes});
        },
        release: (): void => undefined
    };
    users = new Map<string, CollabUser>();
    id: string | null = null;
    hostId: string | null = null;
    role: CollabRole | null = null;
    isViewer = false;
    private readonly link: FrameGuest;
    private readonly downloads = new Map<string, Promise<Uint8Array>>();
    private readonly queue: (() => void)[] = [];
    private running = 0;
    private sentUpTo = 0;
    private isSending = false;
    private hasJoined = false;
    private closed = false;

    constructor (private readonly options: FrameSessionOptions) {
        super();
        const end = (): void => {
            if (this.closed) return;
            this.closed = true;
            this.emit('ended', null);
        };
        this.link = options.link({
            events: {
                changes: value => {
                    this.takeChanges(value as Changes);
                },
                ended: end,
                follow: () => {
                    this.emit('follow', null);
                },
                presence: value => {
                    this.emit('presence', value as FrameSessionEvents['presence']);
                },
                project: value => {
                    const {snapshot, upTo} = value as {snapshot: ProjectSnapshot; upTo: number};
                    if (this.hasJoined) this.emit('changed', this.replica.load(snapshot, 0, upTo));
                },
                room: value => {
                    this.takeRoom(value as RelayRoom);
                }
            },
            onDisconnect: end
        });
    }

    async join (): Promise<RelayProject | null> {
        const joined = await this.link.request('join') as RelayProject | null;
        if (!joined) return null;
        this.replica.load(joined.snapshot, 0);
        this.takeRoom(joined.room);
        this.hasJoined = true;
        return joined;
    }

    async wantedExtensions (): Promise<string[]> {
        return await this.link.request('extensions').catch(() => []) as string[];
    }

    get isHost (): boolean {
        return Boolean(this.id && this.users.get(this.id)?.isHost);
    }

    get isConnected (): boolean {
        return this.hasJoined && !this.closed;
    }

    submit (made: Edit[]): Touched {
        const touched = this.replica.submit(made);
        this.sendSoon();
        return touched;
    }

    sharePresence (type: string, payload: JsonRecord): void {
        this.link.send('presence', {type, payload: JSON.stringify(payload)});
    }

    shareFollowing (following: boolean): void {
        this.link.send('following', following);
    }

    leave (): void {
        this.closed = true;
        this.clear();
    }

    private sendSoon (): void {
        if (this.isSending) return;
        this.isSending = true;
        queueMicrotask(() => {
            this.isSending = false;
            for (const {n, edits} of this.replica.waiting) {
                if (n <= this.sentUpTo) continue;
                this.sentUpTo = n;
                this.link.send('edits', {n, edits: JSON.stringify(edits)});
            }
        });
    }

    private takeChanges ({edits, hash, upTo}: Changes): void {
        if (!this.hasJoined) return;
        const {matches, touched} = this.replica.receive({seq: 0, by: '', n: 0, edits, hash}, upTo);
        this.emit('changed', touched);
        if (!matches) this.link.send('resync');
    }

    private takeRoom ({hostId, id, isViewer, role, users}: RelayRoom): void {
        Object.assign(this, {hostId, id, isViewer, role});
        const before = this.users;
        this.users = new Map(users.map(user => [user.id, user]));
        for (const user of before.values()) if (!this.users.has(user.id)) this.emit('left', user);
        this.emit('room', null);
    }

    private download (id: string): Promise<Uint8Array> {
        const local = this.options.localAsset(id);
        if (local) return Promise.resolve(local);
        let download = this.downloads.get(id);
        if (!download) {
            download = this.inTurn(() => this.link.request('file', id) as Promise<Uint8Array>).finally(() => {
                this.downloads.delete(id);
            });
            this.downloads.set(id, download);
        }
        return download;
    }

    private async inTurn<Value> (run: () => Promise<Value>): Promise<Value> {
        if (this.running >= PARALLEL_FILES) {
            await new Promise<void>(resolve => {
                this.queue.push(resolve);
            });
        }
        this.running++;
        try {
            return await run();
        } finally {
            this.running--;
            this.queue.shift()?.();
        }
    }
}
