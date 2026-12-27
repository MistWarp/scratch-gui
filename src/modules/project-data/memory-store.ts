import {dataSize} from './size';
import type {StoredDatabase} from './snapshot';
import {NAME_LIMIT, PROJECT_DATA_LIMIT, type Change, type ProjectDataStore, type SaveResult} from './store';

const createMemoryDataStore = (limit = PROJECT_DATA_LIMIT): ProjectDataStore => {
    const values = new Map<string, unknown>();
    const sizes = new Map<string, number>();

    const update = (name: string, change: Change): Promise<SaveResult> => {
        const saved = change(values.get(name));
        if (!saved) {
            values.delete(name);
            sizes.delete(name);
            return Promise.resolve('saved');
        }
        const size = dataSize([name, saved], limit);
        if (size === Infinity) return Promise.resolve('unsupported');
        const total = [...sizes.values()].reduce((sum, bytes) => sum + bytes, 0) - (sizes.get(name) ?? 0) + size;
        if (name.length > NAME_LIMIT || total > limit) return Promise.resolve('too_large');
        values.set(name, saved);
        sizes.set(name, size);
        return Promise.resolve('saved');
    };

    return {
        clear: () => {
            values.clear();
            sizes.clear();
            return Promise.resolve();
        },
        load: () => Promise.resolve([...values.values()] as StoredDatabase[]),
        read: name => Promise.resolve(values.get(name)),
        save: (name, saved) => update(name, () => saved),
        update
    };
};

export {createMemoryDataStore};
