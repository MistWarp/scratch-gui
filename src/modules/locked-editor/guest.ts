import {
    EMPTY_GUEST_STATE, READY, sameState,
    type EditorUser, type GuestState, type HostCommand, type HostMessage, type OpenMessage, type ProjectFiles,
    type ProjectProgress, type SentMessage, type SentRoturRequest
} from './protocol';

const CHANGE_GAP = 250;
const PROGRESS_GAP = 80;

export interface SavedProject {
    files: ProjectFiles;
    picture: string | null;
    snapshot?: string;
}

interface AssetProgress {
    phase: 'download' | 'prepare';
    completed: number;
    total: number;
}

export interface LockedGuest {
    connected: Promise<void>;
    project: Promise<OpenMessage>;
    load: (next: () => Promise<unknown>) => Promise<unknown>;
    hasOpened: () => boolean;
    metadata: (meta: string) => void;
    opened: (info?: string) => void;
    failed: (error: unknown) => void;
    progress: (stage: ProjectProgress['stage'], loaded?: number, total?: number) => void;
    assetProgress: (finished: number, total: number, detail?: AssetProgress) => void;
    changed: () => void;
    pressed: () => void;
    setState: (change: Partial<GuestState>) => void;
    command: (command: HostCommand) => void;
    onRun: (listener: (command: string, value: unknown) => void) => () => void;
    onExtensions: (listener: (extensions: string[]) => void) => () => void;
    onSetting: (listener: (key: string, value: string | null) => void) => () => void;
    onTitle: (listener: (title: string) => void) => () => void;
    onUser: (listener: (user: EditorUser) => void) => () => void;
    onCollect: (collect: (live: boolean) => Promise<SavedProject>) => void;
    user: () => EditorUser | null;
    projectId: () => string;
    sourceOf: (url: string) => string | null;
    grantedScopes: () => string[];
    askConsent: (scopes: string[]) => Promise<unknown>;
    callRotur: (method: string, args: unknown[]) => Promise<unknown>;
    callGame: (method: string, args: unknown[]) => Promise<unknown>;
}

interface Answer {
    resolve: (value: unknown) => void;
    reject: (error: Error) => void;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const listen = <Listener>(listeners: Set<Listener>) => (listener: Listener) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const createLockedGuest = (page: Window = window): LockedGuest => {
    let port: MessagePort | null = null;
    let ready = false;
    let direct = false;
    let state = EMPTY_GUEST_STATE;
    let user: EditorUser | null = null;
    let projectId = '';
    const sources = new Map<string, string>();
    let granted: string[] = [];
    let requests = 0;
    let lastProgress = -Infinity;
    let lastStage: ProjectProgress['stage'] | undefined;
    let changeTimer: ReturnType<typeof setTimeout> | null = null;
    let changePending = false;
    let collect: ((live: boolean) => Promise<SavedProject>) | null = null;
    const answers = new Map<number, Answer>();
    const runListeners = new Set<(command: string, value: unknown) => void>();
    const extensionListeners = new Set<(extensions: string[]) => void>();
    const settingListeners = new Set<(key: string, value: string | null) => void>();
    const titleListeners = new Set<(title: string) => void>();
    const userListeners = new Set<(user: EditorUser) => void>();
    let confirmConnection: () => void = () => undefined;
    const connected = new Promise<void>(resolve => {
        confirmConnection = resolve;
    });
    let openProject: (message: OpenMessage) => void = () => undefined;
    const project = new Promise<OpenMessage>(resolve => {
        openProject = resolve;
    });

    const send = (message: SentMessage) => port?.postMessage(message);

    const progress: LockedGuest['progress'] = (stage, loaded = 0, total = 0) => {
        if (!direct || ready) return;
        const now = Date.now();
        if (stage === lastStage && loaded !== total && now - lastProgress < PROGRESS_GAP) return;
        lastStage = stage;
        lastProgress = now;
        send({type: 'progress', progress: {stage, loaded, total}});
    };

    const flushChange = () => {
        if (changeTimer) clearTimeout(changeTimer);
        changeTimer = null;
        if (!changePending) return;
        changePending = false;
        send({type: 'changed'});
    };

    const changed = () => {
        if (!ready) return;
        changePending = true;
        if (changeTimer) return;
        flushChange();
        changeTimer = setTimeout(flushChange, CHANGE_GAP);
    };

    const sendProject = async (id: number, have: string[], live: boolean) => {
        if (!collect) throw new Error('The project is not open yet.');
        const {files, picture, snapshot} = await collect(live);
        flushChange();
        const known = new Set(have);
        send({
            type: 'project',
            id,
            names: Object.keys(files),
            files: Object.fromEntries(Object.entries(files).filter(([name]) => (
                name === 'project.json' || !known.has(name)
            ))),
            picture,
            ...(live && snapshot ? {snapshot} : {})
        });
    };

    const keepSources = (added: Record<string, string>) => {
        for (const [url, code] of Object.entries(added)) sources.set(url, code);
    };

    const receive = (message: HostMessage) => {
        switch (message.type) {
        case 'ping':
            send({type: 'pong'});
            return;
        case 'open':
            ({user, projectId} = message);
            direct = message.direct === true;
            keepSources(message.sources);
            openProject(message);
            return;
        case 'extensions':
            keepSources(message.sources);
            for (const listener of extensionListeners) listener(message.extensions);
            return;
        case 'run':
            for (const listener of runListeners) listener(message.command, message.value);
            return;
        case 'setting':
            for (const listener of settingListeners) listener(message.key, message.value);
            return;
        case 'title':
            for (const listener of titleListeners) listener(message.title);
            return;
        case 'user':
            ({user} = message);
            for (const listener of userListeners) listener(message.user);
            return;
        case 'project-id':
            ({projectId} = message);
            return;
        case 'collect':
            sendProject(message.id, message.have, message.live === true).catch((error: unknown) => {
                send({type: 'project-failed', id: message.id, message: messageOf(error)});
            });
            return;
        case 'answer': {
            const answer = answers.get(message.id);
            answers.delete(message.id);
            ({granted} = message);
            if (typeof message.error === 'string') answer?.reject(new Error(message.error));
            else answer?.resolve(message.value);
        }
        }
    };

    const onPort = (event: MessageEvent<{type?: unknown} | null>) => {
        const [received] = event.ports;
        if (event.source !== page.parent || event.data?.type !== READY || !received) return;
        page.removeEventListener('message', onPort);
        port = received;
        confirmConnection();
        received.onmessage = (incoming: MessageEvent<HostMessage>) => {
            receive(incoming.data);
        };
    };
    page.addEventListener('message', onPort);
    page.parent.postMessage({type: READY}, '*');

    const askRotur = (prepare: (id: number) => SentRoturRequest) => new Promise<unknown>((resolve, reject) => {
        const id = ++requests;
        answers.set(id, {resolve, reject});
        try {
            send({type: 'rotur', request: prepare(id)});
        } catch (error) {
            answers.delete(id);
            reject(new Error(messageOf(error)));
        }
    });

    return {
        connected,
        project,
        load: async next => {
            if (!direct || ready) return next();
            try {
                return await next();
            } catch (error) {
                send({type: 'failed', message: messageOf(error), readingProject: true});
                throw error;
            }
        },
        hasOpened: () => ready,
        metadata: meta => {
            if (direct && !ready) send({type: 'metadata', meta});
        },
        opened: info => {
            ready = true;
            if (direct) {
                void project.then(message => {
                    message.project = new ArrayBuffer(0);
                    delete message.assetData;
                });
            }
            send({type: 'opened', info});
            send({type: 'state', state});
        },
        failed: error => {
            send({type: 'failed', message: messageOf(error)});
        },
        progress,
        assetProgress: (finished, total, detail) => {
            if (detail) progress(detail.phase, detail.completed, detail.total);
            else if (finished < total) progress('download', finished, total);
        },
        changed,
        pressed: () => {
            send({type: 'pressed'});
        },
        setState: change => {
            const next = {...state, ...change};
            if (sameState(state, next)) return;
            state = next;
            if (ready) send({type: 'state', state});
        },
        command: command => {
            flushChange();
            send({type: 'command', command});
        },
        onRun: listen(runListeners),
        onExtensions: listen(extensionListeners),
        onSetting: listen(settingListeners),
        onTitle: listen(titleListeners),
        onUser: listen(userListeners),
        onCollect: next => {
            collect = next;
        },
        user: () => user,
        projectId: () => projectId,
        sourceOf: url => sources.get(url) ?? null,
        grantedScopes: () => [...granted],
        askConsent: scopes => askRotur(id => ({id, action: 'consent', scopes})),
        callRotur: (method, args) => askRotur(id => ({id, action: 'call', method, args: JSON.stringify(args)})),
        callGame: (method, args) => askRotur(id => ({id, action: 'game', method, args: JSON.stringify(args)}))
    };
};
