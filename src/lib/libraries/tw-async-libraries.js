import {importWithRetry} from '../lazy-with-retry.js';

const libraryData = {};

const asyncLibrary = (name, callback) => {
    let data = null;
    return () => {
        if (libraryData[name]) return libraryData[name];
        if (data) return data;
        return callback()
            .then(mod => (data = mod.default));
    };
};

export const getBackdropLibrary = asyncLibrary(
    'backdrops',
    () => importWithRetry(() => import('./backdrops.json'))
);
export const getCostumeLibrary = asyncLibrary(
    'costumes',
    () => importWithRetry(() => import('./costumes.json'))
);
export const getSoundLibrary = asyncLibrary(
    'sounds',
    () => importWithRetry(() => import('./sounds.json'))
);
export const getSpriteLibrary = asyncLibrary(
    'sprites',
    () => importWithRetry(() => import('./sprites.json'))
);

export const setLibraryData = data => {
    Object.assign(libraryData, data);
};

export const preloadLibraries = () => Promise.all([
    getBackdropLibrary(),
    getCostumeLibrary(),
    getSoundLibrary(),
    getSpriteLibrary()
]).catch(() => {});
