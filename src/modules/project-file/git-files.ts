import {MAX_MWP_FILES, type MwpArchive, isGitPath} from './archive';
import {
    MAX_HISTORY_PATH, NO_LIMITS, PACK_FOLDER, createHistoryCheck, historyTooLarge, measureEntries
} from './history-limits';
import {createHistoryReader} from './history-objects';
import {tooLarge} from './size-limits';

export type ReadBytes = (path: string) => Promise<Uint8Array>;

const missing = (path: string): Error => Object.assign(new Error(`${path} is not in the file`), {code: 'ENOENT'});

const readOnly = (): Promise<never> => Promise.reject(Object.assign(new Error('Read only'), {code: 'EROFS'}));

const createArchiveFs = ({paths}: MwpArchive, readBytes: ReadBytes) => {
    const folders = new Map<string, Set<string>>();
    for (const path of paths) {
        const parts = path.split('/');
        parts.forEach((name, index) => {
            const folder = parts.slice(0, index).join('/');
            folders.set(folder, (folders.get(folder) ?? new Set()).add(name));
        });
    }
    const files = new Set(paths);
    const relative = (path: string): string => path.replace(/^\/+|\/+$/g, '');
    const stat = (path: string) => {
        const name = relative(path);
        const isFile = files.has(name);
        if (!isFile && !folders.has(name)) return Promise.reject(missing(path));
        return Promise.resolve({
            type: isFile ? 'file' : 'dir',
            mode: isFile ? 0o100644 : 0o40000,
            size: 0,
            isFile: () => isFile,
            isDirectory: () => !isFile,
            isSymbolicLink: () => false
        });
    };
    return {
        promises: {
            readFile: async (path: string, options?: string | {encoding?: string}) => {
                const name = relative(path);
                if (!files.has(name)) throw missing(path);
                const data = await readBytes(name);
                const encoding = typeof options === 'string' ? options : options?.encoding;
                return encoding ? new TextDecoder().decode(data) : data;
            },
            readdir: (path: string) => {
                const entries = folders.get(relative(path));
                return entries ? Promise.resolve(Array.from(entries)) : Promise.reject(missing(path));
            },
            stat,
            lstat: stat,
            readlink: readOnly,
            writeFile: readOnly,
            mkdir: readOnly,
            rmdir: readOnly,
            unlink: readOnly,
            symlink: readOnly
        }
    };
};

export const readCommittedFiles = async (
    archive: MwpArchive, readBytes: ReadBytes, countBytes: (bytes: Uint8Array) => void,
    {signal, anySize = false}: {signal?: AbortSignal; anySize?: boolean} = {}
): Promise<Map<string, Uint8Array>> => {
    const {default: git} = await import('isomorphic-git');
    const limits = anySize ? NO_LIMITS : {};
    const history = createHistoryCheck(limits);
    const packs = new Map<string, Uint8Array>();
    for (const path of archive.paths) {
        if (!path.startsWith(PACK_FOLDER)) continue;
        const data = await readBytes(path);
        history.add(path, data);
        packs.set(path, data);
    }
    await history.finish();
    const readChecked: ReadBytes = async path => {
        const pack = packs.get(path);
        if (pack) return pack;
        const data = await readBytes(path);
        if (isGitPath(path)) history.add(path, data);
        return data;
    };
    const repo = {fs: createArchiveFs(archive, readChecked), dir: '/', cache: {}};
    const files = new Map<string, Uint8Array>();
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    const reader = createHistoryReader(oid => git.readObject({...repo, oid}), {costOf: history.costOf, limits});
    let entries = 0;
    const readTree = async (oid: string, folder: string, depth: number, openBytes: number): Promise<void> => {
        const found = await reader.read(oid, 'tree') ?? [];
        const bytes = openBytes + measureEntries(found.map(({path}) => path), depth, openBytes, limits);
        for (const entry of found) {
            entries++;
            if (!anySize && entries > MAX_MWP_FILES) throw tooLarge('project');
            if (signal?.aborted) throw new Error('Cancelled');
            const path = `${folder}${entry.path}`;
            if (!anySize && path.length > MAX_HISTORY_PATH) throw historyTooLarge();
            if (entry.type === 'tree') {
                await readTree(entry.oid, `${path}/`, depth + 1, bytes);
            } else if (entry.type === 'blob') {
                const blob = await reader.read(entry.oid, 'blob') ?? new Uint8Array();
                countBytes(blob);
                files.set(path, blob);
            }
        }
    };
    const commit = await reader.read(await reader.findCommit(await git.resolveRef({...repo, ref: 'HEAD'})), 'commit');
    if (commit) await readTree(commit.tree, '', 0, 0);
    return files;
};
