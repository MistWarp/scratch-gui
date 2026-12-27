import {LOAD, LOADED, SAVE, SAVED} from './page';
import {readDatabase, restoreDatabase, type StoredDatabase} from './snapshot';
import type {SaveResult} from './store';

const GIT_DATABASE = 'mistwarp-git';
const LOAD_WAIT = 10_000;
const SAVE_WAIT = 30_000;
const SHORTEST_REST = 100;
const LONGEST_REST = 5000;
const REST_RATIO = 20;

interface PageMessage {
    type?: unknown;
    name?: unknown;
    databases?: unknown;
    result?: unknown;
}

interface PlayerPage {
    send: (message: object) => void;
    subscribe: (listener: (message: PageMessage) => void) => () => void;
}

interface KeptDatabases {
    flush: () => Promise<void>;
    saveNow: () => void;
}

interface PlayerDatabases {
    factory: IDBFactory;
    databaseClass: {prototype: IDBDatabase};
    eager?: readonly string[];
    ignored?: readonly string[];
    page: PlayerPage;
    warn: (message: string) => void;
}

const pageAnswer = (
    page: PlayerPage, message: object, accepts: (answer: PageMessage) => boolean, wait: number
): Promise<PageMessage | null> => new Promise((resolve, reject) => {
    const timer: {id?: ReturnType<typeof setTimeout>} = {};
    const stop = page.subscribe(answer => {
        if (!accepts(answer)) return;
        clearTimeout(timer.id);
        stop();
        resolve(answer);
    });
    timer.id = setTimeout(() => {
        stop();
        resolve(null);
    }, wait);
    try {
        page.send(message);
    } catch (error) {
        clearTimeout(timer.id);
        stop();
        reject(error instanceof Error ? error : new Error(String(error)));
    }
});

const watchChanges = (
    {factory, databaseClass}: PlayerDatabases, changed: (name: string, deleted: boolean) => void
): void => {
    const {prototype} = databaseClass;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const originalTransaction = prototype.transaction;
    prototype.transaction = function (this: IDBDatabase, ...args: Parameters<IDBDatabase['transaction']>) {
        const transaction = originalTransaction.apply(this, args);
        if (transaction.mode !== 'readonly') {
            transaction.addEventListener('complete', () => {
                changed(this.name, false);
            });
        }
        return transaction;
    };
    const originalDelete = factory.deleteDatabase.bind(factory);
    factory.deleteDatabase = (given: unknown) => {
        const name = String(given);
        const request = originalDelete(name);
        request.addEventListener('success', () => {
            changed(name, true);
        });
        return request;
    };
};

const COMPLETE_WAIT = 20;

const createSaver = (save: (name: string) => Promise<void>) => {
    const waiting = new Set<string>();
    let saving: Promise<void> | null = null;
    let hurry = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const saveWaiting = async (): Promise<void> => {
        const started = performance.now();
        const names = [...waiting];
        waiting.clear();
        for (const name of names) await save(name);
        saving = null;
        timer = setTimeout(() => {
            timer = null;
            if (waiting.size) void run();
        }, hurry ? 0 : Math.min(LONGEST_REST, Math.max(SHORTEST_REST, (performance.now() - started) * REST_RATIO)));
        hurry = false;
    };

    const run = (): Promise<void> => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        saving ??= saveWaiting();
        return saving;
    };

    return {
        changed: (name: string) => {
            waiting.add(name);
            if (!saving && timer === null) timer = setTimeout(() => void run(), 0);
        },
        flush: async () => {
            await new Promise(resolve => setTimeout(resolve, COMPLETE_WAIT));
            if (saving) await saving;
            while (waiting.size) await run();
        },
        saveNow: () => {
            hurry = saving !== null;
            if (waiting.size && !saving) void run();
        }
    };
};

const keepProjectDatabases = async (player: PlayerDatabases): Promise<KeptDatabases> => {
    const {eager = [], factory, ignored = [], page, warn} = player;
    const answer = await pageAnswer(page, {type: LOAD}, ({type}) => type === LOADED, LOAD_WAIT);
    if (!answer || !Array.isArray(answer.databases)) {
        warn('Saved project data could not be loaded, so IndexedDB changes will not be kept this time.');
        return {flush: () => Promise.resolve(), saveNow: () => undefined};
    }
    const unreadable = new Set<string>();
    for (const saved of answer.databases as StoredDatabase[]) {
        try {
            await restoreDatabase(factory, saved);
        } catch {
            unreadable.add(saved.name);
            warn(`The saved IndexedDB database "${saved.name}" could not be read, so it will not be changed.`);
        }
    }
    const save = async (name: string): Promise<void> => {
        if (unreadable.has(name)) return;
        let result: SaveResult = 'failed';
        try {
            const database = await readDatabase(factory, name);
            const saved = await pageAnswer(page, {type: SAVE, name, database},
                message => message.type === SAVED && message.name === name, SAVE_WAIT);
            if (saved) result = saved.result as SaveResult;
        } catch {
            result = 'failed';
        }
        if (result === 'too_large') {
            warn(`The IndexedDB database "${name}" is over the 50 MB a project can keep, so its latest changes will ` +
                'be lost when the page closes.');
        } else if (result === 'unsupported') {
            warn(`The IndexedDB database "${name}" holds a kind of value a project cannot keep, so its latest ` +
                'changes will be lost when the page closes.');
        } else if (result !== 'saved') {
            warn(`The IndexedDB database "${name}" could not be saved.`);
        }
    };
    const saver = createSaver(save);
    watchChanges(player, (name, deleted) => {
        if (name.startsWith(GIT_DATABASE) || ignored.includes(name)) return;
        if (deleted) unreadable.delete(name);
        saver.changed(name);
        if (eager.includes(name)) saver.saveNow();
    });
    return {flush: saver.flush, saveNow: saver.saveNow};
};

export {GIT_DATABASE, keepProjectDatabases};
export type {PageMessage, PlayerDatabases, PlayerPage};
