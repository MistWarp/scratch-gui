import type {KeyValueArea} from '../storage';

export interface MemoryStorageOptions {
    seed?: Iterable<[string, string]>;
    accepts?: (key: string) => boolean;
    onChange?: (change: 'set' | 'remove' | 'clear', key?: string, value?: string) => void;
}

export type MemoryStorage = KeyValueArea & {clear: () => void};

export const createMemoryStorage = (
    {seed = [], accepts = () => true, onChange = () => undefined}: MemoryStorageOptions = {}
): MemoryStorage => {
    const map = new Map<string, string>();
    for (const [key, value] of seed) {
        if (accepts(key)) map.set(key, value);
    }

    const methods = {
        getItem: (key: unknown) => map.get(String(key)) ?? null,
        setItem: (key: unknown, value: unknown) => {
            const name = String(key);
            if (!accepts(name)) return;
            map.set(name, String(value));
            onChange('set', name, String(value));
        },
        removeItem: (key: unknown) => {
            const name = String(key);
            if (!accepts(name)) return;
            map.delete(name);
            onChange('remove', name);
        },
        clear: () => {
            map.clear();
            onChange('clear');
        },
        key: (index: number) => [...map.keys()][index] ?? null
    };

    return new Proxy(methods, {
        get: (target, property) => {
            if (property === 'length') return map.size;
            if (property in target) return Reflect.get(target, property) as unknown;
            return map.get(String(property));
        },
        set: (target, property, value: unknown) => {
            if (!(property in target)) methods.setItem(property, value);
            return true;
        },
        has: (target, property) => property in target || map.has(String(property)),
        deleteProperty: (_target, property) => {
            methods.removeItem(property);
            return true;
        },
        ownKeys: () => [...map.keys()],
        getOwnPropertyDescriptor: (_target, property) => {
            const value = map.get(String(property));
            return typeof value === 'undefined' ? value :
                {enumerable: true, configurable: true, writable: true, value};
        }
    }) as unknown as MemoryStorage;
};

export interface MemoryCookies {
    get: () => string;
    set: (cookie: unknown) => void;
}

export const createMemoryCookies = (): MemoryCookies => {
    const cookies = new Map<string, string>();
    return {
        get: () => [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        set: cookie => {
            const [pair = '', ...attributes] = String(cookie).split(';')
                .map(part => part.trim());
            const separator = pair.indexOf('=');
            if (separator < 1) return;
            const name = pair.slice(0, separator).trim();
            const expired = attributes.map(attribute => attribute.toLowerCase()).some(attribute => (
                attribute === 'max-age=0' ||
                (attribute.startsWith('expires=') && Date.parse(attribute.slice(8)) <= Date.now())
            ));
            if (expired) cookies.delete(name);
            else cookies.set(name, pair.slice(separator + 1));
        }
    };
};

const DATABASE_GLOBALS = [
    'IDBCursor', 'IDBCursorWithValue', 'IDBDatabase', 'IDBFactory', 'IDBIndex', 'IDBKeyRange', 'IDBObjectStore',
    'IDBOpenDBRequest', 'IDBRequest', 'IDBTransaction', 'IDBVersionChangeEvent'
];

export const memoryDatabases = (library: object): Record<string, unknown> => {
    const parts = library as Record<string, unknown>;
    const databases: Record<string, unknown> = {indexedDB: parts.default};
    for (const name of DATABASE_GLOBALS) {
        if (parts[name]) databases[name] = parts[name];
    }
    return databases;
};
