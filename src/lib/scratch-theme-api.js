import {accountKey, ensureScopes, getAccessToken} from './rotur/client.js';
import {requestValidator} from './community/api.js';
import {responseMessage} from '../community/api-errors.js';
import {local} from '../modules/storage';

const SCRATCH_THEME_API_BASE = process.env.MW_SCRATCH_THEME_API || 'https://theme.mistwarp.org/api';
const SCRATCH_THEME_SESSION_KEY = 'mw:scratch-theme-session';
const VALIDATOR_KEY = 'scratch-theme';
const likedThemes = new Set();

const clearSession = () => {
    likedThemes.clear();
    local.remove(SCRATCH_THEME_SESSION_KEY);
};

const readSession = () => {
    const stored = local.readString(SCRATCH_THEME_SESSION_KEY) || '';
    const owner = accountKey();
    if (!stored) {
        likedThemes.clear();
        return '';
    }
    if (!owner) {
        clearSession();
        return '';
    }
    try {
        const session = JSON.parse(stored);
        if (session.owner === owner && session.token) return session.token;
    } catch (error) {
        // Legacy sessions were not bound to an identity and must be exchanged again.
    }
    clearSession();
    return '';
};

const storeSession = token => {
    if (token) {
        local.writeJSON(SCRATCH_THEME_SESSION_KEY, {token, owner: accountKey()});
    } else {
        clearSession();
    }
};

const responseData = async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false || data.error) {
        const error = new Error(responseMessage(response.status, data.error));
        error.status = response.status;
        error.data = data;
        throw error;
    }
    return data;
};

const exchangeSession = async () => {
    await ensureScopes(['validators:generate']);
    const roturToken = await getAccessToken();
    if (!roturToken) throw new Error('Sign in with Rotur to use this Scratch Theme action.');
    const validator = await requestValidator(roturToken, VALIDATOR_KEY);
    const authResponse = await fetch(
        `${SCRATCH_THEME_API_BASE}/auth?key=${VALIDATOR_KEY}&v=${encodeURIComponent(validator)}`,
        {method: 'POST'}
    );
    const authData = await responseData(authResponse);
    storeSession(authData.token || authData.sessionId);
    return authData.token || authData.sessionId;
};

const request = async (
    path,
    {method = 'GET', body, authenticated = false, optionalAuth = false, form = false} = {}
) => {
    const run = token => {
        const headers = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const options = {method, headers};
        if (typeof body !== 'undefined') {
            if (form) {
                headers['Content-Type'] = 'application/x-www-form-urlencoded;charset=UTF-8';
                options.body = new URLSearchParams(body).toString();
            } else {
                headers['Content-Type'] = 'application/json';
                options.body = JSON.stringify(body);
            }
        }
        return fetch(`${SCRATCH_THEME_API_BASE}${path}`, options);
    };
    let token = authenticated || optionalAuth ? readSession() : '';
    if (authenticated && !token) token = await exchangeSession();
    let response = await run(token);
    if ((authenticated || optionalAuth) && response.status === 401) {
        storeSession('');
        if (authenticated) {
            token = await exchangeSession();
            response = await run(token);
        }
    }
    return responseData(response);
};

const hydrateLikedThemes = async ({required = false} = {}) => {
    if (!required && !readSession()) return;
    const liked = await request('/user/likes', {
        authenticated: required,
        optionalAuth: !required
    });
    likedThemes.clear();
    for (const theme of liked.themes || []) likedThemes.add(theme.uuid || theme.id);
};

const themeFromLook = ({authorName, description, look, name}) => (look ? {
    name,
    description,
    author: authorName,
    gui: look.base,
    blocks: look.blocks.style,
    colors: {ui: look.ui, blocks: look.blocks.colors},
    accent: look.gradient ? {
        colors: look.gradient.stops,
        direction: look.gradient.direction,
        primaryColor: look.accent.primary
    } : {primaryColor: look.accent.primary},
    menuBarForeground: look.menuBar.text || null,
    menuBarAlign: look.menuBar.align,
    wallpaper: {...look.wallpaper, history: []},
    fonts: {...look.fonts, history: []}
} : null);

const normalizeTheme = theme => ({
    ...theme,
    theme: themeFromLook(theme) || theme.theme,
    id: theme.uuid || theme.id,
    owner: theme.authorName || theme.owner || theme.author || 'Unknown',
    visual: theme.visual || {colors: theme.colors || theme.theme?.colors || {}},
    liked: likedThemes.has(theme.uuid || theme.id)
});

const listThemes = async ({owner = '', sort = 'likes'} = {}) => {
    const data = await request(`/themes?sort=${encodeURIComponent(sort)}`);
    let themes = (data.themes || []).map(normalizeTheme);
    if (owner) {
        const expected = owner.toLowerCase();
        themes = themes.filter(theme => theme.owner.toLowerCase() === expected)
            .map(theme => ({...theme, isOwner: true}));
    }
    return {themes};
};

const downloadTheme = async (id, {track = false} = {}) => {
    const exported = await request(`/theme/download?uuid=${encodeURIComponent(id)}&platform=mistwarp`, {
        authenticated: track
    });
    const theme = Array.isArray(exported.themes) ? exported.themes[0] : exported;
    if (!theme || typeof theme !== 'object') throw new Error('Scratch Theme returned invalid theme data.');
    return {theme};
};

const getTheme = async id => {
    const [detail] = await Promise.all([
        request(`/theme?uuid=${encodeURIComponent(id)}`),
        hydrateLikedThemes().catch(() => {})
    ]);
    return {theme: normalizeTheme({...detail.theme, uuid: id})};
};

const WEB_ADDRESS = /^https?:\/\//i;

const shareableTheme = exported => {
    const theme = {...exported};
    const address = theme.wallpaper && theme.wallpaper.url;
    const wallpaperLeftOut = Boolean(address) && !WEB_ADDRESS.test(address);
    if (theme.wallpaper) {
        theme.wallpaper = {...theme.wallpaper, url: wallpaperLeftOut ? '' : address, history: []};
    }
    if (theme.fonts) theme.fonts = {...theme.fonts, history: []};
    return {theme, wallpaperLeftOut};
};

const createTheme = async payload => {
    const result = await request('/theme', {
        method: 'POST',
        authenticated: true,
        body: {
            themes: [{
                name: payload.name,
                description: payload.description || '',
                platform: 'mistwarp',
                themeJson: shareableTheme(payload.theme).theme
            }]
        }
    });
    const id = (result.uuids || [])[0];
    if (!id) throw new Error('Scratch Theme did not return the published theme id.');
    return {theme: {id}};
};

const updateTheme = (id, patch) => {
    if (!Object.hasOwn(patch, 'name') && !Object.hasOwn(patch, 'description')) return Promise.resolve({});
    return request('/theme/name', {
        method: 'PUT',
        authenticated: true,
        body: {uuid: id, name: patch.name, description: patch.description || ''}
    });
};

const deleteTheme = id => request(`/theme?uuid=${encodeURIComponent(id)}`, {
    method: 'DELETE', authenticated: true
});

const likeTheme = async id => {
    await hydrateLikedThemes({required: true});
    const wasLiked = likedThemes.has(id);
    const result = await request('/rate', {
        method: 'POST', authenticated: true, form: true, body: {uuid: id, rating: 'like'}
    });
    if (wasLiked) likedThemes.delete(id);
    else likedThemes.add(id);
    return {...result, liked: likedThemes.has(id)};
};

const listLikedThemes = async () => {
    await hydrateLikedThemes({required: true});
    return [...likedThemes];
};

const scratchThemeApi = {
    themes: listThemes,
    getTheme,
    createTheme,
    updateTheme,
    deleteTheme,
    likeTheme,
    likedThemes: listLikedThemes,
    downloadTheme
};

export {normalizeTheme, request, shareableTheme};
export default scratchThemeApi;
