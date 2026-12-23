import {finished, settled} from './requests';

interface StoredIndex {
    name: string;
    keyPath: string | string[];
    unique: boolean;
    multiEntry: boolean;
}

interface StoredObjectStore {
    name: string;
    keyPath: string | string[] | null;
    autoIncrement: boolean;
    nextKey?: number;
    indexes: StoredIndex[];
    keys: IDBValidKey[];
    values: unknown[];
}

interface StoredDatabase {
    name: string;
    version: number;
    stores: StoredObjectStore[];
}

const OPEN_WAIT = 3000;

interface KeyGenerator {
    num: number;
}

const keyGeneratorOf = (store: IDBObjectStore): KeyGenerator | null =>
    (store as {_rawObjectStore?: {keyGenerator?: KeyGenerator | null}})._rawObjectStore?.keyGenerator ?? null;

const openSoon = (request: IDBOpenDBRequest): Promise<IDBDatabase> => new Promise((resolve, reject) => {
    const waiting = {over: false};
    const timer = setTimeout(() => {
        waiting.over = true;
        reject(new Error('The database is busy.'));
    }, OPEN_WAIT);
    request.onsuccess = () => {
        clearTimeout(timer);
        if (waiting.over) request.result.close();
        else resolve(request.result);
    };
    request.onerror = () => {
        clearTimeout(timer);
        reject(request.error ?? new Error('The database could not be opened.'));
    };
});

const openExisting = async (factory: IDBFactory, name: string): Promise<IDBDatabase | null> => {
    const known = await factory.databases();
    if (!known.some(entry => entry.name === name)) return null;
    const request = factory.open(name);
    const opened = {missing: false};
    request.onupgradeneeded = () => {
        opened.missing = true;
        request.transaction?.abort();
    };
    try {
        const database = await openSoon(request);
        database.onversionchange = () => {
            database.close();
        };
        return database;
    } catch (error) {
        if (opened.missing) return null;
        throw error;
    }
};

const readStore = async (store: IDBObjectStore): Promise<StoredObjectStore> => {
    const indexes = Array.from(store.indexNames, name => {
        const {keyPath, unique, multiEntry} = store.index(name);
        return {name, keyPath, unique, multiEntry};
    });
    const [keys, values] = await Promise.all([
        settled(store.getAllKeys()),
        settled(store.getAll())
    ]);
    return {
        name: store.name,
        keyPath: store.keyPath,
        autoIncrement: store.autoIncrement,
        nextKey: keyGeneratorOf(store)?.num,
        indexes,
        keys,
        values
    };
};

const readDatabase = async (factory: IDBFactory, name: string): Promise<StoredDatabase | null> => {
    const database = await openExisting(factory, name);
    if (!database) return null;
    try {
        const names = Array.from(database.objectStoreNames);
        const transaction = names.length ? database.transaction(names, 'readonly') : null;
        const stores = transaction ?
            await Promise.all(names.map(store => readStore(transaction.objectStore(store)))) : [];
        return {name, version: database.version, stores};
    } finally {
        database.close();
    }
};

const restoreDatabase = async (factory: IDBFactory, saved: StoredDatabase): Promise<void> => {
    const request = factory.open(saved.name, saved.version);
    request.onupgradeneeded = () => {
        for (const {name, keyPath, autoIncrement, indexes} of saved.stores) {
            const store = request.result.createObjectStore(name, {keyPath, autoIncrement});
            for (const index of indexes) {
                store.createIndex(index.name, index.keyPath, {unique: index.unique, multiEntry: index.multiEntry});
            }
        }
    };
    const database = await settled(request);
    try {
        const names = saved.stores.map(store => store.name);
        if (!names.length) return;
        const transaction = database.transaction(names, 'readwrite');
        const done = finished(transaction);
        for (const {name, keyPath, keys, values} of saved.stores) {
            const store = transaction.objectStore(name);
            values.forEach((value, index) => {
                if (keyPath === null) store.put(value, keys[index]);
                else store.put(value);
            });
        }
        await done;
        const restored = database.transaction(names, 'readonly');
        for (const {name, nextKey} of saved.stores) {
            const generator = keyGeneratorOf(restored.objectStore(name));
            if (generator && typeof nextKey === 'number' && nextKey > generator.num) generator.num = nextKey;
        }
    } finally {
        database.close();
    }
};

export {readDatabase, restoreDatabase};
export type {StoredDatabase, StoredIndex, StoredObjectStore};
