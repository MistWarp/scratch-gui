import {describe, expect, test} from '@jest/globals';
import {createHash} from 'crypto';
import {deflate} from 'pako';
import {
    HISTORY_LIMIT_CODE, createFolderSize, createHistoryCheck, historyTooLarge
} from '../../../src/modules/project-file/history-limits';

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
const check = (files: ReturnType<typeof pack>[], limits = {}): boolean => {
    const history = createHistoryCheck(limits);
    files.forEach((file, item) => {
        history.add(`.git/objects/pack/pack-${String(item)}.idx`, file.index);
        history.add(`.git/objects/pack/pack-${String(item)}.pack`, file.pack);
    });
    history.finish();
    return true;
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

    test('changes stored on top of each other are accepted', () => {
        const first = change(base.length, copy(100, 200, 2));
        const second = change(first.length, copy(200, 200, 1));
        expect(() => check([pack([base, first, second])])).not.toThrow();
        expect(() => check([pack([base, changeNamed(0, copy(100, 100, 1))])])).not.toThrow();
    });

    test('the size of a changed file counts, not only what is stored', () => {
        const larger = change(base.length, copy(100, 2000, 20));
        expect(() => check([pack([base, larger])], {object: 1000})).toThrow(refused);
        expect(() => check([pack([base, larger])], {object: 2000})).not.toThrow();
        expect(() => check([pack([base, larger])], {deltaSteps: 19})).toThrow(refused);
    });

    test('everything needed to read one object counts together', () => {
        const first = change(base.length, copy(100, 100, 1));
        const second = change(first.length, copy(100, 100, 1));
        expect(() => check([pack([base, first, second])], {chain: 250})).toThrow(refused);
        expect(() => check([pack([base, first, second])], {chainLength: 2})).toThrow(refused);
        expect(() => check([pack([base, first, second])], {chain: 400, chainLength: 3})).not.toThrow();
    });

    test('objects that build on each other in a circle are refused', () => {
        const one = changeNamed(1, copy(100, 100, 1));
        const two = changeNamed(0, copy(100, 100, 1));
        expect(() => check([pack([one, two])])).toThrow(refused);
    });

    test('folders and commits have a smaller limit than files', () => {
        const folder = plain('tree', text('a'.repeat(5000)));
        const file = plain('blob', text('a'.repeat(5000)));
        expect(() => check([pack([folder])], {record: 1000})).toThrow(refused);
        expect(() => check([pack([file])], {record: 1000})).not.toThrow();
        const small = plain('tree', text('a'.repeat(100)));
        const grown = change(small.length, copy(100, 5000, 50));
        expect(() => check([pack([small, grown])], {record: 1000})).toThrow(refused);
    });

    test('the number and total size of the objects are limited', () => {
        expect(() => check([pack([base, base, base])], {packObjects: 2})).toThrow(refused);
        expect(() => check([pack([base, base, base])], {pack: 250})).toThrow(refused);
        expect(() => check([pack([base, base, base])], {pack: 300, packObjects: 3})).not.toThrow();
    });

    test('a change must build on an object the index lists', () => {
        const first = change(base.length, copy(100, 100, 1));
        expect(() => check([pack([base, first], [12 + base.length])])).toThrow('damaged');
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
