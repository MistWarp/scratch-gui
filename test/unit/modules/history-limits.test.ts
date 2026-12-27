import {describe, expect, test} from '@jest/globals';
import {createHash} from 'crypto';
import {deflate} from 'pako';
import {isTooLarge} from '../../../src/modules/project-file';
import {
    checkBranchCount, createCommitList, createFolderSize, checkHistoryPaths, createHistoryCheck, createTextLimit,
    createTurns, createWorkLimit,
    historyTooLarge,
    measureEntries
} from '../../../src/modules/project-file/history-limits';
import {createHistoryMeasure} from '../../../src/modules/project-file/history-objects';

const text = (value: string): Uint8Array => new Uint8Array(Buffer.from(value));
const join = (...parts: (Uint8Array | number[])[]): Uint8Array => (
    new Uint8Array(Buffer.concat(parts.map(part => Buffer.from(part))))
);
const refused = 'very large';
const TYPES = {commit: 1, tree: 2, blob: 3, offset: 6, named: 7};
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

const pack = (objects: Uint8Array[], starts?: number[], first = 0) => {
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
        index.write(name(first + item), 1032 + (item * 20), 'hex');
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
const plain = (type: 'commit' | 'tree' | 'blob', data: Uint8Array): Uint8Array => join(header(type, data.length), deflate(data));
const change = (distance: number, delta: Uint8Array): Uint8Array => (
    join(header('offset', delta.length), [distance], deflate(delta))
);
const changeNamed = (item: number, delta: Uint8Array): Uint8Array => (
    join(header('named', delta.length), new Uint8Array(Buffer.from(name(item), 'hex')), deflate(delta))
);

describe('loose objects', () => {
    const add = (value: string, limits: {object: number; commit: number; folder?: number}): boolean => {
        createHistoryCheck(limits).add(`.git/objects/ab/${'c'.repeat(38)}`, deflate(text(value)));
        return true;
    };

    test('an object within its limit is accepted', () => {
        expect(() => add(`blob 5000\0${'a'.repeat(5000)}`, {object: 6000, commit: 100})).not.toThrow();
        expect(() => add(`tree 50\0${'a'.repeat(50)}`, {object: 100, commit: 40, folder: 100})).not.toThrow();
    });

    test('files and records have their own limits', () => {
        expect(() => add(`blob 5000\0${'a'.repeat(5000)}`, {object: 4000, commit: 100})).toThrow(refused);
        expect(() => add(`tree 5000\0${'a'.repeat(5000)}`, {object: 6000, commit: 6000, folder: 100})).toThrow(refused);
        expect(() => add(`commit 5000\0${'a'.repeat(5000)}`, {object: 6000, commit: 100, folder: 6000})).toThrow(refused);
    });
});

test('nothing can be stored inside an object', () => {
    const add = (path: string): boolean => {
        createHistoryCheck().add(path, text('a'));
        return true;
    };
    const object = `.git/objects/ab/${'c'.repeat(38)}`;
    expect(() => add(`${object}/file`)).toThrow('damaged');
    expect(() => add(`${object}/more/file`)).toThrow('damaged');
    expect(add(`${object}c/file`)).toBe(true);
    expect(add(object)).toBe(true);
});

describe('the paths of a history', () => {
    const object = `.git/objects/ab/${'c'.repeat(38)}`;

    test.each([
        '.git/objects', '.git/objects/ab', '.git/objects/pack', '.git/refs', '.git/refs/heads', '.git/logs',
        '.git/HEAD/file', '.git/index/file', `${object}/file`, '.git/objects/a\0b'
    ])('%j is refused', path => {
        expect(() => checkHistoryPaths(['project.json', path], 'main')).toThrow('damaged');
    });

    test('a file cannot also be a folder', () => {
        expect(() => checkHistoryPaths(['.git/other', '.git/other.txt', '.git/other/a/b'], 'main')).toThrow('damaged');
        expect(() => checkHistoryPaths(['.git/refs/tags/a/b', '.git/refs/tags/a'], 'main')).toThrow('damaged');
    });

    test('ordinary paths all stay', () => {
        const paths = [
            'project.json', 'a', 'a/b', '.gitignore', '.git/HEAD', '.git/config', '.git/index', '.git/packed-refs',
            object, `.git/objects/ab/${'d'.repeat(38)}`, '.git/objects/info/packs', '.git/objects/pack/pack-1.pack',
            '.git/refs/heads/main', '.git/refs/heads/main-2', '.git/refs/heads/new/one', '.git/refs/heads/new/two',
            '.git/refs/remotes/origin/main', '.git/refs/tags/main', '.git/logs/HEAD', '.git/logs/refs/heads/main'
        ];
        expect(checkHistoryPaths(paths, 'main').size).toBe(0);
        expect(checkHistoryPaths([], 'main').size).toBe(0);
    });

    test.each([
        ['one', {'one/two': 'one-two', 'one/two/three': 'one-two-three'}],
        ['one/two', {'one': 'one-2', 'one/two/three': 'one-two-three'}],
        ['other', {'one/two': 'one-two', 'one/two/three': 'one-two-three'}]
    ])('with %s open, a branch inside another branch gets a free name', (branch, moved) => {
        const ref = (branchName: string): string => `.git/refs/heads/${branchName}`;
        expect(checkHistoryPaths(['one', 'one/two', 'one/two/three', 'other'].map(ref), branch)).toEqual(
            new Map(Object.entries(moved).map(([from, to]) => [ref(from), ref(to)]))
        );
    });

    test('a free name is one that no branch uses', () => {
        const refs = ['a', 'a/b', 'a-b', 'a-b-2/c'].map(ref => `.git/refs/heads/${ref}`);
        expect(checkHistoryPaths(refs, 'a')).toEqual(new Map([[refs[1], '.git/refs/heads/a-b-3']]));
    });
});

test('settings with very long lines are refused', () => {
    const add = (path: string, value: string): boolean => {
        createHistoryCheck().add(path, text(value));
        return true;
    };
    expect(add('.git/config', `[core]\n\tbare = false\n${'\turl = a\n'.repeat(1000)}`)).toBe(true);
    expect(add('.git/description', ' '.repeat(5000))).toBe(true);
    expect(() => add('.git/config', `[core]\n\turl = a${' '.repeat(5000)}b`)).toThrow(refused);
    expect(() => add('.git/config', '\n'.repeat(300000))).toThrow(refused);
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
        const costs = [0, 1, 2].map(item => history.costOf(name(item)));
        const [one, two] = [copy(100, 150, 2).length, copy(150, 1, 1).length];
        const peaks = costs.map(cost => cost?.peak ?? 0);
        expect(peaks).toEqual([4096 + 100, (4096 * 2) + 100, (4096 * 3) + 100]);
        const works = costs.map(cost => cost?.work ?? 0);
        expect((works[1] ?? 0) - (works[0] ?? 0)).toBeGreaterThan(16384 + 150 + one + (2 * 64));
        expect((works[2] ?? 0) - (works[1] ?? 0)).toBeGreaterThan(16384 + 1 + two + 64);
        expect(history.costOf(name(9))).toBeNull();
        await expect(check([file], {objectWork: works[1]})).rejects.toThrow(refused);
        await expect(check([file], {objectWork: works[2]})).resolves.toBe('accepted');
    });

    test('the changes of a whole chain are counted together', async () => {
        const first = change(base.length, copy(100, 200, 12));
        const second = change(first.length, copy(200, 200, 12));
        const next = change(base.length + first.length, copy(100, 200, 12));
        await expect(check([pack([base, first, second])], {deltaSteps: 23})).rejects.toThrow(refused);
        await expect(check([pack([base, first, second])], {deltaSteps: 24})).resolves.toBe('accepted');
        await expect(check([pack([base, first, next])], {deltaSteps: 12})).resolves.toBe('accepted');
    });

    test('the work of reading is counted before an object is read, and also when that fails', () => {
        const known = {peak: 1, work: 50000, loose: 0, stored: 0};
        expect(() => {
            createWorkLimit({work: 60000}).before(known);
        }).toThrow(refused);
        const failed = createWorkLimit({work: 80000});
        const missing = {peak: 0, work: 0, loose: 40000, stored: 0};
        failed.before(missing);
        failed.after(missing);
        failed.before(missing);
        expect(() => {
            failed.after(missing);
        }).toThrow(refused);
        const read = createWorkLimit({work: 30000});
        read.before(null);
        expect(() => {
            read.after(null, new Uint8Array(20000));
        }).toThrow(refused);
        const small = createWorkLimit({work: 40000});
        expect(() => {
            small.after({peak: 0, work: 0, loose: 0, stored: 50000}, new Uint8Array(1));
        }).toThrow(refused);
        const folder = createWorkLimit({work: 40000});
        folder.after(null, new Array(10));
        expect(() => {
            folder.after(null, new Array(10));
        }).toThrow(refused);
    });

    test('objects that share bytes are refused', async () => {
        const inner = plain('blob', text('a'));
        const stored = join([0, inner.length, 0, 255 - inner.length, 255], inner);
        const outer = join(header('blob', inner.length), [0x78, 0x01], stored, deflate(text('b')).subarray(2));
        const start = 12 + outer.length - deflate(text('b')).length + 2 - inner.length;
        await expect(check([pack([outer], [12])])).resolves.toBe('accepted');
        await expect(check([pack([outer], [start])])).resolves.toBe('accepted');
        await expect(check([pack([outer], [12, start])])).rejects.toThrow('damaged');
    });

    test('objects that build on each other in a circle are refused', async () => {
        const one = changeNamed(1, copy(100, 100, 1));
        const two = changeNamed(0, copy(100, 100, 1));
        await expect(check([pack([one, two])])).rejects.toThrow(refused);
    });

    test('folders and commits have a smaller limit than files', async () => {
        const folder = plain('tree', text('a'.repeat(5000)));
        const file = plain('blob', text('a'.repeat(5000)));
        await expect(check([pack([folder])], {folder: 1000})).rejects.toThrow(refused);
        await expect(check([pack([plain('commit', text('a'.repeat(5000)))])], {commit: 1000})).rejects.toThrow(refused);
        await expect(check([pack([file])], {commit: 1000, folder: 1000})).resolves.toBe('accepted');
        const small = plain('tree', text('a'.repeat(100)));
        const grown = change(small.length, copy(100, 5000, 50));
        await expect(check([pack([small, grown])], {folder: 1000})).rejects.toThrow(refused);
    });

    test('the number and total size of the objects are limited', async () => {
        await expect(check([pack([base, base, base])], {packObjects: 2})).rejects.toThrow(refused);
        await expect(check([pack([base, base, base])], {pack: 250})).rejects.toThrow(refused);
        await expect(check([pack([base, base, base])], {pack: 300, packObjects: 3})).resolves.toBe('accepted');
        const two = [pack([base, base]), pack([base, base])];
        await expect(check(two, {packObjects: 3})).rejects.toThrow(refused);
        await expect(check(two, {packs: 1})).rejects.toThrow(refused);
        await expect(check(two, {packObjects: 4, packs: 2})).resolves.toBe('accepted');
    });

    test('an object has one name and a name has one object', async () => {
        await expect(check([pack([base], [12, 12])])).rejects.toThrow('damaged');
        const twice = pack([base, base]);
        twice.index.copyWithin(1052, 1032, 1052);
        await expect(check([twice])).rejects.toThrow('damaged');
    });

    test('looking for the base of a change in other packs is limited', async () => {
        const files = [pack([base]), pack([changeNamed(0, copy(100, 100, 1))], [12], 1)];
        await expect(check(files, {baseSearches: 0})).rejects.toThrow(refused);
        await expect(check(files, {baseSearches: 1})).resolves.toBe('accepted');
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
    test('files, bytes, paths and depth add up through the folders inside', () => {
        const inside = createFolderSize({peak: 100, work: 7});
        inside.add('a', {bytes: 10, work: 1});
        inside.add('bc', {bytes: 20});
        expect(inside.size).toEqual({files: 2, bytes: 142, work: 8, folders: 1, path: 3});
        const outside = createFolderSize();
        outside.add('x', inside.size);
        outside.add('y', inside.size);
        expect(outside.size).toEqual({files: 6, bytes: 308, work: 16, folders: 2, path: 5});
    });

    test('a folder over any limit is refused', () => {
        const add = (limits: Parameters<typeof createFolderSize>[1]): boolean => {
            createFolderSize({}, limits).add('a', {files: 5, bytes: 26, work: 9, folders: 3, path: 8});
            return true;
        };
        expect(() => add({snapshotFiles: 5})).toThrow(refused);
        expect(() => add({snapshot: 49})).toThrow(refused);
        expect(() => add({snapshotWork: 8})).toThrow(refused);
        expect(() => add({folders: 3})).toThrow(refused);
        expect(() => add({path: 9})).toThrow(refused);
        expect(add({folders: 4, snapshot: 50, snapshotFiles: 6, snapshotWork: 9, path: 10})).toBe(true);
    });

    test('the entries of folders that are open together are limited', () => {
        expect(measureEntries(['ab', 'c'], 0, 0)).toBe(515);
        expect(measureEntries(['ab', 'c'], 3, 10, {openFolders: 525, folders: 3, snapshotFiles: 2, path: 2})).toBe(515);
        expect(() => measureEntries(['ab', 'c'], 0, 10, {openFolders: 524})).toThrow(refused);
        expect(() => measureEntries([], 4, 0, {folders: 3})).toThrow(refused);
        expect(() => measureEntries(['ab', 'c'], 0, 0, {snapshotFiles: 1})).toThrow(refused);
        expect(() => measureEntries(['ab', 'c'], 0, 0, {path: 1})).toThrow(refused);
    });

    test('commits are listed once, and their number is limited', () => {
        const commits = createCommitList({parents: 3, commits: 3});
        commits.add(['a', 'a', 'b']);
        commits.add(['b', 'a']);
        expect([commits.next(), commits.next(), commits.next()]).toEqual(['b', 'a', undefined]);
        expect(() => {
            commits.add(['a', 'a', 'a', 'a']);
        }).toThrow(refused);
        expect(() => {
            commits.add(['c', 'd']);
        }).toThrow(refused);
        const countText = createTextLimit({commitText: 30});
        countText({message: 'aaaa'});
        expect(() => {
            countText({message: 'aaaa'});
        }).toThrow(refused);
        expect(() => {
            checkBranchCount(4, {branches: 3});
        }).toThrow(refused);
    });

    test('a refused history can be told apart from a damaged one', () => {
        expect(isTooLarge(historyTooLarge())).toBe(true);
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
        const costOf = (oid: string) => ({peak: oid === id('c') ? 600 * 1024 * 1024 : 0, work: 1, loose: 0, stored: 0});
        await expect(measure(id('a'), {costOf})).resolves.toBe('measured');
        await expect(measure(id('6'), {costOf})).rejects.toThrow(refused);
    });

    test('missing objects are only allowed when asked for', async () => {
        await expect(measure(id('5'))).rejects.toThrow('missing');
        await expect(measure(id('5'), {keepIncomplete: true})).resolves.toBe('measured');
    });
});

test('turns wait for busy work, even when it fails, and keep their order', async () => {
    const busy = new Set<Promise<unknown>>();
    const takeTurn = createTurns(busy);
    const seen: string[] = [];
    let fail = (): void => undefined;
    const work = new Promise((_resolve, reject) => {
        fail = () => {
            busy.delete(work);
            reject(new Error('Cannot read'));
        };
    });
    busy.add(work);
    const turns = ['first', 'second'].map(async turn => {
        await takeTurn();
        seen.push(turn);
    });
    await new Promise(resolve => {
        setTimeout(resolve, 20);
    });
    expect(seen).toEqual([]);
    fail();
    await Promise.all(turns);
    expect(seen).toEqual(['first', 'second']);
});
