import {finished, settled} from './requests';
import {dataSize} from './size';
import type {StoredDatabase} from './snapshot';

const DATABASE = 'mw:project-data';
const DATABASES = 'databases';
const SIZES = 'sizes';
const PROJECT_DATA_LIMIT = 50 * 1024 * 1024;
const NAME_LIMIT = 1000;

type SaveResult = 'saved' | 'too_large' | 'unsupported' | 'failed';

interface ProjectDataStore {
    load: () => Promise<StoredDatabase[]>;
    save: (name: string, database: StoredDatabase | null) => Promise<SaveResult>;
}

const openStore = (factory: IDBFactory): Promise<IDBDatabase> => {
    const request = factory.open(DATABASE, 1);
    request.onupgradeneeded = () => {
        request.result.createObjectStore(DATABASES);
        request.result.createObjectStore(SIZES);
    };
    return settled(request);
};

const createProjectDataStore = (
    projectId: string, factory?: IDBFactory, limit = PROJECT_DATA_LIMIT
): ProjectDataStore => {
    const inProject = () => IDBKeyRange.bound([projectId], [projectId, []]);

    const withStore = async <T>(run: (database: IDBDatabase) => Promise<T>): Promise<T> => {
        const database = await openStore(factory ?? indexedDB);
        try {
            return await run(database);
        } finally {
            database.close();
        }
    };

    const write = async (
        database: IDBDatabase, name: string, saved: StoredDatabase | null, size: number
    ): Promise<SaveResult> => {
        const transaction = database.transaction([DATABASES, SIZES], 'readwrite');
        const done = finished(transaction);
        const key = [projectId, name];
        const databases = transaction.objectStore(DATABASES);
        const sizes = transaction.objectStore(SIZES);
        let result: SaveResult = 'saved';
        if (saved) {
            const all = sizes.getAll(inProject()) as IDBRequest<number[]>;
            const previous = sizes.get(key) as IDBRequest<number | undefined>;
            previous.onsuccess = () => {
                const others = all.result.reduce((sum, bytes) => sum + bytes, 0) - (previous.result ?? 0);
                if (others + size > limit) {
                    result = 'too_large';
                    return;
                }
                databases.put(saved, key);
                sizes.put(size, key);
            };
        } else {
            databases.delete(key);
            sizes.delete(key);
        }
        await done;
        return result;
    };

    return {
        load: () => withStore(database => settled(
            database.transaction(DATABASES).objectStore(DATABASES)
                .getAll(inProject()) as IDBRequest<StoredDatabase[]>
        )),
        save: async (name, saved) => {
            if (name.length > NAME_LIMIT) return 'too_large';
            const size = saved ? dataSize([name, saved], limit) : 0;
            if (size === Infinity) return 'unsupported';
            if (size > limit) return 'too_large';
            try {
                return await withStore(database => write(database, name, saved, size));
            } catch {
                return 'failed';
            }
        }
    };
};

export {PROJECT_DATA_LIMIT, createProjectDataStore};
export type {ProjectDataStore, SaveResult};
