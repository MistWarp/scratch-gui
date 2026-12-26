import '../lib/utils/tw-polyfill';
import * as fakeIndexedDB from 'fake-indexeddb';
import {isPlayerOrigin} from '../lib/account/origins.js';
import {decodeSeed} from '../modules/player-frame';
import {local, session} from '../modules/storage';
import {createMemoryCookies, createMemoryStorage, memoryDatabases} from '../modules/memory-storage';

const parseQueryParams = () => {
    try {
        return new URLSearchParams(window.location.search);
    } catch (e) {
        return null;
    }
};

const parseStorageSeed = raw => {
    if (!raw) return {};
    try {
        const parsed = raw.startsWith('{') ? JSON.parse(raw) : decodeSeed(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        const out = {};
        for (const [key, value] of Object.entries(parsed)) {
            if (typeof key !== 'string' || typeof value !== 'string') continue;
            out[key] = value;
        }
        return out;
    } catch (e) {
        return {};
    }
};

const EMBED_STORAGE_BLOCKED_PREFIXES = ['mw:', 'tw:'];
const EMBED_STORAGE_ALLOWED_KEYS = new Set([
    'tw:theme',
    'tw:custom-themes'
]);

const isBlockedStorageKey = key => {
    const value = String(key);
    if (EMBED_STORAGE_ALLOWED_KEYS.has(value)) return false;
    return EMBED_STORAGE_BLOCKED_PREFIXES.some(prefix => value.startsWith(prefix));
};

const isBlockedDatabase = name => {
    const value = String(name);
    return value === 'TW_Backpack' || value === 'TW_RestorePoints' || value === 'TW_AutoSave';
};

const createBridgeStorage = (projectId, seed) => createMemoryStorage({
    seed: Object.entries(seed),
    accepts: key => !isBlockedStorageKey(key),
    onChange: (change, key, value) => {
        if (!projectId || window.parent === window) return;
        const type = `mw:storage-${change}`;
        const message = change === 'set' ? {type, storageProject: projectId, key, value} :
            {type, storageProject: projectId, key};
        try {
            window.parent.postMessage(message, '*');
        } catch (e) {
            // ignore
        }
    }
});

const storageIsBlocked = name => isPlayerOrigin() || !(name === 'localStorage' ? local : session).isAvailable();

const define = (name, value) => {
    try {
        Object.defineProperty(window, name, {configurable: true, value});
    } catch (e) {
        // ignore
    }
};

const cookieIsBlocked = isPlayerOrigin() || (() => {
    try {
        void document.cookie;
        return false;
    } catch (e) {
        return true;
    }
})();

const params = parseQueryParams();
const storageBridgeEnabled = params && params.get('mw_storage') === '1';
const storageProject = params && (params.get('platform_project') || params.get('mw_storage_project'));
const storageSeed = parseStorageSeed(storageBridgeEnabled && storageProject ? params.get('mw_storage_seed') : null);

if (cookieIsBlocked) {
    try {
        Object.defineProperty(document, 'cookie', {configurable: true, ...createMemoryCookies()});
    } catch (e) {
        String(e);
    }
}

const blockedStorage = ['localStorage', 'sessionStorage'].filter(storageIsBlocked);

if (blockedStorage.length) {
    for (const name of blockedStorage) {
        if (name === 'localStorage' && storageBridgeEnabled) {
            define(name, createBridgeStorage(storageProject, storageSeed));
            continue;
        }
        define(name, createMemoryStorage());
    }

    if (storageBridgeEnabled) {
        const originalOpen = fakeIndexedDB.default.open.bind(fakeIndexedDB.default);
        const originalDeleteDatabase = fakeIndexedDB.default.deleteDatabase.bind(fakeIndexedDB.default);
        fakeIndexedDB.default.open = (name, version) => {
            if (isBlockedDatabase(name)) {
                throw new DOMException(`IndexedDB database "${name}" is blocked`, 'SecurityError');
            }
            return originalOpen(String(name), version);
        };
        fakeIndexedDB.default.deleteDatabase = name => {
            if (isBlockedDatabase(name)) {
                throw new DOMException(`IndexedDB database "${name}" is blocked`, 'SecurityError');
            }
            return originalDeleteDatabase(String(name));
        };
    }

    for (const [name, value] of Object.entries(memoryDatabases(fakeIndexedDB))) define(name, value);

    const emptyCache = {
        match: () => Promise.resolve(void 0),
        matchAll: () => Promise.resolve([]),
        add: () => Promise.resolve(),
        addAll: () => Promise.resolve(),
        put: () => Promise.resolve(),
        delete: () => Promise.resolve(false),
        keys: () => Promise.resolve([])
    };
    define('caches', {
        open: () => Promise.resolve(emptyCache),
        match: () => Promise.resolve(void 0),
        has: () => Promise.resolve(false),
        delete: () => Promise.resolve(false),
        keys: () => Promise.resolve([])
    });

    try {
        const themeParams = new URLSearchParams(window.location.search);
        const theme = themeParams.get('theme');
        const themeCustom = themeParams.get('theme_custom');
        const themeStored = !theme || local.writeString('tw:theme', theme);
        if (themeStored && themeCustom) local.writeString('tw:custom-themes', themeCustom);
    } catch (e) {
        // ignore
    }
}

if (storageBridgeEnabled) {
    define('sessionStorage', createMemoryStorage());
}
