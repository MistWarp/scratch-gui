import {approveSize, confirmProjectSize, isSizeApproved, passApproval} from '../project-file';
import {
    BOOT_FAILED, BOOT_TIMEOUT, EMPTY_GUEST_STATE, READY, advances, readGuestMessage, sameState,
    type GuestState, type HostCommand, type HostMessage, type OpenMessage, type ProjectFiles, type RoturRequest,
    type EditorUser, type ProjectProgress
} from './protocol';
import {acceptProject, projectBytes} from './project-copy';
import {readProjectInfo, type ProjectInfo} from './project-info';
import {frameOptions, resourcesOf, type FrameResources} from './resources';
import {watchEditor} from './responsiveness';
import {changedSettings, type Settings} from './seed';

export class ProjectReadError extends Error {}

export type LockedPhase = 'off' | 'starting' | 'open' | 'stopped';

export interface LockedEditorState {
    phase: LockedPhase;
    readError: ProjectReadError | null;
    recoveryTime: number | null;
    generation: number;
    direct: boolean;
    reopened: boolean;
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
    emitLoadProgress: (stage: string) => void;
    runtime: {
        emitProjectChanged: () => void;
        handleProjectLoaded: () => void;
        mistwarpGameHost?: Pick<RoturHost, 'call'>;
        roturHost?: RoturHost;
    };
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
    onProjectInfo?: (info: ProjectInfo) => void;
    prepareFrame?: () => Promise<boolean>;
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
    onProgress: (listener: (progress: ProjectProgress) => void) => () => void;
    onPressed: (listener: () => void) => () => void;
    isLocked: () => boolean;
    isolate: () => void;
    start: (handover: Handover, settings: Settings) => void;
    attach: (frame: HTMLIFrameElement, ready?: boolean, loaded?: boolean) => () => void;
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
    prepareSave: () => Promise<'current' | 'backup'>;
    captureSession: () => Promise<{files: ProjectFiles; snapshot: string}>;
    onRefreshed: (listener: () => void) => () => void;
    onUnreadable: (ask: AskAboutOldCopy) => () => void;
    settle: () => Promise<void>;
    projectIdentity: () => object;
    originalFile: () => ArrayBuffer | null;
    restoreOriginal: () => (() => Promise<unknown>) | null;
    pause: () => () => void;
    keepSizeAnswer: () => () => void;
    hasCopy: () => boolean;
    copyTime: () => number | null;
    backupsSaved: () => number;
    hasLatestCopy: () => boolean;
    files: () => ProjectFiles | null;
    picture: () => string | null;
    release: () => Promise<() => void>;
    setMirrored: (isMirrored: boolean) => void;
}

export type AskAboutOldCopy = (copiedAt: number) => Promise<boolean>;

export const STAYED_IN_PROJECT = 'stayed_in_project';

interface Waiting {
    resolve: (project: {
        names: string[];
        files: Record<string, unknown>;
        picture: string | null;
        snapshot?: string;
    }) => void;
    reject: (error: Error) => void;
}

const COLLECT_TIMEOUT = 30000;
const OPEN_TIMEOUT = 300000;
const MAX_OPEN_TIME = OPEN_TIMEOUT * 3;
const AFTER_LOAD_TIMEOUT = 3000;
const COPY_GAP = 1400;
const MAX_COPY_GAP = 30000;
const COPY_INTERVAL_MULTIPLIER = 20;
const COMMAND_GAP = 500;
const MOST_ROTUR_REQUESTS = 16;

const notResponding = () => new Error(
    'The project is not responding, so its latest changes could not be read. Stop the project and try again.'
);

const stayedInProject = () => Object.assign(
    new Error('You stayed in this project.'), {code: STAYED_IN_PROJECT}
);

export const createLockedEditorHost = ({
    vm, md5, zip, onProjectInfo, prepareFrame, readSource = () => Promise.resolve(null),
    timeout = COLLECT_TIMEOUT, host = window,
    isUserActive = () => (host.navigator as Partial<Navigator>).userActivation?.isActive ?? true
}: HostOptions): LockedEditorHost => {
    const off = {
        phase: 'off', reopened: false, recoveryTime: null, readError: null, guest: EMPTY_GUEST_STATE
    } as const;
    let state: LockedEditorState = {...off, generation: 0, direct: false, busy: false, held: false, paused: false};
    let port: MessagePort | null = null;
    let readyFrame: Window | null = null;
    let pageLoaded = false;
    let bootFailed = false;
    let readyTimeout = AFTER_LOAD_TIMEOUT;
    let finishOpening: ((error?: Error) => void) | null = null;
    let progress: ProjectProgress | null = null;
    let openingDeadline = 0;
    let openingTimer: ReturnType<typeof setTimeout> | undefined;
    let monitor: ReturnType<typeof watchEditor> | undefined;
    let nextCopyAt = 0;
    let copyTimer: ReturnType<typeof setTimeout> | undefined;
    let needsMetadata = false;
    let initialMetadata: string | null = null;
    let original: ArrayBuffer | null = null;
    let resources: FrameResources | undefined;
    let handover: Handover | null = null;
    let settings: Settings = {};
    let project: ArrayBuffer | null = null;
    let code: Record<string, string> = {};
    const copies = new Map<string, Promise<string | null>>();
    let collected: ProjectFiles | null = null;
    let known: ProjectFiles = {};
    let picture: string | null = null;
    let copiedAt = 0;
    let backupSaves = 0;
    let opened = {};
    let pauses = 0;
    let changedWhilePaused = false;
    let askAboutOldCopy: AskAboutOldCopy | null = null;
    let isAsking = false;
    let isMirrored = false;
    let hasJoined = false;
    let loadsStarted = 0;
    let lastApprovedLoad = 0;
    let requests = 0;
    let lastCollected = 0;
    let editRevision = 0;
    let copiedRevision = -1;
    let roturRequests = 0;
    let lastCommand = -Infinity;
    const oldCopyAccepted = new Set<number>();
    const waiting = new Map<number, Waiting>();
    const listeners = new Set<() => void>();
    const refreshListeners = new Set<() => void>();
    const progressListeners = new Set<(value: ProjectProgress) => void>();
    const pressListeners = new Set<() => void>();
    const commandListeners = new Set<(command: HostCommand) => void>();

    const update = (change: Partial<LockedEditorState>) => {
        state = {...state, ...change};
        for (const listener of listeners) listener();
    };

    const send = (message: HostMessage) => port?.postMessage(message);

    const disconnect = (error?: Error) => {
        clearTimeout(copyTimer);
        copyTimer = undefined;
        clearTimeout(openingTimer);
        monitor?.stop();
        monitor = undefined;
        port?.close();
        port = null;
        readyFrame = null;
        pageLoaded = false;
        bootFailed = false;
        finishOpening?.(error ?? notResponding());
        roturRequests = 0;
        for (const {reject} of waiting.values()) reject(notResponding());
        waiting.clear();
    };

    const clearProject = () => {
        disconnect();
        initialMetadata = null;
        nextCopyAt = 0;
        original = null;
        resources = void 0;
        handover = null;
        project = null;
        code = {};
        copies.clear();
        collected = null;
        known = {};
        picture = null;
        changedWhilePaused = false;
        isMirrored = false;
    };

    const stop = (change: Partial<LockedEditorState> = {}) => {
        clearProject();
        update({...off, ...change});
    };

    const useOuterCopy = () => {
        collected = null;
        picture = null;
        copiedAt = Date.now();
    };

    const halt = (error?: Error) => {
        disconnect(error);
        if (isMirrored && !state.direct) useOuterCopy();
        update({
            phase: 'stopped',
            recoveryTime: null,
            readError: error instanceof ProjectReadError ? error : null,
            guest: EMPTY_GUEST_STATE
        });
    };

    const watchOpening = () => {
        clearTimeout(openingTimer);
        const wait = pageLoaded && !readyFrame ? readyTimeout : OPEN_TIMEOUT;
        openingTimer = setTimeout(() => {
            halt(notResponding());
        }, Math.min(wait, openingDeadline - Date.now()));
    };

    const beginOpening = () => {
        progress = null;
        openingDeadline = Date.now() + MAX_OPEN_TIME;
        watchOpening();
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
        monitor?.answered();
        switch (message.type) {
        case 'pong':
            return;
        case 'progress':
            if (!state.direct || state.phase !== 'starting' || !project || Date.now() >= openingDeadline) return;
            if (!advances(message.progress, progress)) return;
            progress = message.progress;
            watchOpening();
            for (const listener of progressListeners) listener(progress);
            return;
        case 'metadata':
            if (needsMetadata && project && state.phase === 'starting' && initialMetadata === null) {
                initialMetadata = message.meta;
            }
            return;
        case 'opened':
            if (state.phase !== 'starting' || (state.direct && !project)) return;
            if (!hasJoined) isMirrored = false;
            if (state.direct) {
                project = null;
                clearTimeout(openingTimer);
                if (needsMetadata && onProjectInfo) onProjectInfo(readProjectInfo(message.info, initialMetadata));
                needsMetadata = false;
                initialMetadata = null;
                monitor = watchEditor(host.document, () => send({type: 'ping'}), stalled => {
                    update({recoveryTime: stalled ? copiedAt : null});
                });
            }
            update({phase: 'open'});
            finishOpening?.();
            return;
        case 'failed': {
            const reason = message.message || 'The project could not be opened.';
            halt(message.readingProject && state.direct && state.phase === 'starting' ?
                new ProjectReadError(reason) : new Error(reason));
            return;
        }
        case 'changed':
            if (state.phase !== 'open') return;
            if (state.direct) {
                editRevision++;
                scheduleCopy();
            }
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
        if (handover && project) {
            const mode = state.direct ? {direct: true} : {};
            const stores = resources ? {assets: resources.assets, assetData: resources.assetData} : {};
            send({type: 'open', project, ...mode, ...handover, ...stores, sources: code});
        }
    };

    const connect = () => {
        if (!readyFrame || !handover || port || state.phase !== 'starting') return;
        const channel = new MessageChannel();
        port = channel.port1;
        const own = channel.port1;
        own.onmessage = event => {
            if (port === own) receive(event.data);
        };
        readyFrame.postMessage({type: READY}, '*', [channel.port2]);
        sendProject();
    };

    const openingBytes = () => {
        if (collected) return zip(collected);
        if (original) return original;
        if (state.direct) throw notResponding();
        return vm.saveProjectSb3('arraybuffer');
    };

    const begin = async (generation: number) => {
        const [opening, read] = await Promise.all([
            openingBytes(),
            readSources({...handover?.sources, ...resources?.sources})
        ]);
        if (state.generation !== generation || state.phase !== 'starting' || !handover) return;
        project = opening;
        code = read;
        if (port) sendProject();
    };

    const openNext = () => {
        project = null;
        hasJoined = false;
        if (state.direct) beginOpening();
        const generation = state.generation + 1;
        update({phase: 'starting', readError: null, reopened: state.direct && !needsMetadata, generation});
        begin(generation).catch(() => {
            if (state.generation === generation) halt();
        });
    };

    const start = (next: Handover, nextSettings: Settings) => {
        if (state.direct) {
            if (state.phase !== 'starting' || handover || !original) return;
            handover = next;
            settings = nextSettings;
            if (bootFailed) {
                halt();
                return;
            }
            const {generation} = state;
            connect();
            begin(generation).catch(() => {
                if (state.generation === generation) halt();
            });
            return;
        }
        if (state.phase !== 'off' || state.busy || state.held) return;
        vm.stopAll();
        handover = next;
        settings = nextSettings;
        known = vm.saveProjectSb3DontZip();
        copiedAt = Date.now();
        openNext();
    };

    const reopen = (added?: Extensions) => {
        if (state.direct && state.phase === 'open' && state.recoveryTime !== null && !isAsking && !state.paused) {
            halt();
        }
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
        if (state.direct) return;
        if (state.phase !== 'starting' || !handover) return;
        if (extensions) handover = {...handover, extensions};
        disconnect();
        openNext();
    };

    const close = () => {
        if (state.phase === 'starting' || state.phase === 'open') halt();
        else disconnect();
    };

    const attach = (frame: HTMLIFrameElement, ready = false, loaded = false) => {
        const {generation} = state;
        const onLoad = () => {
            if (!state.direct || generation !== state.generation || !frame.src) return;
            if (pageLoaded && readyFrame) {
                close();
                return;
            }
            pageLoaded = true;
            readyTimeout = frame.src.startsWith('blob:') ? BOOT_TIMEOUT : AFTER_LOAD_TIMEOUT;
            if (!readyFrame && state.phase === 'starting') watchOpening();
        };
        const onMessage = (event: MessageEvent<{type?: unknown} | null>) => {
            if (!frame.contentWindow || event.source !== frame.contentWindow || state.generation !== generation) return;
            if (state.direct && !readyFrame && event.data?.type === BOOT_FAILED) {
                bootFailed = true;
                if (state.phase === 'starting' && handover) halt();
                return;
            }
            if (event.data?.type !== READY || bootFailed) return;
            if (port || readyFrame) {
                if (state.phase !== 'off') halt();
                return;
            }
            if (state.phase !== 'starting' && !(state.direct && state.phase === 'off')) return;
            readyFrame = frame.contentWindow;
            if (state.direct && state.phase === 'starting') watchOpening();
            connect();
        };
        host.addEventListener('message', onMessage);
        frame.addEventListener('load', onLoad);
        if (ready && state.direct && !port && !readyFrame) {
            readyFrame = frame.contentWindow;
            connect();
        }
        if (loaded) onLoad();
        return () => {
            frame.removeEventListener('load', onLoad);
            host.removeEventListener('message', onMessage);
            if (state.generation === generation) close();
        };
    };

    const rememberCopy = (id: number, files: ProjectFiles, thumbnail: string | null) => {
        if (id < lastCollected) return;
        lastCollected = id;
        collected = files;
        original = null;
        if (resources?.assetData && Object.keys(resources.assetData).every(name => Object.hasOwn(files, name))) {
            resources = {...resources, assetData: undefined};
        }
        known = state.direct ? files : {...known, ...files};
        copiedAt = Date.now();
        picture = thumbnail;
    };

    const collect = async (generation: number, live = false) => {
        clearTimeout(copyTimer);
        copyTimer = undefined;
        const started = Date.now();
        const revision = editRevision;
        const id = ++requests;
        const have = known;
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
            send({type: 'collect', id, have: Object.keys(have), ...(live ? {live} : {})});
        });
        if (state.generation !== generation || state.phase !== 'open') throw notResponding();
        const files = acceptProject(answer, have, md5);
        rememberCopy(id, files, answer.picture);
        if (state.direct && lastCollected === id) {
            copiedRevision = revision;
            nextCopyAt = copiedAt + Math.min(MAX_COPY_GAP, (copiedAt - started) * COPY_INTERVAL_MULTIPLIER);
        }
        return {files, snapshot: answer.snapshot};
    };

    function scheduleCopy () {
        clearTimeout(copyTimer);
        const {generation} = state;
        copyTimer = setTimeout(() => {
            copyTimer = undefined;
            if (state.phase !== 'open' || state.generation !== generation) return;
            if (waiting.size > 0 || pauses > 0) {
                scheduleCopy();
                return;
            }
            void collect(generation).catch(() => undefined);
        }, Math.max(COPY_GAP, nextCopyAt - Date.now()));
    }

    const captureSession = async () => {
        if (!state.direct || state.phase !== 'open') throw notResponding();
        const {files, snapshot} = await collect(state.generation, true);
        if (!snapshot) throw notResponding();
        return {files, snapshot};
    };

    const unavailable = () => state.direct && (state.phase === 'stopped' || state.recoveryTime !== null);

    const refresh = async () => {
        if (state.direct && (state.phase !== 'open' || state.recoveryTime !== null)) throw notResponding();
        if (state.phase !== 'open') return;
        const {generation} = state;
        try {
            await collect(generation);
        } catch (error) {
            if (state.direct || !isMirrored || state.generation !== generation) throw error;
            useOuterCopy();
        }
        for (const listener of refreshListeners) listener();
    };

    const confirmCopy = async (generation: number) => {
        if (!askAboutOldCopy || isAsking) throw notResponding();
        isAsking = true;
        try {
            if (!(await askAboutOldCopy(copiedAt)) || generation !== state.generation) throw stayedInProject();
        } finally {
            // eslint-disable-next-line require-atomic-updates
            isAsking = false;
        }
    };

    const prepareSave = async (): Promise<'current' | 'backup'> => {
        const {generation} = state;
        let onState: (() => void) | undefined;
        try {
            const stalled = new Promise<never>((_resolve, reject) => {
                if (!state.direct || state.phase !== 'open') return;
                onState = () => {
                    if (unavailable()) reject(notResponding());
                };
                listeners.add(onState);
            });
            await Promise.race([refresh(), stalled]);
            return 'current';
        } catch (error) {
            if (!unavailable() || generation !== state.generation || !handover || needsMetadata) throw error;
        } finally {
            if (onState) listeners.delete(onState);
        }
        await confirmCopy(generation);
        if (unavailable()) {
            if (collected) {
                backupSaves++;
                return 'backup';
            }
            if (!original || state.paused) throw notResponding();
            reopen();
            await new Promise<void>((resolve, reject) => {
                const check = () => {
                    if (state.generation === generation + 1 && state.phase === 'starting') return;
                    listeners.delete(check);
                    if (state.generation === generation + 1 && state.phase === 'open') resolve();
                    else reject(notResponding());
                };
                listeners.add(check);
                check();
            });
        }
        await refresh();
        return 'current';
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
        if (isMirrored && !state.direct) return;
        if (!oldCopyAccepted.has(generation)) {
            const wasStalled = state.recoveryTime !== null;
            await confirmCopy(generation);
            if (wasStalled && state.phase === 'open' && state.recoveryTime === null) {
                await refresh();
                return;
            }
            oldCopyAccepted.add(generation);
        }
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

    const restoreOriginal = () => {
        if (!state.direct || !original || !oldCopyAccepted.has(state.generation)) return null;
        const input = original;
        const options = frameOptions(resources);
        return () => {
            approveSize(input);
            return vm.loadProject(input, {
                mwSameProject: true, mwPreserveProjectSource: true, skipGitImport: true, ...options
            });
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
        if (state.direct) throw new Error('This project can only run in its own editor.');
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

    const isolate = () => {
        if (state.direct) return;
        if (loadsStarted || state.phase !== 'off') throw new Error('The project has already started.');
        update({direct: true, generation: state.generation + 1});
    };

    const rememberSizeAnswer = (input: unknown, options: unknown) => {
        if (!(options as {mwSameProject?: boolean} | null)?.mwSameProject) opened = {};
        if (input && typeof input === 'object') passApproval(input, opened);
    };

    const openDirectly = async (input: unknown, load: number, options: unknown) => {
        await confirmProjectSize(input);
        if (state.phase === 'open' && prepareFrame && !(await prepareFrame())) throw notResponding();
        if (load < lastApprovedLoad) throw notResponding();
        const data = projectBytes(input);
        lastApprovedLoad = load;
        rememberSizeAnswer(input, options);
        const first = state.phase === 'off';
        const generation = first ? state.generation : state.generation + 1;
        if (!first) clearProject();
        hasJoined = false;
        original = data;
        needsMetadata = true;
        resources = resourcesOf(options);
        project = null;
        copiedAt = Date.now();
        vm.emitLoadProgress('building');
        await new Promise<void>((resolve, reject) => {
            beginOpening();
            finishOpening = error => {
                clearTimeout(openingTimer);
                finishOpening = null;
                if (error) reject(error);
                else resolve();
            };
            update({
                phase: 'starting',
                readError: null,
                recoveryTime: null,
                reopened: false,
                busy: true,
                guest: EMPTY_GUEST_STATE,
                generation
            });
        });
        if (state.generation !== generation || state.phase !== 'open') throw notResponding();
        vm.runtime.handleProjectLoaded();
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
        loads++;
        loadsStarted++;
        try {
            if (state.direct) {
                await openDirectly(input, loadsStarted, options);
                return;
            }
            rememberSizeAnswer(input, options);
            stop({busy: true});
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
        onProgress: listener => {
            progressListeners.add(listener);
            if (state.phase === 'starting' && progress) listener(progress);
            return () => {
                progressListeners.delete(listener);
            };
        },
        onPressed: listener => {
            pressListeners.add(listener);
            return () => {
                pressListeners.delete(listener);
            };
        },
        isLocked: () => state.direct || state.phase !== 'off',
        isolate,
        start,
        attach,
        reopen,
        restart,
        addExtensions: added => {
            void addExtensions(added);
        },
        close,
        run: (command, value) => {
            if (state.phase === 'off') return state.direct;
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
        prepareSave,
        captureSession,
        projectIdentity: () => opened,
        originalFile: () => original,
        restoreOriginal,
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
        hasCopy: () => Boolean(collected),
        copyTime: () => (collected ? copiedAt : null),
        backupsSaved: () => backupSaves,
        hasLatestCopy: () => Boolean(collected) && copiedRevision === editRevision,
        files: () => {
            if (state.direct && !collected) throw notResponding();
            return collected;
        },
        picture: () => (collected ? picture : null),
        release,
        setMirrored: value => {
            if (state.direct) return;
            isMirrored = value;
            if (value) hasJoined = true;
            else useOuterCopy();
        }
    };
};
