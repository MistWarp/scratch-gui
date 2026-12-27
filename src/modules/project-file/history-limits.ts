import {Inflate} from 'pako';
import {MAX_MWP_UNCOMPRESSED_BYTES} from './archive';
import {tooLarge} from './size-limits';

const MEGABYTE = 1024 * 1024;
export const MAX_HISTORY_PATH = 4096;
const RECORD_BYTES = MEGABYTE;
const LIMITS = {
    object: MAX_MWP_UNCOMPRESSED_BYTES,
    folder: 16 * MEGABYTE,
    record: RECORD_BYTES,
    commit: MEGABYTE / 16,
    commitText: 64 * MEGABYTE,
    config: MEGABYTE / 4,
    configLine: 2048,
    index: 16 * MEGABYTE,
    settings: 64 * MEGABYTE,
    work: 65536 * MEGABYTE,
    snapshotWork: 16384 * MEGABYTE,
    objectWork: 4096 * MEGABYTE,
    chainLength: 1024,
    pack: 8192 * MEGABYTE,
    packs: 1000,
    packObjects: 300000,
    baseSearches: 1000000,
    deltaSteps: 2000000,
    looseObjects: 100000,
    commits: 200000,
    parents: 256,
    branches: 500,
    folders: 256,
    path: MAX_HISTORY_PATH,
    openFolders: 64 * MEGABYTE,
    snapshotFiles: 40000,
    snapshot: 1024 * MEGABYTE
};
export type HistoryLimits = typeof LIMITS;
export const NO_LIMITS = Object.fromEntries(
    Object.keys(LIMITS).map(name => [name, Infinity])
) as HistoryLimits;

const MAX_DEFLATE_GROWTH = 1040;
const LINK_BYTES = 4096;
const LINK_WORK = 16384;
const STEP_WORK = 64;
const READ_WORK = 16384;
const ENTRY_WORK = 2048;
const MISSING_WORK = 131072;
const ENTRY_BYTES = 256;
const PATH_COPIES = 4;
const CONFIG = '.git/config';
const SMALL_SETTINGS = /^\.git\/(?:HEAD|packed-refs|shallow|refs\/.*)$/;
const LOOSE_OBJECT = /^\.git\/objects\/[0-9a-f]{2}\/[0-9a-f]{38}$/;
const INSIDE_LOOSE_OBJECT = /^\.git\/objects\/[0-9a-f]{2}\/[0-9a-f]{38}\//;
const INSIDE_GIT_FILE = /^\.git\/(?:HEAD|config|index|packed-refs|shallow)\//;
const GIT_FOLDER = /^\.git\/(?:info|logs|objects(?:\/(?:[0-9a-f]{2}|info|pack))?|refs(?:\/(?:heads|remotes|tags))?)$/;
const BRANCHES = '.git/refs/heads/';
const LONGEST_BRANCH = 90;
export const PACK_FOLDER = '.git/objects/pack/';
const PACK_HEADER_BYTES = 12;
const PAUSE_AFTER_MS = 40;
const INDEX_START = 0xff744f63;
const COMMIT = 1;
const FOLDER = 2;
const TAG = 4;
const OFFSET_DELTA = 6;
const NAMED_DELTA = 7;

export const historyTooLarge = (): Error => tooLarge('history');
export const historyDamaged = (): Error => new Error('The history of this project is damaged');

interface PackObject {
    end: number;
    packed: number;
    stored: number;
    size: number;
    steps: number;
    base: number | string | null;
    limit: number;
}
interface PackIndex {
    pack: Uint8Array;
    named: Map<string, number>;
    starts: Set<number>;
    objects: Map<number, PackObject>;
}
export interface ObjectCost {
    peak: number;
    work: number;
    loose: number;
    stored: number;
}
interface Weight extends ObjectCost {
    size: number;
    steps: number;
    links: number;
    limit: number;
}
interface FoundObject {
    index: PackIndex;
    item: PackObject;
}

const HEX = Array.from({length: 256}, (_, byte) => byte.toString(16).padStart(2, '0'));
const readName = (data: Uint8Array, start: number): string => (
    Array.from(data.subarray(start, start + 20), byte => HEX[byte]).join('')
);

const inflateThrough = (data: Uint8Array, read: (chunk: Uint8Array) => boolean): number => {
    const stopped = new Error('Read enough');
    const stream = new Inflate();
    stream.onData = chunk => {
        if (!read(chunk)) throw stopped;
    };
    try {
        stream.push(data, true);
    } catch (error) {
        if (error !== stopped) throw error;
    }
    return stream.strm.next_in;
};

const checkLooseObject = (data: Uint8Array, limits: HistoryLimits): void => {
    if (data.byteLength * MAX_DEFLATE_GROWTH <= Math.min(limits.commit, limits.folder)) return;
    const blobFits = data.byteLength * MAX_DEFLATE_GROWTH <= limits.object;
    let size = 0;
    let limit = 0;
    inflateThrough(data, chunk => {
        if (!size) {
            const isBlob = chunk[0] === 0x62;
            if (isBlob && blobFits) return false;
            const isFolder = chunk[0] === 0x74 && chunk[1] === 0x72;
            if (isBlob) limit = limits.object;
            else limit = isFolder ? limits.folder : limits.commit;
        }
        size += chunk.byteLength;
        if (size > limit) throw historyTooLarge();
        return true;
    });
};

const nextTurn = (): Promise<void> => new Promise(resolve => {
    if (typeof MessageChannel === 'undefined') {
        setTimeout(resolve, 0);
        return;
    }
    const {port1, port2} = new MessageChannel();
    port1.onmessage = () => {
        port1.close();
        resolve();
    };
    port2.postMessage(null);
});

export const createPause = (): () => Promise<void> => {
    let started = Date.now();
    return () => {
        if (Date.now() - started <= PAUSE_AFTER_MS) return Promise.resolve();
        return nextTurn().then(() => {
            started = Date.now();
        });
    };
};

export const createTurns = (busy: Set<Promise<unknown>>): () => Promise<void> => {
    const takeTurn = async (): Promise<void> => {
        await nextTurn();
        while (busy.size) {
            await Promise.allSettled(busy);
            await nextTurn();
        }
    };
    let last = Promise.resolve();
    return () => {
        last = last.then(takeTurn);
        return last;
    };
};

interface DeltaReader {
    read: (chunk: Uint8Array) => void;
    target: () => number;
    steps: () => number;
}

const createDeltaReader = (limits: HistoryLimits): DeltaReader => {
    let header = 0;
    let shift = 0;
    let target = 0;
    let skip = 0;
    let steps = 0;
    return {
        read: (chunk: Uint8Array): void => {
            for (let index = 0; index < chunk.length; index++) {
                if (skip) {
                    const jump = Math.min(skip, chunk.length - index);
                    skip -= jump;
                    index += jump - 1;
                    continue;
                }
                const byte = chunk[index] ?? 0;
                if (header < 2) {
                    if (header === 1) target += (byte & 0x7f) * (2 ** shift);
                    shift += 7;
                    if (target > limits.object || shift > 70) throw historyTooLarge();
                    if (!(byte & 0x80)) {
                        header++;
                        shift = 0;
                    }
                    continue;
                }
                steps++;
                if (steps > limits.deltaSteps) throw historyTooLarge();
                if (byte & 0x80) {
                    for (let bits = byte & 0x7f; bits; bits &= bits - 1) skip++;
                } else {
                    skip = byte;
                }
            }
        },
        target: () => target,
        steps: () => steps
    };
};

const countNames = (index: Uint8Array): number => {
    const view = new DataView(index.buffer, index.byteOffset, index.byteLength);
    if (index.byteLength < 1032 || view.getUint32(0) !== INDEX_START) return 0;
    const count = view.getUint32(1028);
    if (index.byteLength < 1032 + (count * 28)) throw historyDamaged();
    return count;
};

const readIndex = async (
    index: Uint8Array, count: number, pause: () => Promise<void>
): Promise<{named: Map<string, number>; starts: Set<number>}> => {
    const view = new DataView(index.buffer, index.byteOffset, index.byteLength);
    const named = new Map<string, number>();
    const starts = new Set<number>();
    for (let item = 0; item < count; item++) {
        if (item % 1024 === 0) await pause();
        const start = view.getUint32(1032 + (count * 24) + (item * 4));
        named.set(readName(index, 1032 + (item * 20)), start);
        starts.add(start);
    }
    if (named.size !== count || starts.size !== count) throw historyDamaged();
    return {named, starts};
};

const readPackObject = (
    pack: Uint8Array, start: number, limits: HistoryLimits, spend: (bytes: number) => void
): PackObject => {
    if (start < PACK_HEADER_BYTES) throw historyDamaged();
    let position = start;
    const next = (): number => {
        const byte = pack[position++];
        if (typeof byte === 'undefined') throw historyDamaged();
        return byte;
    };
    let byte = next();
    const type = (byte >> 4) & 7;
    if (!type || (type > TAG && type < OFFSET_DELTA)) throw historyDamaged();
    while (byte & 0x80) byte = next();
    let base: PackObject['base'] = null;
    if (type === OFFSET_DELTA) {
        byte = next();
        let distance = byte & 0x7f;
        while (byte & 0x80) {
            byte = next();
            distance = ((distance + 1) * 128) + (byte & 0x7f);
        }
        base = start - distance;
        if (base < 0 || base >= start) throw historyDamaged();
    } else if (type === NAMED_DELTA) {
        if (position + 20 > pack.byteLength) throw historyDamaged();
        base = readName(pack, position);
        position += 20;
    }
    const delta = base === null ? null : createDeltaReader(limits);
    const limit = {[FOLDER]: limits.folder, [TAG]: limits.commit, [COMMIT]: limits.commit}[type] ?? limits.object;
    let size = 0;
    const packed = inflateThrough(pack.subarray(position), chunk => {
        size += chunk.byteLength;
        spend(chunk.byteLength);
        if (size > limit) throw historyTooLarge();
        delta?.read(chunk);
        return true;
    });
    return {
        end: position + packed,
        packed,
        stored: size,
        size: delta?.target() ?? size,
        steps: delta?.steps() ?? 0,
        base,
        limit
    };
};

const findOwners = (packs: PackIndex[]): Map<string, PackIndex[]> => {
    const owners = new Map<string, PackIndex[]>();
    for (const index of packs) {
        for (const name of index.named.keys()) {
            const known = owners.get(name);
            if (known) known.push(index);
            else owners.set(name, [index]);
        }
    }
    return owners;
};

const findObject = (index: PackIndex, name: string): FoundObject[] => {
    const item = index.objects.get(index.named.get(name) ?? -1);
    return item ? [{index, item}] : [];
};

const weighPacks = async (
    packs: PackIndex[], owners: Map<string, PackIndex[]>, limits: HistoryLimits, pause: () => Promise<void>
): Promise<Map<PackObject, Weight>> => {
    const weights = new Map<PackObject, Weight>();
    const outside: Weight = {
        size: limits.object,
        peak: limits.object,
        work: limits.object,
        loose: 0,
        stored: 0,
        steps: 0,
        links: 1,
        limit: limits.object
    };
    let searches = 0;
    const basesOf = (index: PackIndex, {base}: PackObject): FoundObject[] => {
        if (typeof base === 'number') {
            const item = index.objects.get(base);
            if (!item) throw historyDamaged();
            return [{index, item}];
        }
        if (base === null) return [];
        if (index.named.has(base)) return findObject(index, base);
        const others = owners.get(base) ?? [];
        searches += others.length;
        if (searches > limits.baseSearches) throw historyTooLarge();
        return others.flatMap(owner => findObject(owner, base));
    };
    const weigh = async (start: FoundObject): Promise<void> => {
        const pending = [start];
        while (pending.length) {
            await pause();
            if (pending.length > limits.chainLength) throw historyTooLarge();
            const {index, item} = pending[pending.length - 1] ?? start;
            const bases = weights.has(item) ? [] : basesOf(index, item);
            const unknown = bases.find(base => !weights.has(base.item));
            if (unknown) {
                pending.push(unknown);
                continue;
            }
            pending.pop();
            if (weights.has(item)) continue;
            const known = bases.map(base => weights.get(base.item) ?? outside);
            if (typeof item.base === 'string' && !index.named.has(item.base)) known.push(outside);
            const most = (read: (weight: Weight) => number): number => known.reduce(
                (value, weight) => Math.max(value, read(weight)), 0
            );
            const weight = {
                size: item.size,
                peak: LINK_BYTES + Math.max(
                    item.base === null ? item.size : 0,
                    most(({peak, size}) => Math.max(peak, size + item.stored + item.size))
                ),
                work: LINK_WORK + item.packed + item.stored + item.size + (item.steps * STEP_WORK) +
                    most(({work}) => work),
                loose: 0,
                stored: 0,
                steps: item.steps + most(({steps}) => steps),
                links: 1 + most(({links}) => links),
                limit: known.reduce((value, {limit}) => Math.min(value, limit), item.limit)
            };
            if (
                weight.links > limits.chainLength || weight.work > limits.objectWork ||
                weight.steps > limits.deltaSteps ||
                Math.max(item.size, item.stored) > weight.limit
            ) throw historyTooLarge();
            weights.set(item, weight);
        }
    };
    for (const index of packs) {
        for (const item of index.objects.values()) {
            if (!weights.has(item)) await weigh({index, item});
        }
    }
    return weights;
};

export interface HistoryCheck {
    add: (path: string, data: Uint8Array) => void;
    finish: () => Promise<void>;
    costOf: (oid: string) => ObjectCost | null;
}

const longestLine = (data: Uint8Array): number => {
    let longest = 0;
    let start = 0;
    while (start <= data.byteLength) {
        const found = data.indexOf(0x0a, start);
        const end = found < 0 ? data.byteLength : found;
        longest = Math.max(longest, end - start);
        start = end + 1;
    }
    return longest;
};

const settingsLimit = (path: string, limits: HistoryLimits): number => {
    if (path === CONFIG) return limits.config;
    if (SMALL_SETTINGS.test(path)) return limits.record;
    return path === '.git/index' ? limits.index : limits.settings;
};

export const isHistoryFolder = (path: string): boolean => GIT_FOLDER.test(path);

export const listPackedObjects = async (index: Uint8Array): Promise<Set<string>> => {
    const {named} = await readIndex(index, countNames(index), createPause());
    return new Set(named.keys());
};

const isWithin = (path: string, folder: string): boolean => path.startsWith(`${folder}/`);

const findFreeName = (path: string, taken: string[]): string => {
    const name = path.slice(BRANCHES.length).replaceAll('/', '-')
        .slice(0, LONGEST_BRANCH);
    for (let number = 1; ; number++) {
        const free = BRANCHES + (number > 1 ? `${name}-${String(number)}` : name);
        if (!taken.some(other => other === free || isWithin(other, free) || isWithin(free, other))) return free;
    }
};

export const checkHistoryPaths = (paths: string[], branch = ''): Map<string, string> => {
    const history = paths.filter(path => path.startsWith('.git/'));
    if (history.some(path => (
        path.includes('\0') || GIT_FOLDER.test(path) || INSIDE_GIT_FILE.test(path) || INSIDE_LOOSE_OBJECT.test(path)
    ))) throw historyDamaged();
    const current = `${BRANCHES}${branch}`;
    const branches = history.filter(path => path.startsWith(BRANCHES));
    const moving = new Set(branches.filter(path => isWithin(path, current) || isWithin(current, path)));
    const names = history.filter(path => !moving.has(path)).map(path => path.replaceAll('/', '\0'))
        .sort();
    let last = '';
    for (const name of names) {
        if (!last || !name.startsWith(`${last}\0`)) {
            last = name;
            continue;
        }
        const path = name.replaceAll('\0', '/');
        if (!path.startsWith(BRANCHES)) throw historyDamaged();
        moving.add(path);
    }
    const moved = new Map<string, string>();
    for (const path of moving) moved.set(path, findFreeName(path, [...branches, ...moved.values()]));
    return moved;
};

export const createHistoryCheck = (custom: Partial<HistoryLimits> = {}): HistoryCheck => {
    const limits = {...LIMITS, ...custom};
    const indexes = new Map<string, Uint8Array>();
    const packs = new Map<string, Uint8Array>();
    const loose = new Map<string, number>();
    let owners = new Map<string, PackIndex[]>();
    let weights = new Map<PackObject, Weight>();
    return {
        add: (path: string, data: Uint8Array): void => {
            if (INSIDE_LOOSE_OBJECT.test(path)) throw historyDamaged();
            if (path.startsWith(PACK_FOLDER) && path.endsWith('.idx')) indexes.set(path.slice(0, -4), data);
            else if (path.startsWith(PACK_FOLDER) && path.endsWith('.pack')) packs.set(path.slice(0, -5), data);
            else if (LOOSE_OBJECT.test(path)) {
                checkLooseObject(data, limits);
                loose.set(path.slice('.git/objects/'.length).replace('/', ''), data.byteLength);
                if (loose.size > limits.looseObjects) throw historyTooLarge();
            } else if (
                data.byteLength > settingsLimit(path, limits) ||
                (path === CONFIG && longestLine(data) > limits.configLine)
            ) throw historyTooLarge();
        },
        finish: async (): Promise<void> => {
            const pause = createPause();
            let left = limits.pack;
            const spend = (bytes: number): void => {
                left -= bytes;
                if (left < 0) throw historyTooLarge();
            };
            if (indexes.size > limits.packs) throw historyTooLarge();
            const counts = Array.from(indexes, ([name, data]) => ({name, data, count: countNames(data)}));
            if (counts.reduce((total, {count}) => total + count, 0) > limits.packObjects) throw historyTooLarge();
            const checked: PackIndex[] = [];
            for (const {name, data, count} of counts) {
                const pack = packs.get(name);
                if (!pack?.byteLength) continue;
                const index = {pack, ...await readIndex(data, count, pause), objects: new Map<number, PackObject>()};
                let end = 0;
                for (const start of Array.from(index.starts).sort((one, two) => one - two)) {
                    await pause();
                    if (start < end) throw historyDamaged();
                    const item = readPackObject(pack, start, limits, spend);
                    end = item.end;
                    index.objects.set(start, item);
                }
                checked.push(index);
            }
            owners = findOwners(checked);
            weights = await weighPacks(checked, owners, limits, pause);
        },
        costOf: (oid: string): ObjectCost | null => {
            const found = (owners.get(oid) ?? []).flatMap(index => findObject(index, oid))
                .flatMap(({item}) => weights.get(item) ?? []);
            const stored = loose.get(oid) ?? 0;
            if (!found.length && !stored) return null;
            return found.reduce((cost, {peak, work}) => ({
                ...cost, peak: Math.max(cost.peak, peak), work: Math.max(cost.work, work)
            }), {peak: 0, work: 0, loose: Math.min(stored * MAX_DEFLATE_GROWTH, limits.object), stored});
        }
    };
};

export interface FolderSize {
    files: number;
    bytes: number;
    work: number;
    folders: number;
    path: number;
}

export const measureEntries = (
    names: string[], depth: number, openBytes: number, custom: Partial<HistoryLimits> = {}
): number => {
    const limits = {...LIMITS, ...custom};
    if (depth > limits.folders || names.length > limits.snapshotFiles) throw historyTooLarge();
    let bytes = 0;
    for (const name of names) {
        if (name.length > limits.path) throw historyTooLarge();
        bytes += ENTRY_BYTES + name.length;
    }
    if (openBytes + bytes > limits.openFolders) throw historyTooLarge();
    return bytes;
};

export const createFolderSize = (
    own: Partial<ObjectCost> = {}, custom: Partial<HistoryLimits> = {}
): {size: FolderSize; add: (name: string, entry: Partial<FolderSize>) => void} => {
    const limits = {...LIMITS, ...custom};
    const size: FolderSize = {files: 0, bytes: own.peak ?? 0, work: own.work ?? 0, folders: 1, path: 0};
    return {
        size,
        add: (name: string, entry: Partial<FolderSize>): void => {
            const files = 1 + (entry.files ?? 0);
            size.files += files;
            size.bytes += (entry.bytes ?? 0) + (name.length * files * PATH_COPIES);
            size.work += entry.work ?? 0;
            size.folders = Math.max(size.folders, 1 + (entry.folders ?? 0));
            size.path = Math.max(size.path, name.length + 1 + (entry.path ?? 0));
            if (
                size.files > limits.snapshotFiles || size.bytes > limits.snapshot || size.work > limits.snapshotWork ||
                size.folders > limits.folders || size.path > limits.path
            ) throw historyTooLarge();
        }
    };
};

export interface WorkLimit {
    before: (cost: ObjectCost | null | undefined) => void;
    after: (cost: ObjectCost | null | undefined, object?: unknown) => void;
}

export const createWorkLimit = (custom: Partial<HistoryLimits> = {}): WorkLimit => {
    let left = {...LIMITS, ...custom}.work;
    const spend = (work: number): void => {
        left -= work;
        if (left < 0) throw historyTooLarge();
    };
    return {
        before: cost => {
            spend(READ_WORK + (cost?.work ?? 0));
        },
        after: (cost, object) => {
            const loose = cost?.loose ?? 0;
            if (object instanceof Uint8Array) spend(Math.max(object.byteLength, cost?.stored ?? 0));
            else if (Array.isArray(object)) spend((object.length * ENTRY_WORK) + (cost?.stored ?? 0));
            else if (!object && !cost) spend(MISSING_WORK);
            else spend((cost?.stored ?? 0) + (object ? Math.min(loose, RECORD_BYTES) : loose));
        }
    };
};

export interface CommitList {
    add: (found: string[]) => void;
    next: () => string | undefined;
}

export const createTextLimit = (custom: Partial<HistoryLimits> = {}): (record: unknown) => void => {
    let left = {...LIMITS, ...custom}.commitText;
    return record => {
        left -= JSON.stringify(record).length;
        if (left < 0) throw historyTooLarge();
    };
};

export const createCommitList = (custom: Partial<HistoryLimits> = {}): CommitList => {
    const limits = {...LIMITS, ...custom};
    const known = new Set<string>();
    const pending: string[] = [];
    return {
        add: (found: string[]): void => {
            if (found.length > limits.parents) throw historyTooLarge();
            for (const oid of found) {
                if (known.has(oid)) continue;
                const own = Array.from(oid).join('');
                known.add(own);
                pending.push(own);
            }
            if (known.size > limits.commits) throw historyTooLarge();
        },
        next: () => pending.pop()
    };
};

export const checkBranchCount = (count: number, custom: Partial<HistoryLimits> = {}): void => {
    if (count > {...LIMITS, ...custom}.branches) throw historyTooLarge();
};
