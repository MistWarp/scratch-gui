/** @jest-environment node */
import {beforeEach, expect, jest, test} from '@jest/globals';
import 'fake-indexeddb/auto';
import {IDBFactory} from 'fake-indexeddb';
import {
    GIT_DATABASE, answerPlayer, createMemoryDataStore, createProjectDataStore, keepProjectDatabases,
    type PageMessage, type ProjectDataStore, type StoredDatabase
} from '../../../src/modules/project-data';
import {dataSize} from '../../../src/modules/project-data/size';

const settled = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    request.onsuccess = () => {
        resolve(request.result);
    };
    request.onerror = () => {
        reject(request.error ?? new Error('failed'));
    };
});

interface PlayerLibrary {
    default: IDBFactory;
    IDBDatabase: {prototype: IDBDatabase};
}

const loadPlayerLibrary = (): PlayerLibrary => {
    const loaded: PlayerLibrary[] = [];
    jest.isolateModules(() => {
        loaded.push(jest.requireActual<PlayerLibrary>('fake-indexeddb'));
    });
    const [library] = loaded;
    if (!library) throw new Error('fake-indexeddb did not load');
    return library;
};

let pageFactory: IDBFactory;
let warnings: string[];

beforeEach(() => {
    pageFactory = new IDBFactory();
    warnings = [];
});

const visit = async (
    store: Pick<ProjectDataStore, 'load' | 'save'> = createProjectDataStore('p1', {factory: pageFactory})
) => {
    const {default: factory, IDBDatabase: databaseClass} = loadPlayerLibrary();
    const listeners = new Set<(message: PageMessage) => void>();
    const answers: PageMessage[] = [];
    const sent = jest.fn();
    const {flush, saveNow} = await keepProjectDatabases({
        factory,
        databaseClass,
        warn: message => {
            warnings.push(message);
        },
        page: {
            send: message => {
                const copy = structuredClone(message);
                sent(copy);
                void answerPlayer(store, copy, answer => {
                    answers.push(answer);
                    for (const listener of [...listeners]) listener(answer);
                });
            },
            subscribe: listener => {
                listeners.add(listener);
                return () => listeners.delete(listener);
            }
        }
    });
    const saves = async (count: number) => {
        while (answers.filter(({type}) => type === 'mw:data-saved').length < count) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
    };
    return {factory, flush, saveNow, saves, sent};
};

const openGame = (factory: IDBFactory, version = 1) => {
    const request = factory.open('game', version);
    request.onupgradeneeded = () => {
        request.result.createObjectStore('files');
        const scores = request.result.createObjectStore('scores', {keyPath: 'id', autoIncrement: true});
        scores.createIndex('byName', 'name', {unique: true});
        scores.createIndex('byTag', 'tags', {multiEntry: true});
    };
    return settled(request);
};

const write = (database: IDBDatabase, name: string, value: unknown, key?: IDBValidKey) => {
    const store = database.transaction(name, 'readwrite').objectStore(name);
    return settled(store.put(value, key));
};

const read = (database: IDBDatabase, name: string, key: IDBValidKey): Promise<unknown> => {
    const store = database.transaction(name).objectStore(name);
    return settled(store.get(key));
};

test('a project finds its databases again on the next visit', async () => {
    const first = await visit();
    const game = await openGame(first.factory, 3);
    await write(game, 'files', new Uint8Array([1, 2, 3]).buffer, 'level');
    await write(game, 'files', {when: new Date(5), words: new Map([['a', new Set([1])]])}, ['x', 2]);
    await write(game, 'scores', {name: 'mist', tags: ['fast', 'first']});
    first.saveNow();
    await first.saves(2);

    const second = await visit();
    expect(await second.factory.databases()).toEqual([{name: 'game', version: 3}]);
    const again = await openGame(second.factory, 3);
    expect(new Uint8Array(await read(again, 'files', 'level') as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
    const details = await read(again, 'files', ['x', 2]) as {when: Date; words: Map<string, Set<number>>};
    expect(details.when.getTime()).toBe(5);
    expect([...details.words.get('a') ?? []]).toEqual([1]);
    const scores = again.transaction('scores').objectStore('scores');
    expect(scores.keyPath).toBe('id');
    expect(await settled(scores.index('byName').get('mist'))).toEqual({id: 1, name: 'mist', tags: ['fast', 'first']});
    expect(await settled(scores.index('byTag').count('fast'))).toBe(1);
    expect(scores.index('byName').unique).toBe(true);
    expect(await write(again, 'scores', {name: 'milo', tags: []})).toBe(2);
});

test('an upgrade on a later visit starts from the saved version', async () => {
    const first = await visit();
    (await openGame(first.factory, 1)).close();
    await first.saves(1);
    const second = await visit();
    const request = second.factory.open('game', 2);
    const versions: number[] = [];
    request.onupgradeneeded = event => {
        versions.push(event.oldVersion);
    };
    await settled(request);
    expect(versions).toEqual([1]);
});

test('deleting a database deletes what was kept', async () => {
    const first = await visit();
    (await openGame(first.factory)).close();
    await first.saves(1);
    await settled(first.factory.deleteDatabase('game'));
    first.saveNow();
    await first.saves(2);
    expect(await (await visit()).factory.databases()).toEqual([]);
});

test('reading and cancelled writes save nothing', async () => {
    const {factory, saves, sent, saveNow} = await visit();
    const game = await openGame(factory);
    await saves(1);
    sent.mockClear();
    await read(game, 'files', 'level');
    const transaction = game.transaction('files', 'readwrite');
    transaction.objectStore('files').put('x', 'level');
    const cancelled = new Promise(resolve => {
        transaction.onabort = resolve;
    });
    transaction.abort();
    await cancelled;
    saveNow();
    await new Promise(resolve => setTimeout(resolve, 600));
    expect(sent).not.toHaveBeenCalled();
});

test('many quick writes are sent together, ending with the last one', async () => {
    const first = await visit();
    const game = await openGame(first.factory);
    await first.saves(1);
    first.sent.mockClear();
    for (let i = 0; i < 100; i++) await write(game, 'files', i, 'count');
    await first.saves(2);
    await new Promise(resolve => setTimeout(resolve, 700));
    expect(first.sent.mock.calls.length).toBeLessThan(4);
    const second = await visit();
    expect(await read(await openGame(second.factory), 'files', 'count')).toBe(99);
});

test('a project over its limit keeps its last save and hears about it', async () => {
    const store = createProjectDataStore('p1', {factory: pageFactory, limit: 5000});
    const first = await visit(store);
    const game = await openGame(first.factory);
    await write(game, 'files', 'small', 'save');
    first.saveNow();
    await first.saves(2);
    await write(game, 'files', 'x'.repeat(5000), 'big');
    first.saveNow();
    await first.saves(3);
    expect(warnings.join()).toContain('over the 50 MB');
    const again = await openGame((await visit(store)).factory);
    expect(await read(again, 'files', 'save')).toBe('small');
    expect(await read(again, 'files', 'big')).toBeUndefined();
});

test('the limit covers every database of a project, and only that project', async () => {
    const saved = (name: string, size: number): StoredDatabase => ({
        name,
        version: 1,
        stores: [{
            name: 's', keyPath: null, autoIncrement: false, indexes: [], keys: [1], values: [new ArrayBuffer(size)]
        }]
    });
    const one = createProjectDataStore('p1', {factory: pageFactory, limit: 5000});
    const two = createProjectDataStore('p2', {factory: pageFactory, limit: 5000});
    expect(await one.save('a', saved('a', 3000))).toBe('saved');
    expect(await one.save('b', saved('b', 3000))).toBe('too_large');
    expect(await one.save('a', saved('a', 3500))).toBe('saved');
    expect(await two.save('b', saved('b', 3000))).toBe('saved');
    await one.save('a', null);
    expect(await one.save('b', saved('b', 3000))).toBe('saved');
    expect((await one.load()).map(({name}) => name)).toEqual(['b']);
    expect((await two.load()).map(({name}) => name)).toEqual(['b']);
});

test('nothing is overwritten when the kept data could not be loaded', async () => {
    const save = jest.fn<ProjectDataStore['save']>();
    const {factory, sent} = await visit({load: () => Promise.reject(new Error('blocked')), save});
    const game = await openGame(factory);
    await write(game, 'files', 1, 'a');
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(sent).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    expect(warnings).toHaveLength(1);
});

test('a damaged database is left as it is while the others work', async () => {
    const store = createProjectDataStore('p1', {factory: pageFactory});
    await store.save('broken', {name: 'broken', version: 1, stores: 'nope'} as unknown as StoredDatabase);
    const first = await visit(store);
    (await openGame(first.factory)).close();
    await first.saves(1);
    const names = async () => (await store.load()).map(({name}) => name);
    expect(await names()).toEqual(['broken', 'game']);
    expect(warnings.join()).toContain('"broken"');
    await settled(first.factory.deleteDatabase('broken'));
    await first.saves(2);
    expect(await names()).toEqual(['game']);
});

test('messages that are not about databases are ignored', async () => {
    const reply = jest.fn();
    const store = createProjectDataStore('p1', {factory: pageFactory});
    await answerPlayer(store, {type: 'mw:data-other'}, reply);
    await answerPlayer(store, {type: 'mw:data-save', name: 5}, reply);
    expect(reply).not.toHaveBeenCalled();
});

test('automatic ids carry on after the newest record was deleted', async () => {
    const first = await visit();
    const game = await openGame(first.factory);
    for (const name of ['a', 'b', 'c']) await write(game, 'scores', {name});
    const store = game.transaction('scores', 'readwrite').objectStore('scores');
    await settled(store.clear());
    first.saveNow();
    await first.saves(2);
    await new Promise(resolve => setTimeout(resolve, 300));
    const again = await openGame((await visit()).factory);
    expect(await write(again, 'scores', {name: 'd'})).toBe(4);
});

test('a database stuck behind an unfinished delete does not stop the others', async () => {
    const first = await visit();
    const stuck = await openGame(first.factory);
    await first.saves(1);
    await write(stuck, 'files', 1, 'a');
    first.factory.deleteDatabase('game');
    const other = first.factory.open('other', 1);
    await settled(other);
    await first.saves(2);
    expect((await createProjectDataStore('p1', {factory: pageFactory}).load()).map(({name}) => name)).toContain('other');
}, 15000);

const holding = (value: unknown) => ({name: 'x', version: 1, stores: [], value}) as unknown as StoredDatabase;

test.each([
    ['named array properties', Object.assign([], {hidden: 'x'.repeat(6000)})],
    ['a file name', new File([], 'x'.repeat(6000))],
    ['a file type', new Blob([], {type: 'x'.repeat(6000)})],
    ['an error message', new Error('x'.repeat(6000))],
    ['an error cause', new Error('x', {cause: 'x'.repeat(6000)})],
    ['a regular expression', new RegExp('x'.repeat(6000))],
    ['a small view of a big buffer', new Uint8Array(new ArrayBuffer(12000), 0, 1)]
])('%s counts towards the limit', async (_, value) => {
    const store = createProjectDataStore('p1', {factory: pageFactory, limit: 10000});
    expect(await store.save('x', holding(value))).toBe('too_large');
});

test('values that cannot be measured are not kept', async () => {
    const store = createProjectDataStore('p1', {factory: pageFactory});
    expect(await store.save('x', holding(new DOMException('x')))).toBe('unsupported');
});

test('an array that only claims to be huge is measured at once', () => {
    const sparse: unknown[] = [];
    sparse.length = (2 ** 32) - 1;
    const started = performance.now();
    expect(dataSize(sparse)).toBeLessThan(100);
    expect(performance.now() - started).toBeLessThan(1000);
});

test.each([
    ['array', () => Array.from({length: 3e6}, () => 1)],
    ['map', () => new Map(Array.from({length: 2e6}, (_, i) => [i, i]))],
    ['set', () => new Set(Array.from({length: 4e6}, (_, i) => i))]
])('an oversized %s is refused without unpacking it', (_, make) => {
    const value = make();
    const flat = jest.spyOn(Array.prototype, 'flat');
    expect(dataSize(value, 50 * 1024 * 1024)).toBeGreaterThan(50 * 1024 * 1024);
    expect(flat).not.toHaveBeenCalled();
    flat.mockRestore();
});

test('a database deleted by a number is forgotten too', async () => {
    const first = await visit();
    const request = first.factory.open('5', 1);
    (await settled(request)).close();
    await first.saves(1);
    await settled(first.factory.deleteDatabase(5 as unknown as string));
    await first.saves(2);
    expect(await createProjectDataStore('p1', {factory: pageFactory}).load()).toEqual([]);
});

test('a browser without IndexedDB still answers the player', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    Reflect.deleteProperty(globalThis, 'indexedDB');
    const store = createProjectDataStore('p1');
    await expect(store.load()).rejects.toThrow('indexedDB');
    expect(await store.save('a', null)).toBe('failed');
    if (original) Object.defineProperty(globalThis, 'indexedDB', original);
});

test('the git databases MistWarp makes for itself are not kept', async () => {
    const first = await visit();
    const make = async (name: string) => {
        const request = first.factory.open(name, 1);
        (await settled(request)).close();
    };
    await make(GIT_DATABASE);
    await make(`${GIT_DATABASE}-1-abc_lock`);
    await make('iris');
    await first.saves(1);
    const kept = await createProjectDataStore('p1', {factory: pageFactory}).load();
    expect(kept.map(({name}) => name)).toEqual(['iris']);
});

test('data of links shares one limit, and the oldest goes first', async () => {
    let time = 0;
    const open = (projectId: string) => createProjectDataStore(projectId, {
        factory: pageFactory, database: 'links', now: () => ++time, shared: {prefix: 'from:', limit: 5000}
    });
    const text = 'x'.repeat(1000);
    const save = (projectId: string) => open(projectId).update('entries', () => ({text}));
    for (const project of ['project:mine', 'from:1', 'from:2']) expect(await save(project)).toBe('saved');
    expect(await save('from:1')).toBe('saved');
    expect(await save('from:3')).toBe('saved');
    expect(await open('from:2').read('entries')).toBeUndefined();
    for (const project of ['project:mine', 'from:1', 'from:3']) {
        expect(await open(project).read('entries')).toEqual({text});
    }
});

test('data that is not saved yet has the same limits, and a database cannot pose as another', async () => {
    const store = createMemoryDataStore(1000);
    expect(await store.update('a', () => ({text: 'x'.repeat(300)}))).toBe('saved');
    expect(await store.update('b', () => ({text: 'x'.repeat(300)}))).toBe('too_large');
    const reply = jest.fn();
    const database = {name: ['x'], version: 1, stores: []};
    await answerPlayer(store, {type: 'mw:data-save', name: 'x', database}, reply);
    expect(reply).toHaveBeenCalledWith(expect.objectContaining({result: 'failed'}));
});

test('flushing waits until every change is saved, also while the saver rests', async () => {
    const {factory, flush} = await visit();
    const game = await openGame(factory);
    await write(game, 'files', 'one', 'level');
    await flush();
    await write(game, 'files', 'two', 'level');
    await flush();
    const [kept] = await createProjectDataStore('p1', {factory: pageFactory}).load();
    expect(kept?.stores.find(({name}) => name === 'files')?.values).toEqual(['two']);
});

test('flushing ends while a project keeps writing, and leaves the rest to the saver', async () => {
    const {factory, flush, sent} = await visit();
    const game = await openGame(factory);
    const busy = {on: true};
    const writing = (async () => {
        for (let turn = 0; busy.on; turn++) await write(game, 'files', turn, 'level');
    })();
    await flush();
    busy.on = false;
    await writing;
    const saves = sent.mock.calls.filter(([message]) => (message as {type: string}).type === 'mw:data-save');
    expect(saves.length).toBeLessThanOrEqual(2);
});
