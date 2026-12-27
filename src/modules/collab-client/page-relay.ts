import {hashOf, isEditList, type JsonRecord, type ProjectSnapshot, type Touched} from '../collab-document';
import {ASSET_ID, type BaseTarget, type CollabRole, type CollabUser} from '../collab-protocol';
import {StateFollower} from './follow';
import type {Session} from './session';
import type {LiveValues} from './vm-state';

const LARGEST_FILE = 100 * 1024 * 1024;
const MOST_KEPT = 400 * 1024 * 1024;
const MOST_WAITING = 10000;
const LONGEST_PRESENCE = 4000;
const PRESENCE_WINDOW_MS = 1000;
const MOST_PRESENCE = 100;
const START_OVER_MS = 500;

export interface RelayRoom {
    id: string | null;
    hostId: string | null;
    isViewer: boolean;
    role: CollabRole | null;
    users: Pick<CollabUser, 'handle' | 'id' | 'isHost' | 'role' | 'username'>[];
}

export interface RelayProject {
    room: RelayRoom;
    snapshot: ProjectSnapshot;
    targets: BaseTarget[];
    values: LiveValues;
}

export interface PageRelayOptions {
    session: Session;
    canEdit: () => boolean;
    isViewer: boolean;
    keepFile: (id: string, bytes: Uint8Array) => void;
    onReadOnly: () => void;
    onTooLarge: () => void;
    send: (type: string, value: unknown) => void;
    targets: () => BaseTarget[];
    values: () => LiveValues;
}

type Loose = Record<string, unknown>;

const loose = (value: unknown): Loose => (typeof value === 'object' && value !== null ? value as Loose : {});

export class PageRelay {
    private readonly follower: StateFollower;
    private readonly stops: (() => void)[];
    private heard = 0;
    private told = 0;
    private kept = 0;
    private readonly files = new Set<string>();
    private presence = {since: 0, count: 0};
    private startedOver = -Infinity;
    private startingOver: ReturnType<typeof setTimeout> | null = null;

    constructor (private readonly options: PageRelayOptions) {
        const {send, session} = options;
        this.follower = new StateFollower(() => session.replica.state);
        const tell = (touched: Touched): void => {
            this.tellChanges(touched);
        };
        const tellRoom = (): void => {
            send('room', this.room);
        };
        this.stops = [
            session.on('submitted', tell),
            session.on('changed', tell),
            session.on('room', tellRoom),
            session.on('joined', tellRoom),
            session.on('left', tellRoom),
            session.on('presence', message => {
                send('presence', message);
            })
        ];
    }

    get project (): RelayProject {
        return {
            room: this.room,
            snapshot: this.options.session.currentSnapshot(),
            targets: this.options.targets(),
            values: this.options.values()
        };
    }

    private get room (): RelayRoom {
        const {isViewer, session} = this.options;
        return {
            id: session.id,
            hostId: session.hostId,
            isViewer,
            role: session.role,
            users: Array.from(session.users.values(), ({handle, id, isHost, role, username}) => (
                {id, isHost, role, username, ...(handle ? {handle} : {})}
            ))
        };
    }

    takeEdits (value: unknown): void {
        const {n, edits} = loose(value);
        if (!Number.isSafeInteger(n) || (n as number) <= this.heard) return;
        this.heard = n as number;
        const {canEdit, onReadOnly, session} = this.options;
        if (!canEdit()) {
            onReadOnly();
            this.startOver();
            return;
        }
        if (!isEditList(edits) || session.unsent >= MOST_WAITING) {
            this.startOver();
            return;
        }
        session.emit('changed', session.submit(edits));
    }

    takeFile (value: unknown): void {
        const {bytes: view, id} = loose(value);
        if (typeof id !== 'string' || !ASSET_ID.test(id) || !ArrayBuffer.isView(view)) return;
        if (!this.options.canEdit() || this.files.has(id)) return;
        if (view.byteLength > LARGEST_FILE || this.kept + view.byteLength > MOST_KEPT) {
            this.options.onTooLarge();
            return;
        }
        const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
        this.files.add(id);
        this.kept += bytes.byteLength;
        this.options.keepFile(id, bytes);
        this.options.session.assets.provide(id, bytes);
    }

    takePresence (value: unknown): void {
        const {payload, type} = loose(value);
        if (typeof type !== 'string' || typeof payload !== 'object' || payload === null) return;
        const now = Date.now();
        if (now - this.presence.since >= PRESENCE_WINDOW_MS) this.presence = {since: now, count: 0};
        if (++this.presence.count > MOST_PRESENCE) return;
        const text = JSON.stringify(payload);
        if (type.length + text.length > LONGEST_PRESENCE) return;
        this.options.session.sharePresence(type, JSON.parse(text) as JsonRecord);
    }

    async file (id: unknown): Promise<Uint8Array> {
        if (typeof id !== 'string' || !ASSET_ID.test(id)) throw new Error('Unknown file.');
        return (await this.options.session.assets.download(id)).slice();
    }

    startOver (): void {
        if (this.startingOver) return;
        const wait = this.startedOver + START_OVER_MS - Date.now();
        if (wait > 0) {
            this.startingOver = setTimeout(() => {
                this.startingOver = null;
                this.sendProject();
            }, wait);
            return;
        }
        this.sendProject();
    }

    private sendProject (): void {
        this.startedOver = Date.now();
        this.follower.startOver();
        this.told = this.heard;
        this.options.send('project', {snapshot: this.options.session.currentSnapshot(), upTo: this.heard});
    }

    private tellChanges (touched: Touched): void {
        if (this.startingOver) return;
        const edits = this.follower.catchUp(touched);
        if (!edits) {
            this.startOver();
            return;
        }
        if (!edits.length && this.told === this.heard) return;
        this.told = this.heard;
        this.options.send('changes', {
            edits, hash: hashOf(this.options.session.replica.state), upTo: this.heard
        });
    }

    follow (): void {
        this.options.send('follow', null);
    }

    close (): void {
        if (this.startingOver) clearTimeout(this.startingOver);
        for (const stop of this.stops) stop();
    }
}
