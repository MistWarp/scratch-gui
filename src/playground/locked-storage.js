import {guestSettings} from '../modules/locked-editor';
import {createMemoryCookies, createMemoryStorage, memoryDatabases} from '../modules/memory-storage';

const settings = guestSettings();

const define = (name, value) => Object.defineProperty(window, name, {configurable: true, value});

if (settings) {
    define('localStorage', createMemoryStorage({seed: Object.entries(settings)}));
    define('sessionStorage', createMemoryStorage());
    Object.defineProperty(document, 'cookie', {configurable: true, ...createMemoryCookies()});
}

export const installDatabases = async () => {
    for (const [name, value] of Object.entries(memoryDatabases(await import('fake-indexeddb')))) define(name, value);
};
