import {importWithRetry} from '../import-with-retry.js';
import {avatarUrl} from '../../modules/rotur-profile';
import {loadSession} from '../community/api.js';
import {fetchCommunityNotifications, markCommunityNotificationsRead} from '../community/notifications.js';
import {
    getRoturSettings,
    formatActivityTitle,
    formatActivityStatus
} from './settings.js';
import {ROTUR_TOKEN_KEY} from './token-key.js';
import {sharedCredentials} from '../account/shared-credentials.js';
import {isSplitEditor} from '../account/origins.js';
import * as accountBridge from '../account/bridge.js';
import * as oauth from './oauth.js';
import {hasRotur, roturOfflineError} from './availability.js';
import {session as sessionStore} from '../../modules/storage';

// What MistWarp asks for when someone signs in with Rotur. Nothing here can
// spend credits, change account settings or read secrets: payments go through
// Rotur's own approval page, and the rest is asked for when someone turns it on.
const SIGN_IN_SCOPES = [
    'offline_access', // Stay signed in past the hour an access token lasts.
    'validators:generate',
    'account:view', // Your Rotur ID, and the badge editor on your profile.
    'account:profile', // Reorder or hide badges.
    'status:update', // Show what you're editing in your Rotur status.
    'signing:keys', // Register this device's public key to sign chat messages.
    'credits:view',
    'credits:daily',
    'cosmetics:view',
    'notifications:view', // Notifications, live and on the notifications page.
    'posts:view', // Posts from people you follow, on Home.
    'posts:create', // The composer on your profile's Posts tab.
    'posts:reply',
    'profile:comments',
    'posts:repost',
    'posts:like',
    'posts:vote',
    'posts:bookmark',
    'posts:delete',
    'posts:manage', // Edit and pin your own posts.
    'reports:create',
    'blocked:view', // Block and unblock people from a post.
    'blocked:manage',
    'following:view', // Who you follow, for Home and your own Following page.
    'following:follow', // Follow buttons on profiles and Home.
    'following:unfollow'
];
const PRESENCE_PERMISSION = 'status:update';
// Rotur also lets a login that can edit the profile set the status.
const PROFILE_PERMISSION = 'account:profile';
const hasScope = (granted, scope) => granted.includes(scope) ||
    (scope === PRESENCE_PERMISSION && granted.includes(PROFILE_PERMISSION));
const ACTIVITY_ID = 'MistWarp';
const APP_URL = 'https://mistwarp.org';
const APP_IMAGE = 'https://raw.githubusercontent.com/MistWarp/desktop/master/art/icon.png';

let client = null;
let clientLoading = null;
const pendingSubscriptions = new Set();
let activeToken = null;
const notificationListeners = new Set();
const notificationRemovalListeners = new Set();
const visibleNotificationIds = new Set();
const notificationFetches = new Map();
const followingFeedFetches = new Map();
let notificationSocketListener = null;
let notificationRemovalSocketListener = null;

const getCurrentToken = () => (client ? client.token : activeToken);
const isLoggedIn = () => (
    isSplitEditor() ?
        Boolean(accountBridge.getIdentity().user) :
        Boolean(client ? client.loggedIn : activeToken)
);

// A token from the old Rotur sign-in, kept until its owner reconnects with
// Sign in with Rotur so nobody is signed out without warning.
const loadLegacyToken = () => {
    try {
        return sharedCredentials.getItem(ROTUR_TOKEN_KEY);
    } catch (_) {
        return null;
    }
};

// The desktop app's editor runs on tw-editor://, not a web origin, and Sign in
// with Rotur only returns to registered web origins. Until the desktop app has
// its own sign-in, it keeps Rotur's older one, asking for the same permissions.
const webOrigin = typeof location !== 'undefined' && /^https?:$/.test(location.protocol);

/**
 * A stable key for whoever is signed in, readable before the session is
 * restored: their Rotur ID, or the old sign-in's token.
 * @returns {string} The key, or '' when signed out.
 */
const accountKey = () => {
    if (isSplitEditor()) {
        const user = accountBridge.getIdentity().user;
        return (user && (user.id || user.username)) || '';
    }
    const session = oauth.readSession();
    return (session && session.subject) || loadLegacyToken() || '';
};

const storedToken = () => oauth.readSession()?.accessToken || loadLegacyToken();

const loadClient = () => {
    if (client) return Promise.resolve(client);
    if (!clientLoading) {
        clientLoading = importWithRetry(() => import('rotur-sdk')).then(({Rotur}) => {
            const instance = new Rotur();
            if (activeToken && activeToken !== storedToken()) {
                activeToken = null;
            }
            if (activeToken) {
                instance.setToken(activeToken);
                if (instance.socket) instance.socket.token = activeToken;
            }
            client = instance;
            for (const attach of pendingSubscriptions) attach();
            pendingSubscriptions.clear();
            return instance;
        })
            .finally(() => {
                clientLoading = null;
            });
    }
    const owner = accountKey();
    return clientLoading.then(instance => {
        if (owner !== accountKey() && instance.loggedIn) throw new Error('The signed-in account changed');
        return instance;
    });
};

const legacyLogin = async scopes => {
    const rotur = await loadClient();
    await rotur.login({
        system: 'mistwarp',
        mode: 'popup',
        timeout: 120000,
        requires: scopes.filter(scope => scope.includes(':'))
    });
    activeToken = rotur.token;
    try {
        sharedCredentials.setItem(ROTUR_TOKEN_KEY, rotur.token);
    } catch (_) {
        // ignore private-mode failures
    }
    return rotur.token;
};

const dropLegacyToken = () => {
    try {
        sharedCredentials.removeItem(ROTUR_TOKEN_KEY);
    } catch (_) {
        // ignore private-mode failures
    }
};

const useToken = token => {
    activeToken = token;
    if (!client) return;
    client.setToken(token);
    // The socket reconnects with the token it was opened with, and a refresh
    // revokes that one.
    if (client.socket) client.socket.token = token;
};

// Keep the client on the newest token when any tab refreshes it.
oauth.onSessionChange(session => {
    if (session) useToken(session.accessToken);
    else if (!client) activeToken = null;
});

/**
 * Whether the person is still on the old sign-in, so should be offered to
 * reconnect with Sign in with Rotur.
 * @returns {boolean} True to offer reconnecting.
 */
const needsReconnect = () => !isSplitEditor() && webOrigin && !oauth.readSession() && Boolean(loadLegacyToken());

/**
 * Stable avatar URL derived only from username.
 * @param {string} username - Account username
 * @returns {string} Avatar URL
 */
const getAvatarUrl = username => avatarUrl(String(username));

/**
 * Normalize me.get() / profile payloads into a stable shape.
 * @param {object} data - Raw profile payload
 * @returns {object|null} Normalized user or null
 */
const normalizeUser = data => {
    if (!data || typeof data !== 'object' || data.error) {
        return null;
    }
    const username = data.username || data.name || data.user;
    if (!username || typeof username !== 'string') {
        return null;
    }
    const id = data['sys.id'] || data.id || data.sys_id || null;
    return {
        username,
        id: id === null ? null : String(id),
        avatarUrl: getAvatarUrl(username),
        bio: typeof data.bio === 'string' ? data.bio : null
    };
};

const fetchCurrentUser = async () => {
    if (!isLoggedIn()) {
        return null;
    }
    let rotur;
    try {
        rotur = await loadClient();
    } catch (_) {
        const error = new Error('Could not reach Rotur');
        error.transient = true;
        throw error;
    }
    if (!rotur.loggedIn) {
        return null;
    }
    let sawNetworkError = false;
    try {
        const user = normalizeUser(await rotur.me.get());
        if (user) return user;
    } catch (_) {
        sawNetworkError = true;
    }
    try {
        const auth = await rotur.me.checkAuth();
        if (auth && auth.username) {
            return normalizeUser({username: auth.username});
        }
        return null;
    } catch (_) {
        sawNetworkError = true;
    }
    if (sawNetworkError) {
        const error = new Error('Could not reach Rotur');
        error.transient = true;
        throw error;
    }
    return null;
};

/** Whether the current token may publish status/activity over the status socket. */
const presenceSupported = async () => {
    if (!isLoggedIn()) {
        return false;
    }
    try {
        const rotur = await loadClient();
        if (!rotur.loggedIn) {
            return false;
        }
        const abilities = await rotur.me.abilities();
        if (!abilities || abilities.error || abilities.token_type === 'main') {
            return true;
        }
        const granted = Array.isArray(abilities.permissions) ? abilities.permissions : [];
        return granted.includes('full') || hasScope(granted, PRESENCE_PERMISSION);
    } catch (_) {
        return true;
    }
};

const RESTORE_CACHE_KEY = 'mw:rotur-restore';
const RESTORE_CACHE_TTL = 5 * 60 * 1000;

// Who is signed in, for five minutes, so each page load doesn't ask Rotur
// again. It holds no token, and only counts for the account it was saved for.
const readRestoreCache = () => {
    try {
        const {user, at, account} = JSON.parse(sessionStore.readString(RESTORE_CACHE_KEY) || '{}');
        return user && at && account === accountKey() && Date.now() - at <= RESTORE_CACHE_TTL ? user : null;
    } catch (_) {
        return null;
    }
};

const writeRestoreCache = user => {
    if (user) {
        sessionStore.writeJSON(RESTORE_CACHE_KEY, {user, at: Date.now(), account: accountKey()});
    } else {
        sessionStore.remove(RESTORE_CACHE_KEY);
    }
};

/**
 * The token to call Rotur with: the Sign in with Rotur session, refreshed if
 * needed, or a token from the old sign-in.
 * @returns {Promise<string|null>} The token, or null when signed out.
 */
const getAccessToken = async () => {
    if (!hasRotur() || isSplitEditor()) return null;
    return (await oauth.getAccessToken()) || loadLegacyToken();
};

/** Restore a previous session. */
const restoreSession = async () => {
    if (!hasRotur()) return null;
    await oauth.completeRedirect();
    const token = await getAccessToken();
    if (!token) {
        return null;
    }
    useToken(token);
    const cached = readRestoreCache();
    if (cached) {
        return cached;
    }
    const user = await fetchCurrentUser();
    if (token !== storedToken()) {
        if (!storedToken()) return null;
        const error = new Error('The signed-in account changed');
        error.transient = true;
        throw error;
    }
    if (!user) {
        activeToken = null;
        if (client) client.logout();
        oauth.signOut();
        dropLegacyToken();
        return null;
    }
    writeRestoreCache(user);
    return user;
};

/**
 * Sign in with Rotur, asking for SIGN_IN_SCOPES and anything extra. Call it
 * straight from a click, so the popup isn't blocked.
 * @param {string[]} [extraScopes] More permissions to ask for.
 * @param {boolean} [redirectFallback] Go to Rotur in this tab if the popup is
 *     blocked. Only the sign-in buttons do.
 * @returns {Promise<object>} The signed-in user.
 */
const login = async (extraScopes = [], redirectFallback = true) => {
    if (!hasRotur()) throw roturOfflineError();
    const scopes = [...new Set([...SIGN_IN_SCOPES, ...extraScopes])];
    if (webOrigin) {
        const session = await oauth.signIn(scopes, {redirectFallback});
        dropLegacyToken();
        useToken(session.accessToken);
    } else {
        useToken(await legacyLogin(scopes));
    }
    writeRestoreCache(null);
    const user = await fetchCurrentUser();
    if (!user) {
        throw new Error('Signed in, but could not load your Rotur profile');
    }
    writeRestoreCache(user);
    return user;
};

const clearActivity = () => {
    if (isSplitEditor()) {
        accountBridge.call('activity', {action: 'clear'}).catch(() => null);
        return;
    }
    if (!client || !client.loggedIn || !client.socket) {
        return;
    }
    try {
        if (typeof client.socket.removeActivity === 'function') {
            client.socket.removeActivity(ACTIVITY_ID);
        } else if (typeof client.socket.clearActivity === 'function') {
            client.socket.clearActivity(ACTIVITY_ID);
        }
    } catch (_) {
        // ignore
    }
};

const logout = () => {
    clearActivity();
    activeToken = null;
    if (notificationSocketListener) {
        if (client && client.socket && typeof client.socket.off === 'function') {
            client.socket.off('notification', notificationSocketListener);
            client.socket.off('notification_removed', notificationRemovalSocketListener);
        }
        notificationSocketListener = null;
        notificationRemovalSocketListener = null;
    }
    pendingSubscriptions.clear();
    notificationListeners.clear();
    notificationRemovalListeners.clear();
    visibleNotificationIds.clear();
    notificationFetches.clear();
    followingFeedFetches.clear();
    if (client) client.logout();
    oauth.signOut();
    dropLegacyToken();
    writeRestoreCache(null);
};

const ensureSocket = async () => {
    if (!isLoggedIn()) {
        return false;
    }
    try {
        const rotur = await loadClient();
        if (!rotur.loggedIn || !rotur.socket) {
            return false;
        }
        if (rotur.socket.connected) {
            return true;
        }
        await rotur.connectSocket();
        return Boolean(rotur.socket && rotur.socket.connected);
    } catch (error) {
        // eslint-disable-next-line no-console
        console.warn('[Rotur] socket connect failed', error);
        return false;
    }
};

// Notifications are delivered canonically: type/id/timestamp/read/actor at the
// top level, platform-specific fields inside platform_data. Lift the payload so
// mistwarp types (love, comment, ...) and platform extras are visible to UI.
const normalizeNotification = notification => {
    if (!notification || typeof notification !== 'object') {
        return notification;
    }
    const pd = notification.platform_data;
    if (!pd || typeof pd !== 'object') {
        return notification;
    }
    const out = {...notification};
    const isMistWarpRelay = String(out.platform || '').toLowerCase() === 'mistwarp' &&
        String(out.type || '').toLowerCase() === 'notification' &&
        String(out.actor || '').toLowerCase() === 'mistwarp';
    for (const [k, v] of Object.entries(pd)) {
        if (k === 'type' || k === 'id' || k === 'timestamp' || k === 'created' || k === 'read') {
            continue;
        }
        out[k] = v;
    }
    if (out.platform === 'mistwarp' && typeof pd.type === 'string' && pd.type) {
        out.type = pd.type;
    }
    const payloadActor = pd.actor || pd.from;
    if (out.platform === 'mistwarp' && typeof payloadActor === 'string' && payloadActor) {
        out.actor = payloadActor;
    }
    if (isMistWarpRelay && String(pd.type || '').toLowerCase() === 'follow') {
        out.mwDiscard = true;
    }
    return out;
};

const CLAW_TYPES = new Set(['like', 'reply', 'repost', 'mention', 'pounce']);
const CLAW_NOTICE_TYPES = new Set(['post_milestone', 'claw_weekly_recap', 'claw_teen_lock']);

const isClawNotification = notification => {
    const platform = String(notification.platform || '').toLowerCase();
    if (platform && platform !== 'rotur' && platform !== 'claw') return false;
    if (CLAW_NOTICE_TYPES.has(String(notification.type || '').toLowerCase())) return true;
    const postId = notification.post_id || notification.original_post_id;
    return CLAW_TYPES.has(String(notification.type || '').toLowerCase()) &&
        typeof postId === 'string' && postId !== '';
};

const isVisibleNotification = notification => {
    const normalized = normalizeNotification(notification);
    if (!normalized || typeof normalized !== 'object') {
        return false;
    }
    if (normalized.mwDiscard) {
        return false;
    }
    if (String(normalized.type || '').toLowerCase() === 'follow') {
        return true;
    }
    if (isClawNotification(normalized)) {
        return true;
    }
    const platformData = normalized.platform_data && typeof normalized.platform_data === 'object' ?
        normalized.platform_data : {};
    return [
        normalized.platform,
        normalized.source,
        platformData.platform,
        platformData.source
    ].some(value => typeof value === 'string' && value.toLowerCase() === 'mistwarp');
};

const notifyNotificationListeners = notification => {
    if (!notification || notification.read === true) {
        return;
    }
    const normalized = normalizeNotification(notification);
    if (!isVisibleNotification(normalized)) {
        return;
    }
    if (typeof normalized.id === 'string') {
        visibleNotificationIds.add(normalized.id);
    }
    notificationListeners.forEach(listener => {
        try {
            listener(normalized);
        } catch (_) {
            // ignore
        }
    });
};

const notifyRemovalListeners = payload => {
    if (!payload || typeof payload.id !== 'string' || !visibleNotificationIds.has(payload.id)) {
        return;
    }
    visibleNotificationIds.delete(payload.id);
    notificationRemovalListeners.forEach(listener => {
        try {
            listener(payload);
        } catch (_) {
            // ignore
        }
    });
};

const detachNotificationSocketListener = () => {
    if (!notificationSocketListener) {
        return;
    }
    if (client && client.socket && typeof client.socket.off === 'function') {
        client.socket.off('notification', notificationSocketListener);
        client.socket.off('notification_removed', notificationRemovalSocketListener);
    }
    notificationSocketListener = null;
    notificationRemovalSocketListener = null;
};

const ensureNotificationSocketListener = () => {
    const rotur = client;
    if (
        !rotur ||
        !rotur.loggedIn ||
        !rotur.socket ||
        (!notificationListeners.size && !notificationRemovalListeners.size) ||
        notificationSocketListener
    ) {
        return;
    }
    if (typeof rotur.socket.on !== 'function') {
        return;
    }
    notificationSocketListener = payload => notifyNotificationListeners(payload);
    notificationRemovalSocketListener = payload => notifyRemovalListeners(payload);
    rotur.socket.on('notification', notificationSocketListener);
    rotur.socket.on('notification_removed', notificationRemovalSocketListener);
};

const whenSocketReady = attach => {
    const connect = () => {
        ensureSocket()
            .then(attach)
            .catch(() => {});
    };
    if (client) connect();
    else if (isLoggedIn()) {
        pendingSubscriptions.add(connect);
        loadClient().catch(() => {});
    }
    return () => pendingSubscriptions.delete(connect);
};

const subscribeNotifications = listener => {
    if (typeof listener !== 'function' || isSplitEditor()) {
        return () => {};
    }
    notificationListeners.add(listener);
    const cancel = whenSocketReady(ensureNotificationSocketListener);
    return () => {
        cancel();
        notificationListeners.delete(listener);
        if (!notificationListeners.size && !notificationRemovalListeners.size) {
            detachNotificationSocketListener();
        }
    };
};

const subscribeNotificationRemovals = listener => {
    if (typeof listener !== 'function' || isSplitEditor()) {
        return () => {};
    }
    notificationRemovalListeners.add(listener);
    const cancel = whenSocketReady(ensureNotificationSocketListener);
    return () => {
        cancel();
        notificationRemovalListeners.delete(listener);
        if (!notificationListeners.size && !notificationRemovalListeners.size) {
            detachNotificationSocketListener();
        }
    };
};

const subscribeTier = listener => {
    if (isSplitEditor()) return () => {};
    let off = null;
    let cancelled = false;
    const read = value => (value && typeof value === 'object' ? String(value.tier || 'Free') : 'Free');
    const cancel = whenSocketReady(connected => {
        if (!connected || cancelled || !client || !client.socket) return;
        const socket = client.socket;
        listener(read(socket.getKey('sys.subscription')));
        off = socket.onKeyChange((key, value) => {
            if (key === 'sys.subscription') listener(read(value));
        });
    });
    return () => {
        cancelled = true;
        cancel();
        if (off) off();
    };
};

/**
 * Publish MistWarp editing presence.
 * Title/status are fixed strings; edit duration uses start_time only.
 * @param {object|string} projectTitleOrCtx - Project title or activity context.
 * @param {object} [extra] - Extra activity fields.
 */
const syncActivity = async (projectTitleOrCtx, extra = {}) => {
    if (isSplitEditor()) {
        const context = typeof projectTitleOrCtx === 'object' && projectTitleOrCtx !== null ?
            projectTitleOrCtx :
            {projectTitle: projectTitleOrCtx, ...extra};
        await accountBridge.call('activity', {
            action: 'set',
            context: {
                projectTitle: context.projectTitle,
                doing: context.doing,
                collaborating: context.collaborating,
                url: context.url,
                editingSince: context.editingSince
            }
        }).catch(() => null);
        return;
    }
    if (!isLoggedIn()) {
        return;
    }

    const settings = getRoturSettings();
    if (!settings.presenceEnabled) {
        clearActivity();
        return;
    }

    if (!(await ensureSocket())) {
        return;
    }
    const rotur = client;
    if (!rotur || !rotur.socket) {
        return;
    }

    const ctx = typeof projectTitleOrCtx === 'object' && projectTitleOrCtx !== null ?
        {...projectTitleOrCtx} :
        {projectTitle: projectTitleOrCtx, ...extra};

    if (typeof ctx.editingSince !== 'number') {
        ctx.editingSince = Date.now();
    }

    const title = formatActivityTitle(ctx);
    const status = formatActivityStatus(ctx);

    const activity = {
        id: ACTIVITY_ID,
        title,
        status,
        image: APP_IMAGE,
        url: ctx.url || APP_URL,
        application: {
            name: ACTIVITY_ID,
            url: ctx.url || APP_URL
        }
    };
    if (settings.includeEditDuration) {
        activity.start_time = ctx.editingSince;
    }

    try {
        if (typeof rotur.socket.addActivity === 'function') {
            rotur.socket.addActivity(activity);
            return;
        }
        if (typeof rotur.socket.setPlaying === 'function') {
            rotur.socket.setPlaying(ACTIVITY_ID, {
                title,
                status,
                image: APP_IMAGE,
                url: APP_URL
            });
        }
    } catch (error) {
        // eslint-disable-next-line no-console
        console.warn('[Rotur] Failed to sync activity', error);
    }
};

const loadRotur = () => loadClient();

// Read the shared inbox and MistWarp's local fallback using the current account.
const fetchNotifications = afterDays => {
    if (!isLoggedIn()) {
        return Promise.resolve([]);
    }
    const key = `${getCurrentToken() || ''}:${loadSession() || ''}:${afterDays}`;
    if (notificationFetches.has(key)) {
        return notificationFetches.get(key);
    }
    const request = Promise.resolve().then(async () => {
        let local = [];
        let localLoaded = false;
        if (loadSession()) {
            try {
                const data = await fetchCommunityNotifications();
                local = data.notifications || [];
                localLoaded = true;
            } catch (_) {
                // Rotur may still have the notification if MistWarp is unavailable.
            }
        }
        let remote = [];
        try {
            let list;
            if (isSplitEditor()) {
                list = await accountBridge.call('rotur', {method: 'notifications.list', args: [afterDays]});
            } else {
                const rotur = client || await loadClient();
                list = rotur.loggedIn ? await rotur.notifications.list(afterDays) : [];
            }
            remote = Array.isArray(list) ? list : [];
        } catch (error) {
            if (!localLoaded) throw error;
        }
        const seen = new Set();
        const visible = [...remote, ...local].map(normalizeNotification).filter(isVisibleNotification)
            .filter(item => {
                if (item.id && seen.has(item.id)) return false;
                if (item.id) seen.add(item.id);
                return true;
            })
            .sort((a, b) => (b.created || b.timestamp || 0) - (a.created || a.timestamp || 0));
        for (const notification of visible) {
            if (typeof notification.id === 'string') {
                visibleNotificationIds.add(notification.id);
            }
        }
        return visible;
    });
    notificationFetches.set(key, request);
    request.then(
        () => notificationFetches.delete(key),
        () => notificationFetches.delete(key)
    );
    return request;
};

// Rotur's following feed is already assembled server-side. Keep concurrent
// consumers on the home and notifications pages on one request.
const fetchFollowingFeed = (limit = 100) => {
    if (!isLoggedIn()) {
        return Promise.resolve([]);
    }
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 100));
    const key = `${accountKey()}:${safeLimit}`;
    if (followingFeedFetches.has(key)) {
        return followingFeedFetches.get(key);
    }
    const request = loadClient()
        .then(rotur => (rotur.loggedIn ? rotur.posts.followingFeed(safeLimit) : []))
        .then(list => (Array.isArray(list) ? list : []));
    followingFeedFetches.set(key, request);
    request.then(
        () => followingFeedFetches.delete(key),
        () => followingFeedFetches.delete(key)
    );
    return request;
};

const markNotificationsRead = async () => {
    if (!isLoggedIn()) {
        return false;
    }
    try {
        const rotur = await loadClient();
        if (!rotur.loggedIn) {
            return false;
        }
        const results = await Promise.allSettled([
            rotur.notifications.markRead(),
            loadSession() ? markCommunityNotificationsRead() : Promise.resolve()
        ]);
        return results.every(result => result.status === 'fulfilled');
    } catch (_) {
        return false;
    }
};

// Someone can untick scopes on the consent screen, so check what was granted.
const hasScopes = scopes => {
    const session = oauth.readSession();
    return Boolean(session) && scopes.every(scope => hasScope(session.scopes, scope));
};

// Whether the session can use every scope in `scopes`. With prompt, and only
// then, missing ones are asked for in a popup, so call it from a click; it
// never leaves the page. Someone can switch scopes off on Rotur's consent
// screen, so reads just find out, and fail quietly if they can't.
const ensureScopes = async (scopes, {prompt = false} = {}) => {
    if (!hasRotur() || isSplitEditor()) return false;
    const wanted = Array.isArray(scopes) ? scopes.filter(Boolean) : [];
    const session = oauth.readSession();
    if (session) {
        if (wanted.every(scope => hasScope(session.scopes, scope))) return true;
        if (!prompt) return false;
        await login(session.scopes.filter(scope => scope !== 'profile').concat(wanted), false);
        return hasScopes(wanted);
    }
    const owner = loadLegacyToken();
    if (!owner) return false;
    const rotur = await loadClient();
    if (owner !== accountKey() || !rotur.loggedIn) return false;
    const abilities = await rotur.me.abilities().catch(() => null);
    if (owner !== accountKey()) return false;
    const granted = (abilities && abilities.permissions) || [];
    if (!abilities || abilities.token_type === 'main' || granted.includes('full') ||
        wanted.every(scope => hasScope(granted, scope))) {
        return true;
    }
    if (!prompt) return false;
    // On the web this moves to Sign in with Rotur, so it asks only for what
    // is wanted, not everything the old token could do.
    await login(webOrigin ? wanted : granted.concat(wanted), false);
    return !oauth.readSession() || hasScopes(wanted);
};

const onSessionChange = oauth.onSessionChange;

export {
    ACTIVITY_ID,
    APP_URL,
    APP_IMAGE,
    getAvatarUrl,
    restoreSession,
    login,
    logout,
    subscribeNotifications,
    subscribeNotificationRemovals,
    subscribeTier,
    syncActivity,
    clearActivity,
    isLoggedIn,
    presenceSupported,
    getCurrentToken,
    loadRotur,
    fetchCurrentUser,
    ensureScopes,
    getAccessToken,
    needsReconnect,
    onSessionChange,
    accountKey,
    isVisibleNotification,
    fetchNotifications,
    fetchFollowingFeed,
    markNotificationsRead
};
