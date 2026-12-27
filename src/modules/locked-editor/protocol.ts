export const READY = 'mw:locked-editor-ready';
export const EDITOR_FILES = 'mw:editor-files';
export const BOOT_FAILED = 'mw:editor-boot-failed';
export const DOWNLOAD_TIMEOUT = 150000;
export const BOOT_TIMEOUT = DOWNLOAD_TIMEOUT + 15000;

export interface EditorFiles {
    base: string;
    scripts: [string, Blob][];
    styles: [string, string][];
    entry: string[];
}

export type ProjectFiles = Record<string, Uint8Array>;

export interface GuestState {
    blocksTab: boolean;
    blockCount: string;
    bookmarkCategories: string[];
    bookmarks: {name: string; category: string; timestamp: number}[];
    canRedo: boolean;
    canUndo: boolean;
    codeMode: boolean;
    collapsedBookmarkCategories: string[];
    errors: {id: number; sprite: string; error: string}[];
    fullScreen: boolean;
    problems: number;
    restorable: string;
    turbo: boolean;
    unapplied: number;
}

export const EMPTY_GUEST_STATE: GuestState = {
    blocksTab: true,
    blockCount: '',
    bookmarkCategories: ['General'],
    bookmarks: [],
    canRedo: false,
    canUndo: false,
    codeMode: false,
    collapsedBookmarkCategories: [],
    errors: [],
    fullScreen: false,
    problems: 0,
    restorable: '',
    turbo: false,
    unapplied: 0
};

export interface EditorUser {
    id: string;
    loggedIn: boolean;
    name: string;
    username: string;
}

export interface OpenMessage {
    type: 'open';
    project: ArrayBuffer;
    direct?: boolean;
    assets?: {base: string; mirror?: string | null};
    assetData?: Record<string, ArrayBuffer>;
    title: string;
    extensions: string[];
    show?: string;
    sources: Record<string, string>;
    projectId: string;
    user: EditorUser;
}

export type HostMessage = OpenMessage |
    {type: 'ping'} |
    {type: 'run'; command: string; value?: unknown} |
    {type: 'extensions'; extensions: string[]; sources: Record<string, string>} |
    {type: 'setting'; key: string; value: string | null} |
    {type: 'title'; title: string} |
    {type: 'user'; user: EditorUser} |
    {type: 'project-id'; projectId: string} |
    {type: 'collect'; id: number; have: string[]; live?: boolean} |
    {type: 'answer'; id: number; value?: unknown; error?: string; granted: string[]};

const COMMANDS_FOR_HOST = [
    'save', 'saveAsCopy', 'loadFromComputer', 'packageProject', 'restorePoints', 'settings', 'newProject',
    'projectHistory', 'liveCollaboration', 'shortcutManager'
] as const;

export type HostCommand = typeof COMMANDS_FOR_HOST[number];

export const isHostCommand = (value: unknown): value is HostCommand => (
    (COMMANDS_FOR_HOST as readonly unknown[]).includes(value)
);

export type RoturRequest = {id: number; action: 'consent'; scopes: string[]} |
    {id: number; action: 'call' | 'game'; method: string; args: unknown[]};

export type SentRoturRequest = {id: number; action: 'consent'; scopes: string[]} |
    {id: number; action: 'call' | 'game'; method: string; args: string};

export const GAME_METHODS: readonly string[] = [
    'data.load', 'data.save', 'inventory.load', 'inventory.grant', 'marketplace.open', 'marketplace.owns',
    'marketplace.purchase'
];

const STAGES = ['unzipping', 'parsing', 'checking', 'building', 'download', 'prepare', 'installing'] as const;

export interface ProjectProgress {
    stage: typeof STAGES[number];
    loaded: number;
    total: number;
}

export const advances = (next: ProjectProgress, previous: ProjectProgress | null): boolean => {
    if (!previous) return true;
    if (next.stage !== previous.stage) return STAGES.indexOf(next.stage) > STAGES.indexOf(previous.stage);
    if (next.stage === 'download' && next.total > previous.total) return next.loaded >= previous.loaded;
    return next.loaded > previous.loaded && (previous.total === 0 || next.total === previous.total);
};

export type GuestMessage = {type: 'opened'; info?: string} |
    {type: 'metadata'; meta: string} |
    {type: 'failed'; message: string; readingProject?: boolean} |
    {type: 'progress'; progress: ProjectProgress} |
    {type: 'pong'} |
    {type: 'changed'} |
    {type: 'pressed'} |
    {type: 'state'; state: GuestState} |
    {type: 'command'; command: HostCommand} |
    {
        type: 'project';
        id: number;
        names: string[];
        files: Record<string, unknown>;
        picture: string | null;
        snapshot?: string;
    } |
    {type: 'project-failed'; id: number; message: string} |
    {type: 'rotur'; request: RoturRequest};

export type SentMessage = Exclude<GuestMessage, {type: 'rotur'}> | {type: 'rotur'; request: SentRoturRequest};

const LONGEST_TEXT = 300;
const MOST_ROWS = 100;
const MOST_FILES = 50000;
const LARGEST_PICTURE = 12 * 1024 * 1024;

type Loose = Record<string, unknown>;

const isLoose = (value: unknown): value is Loose => typeof value === 'object' && value !== null;

const text = (value: unknown): string => (typeof value === 'string' ? value.slice(0, LONGEST_TEXT) : '');

const count = (value: unknown): number => (Number.isSafeInteger(value) ? Math.max(0, value as number) : 0);

const rows = (value: unknown): unknown[] => (Array.isArray(value) ? (value as unknown[]).slice(0, MOST_ROWS) : []);

const looseRows = (value: unknown): Loose[] => rows(value).filter(isLoose);

const readState = (value: unknown): GuestState => {
    const state = isLoose(value) ? value : {};
    return {
        blocksTab: state.blocksTab !== false,
        blockCount: text(state.blockCount),
        bookmarkCategories: rows(state.bookmarkCategories).map(text),
        bookmarks: looseRows(state.bookmarks).map(({name, category, timestamp}) => ({
            name: text(name),
            category: text(category),
            timestamp: count(timestamp)
        })),
        canRedo: state.canRedo === true,
        canUndo: state.canUndo === true,
        codeMode: state.codeMode === true,
        collapsedBookmarkCategories: rows(state.collapsedBookmarkCategories).map(text),
        errors: looseRows(state.errors).map((error, index) => ({
            id: index,
            sprite: text(error.sprite),
            error: text(error.error)
        })),
        fullScreen: state.fullScreen === true,
        problems: count(state.problems),
        restorable: text(state.restorable),
        turbo: state.turbo === true,
        unapplied: count(state.unapplied)
    };
};

const readArgs = (value: unknown): unknown[] | null => {
    if (typeof value !== 'string') return null;
    try {
        const args = JSON.parse(value) as unknown;
        return Array.isArray(args) ? args as unknown[] : null;
    } catch {
        return null;
    }
};

const isTextList = (value: unknown): value is string[] => (
    Array.isArray(value) && value.length <= MOST_FILES && value.every(item => typeof item === 'string')
);

const readRotur = (value: unknown): RoturRequest | null => {
    if (!isLoose(value) || !Number.isSafeInteger(value.id)) return null;
    const id = value.id as number;
    if (value.action === 'consent') {
        return isTextList(value.scopes) ? {id, action: 'consent', scopes: value.scopes} : null;
    }
    if ((value.action !== 'call' && value.action !== 'game') || typeof value.method !== 'string') return null;
    if (value.action === 'game' && !GAME_METHODS.includes(value.method)) return null;
    const args = readArgs(value.args);
    return args && {id, action: value.action, method: value.method, args};
};

const readPicture = (value: unknown): string | null => (
    typeof value === 'string' && value.length <= LARGEST_PICTURE &&
        /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : null
);

const readProgress = (value: unknown): ProjectProgress | null => {
    if (!isLoose(value)) return null;
    const {stage, loaded, total} = value;
    const known = STAGES.find(name => name === stage);
    if (!known || typeof loaded !== 'number' || typeof total !== 'number' ||
        !Number.isSafeInteger(loaded) || !Number.isSafeInteger(total) || loaded < 0 || loaded > total) return null;
    const assets = known === 'download' || known === 'prepare';
    if (assets ? total === 0 || total > 10000000 : total > 128 * 1024 * 1024 * 1024) return null;
    return {stage: known, loaded, total};
};

export const readGuestMessage = (data: unknown): GuestMessage | null => {
    if (!isLoose(data)) return null;
    switch (data.type) {
    case 'opened':
        return typeof data.info === 'string' ? {type: 'opened', info: data.info} : {type: 'opened'};
    case 'metadata':
        return typeof data.meta === 'string' && data.meta.length <= 65536 ? {type: 'metadata', meta: data.meta} : null;
    case 'progress': {
        const progress = readProgress(data.progress);
        return progress && {type: 'progress', progress};
    }
    case 'pong':
    case 'changed':
    case 'pressed':
        return {type: data.type};
    case 'failed':
        return {type: 'failed', message: text(data.message), readingProject: data.readingProject === true};
    case 'state':
        return {type: 'state', state: readState(data.state)};
    case 'command':
        return isHostCommand(data.command) ? {type: 'command', command: data.command} : null;
    case 'project':
        return Number.isSafeInteger(data.id) && isTextList(data.names) && isLoose(data.files) ? {
            type: 'project',
            id: data.id as number,
            names: data.names,
            files: data.files,
            picture: readPicture(data.picture),
            ...(typeof data.snapshot === 'string' ? {snapshot: data.snapshot} : {})
        } : null;
    case 'project-failed':
        return Number.isSafeInteger(data.id) ?
            {type: 'project-failed', id: data.id as number, message: text(data.message)} : null;
    case 'rotur': {
        const request = readRotur(data.request);
        return request && {type: 'rotur', request};
    }
    default:
        return null;
    }
};

export const sameState = (one: GuestState, other: GuestState): boolean => (
    JSON.stringify(one) === JSON.stringify(other)
);
