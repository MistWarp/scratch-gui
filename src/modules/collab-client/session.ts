import {toSnapshot, type Edit, type JsonRecord, type ProjectSnapshot, type Touched} from '../collab-document';
import {AssetTransfer, type AssetSource} from './assets';
import {Connection} from './connection';
import {Emitter} from './emitter';
import {Replica} from './replica';
import {
    COLLAB_VERSION, isTooLong, roomKey, type ClientMessage, type CollabCommit, type CollabRole, type CollabScope,
    type CollabUser, type CreateRoom, type DenialCode, type HelloMessage, type ProjectBase, type ProjectMessage,
    type RefusalReason, type RoomPrivacy, type ServerMessage, type WelcomeMessage
} from '../collab-protocol';

const FIRST_CONNECT_ATTEMPTS = 5;
const GIVE_UP_MS = 10 * 60 * 1000;
const VERIFY_MS = 4 * 60 * 1000;

export type SessionErrorCode = DenialCode | 'RECONNECT_FAILED' | 'SERVER_UNREACHABLE';

export class SessionError extends Error {
    constructor (readonly collabCode: SessionErrorCode, reason?: string) {
        super(reason ?? collabCode);
    }
}

export interface PresenceEnvelope {
    type: string;
    payload: JsonRecord;
}

export interface SessionEvents {
    'admitted': {created: boolean};
    'changed': Touched;
    'connection-failed': SessionError;
    'edit-refused': {reason: RefusalReason};
    'ended': null;
    'joined': CollabUser;
    'kicked': null;
    'left': CollabUser;
    'presence': {from: string; envelope: PresenceEnvelope};
    'project': {base: ProjectBase; replaced: boolean};
    'rebase-refused': null;
    'reconnected': null;
    'reconnecting': {attempt: number; delayMs: number};
    'request': {id: string; username: string};
    'request-cancelled': {id: string; username: string};
    'room': null;
    'submitted': Touched;
    'waiting': null;
}

export interface SessionOptions {
    server: string;
    roomId: string;
    username: string;
    handle?: string;
    ownerSecret?: string;
    invite?: string;
    viewer?: boolean;
    scope?: CollabScope;
    create?: Omit<CreateRoom, 'key'>;
    authorization?: () => Promise<string | null>;
    rebuild: () => ProjectBase;
    localAsset: AssetSource;
    onAssetTooLarge: (id: string) => void;
}

interface Member {
    id: string;
    secret: string;
    epoch: string;
}

const newKey = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');

export class Session extends Emitter<SessionEvents> {
    readonly replica: Replica;
    readonly assets: AssetTransfer;
    users = new Map<string, CollabUser>();
    requests = new Map<string, {id: string; username: string; handle?: string}>();
    role: CollabRole | null = null;
    privacy: RoomPrivacy = 'private';
    inviteRole: CollabRole = 'watch';
    inviteKey: string | null = null;
    maxMembers: number | null = null;
    private member: Member | null = null;
    private creation: CreateRoom | null;
    private former: {key: string} | null = null;
    private editorKey: string | null = null;
    private loadedEpoch: string | null = null;
    private readonly connection: Connection;
    private connected = false;
    private failures = 0;
    private downSince: number | null = null;
    private closed = false;
    private resyncing = false;
    private caughtUp = false;
    private includedInCreation = 0;
    private isReopening = false;
    private reclaiming: string | null = null;
    private verifyTimer: ReturnType<typeof setInterval> | null = null;
    private sentUpTo = 0;
    private rebasing: {key: string; base: ProjectBase} | null = null;
    private rebases = 0;
    private starting: {resolve: (id: string | null) => void; reject: (error: Error) => void} | null = null;

    constructor (private readonly options: SessionOptions) {
        super();
        this.creation = options.create ? {...options.create, key: newKey()} : null;
        this.replica = new Replica(options.create?.base.snapshot);
        const url = `${options.server}/rooms/${roomKey(options.roomId)}`;
        this.assets = new AssetTransfer({
            url: `${url}/assets`,
            authorization: () => (this.member ? `${this.member.id}:${this.member.secret}` : null),
            local: options.localAsset,
            onTooLarge: options.onAssetTooLarge
        });
        this.connection = new Connection(`${url.replace(/^http/, 'ws')}/socket`, {
            onOpen: () => {
                void this.sayHello();
            },
            onMessage: message => {
                this.receive(message);
            },
            onDown: info => {
                this.down(info);
            }
        });
    }

    get id (): string | null {
        return this.member?.id ?? null;
    }

    get isConnected (): boolean {
        return this.connected;
    }

    get isHost (): boolean {
        return Boolean(this.id && this.users.get(this.id)?.isHost);
    }

    get hostId (): string | null {
        for (const user of this.users.values()) if (user.isHost) return user.id;
        return null;
    }

    get hasUnsentEdits (): boolean {
        return this.unsent > 0;
    }

    get unsent (): number {
        return this.replica.waiting.length;
    }

    start (): Promise<string | null> {
        return new Promise((resolve, reject) => {
            this.starting = {resolve, reject};
            if (this.options.scope) {
                this.verifyTimer = setInterval(() => {
                    void this.verify();
                }, VERIFY_MS);
            }
            this.connection.start();
        });
    }

    submit (made: Edit[]): Touched {
        const touched = this.replica.submit(made);
        this.sendEdits();
        this.emit('submitted', touched);
        return touched;
    }

    sharePresence (type: string, payload: JsonRecord): void {
        if (this.connected) this.command({type: 'presence', kind: type, payload});
    }

    command (message: ClientMessage): void {
        void this.connection.send(message);
    }

    replaceProject (base: ProjectBase): void {
        this.replica.open(base.snapshot);
        this.rebasing = {key: '', base};
        if (this.connected) this.sendRebase();
    }

    private sendRebase (): void {
        if (!this.rebasing) return;
        const base = {...this.rebasing.base, snapshot: this.currentSnapshot()};
        if (this.isTooLarge(base)) return;
        this.replica.settle(Infinity, this.replica.seq);
        this.rebasing = {key: `rebase-${String(++this.rebases)}`, base};
        this.command({type: 'rebase', ...this.rebasing});
        this.catchUp();
    }

    private isTooLarge (base: ProjectBase): boolean {
        if (!isTooLong(JSON.stringify(base))) return false;
        this.fail(new SessionError('TOO_LARGE'));
        return true;
    }

    rename (username: string): void {
        this.options.username = username;
        if (this.connected) this.command({type: 'rename', username});
    }

    leave (): void {
        if (this.closed) return;
        this.finish(true);
        void this.connection.closeAfterSending({type: 'leave'});
    }

    private async verify (): Promise<void> {
        const authorization = await this.options.authorization?.();
        if (authorization && this.connected) this.command({type: 'verify', authorization});
    }

    private stopVerifying (): void {
        if (this.verifyTimer !== null) clearInterval(this.verifyTimer);
        this.verifyTimer = null;
    }

    private finish (keepUploading = false): void {
        this.closed = true;
        this.connected = false;
        this.stopVerifying();
        if (keepUploading) this.assets.finishUploads();
        else this.assets.close();
        this.clear();
        this.starting?.reject(Object.assign(new Error('Connecting was cancelled.'), {cancelled: true}));
        this.starting = null;
    }

    private async sayHello (): Promise<void> {
        const {username, handle, ownerSecret, invite, viewer, scope} = this.options;
        const hello: HelloMessage = {type: 'hello', version: COLLAB_VERSION, username};
        if (handle) hello.handle = handle;
        if (ownerSecret) hello.ownerSecret = ownerSecret;
        if (invite) hello.invite = invite;
        if (viewer) hello.viewer = true;
        if (scope) hello.scope = scope;
        if (scope || this.creation) {
            const authorization = await this.options.authorization?.();
            if (authorization) hello.authorization = authorization;
        }
        if (this.member) hello.member = {...this.member, seq: this.replica.seq};
        if (this.creation) {
            if (this.isTooLarge(this.creation.base)) return;
            hello.create = this.creation;
        }
        if (this.reclaiming !== null) hello.reclaim = this.reclaiming;
        if (this.former) hello.former = this.former;
        await this.connection.send(hello);
    }

    private down ({attempt, delayMs}: {attempt: number; delayMs: number}): void {
        if (this.closed) return;
        this.connected = false;
        this.caughtUp = false;
        this.failures++;
        if (this.starting && !this.member) {
            if (this.failures >= FIRST_CONNECT_ATTEMPTS) this.fail(new SessionError('SERVER_UNREACHABLE'));
            return;
        }
        this.downSince ??= Date.now();
        if (Date.now() - this.downSince >= GIVE_UP_MS) {
            this.fail(new SessionError('RECONNECT_FAILED'));
            return;
        }
        this.emit('reconnecting', {attempt, delayMs});
    }

    private fail (error: SessionError): void {
        const {starting} = this;
        this.starting = null;
        this.connection.close();
        this.connected = false;
        this.stopVerifying();
        if (starting) starting.reject(error);
        else this.emit('connection-failed', error);
    }

    private receive (message: ServerMessage): void {
        if (this.closed) return;
        switch (message.type) {
        case 'welcome':
            this.welcome(message);
            break;
        case 'project':
            this.takeProject(message);
            break;
        case 'commit':
            this.takeCommit(message.commit);
            break;
        case 'ack':
            if (!this.replica.acknowledge(message.n, message.seq, message.hash)) this.resync();
            break;
        case 'rebase-refused':
            if (this.rebasing?.key === message.key) this.emit('rebase-refused', null);
            break;
        case 'refused':
            this.refuse(message.n, message.reason);
            break;
        case 'room':
            this.users = new Map(message.users.map(user => [user.id, user]));
            this.privacy = message.privacy;
            this.inviteRole = message.inviteRole;
            this.inviteKey = message.inviteKey;
            this.editorKey = message.editorKey;
            this.maxMembers = typeof message.maxMembers === 'number' ? message.maxMembers : null;
            this.role = (this.id && this.users.get(this.id)?.role) || this.role;
            if (!this.isHost) this.requests.clear();
            this.emit('room', null);
            break;
        case 'joined':
            this.users.set(message.user.id, message.user);
            this.emit('joined', message.user);
            break;
        case 'left':
            this.users.delete(message.user.id);
            this.emit('left', message.user);
            break;
        case 'presence':
            this.emit('presence', {from: message.from, envelope: {type: message.kind, payload: message.payload}});
            break;
        case 'asset':
            this.assets.announced(message.id);
            break;
        case 'wanted':
            this.assets.wanted(message.id);
            break;
        case 'request':
            this.requests.set(message.id, message);
            this.emit('request', message);
            break;
        case 'request-cancelled':
            this.requests.delete(message.id);
            this.emit('request-cancelled', message);
            break;
        case 'waiting':
            this.connection.settled();
            this.failures = 0;
            this.starting?.resolve(null);
            this.starting = null;
            this.emit('waiting', null);
            break;
        case 'denied':
            this.denied(message.code, message.reason);
            break;
        case 'kicked':
            this.connection.close();
            this.emit('kicked', null);
            break;
        case 'ended':
            this.connection.close();
            this.emit('ended', null);
            break;
        }
    }

    private denied (code: DenialCode, reason?: string): void {
        if (code === 'ROOM_NOT_FOUND' && this.member && this.role === 'edit') {
            this.former = this.editorKey ? {key: this.editorKey} : null;
            this.member = null;
            this.reopen();
            this.connection.retry();
            return;
        }
        if (code === 'ROOM_TAKEN' && this.creation) {
            this.reclaiming = this.creation.key;
            this.creation = null;
            this.connection.retry();
            return;
        }
        if (code === 'UNVERIFIED' && this.member) {
            this.connection.retry();
            return;
        }
        this.fail(new SessionError(code, reason));
    }

    private reopen (): void {
        const base = {...this.options.rebuild(), snapshot: this.currentSnapshot()};
        this.includedInCreation = this.replica.lastMade;
        this.isReopening = true;
        this.rebasing = null;
        this.creation = {key: newKey(), base, privacy: this.privacy, inviteRole: this.inviteRole};
        this.assets.startOver();
    }

    currentSnapshot (): ProjectSnapshot {
        return toSnapshot(this.replica.state);
    }

    private welcome (message: WelcomeMessage): void {
        const returning = this.member !== null || this.downSince !== null;
        const sameProject = this.member?.epoch === message.epoch;
        const me = message.id;
        this.member = {id: me, secret: message.secret, epoch: message.epoch};
        this.creation = null;
        this.former = null;
        this.reclaiming = null;
        this.connected = true;
        this.failures = 0;
        this.downSince = null;
        this.resyncing = false;
        this.sentUpTo = 0;
        this.connection.settled();
        if (message.created) {
            this.replica.settle(this.includedInCreation, message.seq - (message.commits?.length ?? 0));
            this.isReopening = false;
            this.loadedEpoch = message.epoch;
        }
        if (this.rebasing) {
            this.sendRebase();
        } else if (message.commits) {
            if (sameProject || message.created) {
                for (const commit of message.commits) if (commit.seq > this.replica.seq) this.takeCommit(commit);
                for (const {n} of this.replica.waiting) {
                    if (n <= message.acknowledged) this.emit('changed', this.replica.refuse(n));
                }
            }
            this.catchUp();
        }
        this.starting?.resolve(me);
        this.starting = null;
        this.emit('admitted', {created: message.created});
        if (returning) this.emit('reconnected', null);
    }

    private catchUp (): void {
        this.caughtUp = true;
        this.sendEdits();
    }

    private sendEdits (): void {
        if (!this.connected || !this.caughtUp) return;
        for (const {n, edits, tooLong} of this.replica.waiting) {
            if (n <= this.sentUpTo) continue;
            this.sentUpTo = n;
            if (tooLong) {
                queueMicrotask(() => {
                    this.refuse(n, 'too-large');
                });
                continue;
            }
            this.command({type: 'edit', n, edits});
        }
    }

    private refuse (n: number, reason: RefusalReason): void {
        if (this.closed) return;
        this.emit('changed', this.replica.refuse(n));
        this.emit('edit-refused', {reason});
    }

    private takeProject (message: ProjectMessage): void {
        if (this.rebasing && message.rebased !== this.rebasing.key) return;
        this.rebasing = null;
        const {base, seq, acknowledged, epoch, replaced = false} = message;
        const known = this.loadedEpoch === epoch || message.rebased !== undefined;
        if (this.member) this.member.epoch = epoch;
        this.resyncing = false;
        const isKept = known || this.isReopening;
        const settled = known ? acknowledged : 0;
        const touched = this.replica.load(base.snapshot, seq, isKept ? settled : Infinity);
        this.isReopening = false;
        this.loadedEpoch = epoch;
        this.catchUp();
        if (known) {
            this.emit('changed', touched);
        } else {
            this.emit('project', {base, replaced});
        }
    }

    private takeCommit (commit: CollabCommit): void {
        if (this.rebasing || commit.seq <= this.replica.seq) return;
        if (commit.by === this.id) {
            if (!this.replica.acknowledge(commit.n, commit.seq, commit.hash)) this.resync();
            return;
        }
        if (commit.seq !== this.replica.seq + 1) {
            this.resync();
            return;
        }
        const {matches, touched} = this.replica.receive(commit);
        this.emit('changed', touched);
        if (!matches) this.resync();
    }

    private resync (): void {
        if (this.resyncing) return;
        this.resyncing = true;
        console.warn('The live session copy differed from the server, loading it again');
        this.command({type: 'resync'});
    }
}
