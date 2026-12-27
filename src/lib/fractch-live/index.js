import {projectSession} from '../../modules/project-session';
import {confirmProjectSize} from '../../modules/project-file';
import {isStudentSession} from '../rotur/student-flag.js';
import {isLocked, lockedEditor, lockedGuest, opensInFrame, runInProject} from '../locked-editor.js';
import {getFractchClient} from '../code-mode/fractch-client.js';
import {getTextController} from '../code-mode/text-controller.js';
import {ask, confirmBackupFailure, confirmImpact} from '../code-mode/code-dialogs.js';
import {revealInCode} from '../../reducers/editor-tab.js';
import {setLiveProblems} from '../../reducers/extension-dev.js';
import {createLiveSync, messages, parseProjectBuffer} from './live-sync.js';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

const loopbackUrl = (value, protocols) => {
    try {
        const url = new URL(value, window.location.href);
        return protocols.includes(url.protocol) && LOOPBACK.has(url.hostname) ? url.toString() : null;
    } catch (e) {
        return null;
    }
};

const socketUrlFor = (projectUrl, liveParam) => {
    if (liveParam !== '1' && liveParam !== 'true') return loopbackUrl(liveParam, ['ws:', 'wss:']);
    const url = loopbackUrl(projectUrl, ['http:', 'https:']);
    if (!url) return null;
    const derived = new URL(url);
    derived.protocol = derived.protocol === 'https:' ? 'wss:' : 'ws:';
    derived.pathname = '/live';
    derived.search = '';
    derived.hash = '';
    return derived.toString();
};

class NotLoopbackError extends Error {
    constructor (url) {
        super(url);
        this.url = url;
    }
}

const fetchChecked = async (value, read) => {
    const url = loopbackUrl(value, ['http:', 'https:']);
    if (!url) throw new NotLoopbackError(value);
    const response = await fetch(url, {cache: 'no-store'});
    if (!response.ok) throw new Error(`fetch ${response.status} ${response.statusText}`);
    return read(response);
};

const fetchSb3 = async url => {
    const bytes = await fetchChecked(url, response => response.arrayBuffer());
    await confirmProjectSize(bytes);
    return bytes;
};

const waitForProject = vm => new Promise(resolve => {
    const ready = () => (opensInFrame(vm) ?
        lockedEditor(vm).getState().phase === 'open' : vm.runtime.targets.length > 0);
    if (ready()) {
        resolve();
        return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
        if (ready() || Date.now() - started > 10000) {
            clearInterval(timer);
            resolve();
        }
    }, 100);
});

const createSync = (vm, {dispatch, intl}) => createLiveSync({
    vm,
    client: getFractchClient(),
    controller: getTextController(vm),
    intl,
    dispatchProblems: problems => dispatch(setLiveProblems(problems)),
    ask: config => ask(dispatch, config),
    reveal: targetId => dispatch(revealInCode({kind: 'target', targetId})),
    confirmImpact: impact => confirmImpact(dispatch, intl, impact),
    confirmBackupFailure: error => confirmBackupFailure(dispatch, intl, error)
});

const reloadFrom = (vm, sb3) => vm.loadProject(sb3, {skipGitImport: true, mwSameProject: true});

const reportTo = dispatch => error => dispatch(setLiveProblems({project: [(error && error.message) || String(error)]}));

const followOuterReload = (vm, options) => {
    let live = null;
    let running = Promise.resolve();
    const receive = async ({base, project, sb3}) => {
        if (base) {
            live = createSync(vm, options);
            await live.prime(base);
        } else if (live) {
            await live.sync(project, {loadProject: () => reloadFrom(vm, sb3)});
        }
    };
    return lockedGuest().onRun((command, value) => {
        if (command === 'fractchLive') running = running.then(() => receive(value)).catch(reportTo(options.dispatch));
    });
};

const startFractchLiveReload = (vm, {dispatch, intl}) => {
    if (lockedGuest()) return followOuterReload(vm, {dispatch, intl});
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined' || isStudentSession()) return null;
    let query;
    try {
        query = new URLSearchParams(window.location.search);
    } catch (e) {
        return null;
    }
    const projectUrl = query.get('project_url');
    const liveParam = query.get('fractch_live');
    if (!projectUrl || !liveParam) return null;
    const socketUrl = socketUrlFor(projectUrl, liveParam);
    if (!socketUrl) {
        dispatch(setLiveProblems({project: [intl.formatMessage(messages.notLoopback, {url: liveParam})]}));
        return null;
    }

    const live = createSync(vm, {dispatch, intl});

    const synced = {project: null, outside: null, waiting: null};
    let isSameProject = true;
    let stopWatchingLoads = () => {};
    const markSynced = (project, isOutside) => {
        synced.project = project;
        if (!isOutside) return;
        synced.outside = project;
        synced.waiting = null;
    };
    const editor = lockedEditor(vm);
    let lastPhase = editor.getState().phase;
    let disposed = false;
    let running = Promise.resolve();
    const report = error => dispatch(setLiveProblems({project: [error instanceof NotLoopbackError ?
        intl.formatMessage(messages.notLoopback, {url: error.url}) :
        (error && error.message) || String(error)]}));

    const enqueue = task => {
        running = running.then(() => (disposed ? null : task())).catch(report);
    };

    const canSendInside = () => isSameProject && editor.getState().phase === 'open';
    const sendWaiting = () => {
        if (!synced.waiting || !canSendInside()) return;
        const {project, sb3} = synced.waiting;
        synced.waiting = null;
        runInProject(vm, 'fractchLive', {project, sb3});
        markSynced(project, false);
    };
    const startInside = () => {
        if (!synced.project || !canSendInside()) return;
        runInProject(vm, 'fractchLive', {base: synced.project});
        sendWaiting();
    };
    const stopWatching = editor.subscribe(() => {
        const {phase} = editor.getState();
        if (phase === lastPhase) return;
        lastPhase = phase;
        startInside();
    });

    enqueue(async () => {
        await waitForProject(vm);
        stopWatchingLoads = vm.addLoadProjectInterceptor((input, loadOptions, next) => {
            if (!loadOptions?.mwSameProject) isSameProject = false;
            return next();
        });
        const link = loopbackUrl(projectUrl, ['http:', 'https:']);
        const initial = link && projectSession(vm).openedFrom === `link:${projectUrl}` && editor.originalFile();
        const project = await parseProjectBuffer(initial || await fetchSb3(projectUrl));
        if (!opensInFrame(vm)) await live.prime(project);
        markSynced(project, true);
        startInside();
    });

    const socket = new WebSocket(socketUrl);
    socket.addEventListener('message', event => {
        let data = {};
        try {
            data = JSON.parse(event.data || '{}');
        } catch (e) {
            return;
        }
        if (data.type !== 'packed') return;
        enqueue(async () => {
            let download;
            const fetchLatest = () => {
                if (!download) download = fetchSb3(data.projectUrl || projectUrl);
                return download;
            };
            const project = data.manifestUrl ?
                await fetchChecked(data.manifestUrl, response => response.json()) :
                await parseProjectBuffer(await fetchLatest());
            if (isLocked(vm)) {
                if (!isSameProject) return;
                synced.waiting = {project, sb3: await fetchLatest()};
                sendWaiting();
                return;
            }
            if (synced.outside !== synced.project) await live.prime(synced.project);
            await live.sync(project, {loadProject: async () => reloadFrom(vm, await fetchLatest())});
            markSynced(project, true);
        });
    });

    return () => {
        disposed = true;
        stopWatching();
        stopWatchingLoads();
        socket.close();
    };
};

export default startFractchLiveReload;
export {socketUrlFor};
