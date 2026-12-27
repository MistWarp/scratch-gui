import {finished, settled} from './requests';
import {dataSize} from './size';
import type {StoredDatabase} from './snapshot';

const DATABASE = 'mw:project-data';
const DATABASES = 'databases';
const SIZES = 'sizes';
const PROJECT_DATA_LIMIT = 50 * 1024 * 1024;
const NAME_LIMIT = 1000;

const LAST_KEPT = 'last-kept';

type SaveResult = 'saved' | 'too_large' | 'unsupported' | 'failed';

type Change = (saved: unknown) => unknown;

interface ProjectDataStore {
    clear: () => Promise<void>;
    load: () => Promise<StoredDatabase[]>;
    read: (name: string) => Promise<unknown>;
    save: (name: string, database: StoredDatabase | null) => Promise<SaveResult>;
    update: (name: string, change: Change) => Promise<SaveResult>;
}

interface SharedLimit {
    limit: number;
    prefix: string;
}

interface StoreOptions {
    database?: string;
    factory?: IDBFactory;
    limit?: number;
    now?: () => number;
    shared?: SharedLimit;
}

const openStore = (factory: IDBFactory, name: string): Promise<IDBDatabase> => {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => {
        for (const store of [DATABASES, SIZES, LAST_KEPT]) request.result.createObjectStore(store);
    };
    return settled(request);
};

const inProject = (projectId: string) => IDBKeyRange.bound([projectId], [projectId, []]);

const sum = (sizes: Iterable<number>): number => [...sizes].reduce((total, bytes) => total + bytes, 0);

const planRoom = (transaction: IDBTransaction, projectId: string, {limit, prefix}: SharedLimit) => {
    const databases = transaction.objectStore(DATABASES);
    const sizes = transaction.objectStore(SIZES);
    const lastKept = transaction.objectStore(LAST_KEPT);
    const range = IDBKeyRange.bound([prefix], [`${prefix}\uffff`]);
    const keys = sizes.getAllKeys(range);
    const bytes = sizes.getAll(range) as IDBRequest<number[]>;
    const projects = lastKept.getAllKeys();
    const times = lastKept.getAll() as IDBRequest<number[]>;

    return (added: number, now: number) => {
        const kept = new Map<string, number>();
        for (const [index, key] of keys.result.entries()) {
            const [project] = key as [string, string];
            kept.set(project, (kept.get(project) ?? 0) + (bytes.result[index] ?? 0));
        }
        const ages = new Map(projects.result.map((project, index) => [project as string, times.result[index] ?? 0]));
        const oldestFirst = [...kept.keys()].filter(project => project !== projectId)
            .sort((one, two) => (ages.get(one) ?? 0) - (ages.get(two) ?? 0));
        let total = sum(kept.values()) + added;
        for (const project of oldestFirst) {
            if (total <= limit) break;
            total -= kept.get(project) ?? 0;
            databases.delete(inProject(project));
            sizes.delete(inProject(project));
            lastKept.delete(project);
        }
        lastKept.put(now, projectId);
    };
};

const createProjectDataStore = (projectId: string, {
    database: databaseName = DATABASE, factory, limit = PROJECT_DATA_LIMIT, now = () => Date.now(), shared
}: StoreOptions = {}): ProjectDataStore => {
    const withStore = async <T>(run: (database: IDBDatabase) => Promise<T>): Promise<T> => {
        const database = await openStore(factory ?? indexedDB, databaseName);
        try {
            return await run(database);
        } finally {
            database.close();
        }
    };

    const write = async (database: IDBDatabase, name: string, change: Change): Promise<SaveResult> => {
        const names = shared ? [DATABASES, SIZES, LAST_KEPT] : [DATABASES, SIZES];
        const transaction = database.transaction(names, 'readwrite');
        const done = finished(transaction);
        const key = [projectId, name];
        const databases = transaction.objectStore(DATABASES);
        const sizes = transaction.objectStore(SIZES);
        const makeRoom = shared && planRoom(transaction, projectId, shared);
        const before = databases.get(key) as IDBRequest<unknown>;
        const previous = sizes.get(key) as IDBRequest<number | undefined>;
        const all = sizes.getAll(inProject(projectId)) as IDBRequest<number[]>;

        const apply = (): SaveResult => {
            const saved = change(before.result);
            if (!saved) {
                databases.delete(key);
                sizes.delete(key);
                return 'saved';
            }
            const size = dataSize([name, saved], limit);
            const added = size - (previous.result ?? 0);
            if (size === Infinity) return 'unsupported';
            if (sum(all.result) + added > limit) return 'too_large';
            makeRoom?.(added, now());
            databases.put(saved, key);
            sizes.put(size, key);
            return 'saved';
        };

        let result: SaveResult = 'failed';
        all.onsuccess = () => {
            result = apply();
        };
        await done;
        return result;
    };

    const update = async (name: string, change: Change): Promise<SaveResult> => {
        if (name.length > NAME_LIMIT) return 'too_large';
        try {
            return await withStore(database => write(database, name, change));
        } catch {
            return 'failed';
        }
    };

    return {
        clear: () => withStore(database => {
            const transaction = database.transaction([DATABASES, SIZES], 'readwrite');
            for (const store of [DATABASES, SIZES]) transaction.objectStore(store).delete(inProject(projectId));
            return finished(transaction);
        }),
        load: () => withStore(database => settled(
            database.transaction(DATABASES).objectStore(DATABASES)
                .getAll(inProject(projectId)) as IDBRequest<StoredDatabase[]>
        )),
        read: name => withStore(database => settled(
            database.transaction(DATABASES).objectStore(DATABASES)
                .get([projectId, name]) as IDBRequest<unknown>
        )),
        save: (name, saved) => update(name, () => saved),
        update
    };
};

export {NAME_LIMIT, PROJECT_DATA_LIMIT, createProjectDataStore};
export type {Change, ProjectDataStore, SaveResult, StoreOptions};
