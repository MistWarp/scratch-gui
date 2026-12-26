import type {Edit, JsonRecord, ProjectSnapshot} from '../collab-document';

export const COLLAB_VERSION = 6;

export type CollabRole = 'edit' | 'watch';
export type RoomPrivacy = 'private' | 'public';

export interface CollabScope {
    projectId: string;
    branch: string;
}

export interface CollabUser {
    id: string;
    username: string;
    handle?: string;
    role: CollabRole;
    isHost: boolean;
    team?: boolean;
}

export interface CollabCommit {
    seq: number;
    by: string;
    n: number;
    edits: Edit[];
    hash: string;
}

export interface BaseTarget {
    id: string;
    name: string;
    isStage: boolean;
}

export interface ProjectBase {
    files: Record<string, string>;
    targets: BaseTarget[];
    snapshot: ProjectSnapshot;
}

export interface CreateRoom {
    key: string;
    base: ProjectBase;
    privacy: RoomPrivacy;
    inviteRole: CollabRole;
}

export interface HelloMessage {
    type: 'hello';
    version: number;
    username: string;
    handle?: string;
    ownerSecret?: string;
    invite?: string;
    viewer?: boolean;
    scope?: CollabScope;
    authorization?: string;
    create?: CreateRoom;
    reclaim?: string;
    former?: {key: string};
    member?: {id: string; secret: string; epoch: string; seq: number};
}

export type ClientMessage =
    HelloMessage |
    {type: 'approve'; id: string; role: CollabRole} |
    {type: 'deny'; id: string; reason: string} |
    {type: 'edit'; n: number; edits: Edit[]} |
    {type: 'end'} |
    {type: 'invite'; role: CollabRole} |
    {type: 'kick'; id: string} |
    {type: 'leave'} |
    {type: 'presence'; kind: string; payload: JsonRecord} |
    {type: 'privacy'; privacy: RoomPrivacy} |
    {type: 'rebase'; key: string; base: ProjectBase} |
    {type: 'rename'; username: string} |
    {type: 'resync'} |
    {type: 'role'; id: string; role: CollabRole} |
    {type: 'verify'; authorization: string};

export interface ProjectMessage {
    type: 'project';
    epoch: string;
    seq: number;
    acknowledged: number;
    replaced?: boolean;
    rebased?: string;
    base: ProjectBase;
}

export interface WelcomeMessage {
    type: 'welcome';
    id: string;
    secret: string;
    epoch: string;
    seq: number;
    acknowledged: number;
    created: boolean;
    commits: CollabCommit[] | null;
}

export interface RoomMessage {
    type: 'room';
    users: CollabUser[];
    privacy: RoomPrivacy;
    inviteRole: CollabRole;
    inviteKey: string | null;
    editorKey: string | null;
    maxMembers?: number;
}

export type RefusalReason = 'invalid' | 'too-large' | 'watching';

export type DenialCode = 'BANNED' | 'DENIED' | 'NOT_ALLOWED' | 'ROOM_FULL' | 'ROOM_NOT_FOUND' | 'ROOM_TAKEN' |
    'TOO_LARGE' | 'UNVERIFIED' | 'VERSION';

export type ServerMessage =
    ProjectMessage | RoomMessage | WelcomeMessage |
    {type: 'ack'; n: number; seq: number; hash: string} |
    {type: 'asset'; id: string} |
    {type: 'commit'; commit: CollabCommit} |
    {type: 'denied'; code: DenialCode; reason?: string} |
    {type: 'ended'} |
    {type: 'joined'; user: CollabUser} |
    {type: 'kicked'} |
    {type: 'left'; user: CollabUser} |
    {type: 'presence'; from: string; kind: string; payload: JsonRecord} |
    {type: 'rebase-refused'; key: string} |
    {type: 'refused'; n: number; reason: RefusalReason} |
    {type: 'request-cancelled'; id: string; username: string} |
    {type: 'request'; id: string; username: string; handle?: string} |
    {type: 'waiting'} |
    {type: 'wanted'; id: string};

export const ASSET_ID = /^[a-f0-9]{32}\.[a-z0-9]{1,10}$/i;
export const DEFAULT_MAX_MEMBERS = 5;
export const MAX_ROOM_MEMBERS = 64;
export const MAX_ASSET_BYTES = 90 * 1024 * 1024;
export const MAX_MESSAGE_BYTES = 24 * 1024 * 1024;

const ENVELOPE_BYTES = 64 * 1024;

export const isTooLong = (text: string): boolean => {
    const limit = MAX_MESSAGE_BYTES - ENVELOPE_BYTES;
    return text.length > limit || (text.length * 3 > limit && new TextEncoder().encode(text).byteLength > limit);
};

export const roomKey = (roomId: string): string => (
    roomId.slice(0, 256).replace(/[^a-zA-Z0-9]/g, '')
        .toLowerCase()
);
