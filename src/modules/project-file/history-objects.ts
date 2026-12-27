import {
    createCommitList, createFolderSize, createPause, createTextLimit, createWorkLimit, historyDamaged, historyTooLarge,
    measureEntries, type FolderSize, type HistoryLimits, type ObjectCost
} from './history-limits';
import {isTooLarge} from './size-limits';

const OBJECT_NAME = /^[0-9a-f]{40}$/;
const MAX_TAGS = 8;

interface HistoryRecords {
    blob: Uint8Array;
    commit: {tree: string; parent?: string[]};
    tag: {object: string};
    tree: {path: string; oid: string; type: string}[];
}
interface StoredObject {
    type?: string;
    object: unknown;
}
export type ReadStored = (oid: string) => Promise<StoredObject>;

export interface HistoryOptions {
    keepIncomplete?: boolean;
    costOf?: (oid: string) => ObjectCost | null;
    limits?: Partial<HistoryLimits>;
}

export interface HistoryReader {
    read: <Type extends keyof HistoryRecords>(oid: string, type: Type) => Promise<HistoryRecords[Type] | null>;
    findCommit: (start: string) => Promise<string>;
}

export const createHistoryReader = (
    readStored: ReadStored, {keepIncomplete = false, costOf, limits}: HistoryOptions = {}
): HistoryReader => {
    const limit = createWorkLimit(limits);
    const pause = createPause();
    const load = async (oid: string): Promise<StoredObject | null> => {
        if (!OBJECT_NAME.test(oid)) throw historyDamaged();
        const cost = costOf?.(oid);
        limit.before(cost);
        await pause();
        try {
            const stored = await readStored(oid);
            limit.after(cost, stored.object);
            return stored;
        } catch (error) {
            limit.after(cost);
            if (keepIncomplete && !isTooLarge(error)) return null;
            throw error;
        }
    };
    return {
        read: async <Type extends keyof HistoryRecords>(oid: string, type: Type) => {
            const stored = await load(oid);
            if (!stored) return null;
            if (stored.type !== type) throw historyDamaged();
            return stored.object as HistoryRecords[Type];
        },
        findCommit: async start => {
            let oid = start;
            for (let step = 0; step < MAX_TAGS; step++) {
                const stored = await load(oid);
                if (!stored) return '';
                if (stored.type === 'commit') return oid;
                if (stored.type !== 'tag') break;
                oid = (stored.object as HistoryRecords['tag']).object;
            }
            throw historyDamaged();
        }
    };
};

export interface HistoryMeasure {
    add: (start: string) => Promise<void>;
}

export const createHistoryMeasure = (
    readStored: ReadStored, options: HistoryOptions = {}
): HistoryMeasure => {
    const reader = createHistoryReader(readStored, options);
    const commits = createCommitList(options.limits);
    const countText = createTextLimit(options.limits);
    const files = new Map<string, Partial<FolderSize>>();
    const folders = new Map<string, FolderSize>();
    const open = new Set<string>();
    const measureFile = async (oid: string): Promise<Partial<FolderSize>> => {
        const known = files.get(oid);
        if (known) return known;
        const blob = await reader.read(oid, 'blob');
        const bytes = blob?.byteLength ?? 0;
        const cost = options.costOf?.(oid);
        const size = {
            bytes: Math.max(bytes, cost?.peak ?? 0),
            work: Math.max(bytes, cost?.work ?? 0, cost?.stored ?? 0)
        };
        files.set(oid, size);
        return size;
    };
    const measureFolder = async (oid: string, depth: number, openBytes: number): Promise<FolderSize> => {
        const known = folders.get(oid);
        if (known) return known;
        if (open.has(oid)) throw historyTooLarge();
        open.add(oid);
        const entries = await reader.read(oid, 'tree') ?? [];
        const bytes = measureEntries(entries.map(({path}) => path), depth, openBytes, options.limits);
        const cost = options.costOf?.(oid);
        const folder = createFolderSize({
            peak: Math.max(bytes, cost?.peak ?? 0),
            work: Math.max(cost?.work ?? 0, cost?.stored ?? 0)
        }, options.limits);
        for (const entry of entries) {
            folder.add(entry.path, entry.type === 'tree' ?
                await measureFolder(entry.oid, depth + 1, openBytes + bytes) :
                await measureFile(entry.oid));
        }
        open.delete(oid);
        folders.set(oid, folder.size);
        return folder.size;
    };
    return {
        add: async start => {
            commits.add([await reader.findCommit(start)]);
            for (let oid = commits.next(); typeof oid === 'string'; oid = commits.next()) {
                const commit = oid && await reader.read(oid, 'commit');
                if (!commit) continue;
                countText(commit);
                await measureFolder(Array.from(commit.tree).join(''), 0, 0);
                commits.add(commit.parent ?? []);
            }
        }
    };
};
