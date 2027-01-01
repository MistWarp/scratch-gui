import {ACCOUNT_ORIGIN, EDITOR_ORIGIN, isEditorOrigin} from '../lib/account/origins.js';
import {subscribeSharedCredentials} from '../lib/account/shared-credentials.js';
import {accountKey, ensureScopes, getAccessToken, loadRotur, onSessionChange} from '../lib/rotur/client.js';
import {readSession} from '../lib/rotur/oauth.js';
import {ROTUR_APP_ID} from '../modules/rotur-profile';
import {isChatInvite} from '../lib/originchats/invites.js';
import {CHAT_URL} from '../lib/originchats/links.js';

const root = document.getElementById('app');
const send = (action, data = {}) => {
    window.parent.postMessage({...data, type: `originchats:chat:${action}`, version: 1}, EDITOR_ORIGIN);
};

const validName = value => typeof value === 'string' && value.trim() && value.length <= 128;
const validInit = data => validName(data.id) && validName(data.username) &&
    typeof data.retry === 'string' && data.retry.length < 512 &&
    typeof data.accent === 'string' && /^#[0-9a-f]{6}$/i.test(data.accent) &&
    typeof data.dark === 'boolean' && typeof data.visible === 'boolean' &&
    ['server', 'dms'].includes(data.space) &&
    isChatInvite(data.invite);

const listen = () => {
    let request;
    let controller;
    let attach;
    let token = '';
    let ended = false;
    const owner = accountKey();
    const session = readSession();
    const current = () => !ended && owner && owner === accountKey() &&
        Boolean(session) === Boolean(readSession());

    const check = () => {
        if (ended || current()) return;
        ended = true;
        attach = null;
        send('composer', {token: ''});
        root.replaceChildren();
        if (!session && request && readSession()?.subject === request.id) {
            window.location.reload();
        } else {
            window.location.replace('about:blank');
        }
    };
    onSessionChange(check);
    subscribeSharedCredentials(check);
    window.addEventListener('storage', check);
    window.addEventListener('pageshow', check);
    window.addEventListener('focus', check);
    window.addEventListener('pagehide', event => {
        if (event.persisted) {
            root.hidden = true;
            window.addEventListener('pageshow', () => window.location.reload(), {once: true});
        }
    });

    const onComposer = stage => {
        if (!current()) return;
        attach = stage;
        token = stage ? crypto.randomUUID() : '';
        send('composer', {token});
    };
    const access = async () => {
        if (!current()) return null;
        const value = await getAccessToken();
        return current() ? value : null;
    };
    const mount = async () => {
        if (!current() || (session && session.subject !== request.id)) throw new Error();
        let granted = [];
        if (!session) {
            const key = await access();
            if (!key) throw new Error();
            const api = await loadRotur();
            if (!current()) return;
            api.setToken(key);
            const abilities = await api.me.abilities();
            granted = abilities?.token_type === 'main' ? ['full'] : abilities?.permissions || [];
        }
        if (!current()) return;
        const style = document.createElement('link');
        style.rel = 'stylesheet';
        style.href = '/chat-library/style.css';
        document.head.appendChild(style);
        const path = new URL('/chat-library/chat.js', window.location.origin).href;
        const {mountChat} = await import(path);
        if (!current()) return;
        controller = mountChat(root, {
            id: request.id,
            username: request.username,
            dark: request.dark,
            visible: request.visible,
            accent: request.accent,
            space: request.space,
            invite: request.invite,
            server: new URL(CHAT_URL).host,
            app: ROTUR_APP_ID,
            client: 'MistWarp',
            metadata: 'mistwarp-script',
            previewProxy: '/chat-meta?url=',
            getAccessToken: access,
            hasScope: scope => current() && scope !== 'files:app' &&
                (session ? Boolean(readSession()?.scopes?.includes(scope)) :
                    granted.includes('full') || granted.includes(scope)),
            requestScopes: async scopes => {
                if (!current() || !scopes.length ||
                    !scopes.every(scope => ['encryption:keys', 'signing:keys'].includes(scope)) ||
                    !await ensureScopes(scopes, {prompt: true}) || !current()) {
                    throw new Error('Permission unavailable');
                }
            },
            onStatus: status => {
                if (current()) send('status', status);
            },
            onProfile: username => {
                if (!current() || !validName(username) || username === '.' || username === '..') return;
                window.open(`/users/${encodeURIComponent(username)}`, '_blank', 'noopener,noreferrer');
            },
            onExport: (file, receipt) => {
                if (current()) send('export', {file, token: receipt});
            },
            onComposer
        });
    };

    window.addEventListener('message', event => {
        if (event.source !== window.parent || !isEditorOrigin(event.origin) || ended) return;
        const data = event.data;
        if (data?.version !== 1) return;
        if (data.type === 'originchats:chat:files') {
            if (!current() || !attach || !token || data.token !== token || !Array.isArray(data.files)) return;
            onComposer(attach);
            attach(data.files);
            return;
        }
        if (data.type !== 'originchats:chat:init' || !validInit(data)) return;
        if (request && (data.id !== request.id || data.username !== request.username ||
            data.invite !== request.invite)) return;
        const first = !request;
        for (const name of ['background', 'surface', 'text']) {
            const value = data[name];
            if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) {
                document.documentElement.style.setProperty(`--mw-${name}`, value);
            }
        }
        request = data;
        send('ready');
        if (first) {
            mount().catch(() => {
                const retry = document.createElement('button');
                retry.textContent = request.retry;
                retry.onclick = () => window.location.reload();
                root.replaceChildren(retry);
            });
        } else if (controller) {
            controller.update({accent: data.accent, visible: data.visible, dark: data.dark});
        }
    });
};

if (window.location.origin === ACCOUNT_ORIGIN && window.parent !== window &&
    window.parent === window.top && isEditorOrigin(EDITOR_ORIGIN)) {
    listen();
}
