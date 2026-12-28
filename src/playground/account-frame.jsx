import * as identity from '../lib/rotur/identity.js';
import {loadSession, publishProject, request, storeSession} from '../lib/community/api.js';
import {callRotur} from '../lib/rotur/extension-bridge.js';
import {clearActivity, ensureScopes, getRotur, syncActivity} from '../lib/rotur/client.js';
import {signMessage} from '../lib/originchats/signing.js';
import {REVIEW_CHANNEL, createFramePrompts} from '../lib/account/frame-prompts.js';
import {createFrameChat} from '../lib/account/frame-chat.js';
import {createFrameThemes} from '../lib/account/frame-themes.js';
import scratchThemeApi from '../lib/scratch-theme-api.js';
import {createFrameActivity} from '../lib/account/frame-activity.js';
import {ROTUR_SETTINGS_KEY, subscribeRoturSettings} from '../lib/rotur/settings.js';
import {markDirty} from '../lib/rotur/cloud-sync-pending.js';
import {MINOR_ACCOUNT_KEY} from '../lib/minor-account.js';
import {CHANNEL} from '../lib/account/protocol.js';
import {subscribeSharedCredentials} from '../lib/account/shared-credentials.js';
import {ACCOUNT_ORIGIN, isEditorOrigin} from '../lib/account/origins.js';
import {
    createFrameServer, createSerialLock, createStorageStore, mintEditorSession
} from '../lib/account/frame-server.js';
import {createProjectRotur} from '../lib/account/frame-project-rotur.js';
import {createEditorData} from '../lib/account/frame-editor-data.js';
import {analyticsChoice, setAnalyticsEnabled} from '../community/analytics.js';
import {importWithRetry} from '../lib/lazy-with-retry.js';
import {local} from '../modules/storage';

const VIEW_FAILED = 'This request could not load. Close this window and try again.';
const RESTORE_WAIT = 10000;
const REVIEW_WAIT = 5000;
const EDITOR_SESSION_KEY = 'mw:editor-session';
const HISTORY_REPLACEMENT_KEY = 'mw:history-replacement';
const PROMPT_TYPES = ['consent', 'confirm', 'share', 'signout', 'replace-history'];
const API_BASE = process.env.MW_API_BASE || 'https://api.mistwarp.org/v1';
const TOKEN_CHECK_TIMEOUT = 10000;
const root = document.getElementById('app');
const ports = new Map();
const loadPromptView = () => importWithRetry(() => import('../components/account-frame/prompt-view.jsx'));

const broadcast = message => {
    for (const port of ports.keys()) {
        try {
            port.postMessage(message);
        } catch (e) {
            ports.delete(port);
        }
    }
};

const prompts = createFramePrompts({root, broadcast, loadView: loadPromptView});
const {prompt} = prompts;

const lockEditorSession = navigator.locks && typeof navigator.locks.request === 'function' ?
    task => navigator.locks.request(EDITOR_SESSION_KEY, () => task()) :
    createSerialLock();

const editorTokenRejected = async token => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TOKEN_CHECK_TIMEOUT);
    try {
        const response = await fetch(`${API_BASE}/me`, {
            headers: {Authorization: `Bearer ${token}`},
            cache: 'no-store',
            signal: controller.signal
        });
        return response.status === 401;
    } catch (e) {
        return false;
    } finally {
        clearTimeout(timer);
    }
};

const getUsername = () => {
    const user = identity.getState().user;
    return user && user.username ? String(user.username) : '';
};

const PRESENCE_KEYS = [null, ROTUR_SETTINGS_KEY, MINOR_ACCOUNT_KEY];
const PRESENCE_SENT_KEY = 'mw:presence-sent-at';

const presenceSlot = {
    get: () => Number(local.readString(PRESENCE_SENT_KEY)),
    set: value => {
        local.writeString(PRESENCE_SENT_KEY, String(value));
    }
};

const syncChangedSettings = () => {
    const stop = subscribeRoturSettings(() => {
        if (!loadSession()) return;
        markDirty('rotur');
        stop();
        importWithRetry(() => import('../lib/rotur/cloud-sync.js'))
            .then(({notifyLocalChange}) => notifyLocalChange('rotur'))
            .catch(syncChangedSettings);
    });
};

const startFrame = () => {
    syncChangedSettings();
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const activity = createFrameActivity({syncActivity, clearActivity, lastSent: presenceSlot});
    window.addEventListener('storage', event => {
        if (PRESENCE_KEYS.includes(event.key)) activity.refresh();
    });
    subscribeSharedCredentials(key => {
        if (PRESENCE_KEYS.includes(key)) activity.refresh();
    });
    let presenceOwner = '';
    identity.subscribe(state => {
        const owner = state.user ? String(state.user.id || state.user.username || '') : '';
        if (owner !== presenceOwner) activity.forget();
        presenceOwner = owner;
    });
    const server = createFrameServer({
        identity,
        createEditorSession: () => mintEditorSession({
            ensureMistSession: identity.ensureMistSession,
            dropMistSession: () => storeSession(null),
            mint: () => request('/auth/editor-session', {method: 'POST', cache: false, timeoutMs: 20000})
        }),
        publishProject,
        readProject: id => request(`/projects/${encodeURIComponent(id)}`, {cache: false, timeoutMs: 15000})
            .then(({project}) => project),
        confirmHistoryReplacement: (data, lifetime) => prompt('replace-history', data, lifetime),
        approveHistoryReplacement: (id, revision) => request(
            `/projects/${encodeURIComponent(id)}/history/replacement`,
            {method: 'POST', body: {expectedRevision: revision}, cache: false, timeoutMs: 15000}
        ),
        mistSession: identity.getMistSession,
        tokenRejected: editorTokenRejected,
        store: createStorageStore(local, EDITOR_SESSION_KEY),
        replacementStore: createStorageStore(local, HISTORY_REPLACEMENT_KEY),
        lock: lockEditorSession,
        callRotur,
        projectRotur: createProjectRotur({prompt, getUsername}),
        confirmSignOut: username => prompt('signout', {username}),
        editorData: createEditorData(),
        chat: createFrameChat({ensureScopes, getRotur, signMessage}),
        themes: createFrameThemes({
            api: scratchThemeApi,
            signedIn: () => {
                const {user} = identity.getState();
                return Boolean(user && !user.isStudent);
            }
        }),
        activity,
        analytics: {get: analyticsChoice, set: setAnalyticsEnabled}
    });
    const restored = Promise.race([
        Promise.resolve(identity.restore()).catch(() => null),
        new Promise(resolve => setTimeout(resolve, RESTORE_WAIT))
    ]);
    window.addEventListener('message', event => {
        const data = event.data;
        if (event.source !== window.parent || !isEditorOrigin(event.origin) || !data ||
            data.type !== CHANNEL || data.kind !== 'connect' || !event.ports[0]) return;
        const port = event.ports[0];
        restored.then(() => {
            for (const [oldPort, unsubscribe] of ports) {
                unsubscribe();
                oldPort.close();
            }
            ports.clear();
            ports.set(port, server.serve(port));
            if (prompts.isOpen()) port.postMessage({kind: 'show'});
        });
    });
};

const startSignIn = async () => {
    root.textContent = 'Signing in to MistWarp…';
    const user = identity.getState().user || await identity.restore();
    if (user) {
        root.textContent = 'You are signed in. You can close this window.';
        window.close();
        return;
    }
    try {
        await identity.login();
        root.textContent = 'You are signed in. You can close this window.';
        window.close();
    } catch (error) {
        root.textContent = (error && error.message) || 'Sign-in did not finish. Close this window and try again.';
    }
};

const GRANTS = {
    signing: ['signing:keys']
};

const startGrant = async name => {
    const loading = loadPromptView();
    loading.catch(() => null);
    root.textContent = 'Checking your MistWarp account…';
    const user = identity.getState().user || await identity.restore().catch(() => null);
    if (!user) {
        root.textContent = 'Sign in to MistWarp first, then try again from the editor.';
        return;
    }
    if (await ensureScopes(GRANTS[name]).catch(() => false)) {
        window.close();
        return;
    }
    const view = await loading.catch(() => null);
    if (!view) {
        root.textContent = VIEW_FAILED;
        return;
    }
    root.textContent = '';
    view.applyTheme();
    let answered = false;
    view.showPrompt(root, {
        type: 'grant',
        data: {username: user.username},
        mode: 'window',
        onAnswer: answer => {
            if (answered) return;
            answered = true;
            if (answer !== true) {
                window.close();
                return;
            }
            ensureScopes(GRANTS[name], {prompt: true})
                .catch(() => false)
                .then(() => window.close());
        }
    });
};

const startReview = id => {
    const loading = loadPromptView();
    loading.catch(() => null);
    const opener = window.opener;
    const ended = setTimeout(() => {
        root.textContent = 'This request has ended. You can close this window.';
    }, REVIEW_WAIT);
    window.addEventListener('message', event => {
        const message = event.data;
        if (event.source !== opener || event.origin !== location.origin || !message ||
            message.type !== REVIEW_CHANNEL || message.id !== id || message.kind !== 'prompt' ||
            !PROMPT_TYPES.includes(message.prompt) || !message.data || typeof message.data !== 'object') return;
        clearTimeout(ended);
        loading.then(view => {
            view.applyTheme();
            view.showPrompt(root, {
                type: message.prompt,
                data: message.data,
                mode: 'window',
                onAnswer: answer => {
                    opener.postMessage({type: REVIEW_CHANNEL, kind: 'answer', id, answer}, location.origin);
                    window.close();
                }
            });
        })
            .catch(() => {
                root.textContent = VIEW_FAILED;
            });
    });
    opener.postMessage({type: REVIEW_CHANNEL, kind: 'request', id}, location.origin);
};

const params = new URLSearchParams(location.search);
const topLevel = window.top === window;
if (location.origin !== ACCOUNT_ORIGIN) {
    root.textContent = 'This page only works on the MistWarp site.';
} else if (params.has('signin') && topLevel && window.opener) {
    startSignIn();
} else if (Object.prototype.hasOwnProperty.call(GRANTS, params.get('grant') || '') && topLevel && window.opener) {
    startGrant(params.get('grant'));
} else if (/^[0-9a-f]{32}$/.test(params.get('review') || '') && topLevel && window.opener) {
    startReview(params.get('review'));
} else if (topLevel) {
    root.textContent = 'This page connects the MistWarp editor to your account.';
} else {
    startFrame();
}
