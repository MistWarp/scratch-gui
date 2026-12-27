import {Inflate} from 'pako';
import {HISTORY_LIMIT_CODE, MAX_MWP_UNCOMPRESSED_BYTES} from './archive';

const MEGABYTE = 1024 * 1024;
const LIMITS = {
    object: MAX_MWP_UNCOMPRESSED_BYTES,
    record: 32 * MEGABYTE,
    settings: 64 * MEGABYTE,
    work: 65536 * MEGABYTE,
    chainLength: 4096,
    pack: 8192 * MEGABYTE,
    packObjects: 1000000,
    deltaSteps: 2000000,
    folders: 256,
    snapshotFiles: 100000,
    snapshot: 1024 * MEGABYTE
};
export type HistoryLimits = typeof LIMITS;

const MAX_DEFLATE_GROWTH = 1040;
const LOOSE_OBJECT = /^\.git\/objects\/[0-9a-f]{2}\/[0-9a-f]{38}$/;
export const PACK_FOLDER = '.git/objects/pack/';
const PACK_HEADER_BYTES = 12;
const PAUSE_AFTER_MS = 40;
const INDEX_START = 0xff744f63;
const BLOB = 3;
const TAG = 4;
const OFFSET_DELTA = 6;
const NAMED_DELTA = 7;

export const historyTooLarge = (): Error => Object.assign(
    new Error('The history of this project is too large to open'), {code: HISTORY_LIMIT_CODE}
);
export const historyDamaged = (): Error => new Error('The history of this project is damaged');

interface PackObject {
    stored: number;
    size: number;
    base: number | string | null;
    blob: boolean;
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
}
interface Weight extends ObjectCost {
    size: number;
    links: number;
    blob: boolean;
}

const hex = (byte: number): string => byte.toString(16).padStart(2, '0');

const inflateThrough = (data: Uint8Array, read: (chunk: Uint8Array) => boolean): void => {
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
};

const checkLooseObject = (data: Uint8Array, limits: HistoryLimits): void => {
    if (data.byteLength * MAX_DEFLATE_GROWTH <= limits.record) return;
    const blobFits = data.byteLength * MAX_DEFLATE_GROWTH <= limits.object;
    let size = 0;
    let limit = 0;
    inflateThrough(data, chunk => {
        if (!size) {
            const isBlob = chunk[0] === 0x62;
            if (isBlob && blobFits) return false;
            limit = isBlob ? limits.object : limits.record;
        }
        size += chunk.byteLength;
        if (size > limit) throw historyTooLarge();
        return true;
    });
};

const pause = (): Promise<void> => new Promise(resolve => {
    setTimeout(resolve, 0);
});

const createDeltaReader = (limits: HistoryLimits) => {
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
        target: () => target
    };
};

const readIndex = (index: Uint8Array, limits: HistoryLimits): {named: Map<string, number>; starts: Set<number>} => {
    const view = new DataView(index.buffer, index.byteOffset, index.byteLength);
    const named = new Map<string, number>();
    const starts = new Set<number>();
    if (index.byteLength < 1032 || view.getUint32(0) !== INDEX_START) return {named, starts};
    const count = view.getUint32(1028);
    if (count > limits.packObjects) throw historyTooLarge();
    if (index.byteLength < 1032 + (count * 28)) throw historyDamaged();
    for (let item = 0; item < count; item++) {
        let name = '';
        for (let byte = 0; byte < 20; byte++) {
            name += hex(index[1032 + (item * 20) + byte] ?? 0);
        }
        const start = view.getUint32(1032 + (count * 24) + (item * 4));
        named.set(name, start);
        starts.add(start);
    }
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
        base = '';
        for (let index = 0; index < 20; index++) base += hex(next());
    }
    const delta = base === null ? null : createDeltaReader(limits);
    const limit = delta || type === BLOB ? limits.object : limits.record;
    let size = 0;
    inflateThrough(pack.subarray(position), chunk => {
        size += chunk.byteLength;
        spend(chunk.byteLength);
        if (size > limit) throw historyTooLarge();
        delta?.read(chunk);
        return true;
    });
    return {stored: size, size: delta?.target() ?? size, base, blob: type === BLOB};
};

const weighPacks = (packs: PackIndex[], limits: HistoryLimits): Map<PackObject, Weight> => {
    const weights = new Map<PackObject, Weight>();
    const outside: Weight = {
        size: limits.object, peak: limits.object, work: limits.object, links: 1, blob: false
    };
    const basesOf = (index: PackIndex, {base}: PackObject): {index: PackIndex; item: PackObject}[] => {
        if (typeof base === 'number') {
            const item = index.objects.get(base);
            if (!item) throw historyDamaged();
            return [{index, item}];
        }
        if (base === null) return [];
        const owners = index.named.has(base) ? [index] : packs.filter(({named}) => named.has(base));
        return owners.map(owner => ({
            index: owner, item: owner.objects.get(owner.named.get(base) ?? -1)
        })).filter((found): found is {index: PackIndex; item: PackObject} => Boolean(found.item));
    };
    for (const start of packs.flatMap(index => Array.from(index.objects.values(), item => ({index, item})))) {
        const pending = [start];
        while (pending.length) {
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
            const weight = {
                size: item.size,
                peak: Math.max(
                    item.base === null ? item.size : 0,
                    ...known.map(({peak, size}) => Math.max(peak, size + item.stored + item.size))
                ),
                work: item.stored + item.size + Math.max(0, ...known.map(({work}) => work)),
                links: 1 + Math.max(0, ...known.map(({links}) => links)),
                blob: item.base === null ? item.blob : known.every(({blob}) => blob)
            };
            if (weight.links > limits.chainLength) throw historyTooLarge();
            if (!weight.blob && Math.max(item.size, item.stored) > limits.record) throw historyTooLarge();
            weights.set(item, weight);
        }
    }
    return weights;
};

export interface HistoryCheck {
    add: (path: string, data: Uint8Array) => void;
    finish: () => Promise<void>;
    costOf: (oid: string) => ObjectCost | null;
}

export const createHistoryCheck = (custom: Partial<HistoryLimits> = {}): HistoryCheck => {
    const limits = {...LIMITS, ...custom};
    const indexes = new Map<string, Uint8Array>();
    const packs = new Map<string, Uint8Array>();
    const loose = new Map<string, number>();
    let checked: PackIndex[] = [];
    let weights = new Map<PackObject, Weight>();
    return {
        add: (path: string, data: Uint8Array): void => {
            if (path.startsWith(PACK_FOLDER) && path.endsWith('.idx')) indexes.set(path.slice(0, -4), data);
            else if (path.startsWith(PACK_FOLDER) && path.endsWith('.pack')) packs.set(path.slice(0, -5), data);
            else if (LOOSE_OBJECT.test(path)) {
                checkLooseObject(data, limits);
                loose.set(
                    path.slice('.git/objects/'.length).replace('/', ''),
                    Math.min(data.byteLength * MAX_DEFLATE_GROWTH, limits.record)
                );
            } else if (data.byteLength > limits.settings) throw historyTooLarge();
        },
        finish: async (): Promise<void> => {
            let left = limits.pack;
            const spend = (bytes: number): void => {
                left -= bytes;
                if (left < 0) throw historyTooLarge();
            };
            checked = Array.from(indexes, ([name, data]): PackIndex => ({
                pack: packs.get(name) ?? new Uint8Array(), ...readIndex(data, limits), objects: new Map()
            })).filter(({pack}) => pack.byteLength);
            let started = Date.now();
            for (const {pack, starts, objects} of checked) {
                for (const start of starts) {
                    if (Date.now() - started > PAUSE_AFTER_MS) {
                        await pause();
                        started = Date.now();
                    }
                    objects.set(start, readPackObject(pack, start, limits, spend));
                }
            }
            weights = weighPacks(checked, limits);
        },
        costOf: (oid: string): ObjectCost | null => {
            const found = checked.flatMap(({named, objects}) => {
                const item = objects.get(named.get(oid) ?? -1);
                return item ? weights.get(item) ?? [] : [];
            });
            const outside = loose.get(oid) ?? 0;
            if (!found.length && !outside) return null;
            return {
                peak: Math.max(0, ...found.map(({peak}) => peak)),
                work: Math.max(outside, ...found.map(({work}) => work))
            };
        }
    };
};

export interface FolderSize {
    files: number;
    bytes: number;
    folders: number;
}

export const createFolderSize = (
    depth = 0, custom: Partial<HistoryLimits> = {}
): {size: FolderSize; add: (entry: Partial<FolderSize>) => void} => {
    const limits = {...LIMITS, ...custom};
    if (depth > limits.folders) throw historyTooLarge();
    const size: FolderSize = {files: 0, bytes: 0, folders: 1};
    return {
        size,
        add: (entry: Partial<FolderSize>): void => {
            size.files += 1 + (entry.files ?? 0);
            size.bytes += entry.bytes ?? 0;
            size.folders = Math.max(size.folders, 1 + (entry.folders ?? 0));
            if (
                size.files > limits.snapshotFiles || size.bytes > limits.snapshot || size.folders > limits.folders
            ) throw historyTooLarge();
        }
    };
};

export const createWorkLimit = (
    custom: Partial<HistoryLimits> = {}
): (cost: ObjectCost | null | undefined, object: unknown) => void => {
    let left = {...LIMITS, ...custom}.work;
    return (cost: ObjectCost | null | undefined, object: unknown): void => {
        const size = object instanceof Uint8Array ? object.byteLength : 0;
        left -= cost?.peak || !size ? cost?.work ?? 0 : size;
        if (left < 0) throw historyTooLarge();
    };
};
