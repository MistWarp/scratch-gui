import {describe, expect, test} from '@jest/globals';
import {createHash} from 'crypto';
import {deflate} from 'pako';
import {HISTORY_LIMIT_CODE} from '../../../src/modules/project-file';
import {createFolderSize, createHistoryCheck, createWorkLimit, historyTooLarge} from '../../../src/modules/project-file/history-limits';
import {createHistoryMeasure} from '../../../src/modules/project-file/history-objects';

const text = (value: string): Uint8Array => new Uint8Array(Buffer.from(value));
const join = (...parts: (Uint8Array | number[])[]): Uint8Array => (
    new Uint8Array(Buffer.concat(parts.map(part => Buffer.from(part))))
);
const refused = 'too large to open';
const TYPES = {tree: 2, blob: 3, offset: 6, named: 7};
const header = (type: keyof typeof TYPES, size: number): number[] => {
    const bytes = [(TYPES[type] << 4) | (size & 15)];
    for (let left = size >> 4; left; left >>= 7) {
        bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) | 0x80;
        bytes.push(left & 0x7f);
    }
    return bytes;
};
const variable = (size: number): number[] => (size < 128 ? [size] : [(size & 0x7f) | 0x80, ...variable(size >> 7)]);
const copy = (source: number, target: number, times: number): Uint8Array => (
    join(variable(source), variable(target), ...Array.from({length: times}, () => [0x90, source]))
);
const name = (index: number): string => createHash('sha1').update(String(index))
    .digest('hex');

const pack = (objects: Uint8Array[], starts?: number[]) => {
    const found: number[] = [];
    let at = 12;
    for (const object of objects) {
        found.push(at);
        at += object.byteLength;
    }
    const listed = starts ?? found;
    const index = Buffer.alloc(1032 + (listed.length * 28));
    index.writeUInt32BE(0xff744f63, 0);
    index.writeUInt32BE(2, 4);
    index.writeUInt32BE(listed.length, 1028);
    listed.forEach((start, item) => {
        index.write(name(item), 1032 + (item * 20), 'hex');
        index.writeUInt32BE(start, 1032 + (listed.length * 24) + (item * 4));
    });
    return {pack: join(new Uint8Array(12), ...objects, new Uint8Array(20)), index: new Uint8Array(index)};
};
const check = (files: ReturnType<typeof pack>[], limits = {}): Promise<string> => {
    const history = createHistoryCheck(limits);
    files.forEach((file, item) => {
        history.add(`.git/objects/pack/pack-${String(item)}.idx`, file.index);
        history.add(`.git/objects/pack/pack-${String(item)}.pack`, file.pack);
    });
    return history.finish().then(() => 'accepted');
};
const plain = (type: 'tree' | 'blob', data: Uint8Array): Uint8Array => join(header(type, data.length), deflate(data));
const change = (distance: number, delta: Uint8Array): Uint8Array => (
    join(header('offset', delta.length), [distance], deflate(delta))
);
const changeNamed = (item: number, delta: Uint8Array): Uint8Array => (
    join(header('named', delta.length), new Uint8Array(Buffer.from(name(item), 'hex')), deflate(delta))
);

describe('loose objects', () => {
    const add = (value: string, limits: {object: number; record: number}): boolean => {
        createHistoryCheck(limits).add(`.git/objects/ab/${'c'.repeat(38)}`, deflate(text(value)));
        return true;
    };

    test('an object within its limit is accepted', () => {
        expect(() => add(`blob 5000\0${'a'.repeat(5000)}`, {object: 6000, record: 100})).not.toThrow();
        expect(() => add(`tree 50\0${'a'.repeat(50)}`, {object: 100, record: 100})).not.toThrow();
    });

    test('files and records have their own limits', () => {
        expect(() => add(`blob 5000\0${'a'.repeat(5000)}`, {object: 4000, record: 100})).toThrow(refused);
        expect(() => add(`tree 5000\0${'a'.repeat(5000)}`, {object: 6000, record: 100})).toThrow(refused);
    });
});

describe('packed objects', () => {
    const base = plain('blob', text('a'.repeat(100)));

    test('changes stored on top of each other are accepted', async () => {
        const first = change(base.length, copy(100, 200, 2));
        const second = change(first.length, copy(200, 200, 1));
        await expect(check([pack([base, first, second])])).resolves.toBe('accepted');
        await expect(check([pack([base, changeNamed(0, copy(100, 100, 1))])])).resolves.toBe('accepted');
    });

    test('the size of a changed file counts, not only what is stored', async () => {
        const larger = change(base.length, copy(100, 2000, 20));
        await expect(check([pack([base, larger])], {object: 1000})).rejects.toThrow(refused);
        await expect(check([pack([base, larger])], {object: 2000})).resolves.toBe('accepted');
        await expect(check([pack([base, larger])], {deltaSteps: 19})).rejects.toThrow(refused);
    });

    test('the length of a chain is limited, and its cost is known', async () => {
        const first = change(base.length, copy(100, 150, 2));
        const second = change(first.length, copy(150, 1, 1));
        const file = pack([base, first, second]);
        await expect(check([file], {chainLength: 2})).rejects.toThrow(refused);
        const history = createHistoryCheck({chainLength: 3});
        history.add('.git/objects/pack/a.idx', file.index);
        history.add('.git/objects/pack/a.pack', file.pack);
        await history.finish();
        const [one, two] = [copy(100, 150, 2).length, copy(150, 1, 1).length];
        expect(history.costOf(name(0))).toEqual({peak: 100, work: 200});
        expect(history.costOf(name(1))).toEqual({peak: 250 + one, work: 350 + one});
        expect(history.costOf(name(2))).toEqual({peak: 250 + one, work: 351 + one + two});
        expect(history.costOf(name(9))).toBeNull();
    });

    test('the total work of reading a history is limited', () => {
        const spend = createWorkLimit({work: 100});
        spend({peak: 0, work: 500}, new Uint8Array(40));
        spend({peak: 0, work: 30}, []);
        spend({peak: 10, work: 30}, new Uint8Array(1));
        expect(spend.bind(null, null, new Uint8Array(1))).toThrow(refused);
    });

    test('objects that build on each other in a circle are refused', async () => {
        const one = changeNamed(1, copy(100, 100, 1));
        const two = changeNamed(0, copy(100, 100, 1));
        await expect(check([pack([one, two])])).rejects.toThrow(refused);
    });

    test('folders and commits have a smaller limit than files', async () => {
        const folder = plain('tree', text('a'.repeat(5000)));
        const file = plain('blob', text('a'.repeat(5000)));
        await expect(check([pack([folder])], {record: 1000})).rejects.toThrow(refused);
        await expect(check([pack([file])], {record: 1000})).resolves.toBe('accepted');
        const small = plain('tree', text('a'.repeat(100)));
        const grown = change(small.length, copy(100, 5000, 50));
        await expect(check([pack([small, grown])], {record: 1000})).rejects.toThrow(refused);
    });

    test('the number and total size of the objects are limited', async () => {
        await expect(check([pack([base, base, base])], {packObjects: 2})).rejects.toThrow(refused);
        await expect(check([pack([base, base, base])], {pack: 250})).rejects.toThrow(refused);
        await expect(check([pack([base, base, base])], {pack: 300, packObjects: 3})).resolves.toBe('accepted');
    });

    test('an object needs a known type and a place after the header', async () => {
        await expect(check([pack([base], [0])])).rejects.toThrow('damaged');
        await expect(check([pack([join([0x50], base)])])).rejects.toThrow('damaged');
    });

    test('a pack is checked whatever it is called', async () => {
        const file = pack([plain('blob', text('a'.repeat(5000)))]);
        for (const title of ['pack-1', '', 'a\nb']) {
            const history = createHistoryCheck({object: 1000});
            history.add(`.git/objects/pack/${title}.idx`, file.index);
            history.add(`.git/objects/pack/${title}.pack`, file.pack);
            await expect(history.finish()).rejects.toThrow(refused);
        }
    });

    test('a change must build on an object the index lists', async () => {
        const first = change(base.length, copy(100, 100, 1));
        await expect(check([pack([base, first], [12 + base.length])])).rejects.toThrow('damaged');
    });
});

describe('folders', () => {
    test('files, bytes and depth add up through the folders inside', () => {
        const inside = createFolderSize(1);
        inside.add({bytes: 10});
        inside.add({bytes: 20});
        const outside = createFolderSize();
        outside.add(inside.size);
        outside.add(inside.size);
        expect(outside.size).toEqual({files: 6, bytes: 60, folders: 2});
    });

    test('a folder over any limit is refused', () => {
        const add = (limits: Parameters<typeof createFolderSize>[1], depth = 0): boolean => {
            createFolderSize(depth, limits).add({files: 5, bytes: 50, folders: 3});
            return true;
        };
        expect(() => add({snapshotFiles: 5})).toThrow(refused);
        expect(() => add({snapshot: 49})).toThrow(refused);
        expect(() => add({folders: 3})).toThrow(refused);
        expect(() => add({folders: 3}, 4)).toThrow(refused);
        expect(add({folders: 4, snapshot: 50, snapshotFiles: 6}, 3)).toBe(true);
    });

    test('a refused history can be told apart from a damaged one', () => {
        expect(historyTooLarge()).toMatchObject({code: HISTORY_LIMIT_CODE});
    });
});

describe('reading history', () => {
    const id = (value: string): string => value.repeat(40);
    const store: Record<string, {type: string; object: unknown}> = {
        [id('a')]: {type: 'commit', object: {tree: id('b'), parent: []}},
        [id('b')]: {type: 'tree', object: [{path: 'f', type: 'blob', oid: id('c')}]},
        [id('c')]: {type: 'blob', object: new Uint8Array(3)},
        [id('d')]: {type: 'tag', object: {object: id('a')}},
        [id('e')]: {type: 'tag', object: {object: id('e')}},
        [id('1')]: {type: 'commit', object: {tree: id('A'), parent: []}},
        [id('2')]: {type: 'commit', object: {tree: id('d'), parent: []}},
        [id('3')]: {type: 'commit', object: {tree: id('4'), parent: []}},
        [id('4')]: {type: 'tree', object: [{path: 'f', type: 'tree', oid: id('4')}]},
        [id('6')]: {type: 'commit', object: {tree: id('7'), parent: []}},
        [id('7')]: {
            type: 'tree',
            object: [{path: 'f', type: 'blob', oid: id('c')}, {path: 'g', type: 'blob', oid: id('c')}]
        },
        [id('5')]: {type: 'commit', object: {tree: id('b'), parent: [id('9')]}}
    };
    const readStored = (oid: string) => (
        store[oid] ? Promise.resolve(store[oid]) : Promise.reject(new Error('missing'))
    );
    const measure = (oid: string, options = {}): Promise<string> => (
        createHistoryMeasure(readStored, options).add(oid)
            .then(() => 'measured')
    );

    test('a commit is measured, also through a tag', async () => {
        await expect(measure(id('a'))).resolves.toBe('measured');
        await expect(measure(id('d'))).resolves.toBe('measured');
    });

    test('names and types must be what history needs in that place', async () => {
        for (const oid of ['main', id('A'), id('b'), id('e'), id('1'), id('2')]) {
            await expect(measure(oid)).rejects.toThrow('damaged');
            await expect(measure(oid, {keepIncomplete: true})).rejects.toThrow('damaged');
        }
        await expect(measure(id('3'))).rejects.toThrow(refused);
    });

    test('what a file needs while it is read counts towards its folder', async () => {
        const costOf = () => ({peak: 600 * 1024 * 1024, work: 1});
        await expect(measure(id('a'), {costOf})).resolves.toBe('measured');
        await expect(measure(id('6'), {costOf})).rejects.toThrow(refused);
    });

    test('missing objects are only allowed when asked for', async () => {
        await expect(measure(id('5'))).rejects.toThrow('missing');
        await expect(measure(id('5'), {keepIncomplete: true})).resolves.toBe('measured');
    });
});
