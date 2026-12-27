export interface HistoryHydration {
    key: string;
    projectId?: string;
    ready: boolean;
    manifest: unknown;
    replaceHistory?: boolean;
    promise: Promise<unknown> | null;
}

interface WorkspaceState {
    pendingDiskOverwrite: boolean;
    requireExplicitPush: boolean;
    approvedRemotes: Set<string>;
    historyHydration: HistoryHydration | null;
    openedFrom: string | null;
    isReplacedByFile: boolean;
    unsavedData: object | null;
}

export type ProjectSession = WorkspaceState;

const newSession = (): ProjectSession => ({
    pendingDiskOverwrite: false,
    requireExplicitPush: false,
    approvedRemotes: new Set(),
    historyHydration: null,
    openedFrom: null,
    isReplacedByFile: false,
    unsavedData: null
});

const detachedWorkspace = (): Omit<WorkspaceState, 'unsavedData'> => ({
    pendingDiskOverwrite: false,
    requireExplicitPush: true,
    approvedRemotes: new Set(),
    historyHydration: null,
    openedFrom: null,
    isReplacedByFile: false
});

const sessions = new WeakMap<object, ProjectSession>();

export const projectSession = (vm: object): ProjectSession => {
    let session = sessions.get(vm);
    if (!session) {
        session = newSession();
        sessions.set(vm, session);
    }
    return session;
};

export const projectSource = (vm: object): () => void => {
    const {openedFrom, isReplacedByFile, unsavedData} = projectSession(vm);
    return () => {
        Object.assign(projectSession(vm), {openedFrom, isReplacedByFile, unsavedData});
    };
};

export const leaveProjectSource = (vm: object): () => void => {
    const putBack = projectSource(vm);
    Object.assign(projectSession(vm), {openedFrom: null, isReplacedByFile: false, unsavedData: null});
    return putBack;
};

export const detachProjectSession = (vm: object): ProjectSession =>
    Object.assign(projectSession(vm), detachedWorkspace());
