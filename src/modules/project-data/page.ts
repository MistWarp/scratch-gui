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

const answerPlayer = async (
    store: Pick<ProjectDataStore, 'load' | 'save'>, message: PlayerMessage, reply: Reply
): Promise<void> => {
    if (message.type === LOAD) {
        const databases = await store.load().catch(() => null);
        reply({type: LOADED, databases});
        return;
    }
    if (message.type !== SAVE || typeof message.name !== 'string') return;
    const database = typeof message.database === 'object' ? message.database as StoredDatabase | null : null;
    const isNamed = database === null || database.name === message.name;
    const result = isNamed ? await store.save(message.name, database) : 'failed';
    reply({type: SAVED, name: message.name, result});
};

export {LOAD, LOADED, SAVE, SAVED, answerPlayer};
export type {PlayerMessage};
