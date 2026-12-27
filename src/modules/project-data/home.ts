import type {StoredDatabase} from './snapshot';
import type {ProjectDataStore} from './store';

type Entry = [name: string, value: string];

interface SavedEntries {
    entries: Map<string, string>;
}

interface ProjectHome {
    databases: Pick<ProjectDataStore, 'load' | 'save'>;
    clear: () => Promise<void>;
    copyFrom: (other: ProjectHome) => Promise<void>;
    entries: () => Promise<Entry[]>;
    removeEntry: (name: string) => Promise<void>;
    clearEntries: () => void;
    setEntry: (name: string, value: string) => Promise<boolean>;
    settled: () => Promise<void>;
}

const ENTRIES = 'entries';
const DATABASE_PREFIX = 'database:';
const ENTRIES_LIMIT = 1000000;

const isDatabase = (value: unknown): value is StoredDatabase => (
    typeof value === 'object' && value !== null && Array.isArray((value as {stores?: unknown}).stores)
);

const createProjectHome = (store: ProjectDataStore, limit = ENTRIES_LIMIT): ProjectHome => {
    let entries: Map<string, string> | null = null;
    let total = 0;
    let isCleared = false;
    let changes = new Map<string, string | null>();
    let reading: Promise<Map<string, string>> | null = null;
    let writing: Promise<void> | null = null;

    const fill = (next: Map<string, string>) => {
        entries = next;
        total = [...next].reduce((sum, [name, value]) => sum + name.length + value.length, 0);
        return next;
    };

    const read = (): Promise<Map<string, string>> => {
        if (entries) return Promise.resolve(entries);
        reading ??= store.read(ENTRIES).catch(() => undefined)
            .then(saved => entries ?? fill(new Map((saved as SavedEntries | undefined)?.entries)));
        return reading;
    };

    const write = async (): Promise<void> => {
        await Promise.resolve();
        while (isCleared || changes.size > 0) {
            const wasCleared = isCleared;
            const changed = changes;
            isCleared = false;
            changes = new Map();
            await store.update(ENTRIES, saved => {
                const next = new Map(wasCleared ? [] : (saved as SavedEntries | undefined)?.entries);
                for (const [name, value] of changed) {
                    if (value === null) next.delete(name);
                    else next.set(name, value);
                }
                return next.size > 0 ? {entries: next} : null;
            });
        }
        writing = null;
    };

    const keep = (name: string, value: string | null) => {
        changes.set(name, value);
        writing ??= write();
    };

    const removeEntry = async (name: string) => {
        const current = await read();
        const value = current.get(name);
        if (typeof value === 'undefined') return;
        current.delete(name);
        total -= name.length + value.length;
        keep(name, null);
    };

    const setEntry = async (name: string, value: string): Promise<boolean> => {
        const current = await read();
        const previous = current.get(name);
        const next = total + value.length + (typeof previous === 'string' ? -previous.length : name.length);
        if (next > limit && next > total) return false;
        current.set(name, value);
        total = next;
        keep(name, value);
        return true;
    };

    const clearEntries = () => {
        fill(new Map());
        changes = new Map();
        isCleared = true;
        writing ??= write();
    };

    const settled = () => writing ?? Promise.resolve();

    const databases = {
        load: async () => (await store.load()).filter(isDatabase),
        save: (name: string, database: StoredDatabase | null) => store.save(DATABASE_PREFIX + name, database)
    };

    const clear = async () => {
        clearEntries();
        await settled();
        await store.clear();
    };

    return {
        databases,
        clear,
        copyFrom: async other => {
            await clear();
            for (const [name, value] of await other.entries()) await setEntry(name, value);
            for (const database of await other.databases.load()) await databases.save(database.name, database);
            await settled();
        },
        entries: async () => [...await read()],
        removeEntry,
        clearEntries,
        setEntry,
        settled
    };
};

export {createProjectHome};
export type {ProjectHome};
