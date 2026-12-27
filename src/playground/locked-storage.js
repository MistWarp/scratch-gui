import {createFrameGuest} from '../modules/frame-link';
import {PROJECT_DATA_LINK, guestSettings, isKeptOutside, isPreviewGuest} from '../modules/locked-editor';
import {createMemoryCookies, createMemoryStorage, memoryDatabases} from '../modules/memory-storage';
import {keepProjectDatabases} from '../modules/project-data';
import {local} from '../modules/storage';

const DRAFTS_DATABASE = 'mw-code-drafts';
const EDITOR_DATABASES = ['TW_AutoSave', 'TW_Backpack', 'TW_RestorePoints'];

const settings = guestSettings();
const dataListeners = new Set();
let link = null;
let isRestoring = false;
let flushDatabases = () => Promise.resolve();
let markServed;
const served = new Promise(resolve => {
    markServed = resolve;
});

const warn = message => console.warn(message);

const define = (name, value) => Object.defineProperty(window, name, {configurable: true, value});

const subscribe = listener => {
    dataListeners.add(listener);
    return () => dataListeners.delete(listener);
};

if (settings) {
    link = createFrameGuest({
        name: PROJECT_DATA_LINK,
        events: {
            data: message => {
                for (const listener of dataListeners) listener(message);
            },
            full: key => warn(`"${key}" is too large for what a project can keep in localStorage, so it is lost when ` +
                'the project closes.')
        }
    });
    define('localStorage', createMemoryStorage({
        seed: Object.entries(settings),
        onChange: (change, key, value) => {
            if (isRestoring || isPreviewGuest() || (change !== 'clear' && !isKeptOutside(key))) return;
            served.then(() => link.send(change, change === 'set' ? {key, value} : {key}));
        }
    }));
    define('sessionStorage', createMemoryStorage());
    Object.defineProperty(document, 'cookie', {configurable: true, ...createMemoryCookies()});
}

const restoreEntries = async () => {
    const entries = await link.request('load');
    isRestoring = true;
    for (const [key, value] of entries) local.writeString(key, value);
    isRestoring = false;
};

export const flushKeptData = () => flushDatabases();

export const installDatabases = async connected => {
    const library = await import('fake-indexeddb');
    for (const [name, value] of Object.entries(memoryDatabases(library))) define(name, value);
    if (isPreviewGuest()) return;
    await connected;
    markServed();
    await served;
    try {
        await restoreEntries();
        const {flush, saveNow} = await keepProjectDatabases({
            factory: library.default,
            databaseClass: library.IDBDatabase,
            eager: [DRAFTS_DATABASE],
            ignored: EDITOR_DATABASES,
            page: {send: message => link.send('data', message), subscribe},
            warn
        });
        flushDatabases = flush;
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') saveNow();
        });
    } catch (error) {
        warn(`Saved project data could not be loaded: ${error.message}`);
    }
};
