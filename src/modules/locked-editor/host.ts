import {approveSize, confirmProjectSize, isSizeApproved, passApproval} from '../project-file';
import {
    EMPTY_GUEST_STATE, READY, readGuestMessage, sameState,
    type GuestState, type HostCommand, type HostMessage, type OpenMessage, type ProjectFiles, type RoturRequest,
    type EditorUser
} from './protocol';
import {acceptProject} from './project-copy';
import {changedSettings, type Settings} from './seed';

export type LockedPhase = 'off' | 'starting' | 'open' | 'stopped';

export interface LockedEditorState {
    phase: LockedPhase;
    generation: number;
    busy: boolean;
    held: boolean;
    paused: boolean;
    guest: GuestState;
}

export interface RoturHost {
    call: (method: string, args: unknown[]) => Promise<unknown>;
    ensureConsent: (scopes: string[]) => Promise<unknown>;
    grantedScopes: () => string[];
}

type Import = (...args: unknown[]) => Promise<unknown>;

const IMPORTS = ['addSprite', 'shareBlocksToTarget'] as const;

export interface HostVm {
    addLoadProjectInterceptor: (
        interceptor: (input: unknown, options: unknown, next: () => Promise<unknown>) => Promise<unknown>
    ) => () => void;
    loadProject: (input: ArrayBuffer, options: Record<string, unknown>) => Promise<unknown>;
    runtime: {emitProjectChanged: () => void; mistwarpGameHost?: Pick<RoturHost, 'call'>; roturHost?: RoturHost};
    saveProjectSb3: (type: 'arraybuffer') => Promise<ArrayBuffer>;
    saveProjectSb3DontZip: () => ProjectFiles;
    stopAll: () => void;
    addSprite?: Import;
    shareBlocksToTarget?: Import;
}

export interface HostOptions {
    vm: HostVm;
    md5: (bytes: Uint8Array) => string;
    zip: (files: ProjectFiles) => Promise<ArrayBuffer>;
    readSource?: (address: string) => Promise<string | null>;
    timeout?: number;
    host?: Window;
    isUserActive?: () => boolean;
}

export type Handover = Omit<OpenMessage, 'type' | 'project'>;

export type Extensions = Pick<Handover, 'extensions' | 'sources'>;

export interface LockedEditorHost {
    getState: () => LockedEditorState;
    subscribe: (listener: () => void) => () => void;
    onCommand: (listener: (command: HostCommand) => void) => () => void;
    onPressed: (listener: () => void) => () => void;
    isLocked: () => boolean;
    start: (handover: Handover, settings: Settings) => void;
    attach: (frame: HTMLIFrameElement) => () => void;
    reopen: (added?: Extensions) => void;
    restart: (extensions?: string[]) => void;
    addExtensions: (added: Extensions) => void;
    close: () => void;
    run: (command: string, value?: unknown) => boolean;
    syncSettings: (settings: Settings) => void;
    setTitle: (title: string) => void;
    setUser: (user: EditorUser) => void;
    setProjectId: (projectId: string) => void;
    refresh: () => Promise<void>;
    onRefreshed: (listener: () => void) => () => void;
    onUnreadable: (ask: AskAboutOldCopy) => () => void;
    settle: () => Promise<void>;
    pause: () => () => void;
    keepSizeAnswer: () => () => void;
    files: () => ProjectFiles | null;
    picture: () => string | null;
    release: () => Promise<() => void>;
    setMirrored: (isMirrored: boolean) => void;
}

export type AskAboutOldCopy = (copiedAt: number) => Promise<boolean>;

export const STAYED_IN_PROJECT = 'stayed_in_project';

interface Waiting {
    resolve: (project: {names: string[]; files: Record<string, unknown>; picture: string | null}) => void;
    reject: (error: Error) => void;
}

const COLLECT_TIMEOUT = 30000;
const COMMAND_GAP = 500;
const MOST_ROTUR_REQUESTS = 16;

const notResponding = () => new Error(
    'The project is not responding, so its latest changes could not be read. Stop the project and try again.'
);

const stayedInProject = () => Object.assign(
    new Error('You stayed in this project.'), {code: STAYED_IN_PROJECT}
);

export const createLockedEditorHost = ({
    vm, md5, zip, readSource = () => Promise.resolve(null), timeout = COLLECT_TIMEOUT, host = window,
    isUserActive = () => (host.navigator as Partial<Navigator>).userActivation?.isActive ?? true
}: HostOptions): LockedEditorHost => {
    const off = {phase: 'off', guest: EMPTY_GUEST_STATE} as const;
    let state: LockedEditorState = {...off, generation: 0, busy: false, held: false, paused: false};
    let port: MessagePort | null = null;
    let handover: Handover | null = null;
    let settings: Settings = {};
    let project: ArrayBuffer | null = null;
    let code: Record<string, string> = {};
    const copies = new Map<string, Promise<string | null>>();
    let collected: ProjectFiles | null = null;
    let known: ProjectFiles = {};
    let picture: string | null = null;
    let copiedAt = 0;
    let opened = {};
    let pauses = 0;
    let changedWhilePaused = false;
    let askAboutOldCopy: AskAboutOldCopy | null = null;
    let isAsking = false;
    let isMirrored = false;
    let hasJoined = false;
    let loadsStarted = 0;
    let requests = 0;
    let roturRequests = 0;
    let lastCommand = -Infinity;
    const oldCopyAccepted = new Set<number>();
    const waiting = new Map<number, Waiting>();
    const listeners = new Set<() => void>();
    const refreshListeners = new Set<() => void>();
    const pressListeners = new Set<() => void>();
    const commandListeners = new Set<(command: HostCommand) => void>();

    const update = (change: Partial<LockedEditorState>) => {
        state = {...state, ...change};
        for (const listener of listeners) listener();
    };

    const send = (message: HostMessage) => port?.postMessage(message);

    const disconnect = () => {
        port?.close();
        port = null;
        roturRequests = 0;
        for (const {reject} of waiting.values()) reject(notResponding());
        waiting.clear();
    };

    const stop = (change: Partial<LockedEditorState> = {}) => {
        disconnect();
        handover = null;
        project = null;
        code = {};
        copies.clear();
        collected = null;
        known = {};
        picture = null;
        changedWhilePaused = false;
        isMirrored = false;
        update({...off, ...change});
    };

    const useOuterCopy = () => {
        collected = null;
        picture = null;
        copiedAt = Date.now();
    };

    const halt = () => {
        disconnect();
        if (isMirrored) useOuterCopy();
        update({phase: 'stopped', guest: EMPTY_GUEST_STATE});
    };

    const answerRotur = async (request: RoturRequest) => {
        const answering = port;
        const reply = (answer: {value?: unknown; error?: string}) => {
            if (port !== answering) return;
            roturRequests--;
            const granted = vm.runtime.roturHost?.grantedScopes() ?? [];
            send({type: 'answer', id: request.id, granted: [...granted], ...answer});
        };
        if (roturRequests >= MOST_ROTUR_REQUESTS) {
            send({type: 'answer', id: request.id, granted: [], error: 'Too many Rotur requests at once.'});
            return;
        }
        roturRequests++;
        try {
            const {mistwarpGameHost: games, roturHost: rotur} = vm.runtime;
            if (!rotur || !games) throw new Error('Rotur is not available.');
            let value: unknown;
            if (request.action === 'consent') value = await rotur.ensureConsent(request.scopes);
            else value = await (request.action === 'game' ? games : rotur).call(request.method, request.args);
            const answer = typeof value === 'undefined' ? null : JSON.parse(JSON.stringify(value)) as unknown;
            reply({value: answer});
        } catch (error) {
            reply({error: error instanceof Error ? error.message : String(error)});
        }
    };

    const receive = (data: unknown) => {
        const message = readGuestMessage(data);
        if (!message) return;
        switch (message.type) {
        case 'opened':
            if (state.phase !== 'starting') return;
            if (!hasJoined) isMirrored = false;
            update({phase: 'open'});
            return;
        case 'failed':
            halt();
            return;
        case 'changed':
            if (state.phase !== 'open') return;
            if (pauses > 0) changedWhilePaused = true;
            else vm.runtime.emitProjectChanged();
            return;
        case 'pressed':
            for (const listener of pressListeners) listener();
            return;
        case 'state':
            if (!sameState(state.guest, message.state)) update({guest: message.state});
            return;
        case 'command': {
            const now = Date.now();
            if (state.phase !== 'open' || isAsking || pauses > 0) return;
            if (!isUserActive() || now - lastCommand < COMMAND_GAP) return;
            lastCommand = now;
            for (const listener of commandListeners) listener(message.command);
            return;
        }
        case 'project':
            waiting.get(message.id)?.resolve(message);
            return;
        case 'project-failed':
            waiting.get(message.id)?.reject(new Error(message.message || 'The project could not be saved.'));
            return;
        case 'rotur':
            void answerRotur(message.request);
        }
    };

    const readSources = async (addresses: Record<string, string>) => {
        const read: Record<string, string> = {};
        await Promise.all(Object.entries(addresses).map(async ([url, address]) => {
            const copy = copies.get(address) ?? readSource(address).catch(() => null);
            copies.set(address, copy);
            const text = await copy;
            if (text !== null) read[url] = text;
        }));
        return read;
    };

    const sendProject = () => {
        if (handover && project) send({type: 'open', project, ...handover, sources: code});
    };

    const connect = (frame: Window) => {
        const channel = new MessageChannel();
        port = channel.port1;
        const own = channel.port1;
        own.onmessage = event => {
            if (port === own) receive(event.data);
        };
        frame.postMessage({type: READY}, '*', [channel.port2]);
        sendProject();
    };

    const begin = async (generation: number) => {
        const [opening, read] = await Promise.all([
            collected ? zip(collected) : vm.saveProjectSb3('arraybuffer'),
            readSources(handover?.sources ?? {})
        ]);
        if (state.generation !== generation || state.phase !== 'starting') return;
        project = opening;
        code = read;
        if (port) sendProject();
    };

    const openNext = () => {
        project = null;
        hasJoined = false;
        const generation = state.generation + 1;
        update({phase: 'starting', generation});
        begin(generation).catch(() => {
            if (state.generation === generation) halt();
        });
    };

    const start = (next: Handover, nextSettings: Settings) => {
        if (state.phase !== 'off' || state.busy || state.held) return;
        vm.stopAll();
        handover = next;
        settings = nextSettings;
        known = vm.saveProjectSb3DontZip();
        copiedAt = Date.now();
        openNext();
    };

    const reopen = (added?: Extensions) => {
        if (state.phase !== 'stopped' || !handover) return;
        handover = {...handover, ...added};
        openNext();
    };

    const addExtensions = async ({extensions, sources}: Extensions) => {
        const {generation} = state;
        const read = await readSources(sources);
        if (state.generation !== generation || state.phase !== 'open') return;
        send({type: 'extensions', extensions, sources: read});
    };

    const restart = (extensions?: string[]) => {
        if (state.phase !== 'starting' || !handover) return;
        if (extensions) handover = {...handover, extensions};
        disconnect();
        openNext();
    };

    const close = () => {
        if (state.phase === 'starting' || state.phase === 'open') halt();
    };

    const attach = (frame: HTMLIFrameElement) => {
        const {generation} = state;
        const onMessage = (event: MessageEvent<{type?: unknown} | null>) => {
            if (!frame.contentWindow || event.source !== frame.contentWindow || event.data?.type !== READY) return;
            if (state.generation !== generation) return;
            if (port || state.phase !== 'starting') halt();
            else connect(frame.contentWindow);
        };
        host.addEventListener('message', onMessage);
        return () => {
            host.removeEventListener('message', onMessage);
            if (state.generation === generation) close();
        };
    };

    const collect = async (generation: number) => {
        const id = ++requests;
        const answer = await new Promise<Parameters<Waiting['resolve']>[0]>((resolve, reject) => {
            const timer = setTimeout(() => {
                waiting.delete(id);
                reject(notResponding());
            }, timeout);
            const settle = <Value>(finish: (value: Value) => void) => (value: Value) => {
                clearTimeout(timer);
                waiting.delete(id);
                finish(value);
            };
            waiting.set(id, {resolve: settle(resolve), reject: settle(reject)});
            send({type: 'collect', id, have: Object.keys(known)});
        });
        const files = acceptProject(answer, known, md5);
        if (state.generation !== generation) throw notResponding();
        collected = files;
        known = {...known, ...files};
        copiedAt = Date.now();
        ({picture} = answer);
    };

    const refresh = async () => {
        if (state.phase !== 'open') return;
        const {generation} = state;
        try {
            await collect(generation);
        } catch (error) {
            if (!isMirrored || state.generation !== generation) throw error;
            useOuterCopy();
        }
        for (const listener of refreshListeners) listener();
    };

    const askOnce = async (generation: number) => {
        if (!askAboutOldCopy || oldCopyAccepted.has(generation)) return;
        isAsking = true;
        try {
            if (!(await askAboutOldCopy(copiedAt))) throw stayedInProject();
        } finally {
            isAsking = false;
        }
        oldCopyAccepted.add(generation);
    };

    const settle = async () => {
        const {generation} = state;
        const isSame = () => state.generation === generation && state.phase !== 'off';
        if (state.phase !== 'stopped') {
            try {
                await refresh();
                return;
            } catch (error) {
                if (!isSame()) return;
                if (!askAboutOldCopy) throw error;
            }
        }
        if (isMirrored) return;
        await askOnce(generation);
        if (isSame() && state.phase === 'open') halt();
    };

    const pause = () => {
        let ended = false;
        pauses++;
        if (state.phase !== 'off') update({paused: true});
        return () => {
            if (ended) return;
            ended = true;
            pauses--;
            if (pauses > 0) return;
            const hasChanged = changedWhilePaused && state.phase === 'open';
            changedWhilePaused = false;
            if (state.paused) update({paused: false});
            if (hasChanged) vm.runtime.emitProjectChanged();
        };
    };

    const setHeld = (held: boolean) => {
        if (state.held !== held) update({held});
    };

    const keepCopy = () => {
        const kept = {handover, collected, known, picture, copiedAt};
        return () => {
            ({handover, collected, known, picture, copiedAt} = kept);
            update({phase: 'stopped', held: false});
        };
    };

    const readLatest = async () => {
        if (state.phase !== 'off') await refresh();
        const latest = collected && await zip(collected);
        if (latest) passApproval(opened, latest);
        return latest;
    };

    const release = async () => {
        const loadsBefore = loadsStarted;
        const letGo = () => {
            setHeld(false);
        };
        if (isMirrored) {
            stop({held: true});
            return letGo;
        }
        let latest = await readLatest();
        if (latest && !isSizeApproved(opened)) {
            await confirmProjectSize(latest);
            if (isSizeApproved(latest) && loadsStarted === loadsBefore) {
                approveSize(opened);
                latest = await readLatest();
            }
        }
        const isUnread = !latest;
        if (!latest && state.phase !== 'off') {
            latest = await zip(known);
            passApproval(opened, latest);
        }
        if (!latest || state.phase === 'off' || loadsStarted !== loadsBefore) {
            setHeld(true);
            return letGo;
        }
        const goBack = keepCopy();
        setHeld(true);
        try {
            await vm.loadProject(latest, {
                mwSameProject: true,
                mwPreserveProjectSource: true,
                skipGitImport: true,
                ...(isUnread && {mwKeepsNewExtensions: true})
            });
        } catch (error) {
            if (loadsStarted > loadsBefore + 1) letGo();
            else goBack();
            throw error;
        }
        return letGo;
    };

    let loads = 0;
    let imports = 0;
    const settleBusy = () => {
        if (loads === 0 && imports === 0) update({busy: false});
    };

    const whileImporting = (run: Import): Import => async (...args) => {
        imports++;
        update({busy: true});
        try {
            return await run.apply(vm, args);
        } finally {
            imports--;
            settleBusy();
        }
    };

    for (const name of IMPORTS) {
        const run = vm[name];
        if (run) vm[name] = whileImporting(run);
    }

    vm.addLoadProjectInterceptor(async (input, options, next) => {
        if (!(options as {mwSameProject?: boolean} | null)?.mwSameProject) opened = {};
        if (input && typeof input === 'object') passApproval(input, opened);
        loads++;
        loadsStarted++;
        stop({busy: true});
        try {
            return await next();
        } finally {
            loads--;
            settleBusy();
        }
    });

    return {
        getState: () => state,
        subscribe: listener => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        onCommand: listener => {
            commandListeners.add(listener);
            return () => {
                commandListeners.delete(listener);
            };
        },
        onPressed: listener => {
            pressListeners.add(listener);
            return () => {
                pressListeners.delete(listener);
            };
        },
        isLocked: () => state.phase !== 'off',
        start,
        attach,
        reopen,
        restart,
        addExtensions: added => {
            void addExtensions(added);
        },
        close,
        run: (command, value) => {
            if (state.phase === 'off') return false;
            if (state.phase === 'open') send({type: 'run', command, value});
            return true;
        },
        syncSettings: next => {
            if (state.phase !== 'open') return;
            for (const [key, value] of changedSettings(settings, next)) send({type: 'setting', key, value});
            settings = next;
        },
        setTitle: title => {
            if (!handover || handover.title === title) return;
            handover = {...handover, title};
            send({type: 'title', title});
        },
        setUser: user => {
            if (!handover) return;
            handover = {...handover, user};
            send({type: 'user', user});
        },
        setProjectId: projectId => {
            if (!handover || handover.projectId === projectId) return;
            handover = {...handover, projectId};
            send({type: 'project-id', projectId});
        },
        refresh,
        onRefreshed: listener => {
            refreshListeners.add(listener);
            return () => {
                refreshListeners.delete(listener);
            };
        },
        onUnreadable: ask => {
            askAboutOldCopy = ask;
            return () => {
                if (askAboutOldCopy === ask) askAboutOldCopy = null;
            };
        },
        settle,
        pause,
        keepSizeAnswer: () => {
            const kept = opened;
            return () => {
                opened = kept;
            };
        },
        files: () => collected,
        picture: () => (collected ? picture : null),
        release,
        setMirrored: value => {
            isMirrored = value;
            if (value) hasJoined = true;
            else useOuterCopy();
        }
    };
};
