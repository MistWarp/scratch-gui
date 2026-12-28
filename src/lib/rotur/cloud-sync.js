import {loadSession, request} from '../community/api.js';
import {isSplitEditor} from '../account/origins.js';
import {getIdentity as getAccountIdentity} from '../account/bridge.js';
import {ORDER_KEY as MENU_BAR_ORDER_KEY, HIDDEN_KEY as MENU_BAR_HIDDEN_KEY} from '../mw-menu-bar-layout.js';
import {
    CHANGE_EVENT as MENU_BAR_SETTINGS_CHANGE_EVENT,
    DEFINITIONS as MENU_BAR_SETTINGS,
    STORAGE_PREFIX as MENU_BAR_SETTINGS_PREFIX,
    getSettings as getMenuBarSettings
} from '../menu-bar/settings.js';
import {
    getAccentMenuBar,
    getMenuBarText,
    getCompactSave,
    setCompactSave,
    ACCENT_MENU_BAR_KEY,
    MENU_BAR_TEXT_KEY,
    MENU_BAR_TEXT_OPTIONS
} from '../themes/menu-bar-accent.js';
import {
    getRoturSettingsSnapshot,
    applyRoturSettingsSnapshot,
    subscribeRoturSettings
} from './settings.js';
import {customThemeManager} from '../themes/custom-themes.js';
import {local as localStore} from '../../modules/storage';
import {hasSameLook} from '../../modules/theme-import';

let suppressPush = false;
let pushTimer = null;
let pushChain = Promise.resolve();
let pushCount = 0;
let syncGeneration = 0;

const CLOUD_SYNC_EVENT = 'mw:cloud-sync-applied';

const subscribeCloudSync = handler => {
    window.addEventListener(CLOUD_SYNC_EVENT, handler);
    return () => window.removeEventListener(CLOUD_SYNC_EVENT, handler);
};

const USERNAME_OVERRIDE_KEY = 'tw:username-override';
const DIRTY_KEY = 'tw:settings-dirty';
const NEW_THEMES_KEY = 'tw:custom-themes-new';

const MENU_BAR_PARTS = ['order', 'hidden', 'accent', 'text', 'compactSave', 'features'];
const SECTIONS = [
    'theme',
    'customThemes',
    'rotur',
    'menuBar',
    'notificationPreferences',
    'username',
    ...MENU_BAR_PARTS.map(part => `menuBar.${part}`)
];
const ALL = 'all';

let stampCount = 0;
const newStamp = () => `${Date.now().toString(36)}.${Math.random().toString(36)
    .slice(2)}.${stampCount++}`;

const signedInAs = () => {
    if (!isSplitEditor()) return loadSession() || null;
    const user = getAccountIdentity().user;
    return user && user.username ? `account:${user.username}` : null;
};

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const readDirty = () => {
    const raw = localStore.readString(DIRTY_KEY);
    if (raw === null) return {};
    let parsed = null;
    try {
        parsed = JSON.parse(raw);
    } catch (_) {
        parsed = null;
    }
    if (!isObject(parsed)) return {[ALL]: raw};
    const dirty = {};
    for (const key of Object.keys(parsed)) {
        if (key === ALL || SECTIONS.includes(key)) dirty[key] = String(parsed[key]);
    }
    return dirty;
};

const writeDirty = dirty => {
    if (Object.keys(dirty).length) localStore.writeJSON(DIRTY_KEY, dirty);
    else localStore.remove(DIRTY_KEY);
};

const dirtySections = dirty => (Object.prototype.hasOwnProperty.call(dirty, ALL) ? ALL : Object.keys(dirty));

const markDirty = section => {
    const dirty = readDirty();
    dirty[SECTIONS.includes(section) ? section : ALL] = newStamp();
    writeDirty(dirty);
};

const clearPushed = pushed => {
    const dirty = readDirty();
    for (const key of Object.keys(pushed)) {
        if (dirty[key] === pushed[key]) delete dirty[key];
    }
    writeDirty(dirty);
    return dirty;
};

const readNewThemes = () => {
    const uuids = localStore.readJSON(NEW_THEMES_KEY, []);
    return Array.isArray(uuids) ? uuids.filter(uuid => typeof uuid === 'string') : [];
};

const writeNewThemes = uuids => {
    if (uuids.length) localStore.writeJSON(NEW_THEMES_KEY, uuids);
    else localStore.remove(NEW_THEMES_KEY);
};

const clearNewThemes = pushed => writeNewThemes(readNewThemes().filter(uuid => !pushed.includes(uuid)));

const isDirty = () => Object.keys(readDirty()).length > 0;

const getUsernameOverride = () => localStore.readString(USERNAME_OVERRIDE_KEY) || null;

const readLocalJson = (key, fallback) => localStore.readJSON(key, fallback);

const writeLocalJson = (key, value) => {
    if (value === null || typeof value === 'undefined') {
        localStore.remove(key);
    } else {
        localStore.writeJSON(key, value);
    }
};

const collectLocalSnapshot = () => {
    const username = getUsernameOverride();
    return {
        theme: readLocalJson('tw:theme', null),
        customThemes: (() => {
            const raw = readLocalJson('tw:custom-themes', []);
            return Array.isArray(raw) ? raw : [];
        })(),
        settings: Object.assign(
            {
                rotur: getRoturSettingsSnapshot(),
                menuBar: {
                    order: readLocalJson(MENU_BAR_ORDER_KEY, {}),
                    hidden: readLocalJson(MENU_BAR_HIDDEN_KEY, []),
                    accent: getAccentMenuBar(),
                    text: getMenuBarText(),
                    compactSave: getCompactSave(),
                    features: getMenuBarSettings()
                },
                notificationPreferences: readLocalJson('mw:notification-preferences', {}),
                version: 1,
                updatedAt: Date.now()
            },
            username ? {username} : {}
        )
    };
};

const isSameTheme = (first, second) => {
    if (first.uuid === second.uuid) return true;
    const sameOrigin = first.sourceId ? first.sourceId === second.sourceId : first.name === second.name;
    return sameOrigin && hasSameLook(first, second);
};

const withFreeName = (theme, themes) => {
    const taken = new Set(themes.map(({name}) => name));
    let name = theme.name;
    for (let number = 2; taken.has(name); number++) name = `${theme.name} (${number})`;
    return name === theme.name ? theme : {...theme, name};
};

const withNewThemes = snapshot => {
    if (!isObject(snapshot) || !Array.isArray(snapshot.customThemes)) return snapshot;
    const added = readNewThemes();
    const customThemes = snapshot.customThemes.filter(isObject);
    const local = collectLocalSnapshot();
    const inUse = isObject(local.theme) ? local.theme.customThemeUuid : null;
    const isSaved = theme => customThemes.some(saved => (theme.uuid === inUse ?
        saved.uuid === theme.uuid :
        isSameTheme(theme, saved)));
    for (const theme of local.customThemes) {
        if (!isObject(theme) || !added.includes(theme.uuid)) continue;
        if (!isSaved(theme)) customThemes.push(withFreeName(theme, customThemes));
    }
    return {...snapshot, customThemes};
};

const applySnapshotLocally = snapshot => {
    if (!snapshot || typeof snapshot !== 'object') return;
    suppressPush = true;
    try {
        if (snapshot.theme && typeof snapshot.theme === 'object') {
            writeLocalJson('tw:theme', snapshot.theme);
        } else if (snapshot.theme === null) {
            writeLocalJson('tw:theme', null);
        }
        if (Array.isArray(snapshot.customThemes)) {
            writeLocalJson(
                'tw:custom-themes',
                snapshot.customThemes.length === 0 ? null : snapshot.customThemes
            );
            customThemeManager.loadCustomThemes(true);
        }
        if (snapshot.settings && typeof snapshot.settings === 'object') {
            if (snapshot.settings.rotur) {
                applyRoturSettingsSnapshot(snapshot.settings.rotur);
            }
            if (typeof snapshot.settings.username === 'string' && snapshot.settings.username) {
                localStore.writeString(USERNAME_OVERRIDE_KEY, snapshot.settings.username);
            } else {
                localStore.remove(USERNAME_OVERRIDE_KEY);
            }
            if (snapshot.settings.menuBar) {
                if (snapshot.settings.menuBar.order) {
                    writeLocalJson(MENU_BAR_ORDER_KEY, snapshot.settings.menuBar.order);
                }
                if (Array.isArray(snapshot.settings.menuBar.hidden)) {
                    writeLocalJson(MENU_BAR_HIDDEN_KEY, snapshot.settings.menuBar.hidden);
                }
                if (typeof snapshot.settings.menuBar.accent === 'boolean') {
                    localStore.writeBoolean(ACCENT_MENU_BAR_KEY, snapshot.settings.menuBar.accent);
                }
                if (typeof snapshot.settings.menuBar.compactSave === 'boolean') {
                    setCompactSave(snapshot.settings.menuBar.compactSave);
                }
                if (MENU_BAR_TEXT_OPTIONS.includes(snapshot.settings.menuBar.text)) {
                    localStore.writeString(MENU_BAR_TEXT_KEY, snapshot.settings.menuBar.text);
                }
                if (snapshot.settings.menuBar.features) {
                    for (const {id} of MENU_BAR_SETTINGS) {
                        if (typeof snapshot.settings.menuBar.features[id] === 'undefined') continue;
                        localStore.writeString(
                            `${MENU_BAR_SETTINGS_PREFIX}${id}`,
                            String(snapshot.settings.menuBar.features[id])
                        );
                    }
                    window.dispatchEvent(new CustomEvent(MENU_BAR_SETTINGS_CHANGE_EVENT, {
                        detail: {id: 'cloud-sync'}
                    }));
                }
            }
            if (snapshot.settings.notificationPreferences) {
                writeLocalJson('mw:notification-preferences', snapshot.settings.notificationPreferences);
                window.dispatchEvent(new Event('mw:notification-preferences'));
            }
        }
        window.dispatchEvent(new CustomEvent(CLOUD_SYNC_EVENT));
    } finally {
        setTimeout(() => {
            suppressPush = false;
        }, 0);
    }
};

const emptySnapshot = snapshot => !snapshot || typeof snapshot !== 'object' || Object.keys(snapshot).length === 0;

const mergeSnapshot = (cloud, local, dirty) => {
    if (dirty === ALL || emptySnapshot(cloud)) return local;
    const cloudSettings = isObject(cloud.settings) ? cloud.settings : {};
    const merged = {
        theme: typeof cloud.theme === 'undefined' ? local.theme : cloud.theme,
        customThemes: Array.isArray(cloud.customThemes) ? cloud.customThemes : local.customThemes,
        settings: {...cloudSettings, version: 1, updatedAt: local.settings.updatedAt}
    };
    for (const section of dirty) {
        if (section === 'theme' || section === 'customThemes') {
            merged[section] = local[section];
        } else if (section === 'username') {
            if (local.settings.username) merged.settings.username = local.settings.username;
            else delete merged.settings.username;
        } else if (section.startsWith('menuBar.')) {
            const part = section.slice('menuBar.'.length);
            const menuBar = isObject(merged.settings.menuBar) ? merged.settings.menuBar : {};
            merged.settings.menuBar = {...menuBar, [part]: local.settings.menuBar[part]};
        } else {
            merged.settings[section] = local.settings[section];
        }
    }
    return merged;
};

const cloudSnapshot = async () => {
    const response = await request('/me/settings', {cache: false});
    return response && response.settings;
};

const NOT_APPLIED = {ok: false, applied: false};

const pushToCloud = () => {
    if (suppressPush || !signedInAs()) return Promise.resolve(NOT_APPLIED);
    const requestedSession = signedInAs();
    const generation = syncGeneration;
    pushChain = pushChain.catch(() => null).then(async () => {
        const session = signedInAs();
        if (suppressPush || !session || session !== requestedSession || syncGeneration !== generation) {
            return NOT_APPLIED;
        }
        let pushed = readDirty();
        let added = readNewThemes();
        try {
            let cloud = null;
            if (dirtySections(pushed) !== ALL) {
                cloud = await cloudSnapshot();
                if (signedInAs() !== session || syncGeneration !== generation) return NOT_APPLIED;
                pushed = readDirty();
                added = readNewThemes();
            }
            const sections = dirtySections(pushed);
            const seeding = emptySnapshot(cloud);
            if (sections !== ALL && sections.length === 0 && added.length === 0 && !seeding) {
                return {ok: true, applied: false};
            }
            const merged = mergeSnapshot(withNewThemes(cloud), collectLocalSnapshot(), sections);
            await request('/me/settings', {method: 'PUT', body: merged});
            if (signedInAs() !== session || syncGeneration !== generation) {
                return {ok: true, applied: false};
            }
            pushCount += 1;
            const remaining = dirtySections(clearPushed(pushed));
            clearNewThemes(added);
            const sessionChanged = signedInAs() !== session || syncGeneration !== generation;
            if (sections === ALL || seeding || remaining === ALL || sessionChanged) {
                return {ok: true, applied: false};
            }
            applySnapshotLocally(mergeSnapshot(withNewThemes(merged), collectLocalSnapshot(), remaining));
            return {ok: true, applied: true};
        } catch (e) {
            // eslint-disable-next-line no-console
            console.warn('[cloud-sync] Failed to save settings', e);
            return NOT_APPLIED;
        }
    });
    return pushChain;
};

const pullFromCloud = async () => {
    const session = signedInAs();
    const generation = syncGeneration;
    if (!session) {
        return {applied: false};
    }

    let snapshot;
    try {
        let pushesBefore;
        do {
            pushesBefore = pushCount;
            snapshot = await cloudSnapshot();
            if (signedInAs() !== session || syncGeneration !== generation) {
                return {applied: false};
            }
        } while (pushesBefore !== pushCount);
    } catch (e) {
        // eslint-disable-next-line no-console
        console.warn('[cloud-sync] Failed to load settings', e);
        return {applied: false};
    }

    if (signedInAs() !== session || syncGeneration !== generation) {
        return {applied: false};
    }

    if (!snapshot || typeof snapshot !== 'object' || Object.keys(snapshot).length === 0) {
        await pushToCloud();
        return {applied: false};
    }

    if (isDirty() || readNewThemes().length) {
        const result = await pushToCloud();
        if (result.ok || isDirty() || signedInAs() !== session || syncGeneration !== generation) {
            return {applied: result.applied};
        }
    }

    if (signedInAs() !== session || syncGeneration !== generation) {
        return {applied: false};
    }

    applySnapshotLocally(withNewThemes(snapshot));
    return {applied: true};
};

const schedulePush = delay => {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
        pushTimer = null;
        pushToCloud().catch(err => {
            // eslint-disable-next-line no-console
            console.warn('[cloud-sync] push failed', err);
        });
    }, delay);
};

/**
 * Debounced push after local preference writes.
 * @param {string|number} [sectionOrDelay] the settings section that changed, or the delay
 * @param {number} [delayMs] debounce delay in milliseconds
 */
const notifyLocalChange = (sectionOrDelay, delayMs = 800) => {
    if (suppressPush) return;
    if (!signedInAs()) return;
    const section = typeof sectionOrDelay === 'string' ? sectionOrDelay : null;
    const delay = typeof sectionOrDelay === 'number' ? sectionOrDelay : delayMs;
    markDirty(section);
    schedulePush(delay);
};

const notifyThemeAdded = uuid => {
    writeNewThemes([...readNewThemes().filter(added => added !== uuid), uuid]);
    if (!suppressPush && signedInAs()) schedulePush(800);
};

const setUsernameOverride = value => {
    if (value) {
        localStore.writeString(USERNAME_OVERRIDE_KEY, String(value));
    } else {
        localStore.remove(USERNAME_OVERRIDE_KEY);
    }
    notifyLocalChange('username');
};

// Keep cloud in sync when Rotur presence settings change (avoids circular require)
subscribeRoturSettings(() => {
    notifyLocalChange('rotur');
});

const onRoturLogin = async () => {
    const result = await pullFromCloud();
    return {applied: result.applied};
};

const onRoturLogout = () => {
    syncGeneration += 1;
    if (pushTimer) {
        clearTimeout(pushTimer);
        pushTimer = null;
    }
    writeDirty({});
    writeNewThemes([]);
    localStore.remove(USERNAME_OVERRIDE_KEY);
};

export {
    mergeSnapshot,
    notifyLocalChange,
    notifyThemeAdded,
    getUsernameOverride,
    setUsernameOverride,
    subscribeCloudSync,
    onRoturLogin,
    onRoturLogout
};
