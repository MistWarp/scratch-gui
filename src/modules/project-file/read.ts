import {metaFromSavedCloud} from '../cloud-server';
import {
    type ArchiveInput, type OpenOptions, MAX_MWP_UNCOMPRESSED_BYTES, MWP_MANIFEST, checkEntrySizes, isGitPath,
    loadMwp, readEntry, safeArchivePath
} from './archive';
import {buildSb3FromFiles, isKeptRootEntry} from './assemble';
import {readCommittedFiles} from './git-files';
import {checkProjectSize, tooLarge} from './size-limits';

const LEGACY_SNAPSHOT = 'project.sb3';

export const readMwpProject = async (
    input: ArchiveInput, {signal, anySize = false}: OpenOptions & {signal?: AbortSignal} = {}
): Promise<Uint8Array> => {
    const archive = await loadMwp(input, {anySize});
    const limit = anySize ? Infinity : MAX_MWP_UNCOMPRESSED_BYTES;
    const {zip, manifest, paths} = archive;
    let total = 0;
    const countBytes = (bytes: Uint8Array): void => {
        total += bytes.byteLength;
        if (total > limit) throw tooLarge('project');
    };
    const readBytes = async (path: string): Promise<Uint8Array> => {
        const file = zip.file(path);
        if (!file) throw new Error(`${path} is not in the file`);
        const bytes = await readEntry(file, limit - total);
        countBytes(bytes);
        return bytes;
    };

    let files = new Map<string, Uint8Array>();
    if (manifest.worktree === false) {
        files = await readCommittedFiles(archive, readBytes, countBytes, {signal, anySize});
    } else {
        for (const path of paths) {
            if (path !== MWP_MANIFEST && !isGitPath(path)) files.set(path, await readBytes(path));
        }
    }
    const snapshot = files.get(LEGACY_SNAPSHOT);
    if (snapshot) {
        if (!anySize) checkProjectSize(snapshot);
        await checkEntrySizes(snapshot);
        return snapshot;
    }
    for (const path of Array.from(files.keys())) {
        if (!safeArchivePath(path) || isKeptRootEntry(path)) files.delete(path);
    }
    return buildSb3FromFiles(files, metaFromSavedCloud(manifest.savedCloud));
};
