import {local} from '../modules/storage';

export const EMBED_STORAGE_PREFIX = 'mw:embed-storage:';
export const EMBED_STORAGE_SEED_LIMIT = 48000;

export const storedSize = (name, value) => (
    new URLSearchParams([['', JSON.stringify({[name]: value})]]).toString().length
);

const savedSizes = prefix => {
    const sizes = new Map();
    for (const key of local.keys()) {
        if (!key.startsWith(prefix)) continue;
        const name = key.slice(prefix.length);
        sizes.set(name, storedSize(name, local.readString(key) || ''));
    }
    return sizes;
};

export const createProjectStorage = projectId => {
    const prefix = `${EMBED_STORAGE_PREFIX}${projectId}:`;
    let sizes;
    let total;
    const refresh = () => {
        sizes = savedSizes(prefix);
        total = [...sizes.values()].reduce((sum, size) => sum + size, 0);
    };
    refresh();
    const forget = name => {
        total -= sizes.get(name) || 0;
        sizes.delete(name);
    };
    return {
        refresh,
        set (name, value) {
            if (value.length > EMBED_STORAGE_SEED_LIMIT && value.length >= (sizes.get(name) || 0)) return false;
            const size = storedSize(name, value);
            const next = total - (sizes.get(name) || 0) + size;
            if (next > EMBED_STORAGE_SEED_LIMIT && next > total) return false;
            if (!local.writeString(prefix + name, value)) return false;
            sizes.set(name, size);
            total = next;
            return true;
        },
        remove (name) {
            local.remove(prefix + name);
            forget(name);
        },
        clear () {
            for (const name of savedSizes(prefix).keys()) local.remove(prefix + name);
            sizes.clear();
            total = 0;
        }
    };
};
