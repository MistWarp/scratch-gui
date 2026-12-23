import type {StoredDatabase} from './snapshot';
import type {ProjectDataStore} from './store';

const LOAD = 'mw:data-load';
const LOADED = 'mw:data-loaded';
const SAVE = 'mw:data-save';
const SAVED = 'mw:data-saved';

interface PlayerMessage {
    type?: unknown;
    name?: unknown;
    database?: unknown;
}

type Reply = (message: object) => void;

const answerPlayer = async (store: ProjectDataStore, message: PlayerMessage, reply: Reply): Promise<void> => {
    if (message.type === LOAD) {
        const databases = await store.load().catch(() => null);
        reply({type: LOADED, databases});
        return;
    }
    if (message.type !== SAVE || typeof message.name !== 'string') return;
    const database = typeof message.database === 'object' ? message.database as StoredDatabase | null : null;
    reply({type: SAVED, name: message.name, result: await store.save(message.name, database)});
};

export {LOAD, LOADED, SAVE, SAVED, answerPlayer};
export type {PlayerMessage};
