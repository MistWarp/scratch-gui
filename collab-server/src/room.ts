import {
    applyEdits, createState, hashOf, openProject, isEditList, isProjectSnapshot, RECORD_KINDS, toSnapshot,
    type Edit, type ProjectSnapshot,
    type ProjectState
} from '../../src/modules/collab-document';
import {
    ASSET_ID, COLLAB_VERSION, DEFAULT_MAX_MEMBERS, MAX_MESSAGE_BYTES, MAX_ROOM_MEMBERS, type BaseTarget,
    type ClientMessage, type CollabCommit, type CollabRole, type CollabScope, type CollabUser, type CreateRoom,
    type DenialCode, type HelloMessage, type ProjectBase, type ProjectMessage, type RefusalReason, type RoomPrivacy,
    type ServerMessage
} from '../../src/modules/collab-protocol';

export const LEAVE_GRACE_MS = 20 * 1000;
export const MEMBER_MEMORY_MS = 15 * 60 * 1000;
export const EMPTY_ROOM_MS = 15 * 60 * 1000;
const COMPACT_COMMITS = 400;
const COMPACT_CHARS = 2 * 1024 * 1024;
const MAX_MEMBERS = MAX_ROOM_MEMBERS;
const PRESENCE_PER_SECOND = 45;
const MAX_NAME = 60;
const BAN_MS = 10 * 60 * 1000;
const TAKEOVER_MS = 60 * 1000;
const REOPEN_MS = 10 * 60 * 1000;
const MAX_WAITING = 20;
const MAX_REMEMBERED = 200;
const MAX_EPOCHS = 50;
const RESYNC_WINDOW_MS = 10 * 1000;
const RESYNCS_PER_WINDOW = 5;
const MAX_PROJECT_CHARS = MAX_MESSAGE_BYTES;
const KEPT_COMMIT_CHARS = 4 * 1024 * 1024;
const VERIFIED_FOR_MS = 30 * 60 * 1000;
const UPLOADS_AFTER_LEAVING_MS = 10 * 60 * 1000;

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
    account?: string;
    granted?: boolean;
    verified: number;
}

export interface TeamMember {
    role: CollabRole;
    account: string;
    maxMembers?: number;
}

export interface RoomRecord {
    epoch: string;
    epochs: string[];
    creation: {key: string; member: string | null} | null;
    editorKey: string;
    reopened: {key: string; until: number} | null;
    ownerId: string | null;
    ownerSecret: string;
    inviteKey: string;
    inviteRole: CollabRole;
    privacy: RoomPrivacy;
    scope: CollabScope | null;
    maxMembers?: number;
    files: Record<string, string>;
    targets: BaseTarget[];
    members: MemberRecord[];
    banned: {secret: string; name: string; account?: string; until: number}[];
    departed: {id: string; secret: string; until: number}[];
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
    checkTeam: (scope: CollabScope, authorization: string) => Promise<TeamMember | null>;
    checkMemberLimit?: (authorization: string) => Promise<number | null>;
}

interface Waiting {
    connection: Connection;
    hello: HelloMessage;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const clampMaxMembers = (value: number | null | undefined, fallback: number): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.min(MAX_MEMBERS, Math.max(1, Math.floor(value)));
};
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
    isObject(value) && isShortText(value.key, 128) && isBase(value.base) &&
    isPrivacy(value.privacy) && isRole(value.inviteRole);

const isHello = (value: unknown): value is HelloMessage =>
    isObject(value) && value.type === 'hello' && isShortText(value.username, MAX_NAME) &&
    isOptionalText(value.handle, MAX_NAME) && isOptionalText(value.ownerSecret, 128) &&
    isOptionalText(value.invite, 128) && isOptionalText(value.reclaim, 128) &&
    isOptionalText(value.authorization, 4096) &&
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
    private readonly commitChars = new WeakMap<CollabCommit, number>();
    private uncompacted = 0;
    private uncompactedChars = 0;
    private snapshotChars = 0;
    private readonly connections = new Map<string, Connection>();
    private readonly waiting = new Map<string, Waiting>();
    private readonly presence = new Map<string, {start: number; count: number}>();
    private readonly resyncs = new Map<string, {start: number; count: number}>();
    private readonly gone = new WeakSet<Connection>();

    constructor (private readonly options: RoomOptions) {
        const saved = options.store.read();
        if (!saved) return;
        this.room = Object.assign({departed: []}, saved.room);
        this.seq = saved.seq;
        this.state = createState(JSON.parse(saved.snapshot) as ProjectSnapshot);
        this.snapshotChars = saved.snapshot.length;
        for (const commit of saved.commits) {
            if (commit.seq <= this.seq) continue;
            applyEdits(this.state, commit.edits);
            this.seq = commit.seq;
            this.commits.push(commit);
            this.uncompacted++;
            const chars = JSON.stringify(commit.edits).length;
            this.commitChars.set(commit, chars);
            this.uncompactedChars += chars;
            const author = this.member(commit.by);
            if (author) author.acknowledged = Math.max(author.acknowledged, commit.n);
        }
    }

    get isInUse (): boolean {
        return this.connections.size > 0;
    }

    get exists (): boolean {
        return this.room !== null;
    }

    hasGone (connection: Connection): boolean {
        return this.gone.has(connection);
    }

    refuseNewRoom (connection: Connection): void {
        this.deny(connection, 'ROOM_TAKEN');
        this.abandon(connection);
    }

    abandon (connection: Connection): void {
        this.gone.add(connection);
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
        if (member) return member.secret === secret ? member.role : null;
        const now = this.options.now();
        const isKnown = this.room?.departed.some(item => item.id === id && item.secret === secret && item.until > now);
        return isKnown ? 'edit' : null;
    }

    assetsInUse (): Set<string> {
        const used = new Set(Object.values(this.room?.files ?? {}));
        for (const {costumes, sounds} of this.state.targets.values()) {
            for (const {md5} of [...costumes.values(), ...sounds.values()]) if (typeof md5 === 'string') used.add(md5);
        }
        return used;
    }

    assetStored (id: string): void {
        this.broadcast({type: 'asset', id});
    }

    assetMissing (id: string): void {
        this.broadcast({type: 'wanted', id});
    }

    async receive (connection: Connection, memberId: string | null, message: unknown): Promise<void> {
        if (memberId === null) {
            if (this.gone.has(connection)) return;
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
        this.abandon(connection);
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
        this.forgetOldest(room);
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

    private forgetOldest (room: RoomRecord): void {
        const extra = room.members.length - MAX_REMEMBERED;
        if (extra <= 0) return;
        const oldest = new Set(room.members.filter(({leftAt, announced}) => leftAt !== null && announced)
            .sort((a, b) => (a.leftAt ?? 0) - (b.leftAt ?? 0))
            .slice(0, extra));
        room.members = room.members.filter(member => !oldest.has(member));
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
        this.snapshotChars = 0;
        this.options.store.clear();
        this.options.schedule(null);
    }

    private broadcast (message: ServerMessage, except: string | null = null): void {
        for (const [id, connection] of this.connections) if (id !== except) connection.send(message);
    }

    private roomLimit (room: RoomRecord = this.record): number {
        return clampMaxMembers(room.maxMembers, MAX_MEMBERS);
    }

    private isFull (room: RoomRecord = this.record): boolean {
        return this.connections.size >= this.roomLimit(room);
    }

    private raiseLimit (room: RoomRecord, candidate: number | null | undefined): boolean {
        if (typeof candidate !== 'number' || !Number.isFinite(candidate)) return false;
        const current = this.roomLimit(room);
        const next = Math.max(current, clampMaxMembers(candidate, DEFAULT_MAX_MEMBERS));
        if (next === current) return false;
        room.maxMembers = next;
        return true;
    }

    private roomMessage (id: string): ServerMessage {
        const room = this.record;
        return {
            type: 'room',
            users: room.members.filter(({announced}) => !announced).map(member => this.publicUser(member)),
            privacy: room.privacy,
            inviteRole: room.inviteRole,
            inviteKey: id === room.ownerId ? room.inviteKey : null,
            editorKey: this.member(id)?.role === 'edit' ? room.editorKey : null,
            maxMembers: this.roomLimit(room)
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
        if (message.create && this.canReplace(message, owns)) {
            await this.create(connection, message, message.create);
            return;
        }
        if (!this.room || this.isAnotherRoom(this.room, message)) {
            this.deny(connection, 'ROOM_NOT_FOUND');
            return;
        }
        if (message.scope && !this.isInScope(this.room, message)) {
            this.deny(connection, 'NOT_ALLOWED', 'Open the same project and branch before joining this session.');
            return;
        }
        if (owns) {
            await this.admitOwner(connection, message, this.room);
            return;
        }
        const wantsOwnRoom = Boolean(message.create) || (message.reclaim !== undefined && !this.room.scope);
        if (wantsOwnRoom && !this.returnsTo(this.room, message)) {
            this.deny(connection, 'ROOM_TAKEN');
            return;
        }
        await this.join(connection, message);
    }

    private async admitOwner (connection: Connection, hello: HelloMessage, room: RoomRecord): Promise<void> {
        let account: string | undefined;
        if (room.scope) {
            const team = await this.teamMember(connection, room.scope, hello);
            if (team === undefined) return;
            if (this.room !== room) {
                this.deny(connection, 'ROOM_NOT_FOUND');
                return;
            }
            if (team?.role !== 'edit') {
                this.deny(connection, 'NOT_ALLOWED');
                return;
            }
            this.raiseLimit(room, team.maxMembers);
            ({account} = team);
        }
        const key = hello.create?.key ?? hello.reclaim;
        const {creation} = room;
        if (creation && key === creation.key && this.commitsSince(0)) {
            const earlier = this.member(creation.member);
            if (earlier) this.remove(earlier);
            this.admit(connection, hello, 'edit', 'owner', {created: true, account});
            return;
        }
        this.admit(connection, hello, 'edit', 'owner', {account});
    }

    private isInScope (room: RoomRecord, {scope}: HelloMessage): boolean {
        return scope?.projectId === room.scope?.projectId && scope?.branch === room.scope?.branch;
    }

    private returnsTo (room: RoomRecord, {former}: HelloMessage): boolean {
        return Boolean(former && !room.scope && room.reopened && former.key === room.reopened.key &&
            this.options.now() < room.reopened.until);
    }

    private isAnotherRoom (room: RoomRecord, hello: HelloMessage): boolean {
        if (hello.create || room.scope) return false;
        if (hello.member) return !room.epochs.includes(hello.member.epoch);
        return Boolean(hello.former) && !this.returnsTo(room, hello);
    }

    private canReplace (hello: HelloMessage, owns: boolean): boolean {
        const {room} = this;
        if (!room) return true;
        if (this.connections.size) return false;
        if (owns) return true;
        const emptyFor = this.options.now() - (room.emptySince ?? Infinity);
        return room.scope !== null && emptyFor >= TAKEOVER_MS && this.isInScope(room, hello);
    }

    private async create (connection: Connection, hello: HelloMessage, create: CreateRoom): Promise<void> {
        const previous = this.room;
        const epoch = previous?.epoch;
        let account: string | undefined;
        let maxMembers = DEFAULT_MAX_MEMBERS;
        if (hello.scope) {
            const team = await this.teamMember(connection, hello.scope, hello);
            if (team === undefined) return;
            account = team?.account;
            if (team?.role !== 'edit') {
                this.deny(connection, 'NOT_ALLOWED');
                return;
            }
            maxMembers = clampMaxMembers(team.maxMembers, DEFAULT_MAX_MEMBERS);
        } else if (hello.authorization && this.options.checkMemberLimit) {
            const limit = await this.memberLimit(connection, hello.authorization);
            if (limit === undefined) return;
            maxMembers = clampMaxMembers(limit, DEFAULT_MAX_MEMBERS);
        }
        if (this.room?.epoch !== epoch || this.connections.size) {
            this.deny(connection, 'ROOM_TAKEN');
            return;
        }
        if (this.room) this.destroy();
        const next = this.options.secret();
        this.room = {
            epoch: next,
            epochs: [...previous?.epochs ?? [], next].slice(-MAX_EPOCHS),
            creation: {key: create.key, member: null},
            editorKey: this.options.secret(),
            reopened: hello.former ? {key: hello.former.key, until: this.options.now() + REOPEN_MS} : null,
            ownerId: null,
            ownerSecret: hello.ownerSecret ?? this.options.secret(),
            inviteKey: this.options.secret(),
            inviteRole: create.inviteRole,
            privacy: create.privacy,
            scope: hello.scope ?? null,
            maxMembers,
            files: create.base.files,
            targets: create.base.targets,
            members: [],
            banned: [],
            departed: [],
            emptySince: null
        };
        this.state = openProject(create.base.snapshot);
        this.seq = 0;
        this.compact();
        this.admit(connection, hello, 'edit', 'owner', {created: true, account});
    }

    private async memberLimit (connection: Connection, authorization: string): Promise<number | null | undefined> {
        try {
            const limit = await this.options.checkMemberLimit?.(authorization) ?? null;
            return this.gone.has(connection) ? undefined : limit;
        } catch {
            return this.gone.has(connection) ? undefined : null;
        }
    }

    private async teamMember (
        connection: Connection, scope: CollabScope, hello: HelloMessage
    ): Promise<TeamMember | null | undefined> {
        try {
            const team = await this.options.checkTeam(scope, hello.authorization ?? '');
            return this.gone.has(connection) ? undefined : team;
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
        if (hello.authorization) void this.verify(member, hello.authorization);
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
        if (invited) {
            if (this.isFull(room)) {
                this.deny(connection, 'ROOM_FULL');
                return;
            }
            this.admit(connection, hello, room.inviteRole, 'link');
            return;
        }
        if (this.returnsTo(room, hello)) {
            if (this.isFull(room)) {
                this.deny(connection, 'ROOM_FULL');
                return;
            }
            this.admit(connection, hello, 'edit', 'code');
            return;
        }
        if (room.scope) {
            const {scope} = room;
            if (!this.isInScope(room, hello)) {
                this.deny(connection, 'NOT_ALLOWED', 'Open the same project and branch before joining this session.');
                return;
            }
            if (this.connections.size >= MAX_MEMBERS) {
                this.deny(connection, 'ROOM_FULL');
                return;
            }
            const team = await this.teamMember(connection, scope, hello);
            if (team === undefined) return;
            if (this.room !== room) {
                this.deny(connection, 'ROOM_NOT_FOUND');
                return;
            }
            if (!team) {
                this.deny(connection, 'NOT_ALLOWED');
                return;
            }
            if (room.banned.some(({account, until}) => until > now && account === team.account)) {
                this.deny(connection, 'BANNED');
                return;
            }
            this.raiseLimit(room, team.maxMembers);
            if (this.isFull(room)) {
                this.deny(connection, 'ROOM_FULL');
                return;
            }
            this.admit(connection, hello, team.role, 'team', {account: team.account});
            return;
        }
        if (this.isFull(room)) {
            this.deny(connection, 'ROOM_FULL');
            return;
        }
        if (room.privacy === 'public') {
            this.admit(connection, hello, 'edit', 'code');
            return;
        }
        if (this.waiting.size >= MAX_WAITING) {
            this.deny(connection, 'ROOM_FULL');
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
        connection: Connection, hello: HelloMessage, role: CollabRole, via: MemberRecord['via'],
        {created = false, account}: {created?: boolean; account?: string | undefined} = {}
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
            announced: true,
            verified: this.options.now()
        };
        if (account) member.account = account;
        if (created && room.creation) room.creation.member = member.id;
        if (hello.handle) member.handle = hello.handle;
        room.members.push(member);
        if (via === 'owner') room.ownerId = member.id;
        this.attach(connection, member, created ? {epoch: room.epoch, seq: 0} : null, created);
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
        const snapshot = JSON.stringify(toSnapshot(this.state));
        this.snapshotChars = snapshot.length;
        this.options.store.writeSnapshot(this.seq, snapshot);
        let kept = 0;
        const start = this.commits.findLastIndex((commit, index) => {
            kept += this.commitChars.get(commit) ?? 0;
            return kept > KEPT_COMMIT_CHARS || this.commits.length - index > COMPACT_COMMITS;
        });
        this.commits = this.commits.slice(start + 1);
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
        if (next.via === 'link') next.via = 'host';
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
        case 'verify':
            void this.verify(member, message.authorization);
            break;
        case 'resync':
            if (this.isWithin(this.resyncs, member.id, RESYNCS_PER_WINDOW, RESYNC_WINDOW_MS)) {
                connection.send(this.projectMessage(member));
            } else {
                connection.close();
            }
            break;
        case 'leave':
            this.leave(member);
            break;
        default:
            if (member.id === this.record.ownerId && !this.isOverdue(member)) {
                this.ownerCommand(connection, member, message);
            } else if (message.type === 'rebase') {
                this.refuseRebase(connection, message.key);
            }
        }
    }

    private edit (connection: Connection, member: MemberRecord, n: number, edits: unknown): void {
        if (!Number.isInteger(n)) return;
        if (n <= member.acknowledged) {
            connection.send({type: 'ack', n, seq: this.seq, hash: hashOf(this.state)});
            return;
        }
        const refusal = this.refusalOf(member, edits);
        if (refusal || !isEditList(edits)) {
            member.acknowledged = n;
            this.save();
            connection.send({type: 'refused', n, reason: refusal ?? 'invalid'});
            return;
        }
        applyEdits(this.state, edits);
        member.acknowledged = n;
        const commit: CollabCommit = {seq: ++this.seq, by: member.id, n, edits, hash: hashOf(this.state)};
        this.commits.push(commit);
        this.uncompacted++;
        const chars = JSON.stringify(edits).length;
        this.commitChars.set(commit, chars);
        this.uncompactedChars += chars;
        this.options.store.appendCommit(commit);
        if (this.uncompacted >= COMPACT_COMMITS || this.uncompactedChars >= COMPACT_CHARS) {
            this.save();
            this.compact();
        }
        connection.send({type: 'ack', n, seq: commit.seq, hash: commit.hash});
        this.broadcast({type: 'commit', commit}, member.id);
    }

    private refusalOf (member: MemberRecord, edits: unknown): RefusalReason | null {
        if (member.role !== 'edit') return 'watching';
        if (!isEditList(edits)) return 'invalid';
        if (this.isOverdue(member)) return 'watching';
        const added = JSON.stringify(edits).length;
        if (this.snapshotChars + this.uncompactedChars + added <= MAX_PROJECT_CHARS) return null;
        if (this.uncompacted) {
            this.save();
            this.compact();
        }
        const growth = added - this.replacedChars(edits);
        return growth > 0 && this.snapshotChars + growth > MAX_PROJECT_CHARS ? 'too-large' : null;
    }

    private replacedChars (edits: Edit[]): number {
        const seen = new Set<string>();
        let chars = 0;
        for (const edit of edits) {
            if (!('v' in edit) || edit.k === 'extension') continue;
            const target = this.state.targets.get(edit.t);
            const key = edit.k === 'target' ? edit.t : `${edit.t}\n${edit.k}\n${edit.i}`;
            if (!target || (target.isStage && edit.k === 'target') || seen.has(key)) continue;
            seen.add(key);
            if (edit.k === 'target') {
                for (const kind of RECORD_KINDS) {
                    for (const record of target[kind].values()) chars += JSON.stringify(record).length;
                }
            } else {
                chars += JSON.stringify(target[edit.k].get(edit.i) ?? '').length;
            }
        }
        return chars;
    }

    private mustVerify ({via}: MemberRecord): boolean {
        return Boolean(this.room?.scope) && (via === 'team' || via === 'owner');
    }

    private isOverdue (member: MemberRecord): boolean {
        return this.mustVerify(member) && this.options.now() - member.verified > VERIFIED_FOR_MS;
    }

    private async verify (member: MemberRecord, authorization: unknown): Promise<void> {
        const {room} = this;
        if (!room?.scope || !this.mustVerify(member) || !isShortText(authorization, 4096)) return;
        const team = await this.options.checkTeam(room.scope, authorization).catch(() => undefined);
        if (this.room !== room || !room.members.includes(member)) return;
        member.verified = this.options.now();
        if (team) member.account = team.account;
        const limitRaised = team ? this.raiseLimit(room, team.maxMembers) : false;
        const isDemoted = team?.role === 'watch' && member.role === 'edit' && !member.granted;
        if (team === null) {
            this.connections.get(member.id)?.send({type: 'denied', code: 'NOT_ALLOWED'});
            this.remove(member);
        } else if (isDemoted) {
            member.role = 'watch';
        }
        if (team === null || isDemoted) {
            this.changeEditorKey(room);
            if (member.id === room.ownerId) {
                room.ownerId = null;
                room.ownerSecret = this.options.secret();
                this.promote();
            }
            this.broadcastRoom();
        } else if (limitRaised) {
            this.broadcastRoom();
        }
        this.save();
    }

    private isWithin (
        budgets: Map<string, {start: number; count: number}>, id: string, limit: number, windowMs: number
    ): boolean {
        const now = this.options.now();
        const budget = budgets.get(id);
        if (budget && now - budget.start < windowMs) return ++budget.count <= limit;
        budgets.set(id, {start: now, count: 1});
        return true;
    }

    private refuseRebase (connection: Connection, key: unknown): void {
        if (isShortText(key, 128)) connection.send({type: 'rebase-refused', key});
    }

    private sharePresence (member: MemberRecord, kind: unknown, payload: unknown): void {
        if (!isShortText(kind, 40) || !isObject(payload) || JSON.stringify(payload).length > 4096) return;
        if (!this.isWithin(this.presence, member.id, PRESENCE_PER_SECOND, 1000)) return;
        this.broadcast({type: 'presence', from: member.id, kind, payload: payload as never}, member.id);
    }

    private remove (member: MemberRecord): void {
        const room = this.record;
        room.members = room.members.filter(item => item !== member);
        this.presence.delete(member.id);
        this.resyncs.delete(member.id);
        const connection = this.connections.get(member.id);
        this.connections.delete(member.id);
        connection?.remember(null);
        connection?.close();
        if (!member.announced) this.broadcast({type: 'left', user: this.publicUser(member)});
    }

    private leave (member: MemberRecord): void {
        const wasOwner = member.id === this.record.ownerId;
        const now = this.options.now();
        this.remove(member);
        this.record.departed = this.record.departed.filter(({until}) => until > now).slice(-MAX_REMEMBERED);
        if (member.role === 'edit') {
            this.record.departed.push({id: member.id, secret: member.secret, until: now + UPLOADS_AFTER_LEAVING_MS});
        }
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

    private ownerCommand (connection: Connection, owner: MemberRecord, message: ClientMessage): void {
        const room = this.record;
        switch (message.type) {
        case 'approve':
        case 'deny': {
            const request = this.waiting.get(message.id);
            if (!request) return;
            this.waiting.delete(message.id);
            if (message.type === 'approve') {
                if (this.isFull(room)) {
                    this.deny(request.connection, 'ROOM_FULL');
                    this.sendToOwner({type: 'request-cancelled', id: message.id, username: request.hello.username});
                    return;
                }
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
                secret: member.secret,
                name: nameOf(member),
                until: this.options.now() + BAN_MS,
                ...(member.account ? {account: member.account} : {})
            }];
            this.connections.get(member.id)?.send({type: 'kicked'});
            if (member.via === 'link') room.inviteKey = this.options.secret();
            this.changeEditorKey(room);
            this.remove(member);
            break;
        }
        case 'role': {
            const member = this.member(message.id);
            if (!member || member === owner || !isRole(message.role)) return;
            member.role = message.role;
            member.granted = message.role === 'edit';
            if (member.via === 'link') member.via = 'host';
            this.changeEditorKey(room);
            break;
        }
        case 'invite':
            if (!isRole(message.role)) return;
            room.inviteRole = message.role;
            this.changeEditorKey(room);
            for (const member of room.members) {
                if (member.via === 'link' && member !== owner) member.role = message.role;
            }
            break;
        case 'privacy':
            if (!isPrivacy(message.privacy)) return;
            room.privacy = message.privacy;
            room.reopened = null;
            if (message.privacy === 'public') {
                for (const [id, request] of Array.from(this.waiting)) {
                    this.waiting.delete(id);
                    if (this.isFull(room)) {
                        this.deny(request.connection, 'ROOM_FULL');
                    } else {
                        this.admit(request.connection, request.hello, 'edit', 'code');
                    }
                }
            }
            break;
        case 'rebase':
            if (!isShortText(message.key, 128) || !isBase(message.base)) {
                this.refuseRebase(connection, message.key);
                return;
            }
            this.replaceProject(owner, message.base, message.key);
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

    private changeEditorKey (room: RoomRecord): void {
        room.editorKey = this.options.secret();
        room.reopened = null;
    }

    private replaceProject (owner: MemberRecord, base: ProjectBase, key: string): void {
        const room = this.record;
        room.creation = null;
        room.epoch = this.options.secret();
        room.epochs = [...room.epochs, room.epoch].slice(-MAX_EPOCHS);
        room.files = base.files;
        room.targets = base.targets;
        this.state = openProject(base.snapshot);
        this.commits = [];
        this.seq++;
        this.compact();
        for (const [id, connection] of this.connections) {
            const member = this.member(id);
            if (!member) continue;
            const note = member === owner ? {rebased: key} : {replaced: true};
            connection.send({...this.projectMessage(member), ...note});
        }
    }
}
