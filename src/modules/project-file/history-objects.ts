import {HISTORY_LIMIT_CODE} from './archive';
import {
    createFolderSize, createWorkLimit, historyDamaged, historyTooLarge, type FolderSize, type ObjectCost
} from './history-limits';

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
}

export interface HistoryReader {
    read: <Type extends keyof HistoryRecords>(oid: string, type: Type) => Promise<HistoryRecords[Type] | null>;
    findCommit: (start: string) => Promise<string>;
}

export const createHistoryReader = (
    readStored: ReadStored, {keepIncomplete = false, costOf}: HistoryOptions = {}
): HistoryReader => {
    const spend = createWorkLimit();
    const load = async (oid: string): Promise<StoredObject | null> => {
        if (!OBJECT_NAME.test(oid)) throw historyDamaged();
        try {
            const stored = await readStored(oid);
            spend(costOf?.(oid), stored.object);
            return stored;
        } catch (error) {
            if (keepIncomplete && (error as {code?: string}).code !== HISTORY_LIMIT_CODE) return null;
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
    const commits = new Set<string>();
    const files = new Map<string, Partial<FolderSize>>();
    const folders = new Map<string, FolderSize>();
    const open = new Set<string>();
    const measureFile = async (oid: string): Promise<Partial<FolderSize>> => {
        const known = files.get(oid);
        if (known) return known;
        const blob = await reader.read(oid, 'blob');
        const size = {bytes: blob ? Math.max(blob.byteLength, options.costOf?.(oid)?.peak ?? 0) : 0};
        files.set(oid, size);
        return size;
    };
    const measureFolder = async (oid: string, depth: number): Promise<FolderSize> => {
        const known = folders.get(oid);
        if (known) return known;
        if (open.has(oid)) throw historyTooLarge();
        open.add(oid);
        const folder = createFolderSize(depth);
        for (const entry of await reader.read(oid, 'tree') ?? []) {
            if (entry.type === 'tree') folder.add(await measureFolder(entry.oid, depth + 1));
            else folder.add(await measureFile(entry.oid));
        }
        open.delete(oid);
        folders.set(oid, folder.size);
        return folder.size;
    };
    return {
        add: async start => {
            const pending = [await reader.findCommit(start)];
            while (pending.length) {
                const oid = pending.pop();
                if (!oid || commits.has(oid)) continue;
                commits.add(oid);
                const commit = await reader.read(oid, 'commit');
                if (!commit) continue;
                await measureFolder(commit.tree, 0);
                for (const parent of commit.parent ?? []) pending.push(parent);
            }
        }
    };
};
