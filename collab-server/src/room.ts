import {
    applyEdits, createState, hashOf, isEditList, isProjectSnapshot, toSnapshot, type ProjectSnapshot,
    type ProjectState
} from '../../src/modules/collab-document';
import {
    ASSET_ID, COLLAB_VERSION, type BaseTarget, type ClientMessage, type CollabCommit, type CollabRole, type CollabScope,
    type CollabUser, type CreateRoom, type DenialCode, type HelloMessage, type ProjectBase, type ProjectMessage,
    type RoomPrivacy, type ServerMessage
} from '../../src/modules/collab-protocol';

export const LEAVE_GRACE_MS = 20 * 1000;
export const MEMBER_MEMORY_MS = 15 * 60 * 1000;
export const EMPTY_ROOM_MS = 15 * 60 * 1000;
const COMPACT_COMMITS = 400;
const COMPACT_CHARS = 2 * 1024 * 1024;
const MAX_MEMBERS = 64;
const PRESENCE_PER_SECOND = 45;
const MAX_NAME = 60;
const BAN_MS = 10 * 60 * 1000;
const TAKEOVER_MS = 60 * 1000;

export interface Connection {
    readonly id: string;
    send(message: ServerMessage): void;
    close(): void;
    remember(memberId: string | null, waiting?: HelloMessage): void;
}

export interface MemberRecord {
    id: string;
    secret: string;
    username: string;
    handle?: string;
    role: CollabRole;
    via: 'code' | 'host' | 'link' | 'owner' | 'team';
    joined: number;
    acknowledged: number;
    leftAt: number | null;
    announced: boolean;
}

export interface RoomRecord {
    epoch: string;
    editorKey: string;
    reopenedFrom: string | null;
    ownerId: string | null;
    ownerSecret: string;
    inviteKey: string;
    inviteRole: CollabRole;
    privacy: RoomPrivacy;
    scope: CollabScope | null;
    files: Record<string, string>;
    targets: BaseTarget[];
    members: MemberRecord[];
    banned: {secret: string; name: string; until: number}[];
    emptySince: number | null;
}

export interface RoomStore {
    read(): {room: RoomRecord; seq: number; snapshot: string; commits: CollabCommit[]} | null;
    writeRoom(room: RoomRecord): void;
    writeSnapshot(seq: number, snapshot: string): void;
    appendCommit(commit: CollabCommit): void;
    clear(): void;
}

export interface RoomOptions {
    store: RoomStore;
    now: () => number;
    secret: () => string;
    schedule: (at: number | null) => void;
    checkTeam: (scope: CollabScope, authorization: string) => Promise<CollabRole | null>;
}

interface Waiting {
    connection: Connection;
    hello: HelloMessage;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const isRole = (value: unknown): value is CollabRole => value === 'edit' || value === 'watch';
const isPrivacy = (value: unknown): value is RoomPrivacy => value === 'private' || value === 'public';
const nameOf = ({handle, username}: {handle?: string; username: string}): string =>
    (handle ?? username).toLowerCase();
const isShortText = (value: unknown, max: number): value is string =>
    typeof value === 'string' && value.length > 0 && value.length <= max;
const isOptionalText = (value: unknown, max: number): boolean => value === undefined || isShortText(value, max);

const isScope = (value: unknown): value is CollabScope =>
    isObject(value) && isShortText(value.projectId, 128) && isShortText(value.branch, 200);

const isBaseTarget = (value: unknown): value is BaseTarget =>
    isObject(value) && isShortText(value.id, 1024) && typeof value.name === 'string' &&
    typeof value.isStage === 'boolean';

const isBase = (value: unknown): value is ProjectBase =>
    isObject(value) && Array.isArray(value.targets) && value.targets.every(isBaseTarget) &&
    isObject(value.files) && isProjectSnapshot(value.snapshot) &&
    Object.entries(value.files).every(([path, id]) => (
        path.length <= 512 && typeof id === 'string' && ASSET_ID.test(id)
    ));

const isCreate = (value: unknown): value is CreateRoom =>
    isObject(value) && isBase(value.base) && isPrivacy(value.privacy) && isRole(value.inviteRole);

const isHello = (value: unknown): value is HelloMessage =>
    isObject(value) && value.type === 'hello' && isShortText(value.username, MAX_NAME) &&
    isOptionalText(value.handle, MAX_NAME) && isOptionalText(value.ownerSecret, 128) &&
    isOptionalText(value.invite, 128) && isOptionalText(value.authorization, 4096) &&
    (value.scope === undefined || isScope(value.scope)) &&
    (value.create === undefined || isCreate(value.create)) &&
    (value.former === undefined || (isObject(value.former) && isShortText(value.former.key, 128))) &&
    (value.member === undefined || (isObject(value.member) && isShortText(value.member.id, 128) &&
        isShortText(value.member.secret, 128) && isShortText(value.member.epoch, 128) &&
        Number.isInteger(value.member.seq)));

export class Room {
    private room: RoomRecord | null = null;
    private state: ProjectState = createState();
    private seq = 0;
    private commits: CollabCommit[] = [];
    private uncompacted = 0;
    private uncompactedChars = 0;
    private readonly connections = new Map<string, Connection>();
    private readonly waiting = new Map<string, Waiting>();
    private readonly presence = new Map<string, {start: number; count: number}>();

    constructor (private readonly options: RoomOptions) {
        const saved = options.store.read();
        if (!saved) return;
        this.room = saved.room;
        this.seq = saved.seq;
        this.state = createState(JSON.parse(saved.snapshot) as ProjectSnapshot);
        for (const commit of saved.commits) {
            if (commit.seq <= this.seq) continue;
            applyEdits(this.state, commit.edits);
            this.seq = commit.seq;
            this.commits.push(commit);
            this.uncompacted++;
            const author = this.member(commit.by);
            if (author) author.acknowledged = Math.max(author.acknowledged, commit.n);
        }
    }

    get exists (): boolean {
        return this.room !== null;
    }

    restoreConnection (connection: Connection, memberId: string | null, waiting?: HelloMessage): void {
        if (memberId && this.member(memberId)) {
            this.connections.set(memberId, connection);
        } else if (this.room && waiting) {
            this.waiting.set(connection.id, {connection, hello: waiting});
        } else {
            connection.close();
        }
    }

    settle (): void {
        if (!this.room) return;
        const now = this.options.now();
        for (const member of this.room.members) {
            if (!this.connections.has(member.id)) member.leftAt ??= now;
        }
        this.save();
    }

    memberAccess (id: string, secret: string): CollabRole | null {
        const member = this.member(id);
        return member?.secret === secret ? member.role : null;
    }

    assetStored (id: string): void {
        this.broadcast({type: 'asset', id});
    }

    assetMissing (id: string): void {
        this.broadcast({type: 'wanted', id});
    }

    async receive (connection: Connection, memberId: string | null, message: unknown): Promise<void> {
        if (memberId === null) {
            await this.hello(connection, message);
            return;
        }
        const member = this.member(memberId);
        if (!member || this.connections.get(memberId) !== connection) {
            connection.close();
            return;
        }
        if (isObject(message) && typeof message.type === 'string') {
            this.command(connection, member, message as unknown as ClientMessage);
        }
    }

    disconnect (connection: Connection, memberId: string | null): void {
        const request = this.waiting.get(connection.id);
        if (request) {
            this.waiting.delete(connection.id);
            this.sendToOwner({type: 'request-cancelled', id: connection.id, username: request.hello.username});
        }
        if (memberId === null || this.connections.get(memberId) !== connection) return;
        this.connections.delete(memberId);
        const member = this.member(memberId);
        if (member) member.leftAt = this.options.now();
        this.save();
    }

    tick (): void {
        const {room} = this;
        if (!room) return;
        const now = this.options.now();
        if (room.emptySince !== null && now - room.emptySince >= EMPTY_ROOM_MS) {
            this.destroy();
            return;
        }
        let changed = false;
        for (const member of room.members.slice()) {
            if (member.leftAt === null) continue;
            const away = now - member.leftAt;
            if (!member.announced && away >= LEAVE_GRACE_MS) {
                member.announced = true;
                changed = true;
                this.broadcast({type: 'left', user: this.publicUser(member)});
            }
            if (away >= MEMBER_MEMORY_MS) room.members = room.members.filter(item => item !== member);
        }
        if (this.isHostGone()) changed = this.promote() || changed;
        if (changed) this.broadcastRoom();
        this.save();
    }

    private get record (): RoomRecord {
        if (!this.room) throw new Error('The room does not exist');
        return this.room;
    }

    private member (id: string | null): MemberRecord | undefined {
        return id === null ? undefined : this.room?.members.find(member => member.id === id);
    }

    private publicUser (member: MemberRecord): CollabUser {
        const user: CollabUser = {
            id: member.id, username: member.username, role: member.role, isHost: member.id === this.room?.ownerId
        };
        if (member.handle) user.handle = member.handle;
        if (member.via === 'team') user.team = true;
        return user;
    }

    private save (): void {
        const {room} = this;
        if (!room) return;
        const now = this.options.now();
        room.emptySince = this.connections.size ? null : room.emptySince ?? now;
        this.options.store.writeRoom(room);
        const deadlines = room.members.flatMap(({leftAt, announced}) => {
            if (leftAt === null) return [];
            return [
                leftAt + MEMBER_MEMORY_MS,
                ...(announced ? [] : [leftAt + LEAVE_GRACE_MS])
            ];
        });
        if (room.emptySince !== null) deadlines.push(room.emptySince + EMPTY_ROOM_MS);
        this.options.schedule(deadlines.length ? Math.max(now + 1000, Math.min(...deadlines)) : null);
    }

    private destroy (): void {
        for (const connection of this.connections.values()) connection.close();
        for (const {connection} of this.waiting.values()) connection.close();
        this.connections.clear();
        this.waiting.clear();
        this.room = null;
        this.state = createState();
        this.commits = [];
        this.seq = 0;
        this.uncompacted = 0;
        this.uncompactedChars = 0;
        this.options.store.clear();
        this.options.schedule(null);
    }

    private broadcast (message: ServerMessage, except: string | null = null): void {
        for (const [id, connection] of this.connections) if (id !== except) connection.send(message);
    }

    private roomMessage (id: string): ServerMessage {
        const room = this.record;
        return {
            type: 'room',
            users: room.members.filter(({announced}) => !announced).map(member => this.publicUser(member)),
            privacy: room.privacy,
            inviteRole: room.inviteRole,
            inviteKey: id === room.ownerId ? room.inviteKey : null,
            editorKey: this.member(id)?.role === 'edit' ? room.editorKey : null
        };
    }

    private broadcastRoom (): void {
        for (const [id, connection] of this.connections) connection.send(this.roomMessage(id));
    }

    private sendToOwner (message: ServerMessage): void {
        const {room} = this;
        if (room?.ownerId) this.connections.get(room.ownerId)?.send(message);
    }

    private deny (connection: Connection, code: DenialCode, reason?: string): void {
        connection.send(reason ? {type: 'denied', code, reason} : {type: 'denied', code});
        connection.close();
    }

    private async hello (connection: Connection, message: unknown): Promise<void> {
        if (isObject(message) && message.type === 'hello' && message.version !== COLLAB_VERSION) {
            this.deny(connection, 'VERSION');
            return;
        }
        if (!isHello(message)) {
            if (isObject(message) && message.type === 'leave') connection.close();
            else this.deny(connection, 'NOT_ALLOWED');
            return;
        }
        if (message.member && this.resume(connection, message)) return;
        const owns = Boolean(this.room && message.ownerSecret && message.ownerSecret === this.room.ownerSecret);
        if (message.create && this.canReplace(owns)) {
            await this.create(connection, message, message.create);
            return;
        }
        if (!this.room) {
            this.deny(connection, 'ROOM_NOT_FOUND');
            return;
        }
        if (owns) {
            this.admit(connection, message, 'edit', 'owner');
            return;
        }
        if (message.former && message.former.key === this.room.reopenedFrom) {
            this.admit(connection, message, 'edit', 'code');
            return;
        }
        if (message.create) {
            this.deny(connection, 'ROOM_TAKEN');
            return;
        }
        await this.join(connection, message);
    }

    private canReplace (owns: boolean): boolean {
        if (!this.room) return true;
        if (this.connections.size) return false;
        return owns || this.options.now() - (this.room.emptySince ?? Infinity) >= TAKEOVER_MS;
    }

    private async create (connection: Connection, hello: HelloMessage, create: CreateRoom): Promise<void> {
        const previous = this.room?.epoch;
        if (hello.scope) {
            const role = await this.teamRole(connection, hello.scope, hello);
            if (role === undefined) return;
            if (role !== 'edit') {
                this.deny(connection, 'NOT_ALLOWED');
                return;
            }
        }
        if (this.room?.epoch !== previous) {
            this.deny(connection, 'ROOM_TAKEN');
            return;
        }
        if (this.room) this.destroy();
        this.room = {
            epoch: this.options.secret(),
            editorKey: this.options.secret(),
            reopenedFrom: hello.former?.key ?? null,
            ownerId: null,
            ownerSecret: hello.ownerSecret ?? this.options.secret(),
            inviteKey: this.options.secret(),
            inviteRole: create.inviteRole,
            privacy: create.privacy,
            scope: hello.scope ?? null,
            files: create.base.files,
            targets: create.base.targets,
            members: [],
            banned: [],
            emptySince: null
        };
        this.state = createState(create.base.snapshot);
        this.seq = 0;
        this.compact();
        this.admit(connection, hello, 'edit', 'owner', true);
    }

    private async teamRole (
        connection: Connection, scope: CollabScope, hello: HelloMessage
    ): Promise<CollabRole | null | undefined> {
        try {
            return await this.options.checkTeam(scope, hello.authorization ?? '');
        } catch {
            this.deny(connection, 'UNVERIFIED');
            return undefined;
        }
    }

    private resume (connection: Connection, hello: HelloMessage): boolean {
        const member = this.member(hello.member?.id ?? null);
        if (!this.room || !member || !hello.member || member.secret !== hello.member.secret) return false;
        const previous = this.connections.get(member.id);
        member.username = hello.username;
        if (hello.ownerSecret === this.room.ownerSecret && member.role === 'edit') this.room.ownerId = member.id;
        this.attach(connection, member, hello.member);
        previous?.close();
        return true;
    }

    private async join (connection: Connection, hello: HelloMessage): Promise<void> {
        const room = this.record;
        const invited = hello.invite === room.inviteKey;
        const now = this.options.now();
        const isBanned = room.banned.some(({secret, name, until}) => (
            until > now && (secret === hello.member?.secret || name === nameOf(hello))
        ));
        if (isBanned) {
            this.deny(connection, 'BANNED');
            return;
        }
        if (this.connections.size >= MAX_MEMBERS) {
            this.deny(connection, 'ROOM_FULL');
            return;
        }
        if (invited) {
            this.admit(connection, hello, room.inviteRole, 'link');
            return;
        }
        if (room.scope) {
            const {scope} = room;
            if (hello.scope?.projectId !== scope.projectId || hello.scope.branch !== scope.branch) {
                this.deny(connection, 'NOT_ALLOWED', 'Open the same project and branch before joining this session.');
                return;
            }
            const role = await this.teamRole(connection, scope, hello);
            if (role === undefined) return;
            if (this.room !== room) {
                this.deny(connection, 'ROOM_NOT_FOUND');
                return;
            }
            if (!role) {
                this.deny(connection, 'NOT_ALLOWED');
                return;
            }
            this.admit(connection, hello, role, 'team');
            return;
        }
        if (room.privacy === 'public') {
            this.admit(connection, hello, 'edit', 'code');
            return;
        }
        const request: HelloMessage = {type: 'hello', version: hello.version, username: hello.username};
        if (hello.handle) request.handle = hello.handle;
        if (hello.viewer) request.viewer = true;
        this.waiting.set(connection.id, {connection, hello: request});
        connection.remember(null, request);
        connection.send({type: 'waiting'});
        this.sendToOwner(this.requestMessage(connection.id, hello));
    }

    private requestMessage (id: string, hello: HelloMessage): ServerMessage {
        return {type: 'request', id, username: hello.username, ...(hello.handle ? {handle: hello.handle} : {})};
    }

    private admit (
        connection: Connection, hello: HelloMessage, role: CollabRole, via: MemberRecord['via'], created = false
    ): void {
        const room = this.record;
        const member: MemberRecord = {
            id: `user-${this.options.secret().slice(0, 16)}`,
            secret: this.options.secret(),
            username: hello.username,
            role: hello.viewer && via !== 'owner' ? 'watch' : role,
            via,
            joined: this.options.now(),
            acknowledged: 0,
            leftAt: null,
            announced: true
        };
        if (hello.handle) member.handle = hello.handle;
        room.members.push(member);
        if (via === 'owner') room.ownerId = member.id;
        this.attach(connection, member, created ? {epoch: room.epoch, seq: this.seq} : null, created);
    }

    private attach (
        connection: Connection, member: MemberRecord, position: {epoch: string; seq: number} | null, created = false
    ): void {
        const room = this.record;
        const first = member.announced;
        member.leftAt = null;
        member.announced = false;
        this.connections.set(member.id, connection);
        connection.remember(member.id);
        const commits = position?.epoch === room.epoch ? this.commitsSince(position.seq) : null;
        connection.send({
            type: 'welcome',
            id: member.id,
            secret: member.secret,
            epoch: room.epoch,
            seq: this.seq,
            acknowledged: member.acknowledged,
            created,
            commits
        });
        if (!commits) connection.send(this.projectMessage(member));
        if (this.isHostGone()) this.promote();
        if (first) this.broadcast({type: 'joined', user: this.publicUser(member)}, member.id);
        this.broadcastRoom();
        if (member.id === room.ownerId) this.listRequests();
        this.save();
    }

    private listRequests (): void {
        for (const [id, {hello}] of this.waiting) this.sendToOwner(this.requestMessage(id, hello));
    }

    private commitsSince (seq: number): CollabCommit[] | null {
        if (seq === this.seq) return [];
        const oldest = this.commits[0]?.seq;
        if (oldest === undefined || seq > this.seq || seq < oldest - 1) return null;
        return this.commits.filter(commit => commit.seq > seq);
    }

    private projectMessage (member: MemberRecord): ProjectMessage {
        const room = this.record;
        return {
            type: 'project',
            epoch: room.epoch,
            seq: this.seq,
            acknowledged: member.acknowledged,
            base: {files: room.files, targets: room.targets, snapshot: toSnapshot(this.state)}
        };
    }

    private compact (): void {
        this.options.store.writeSnapshot(this.seq, JSON.stringify(toSnapshot(this.state)));
        this.commits = this.commits.slice(-COMPACT_COMMITS);
        this.uncompacted = 0;
        this.uncompactedChars = 0;
    }

    private isHostGone (): boolean {
        const owner = this.member(this.record.ownerId);
        return !owner || (owner.leftAt !== null && this.options.now() - owner.leftAt >= LEAVE_GRACE_MS);
    }

    private nextOwner (): MemberRecord | undefined {
        return this.room?.members
            .filter(({id, role}) => role === 'edit' && this.connections.has(id))
            .sort((a, b) => a.joined - b.joined)[0];
    }

    private promote (): boolean {
        const next = this.nextOwner();
        const room = this.record;
        if (!next || next.id === room.ownerId) return false;
        room.ownerId = next.id;
        this.listRequests();
        return true;
    }

    private command (connection: Connection, member: MemberRecord, message: ClientMessage): void {
        switch (message.type) {
        case 'edit':
            this.edit(connection, member, message.n, message.edits);
            break;
        case 'presence':
            this.sharePresence(member, message.kind, message.payload);
            break;
        case 'rename':
            if (!isShortText(message.username, MAX_NAME)) return;
            member.username = message.username;
            this.broadcastRoom();
            this.save();
            break;
        case 'resync':
            connection.send(this.projectMessage(member));
            break;
        case 'leave':
            this.leave(member);
            break;
        default:
            if (member.id === this.record.ownerId) this.ownerCommand(member, message);
        }
    }

    private edit (connection: Connection, member: MemberRecord, n: number, edits: unknown): void {
        if (!Number.isInteger(n)) return;
        if (n <= member.acknowledged) {
            connection.send({type: 'ack', n, seq: this.seq, hash: hashOf(this.state)});
            return;
        }
        if (member.role !== 'edit' || !isEditList(edits)) {
            member.acknowledged = n;
            this.save();
            connection.send({type: 'refused', n, reason: member.role === 'edit' ? 'invalid' : 'watching'});
            return;
        }
        applyEdits(this.state, edits);
        member.acknowledged = n;
        const commit: CollabCommit = {seq: ++this.seq, by: member.id, n, edits, hash: hashOf(this.state)};
        this.commits.push(commit);
        this.uncompacted++;
        this.uncompactedChars += JSON.stringify(edits).length;
        this.options.store.appendCommit(commit);
        if (this.uncompacted >= COMPACT_COMMITS || this.uncompactedChars >= COMPACT_CHARS) {
            this.save();
            this.compact();
        }
        connection.send({type: 'ack', n, seq: commit.seq, hash: commit.hash});
        this.broadcast({type: 'commit', commit}, member.id);
    }

    private sharePresence (member: MemberRecord, kind: unknown, payload: unknown): void {
        if (!isShortText(kind, 40) || !isObject(payload) || JSON.stringify(payload).length > 4096) return;
        const now = this.options.now();
        const budget = this.presence.get(member.id);
        if (!budget || now - budget.start >= 1000) this.presence.set(member.id, {start: now, count: 1});
        else if (++budget.count > PRESENCE_PER_SECOND) return;
        this.broadcast({type: 'presence', from: member.id, kind, payload: payload as never}, member.id);
    }

    private remove (member: MemberRecord): void {
        const room = this.record;
        room.members = room.members.filter(item => item !== member);
        const connection = this.connections.get(member.id);
        this.connections.delete(member.id);
        connection?.remember(null);
        connection?.close();
        if (!member.announced) this.broadcast({type: 'left', user: this.publicUser(member)});
    }

    private leave (member: MemberRecord): void {
        const wasOwner = member.id === this.record.ownerId;
        this.remove(member);
        if (!this.connections.size && !this.record.members.length) {
            this.destroy();
            return;
        }
        if (wasOwner) {
            const heir = this.record.members.some(({role}) => role === 'edit');
            if (!heir) {
                this.end();
                return;
            }
            this.record.ownerId = null;
            this.record.ownerSecret = this.options.secret();
            this.promote();
        }
        this.broadcastRoom();
        this.save();
    }

    private end (): void {
        this.broadcast({type: 'ended'});
        for (const {connection} of this.waiting.values()) connection.send({type: 'ended'});
        this.destroy();
    }

    private ownerCommand (owner: MemberRecord, message: ClientMessage): void {
        const room = this.record;
        switch (message.type) {
        case 'approve':
        case 'deny': {
            const request = this.waiting.get(message.id);
            if (!request) return;
            this.waiting.delete(message.id);
            if (message.type === 'approve') {
                this.admit(request.connection, request.hello, isRole(message.role) ? message.role : 'watch', 'host');
            } else {
                this.deny(request.connection, 'DENIED',
                    isShortText(message.reason, 200) ? message.reason : undefined);
            }
            return;
        }
        case 'kick': {
            const member = this.member(message.id);
            if (!member || member === owner) return;
            room.banned = [...room.banned.slice(-199), {
                secret: member.secret, name: nameOf(member), until: this.options.now() + BAN_MS
            }];
            this.connections.get(member.id)?.send({type: 'kicked'});
            if (member.via === 'link') room.inviteKey = this.options.secret();
            room.editorKey = this.options.secret();
            this.remove(member);
            break;
        }
        case 'role': {
            const member = this.member(message.id);
            if (!member || member === owner || !isRole(message.role)) return;
            member.role = message.role;
            if (member.via === 'link') member.via = 'host';
            room.editorKey = this.options.secret();
            break;
        }
        case 'invite':
            if (!isRole(message.role)) return;
            room.inviteRole = message.role;
            room.editorKey = this.options.secret();
            for (const member of room.members) if (member.via === 'link') member.role = message.role;
            break;
        case 'privacy':
            if (!isPrivacy(message.privacy)) return;
            room.privacy = message.privacy;
            if (message.privacy === 'public') {
                for (const [id, {connection, hello}] of Array.from(this.waiting)) {
                    this.waiting.delete(id);
                    this.admit(connection, hello, 'edit', 'code');
                }
            }
            break;
        case 'rebase':
            if (!isBase(message.base)) return;
            this.replaceProject(owner, message.base);
            break;
        case 'end':
            this.end();
            return;
        default:
            return;
        }
        this.broadcastRoom();
        this.save();
    }

    private replaceProject (owner: MemberRecord, base: ProjectBase): void {
        const room = this.record;
        room.epoch = this.options.secret();
        room.files = base.files;
        room.targets = base.targets;
        this.state = createState(base.snapshot);
        this.commits = [];
        this.seq++;
        this.compact();
        for (const [id, connection] of this.connections) {
            const member = this.member(id);
            if (member) connection.send({...this.projectMessage(member), replaced: member !== owner});
        }
    }
}
