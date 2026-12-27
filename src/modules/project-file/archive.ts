import JSZip from '@turbowarp/jszip';

export const MWP_FORMAT = 'mistwarp-project';
export const MWP_VERSION = 1;
export const MWP_COMPACT_VERSION = 2;
export const MWP_MANIFEST = 'mwp.json';
export const MWP_HEAD = '.git/HEAD';
export const HISTORY_LIMIT_CODE = 'history_limits';
export const MAX_MWP_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;

const MAX_MANIFEST_BYTES = 16 * 1024 * 1024;
const MWP_VERSIONS = new Set<unknown>([MWP_VERSION, MWP_COMPACT_VERSION]);
const FRACTCH_SOURCE = /^[^/]+\/.+\.fractch$/;
export const MAX_MWP_FILES = 20000;

interface EntryStream {
    on: ((event: 'data', listen: (chunk: Uint8Array) => void) => EntryStream) &
        ((event: 'error', listen: (error: Error) => void) => EntryStream) &
        ((event: 'end', listen: () => void) => EntryStream);
    pause: () => EntryStream;
    resume: () => EntryStream;
}

export const readEntry = (file: JSZip.JSZipObject, limit: number): Promise<Uint8Array> => (
    new Promise((resolve, reject) => {
        const chunks: Uint8Array[] = [];
        let size = 0;
        const stream = (file as unknown as {internalStream: (type: 'uint8array') => EntryStream})
            .internalStream('uint8array');
        stream.on('data', chunk => {
            size += chunk.byteLength;
            if (size > limit) {
                stream.pause();
                chunks.length = 0;
                reject(Object.assign(
                    new Error('MistWarp project expands beyond 512 MB'), {code: HISTORY_LIMIT_CODE}
                ));
                return;
            }
            chunks.push(chunk);
        });
        stream.on('error', reject);
        stream.on('end', () => {
            const bytes = new Uint8Array(size);
            let offset = 0;
            for (const chunk of chunks) {
                bytes.set(chunk, offset);
                offset += chunk.byteLength;
            }
            resolve(bytes);
        });
        stream.resume();
    })
);

const readSmallText = async (file: JSZip.JSZipObject): Promise<string> => (
    new TextDecoder().decode(await readEntry(file, MAX_MANIFEST_BYTES))
);

export interface MwpManifest {
    [key: string]: unknown;
    format: string;
    version: number;
    branch: string;
    head: string;
    worktree?: boolean;
    projectFolder?: boolean;
    savedCloud?: unknown;
}

export interface MwpArchive {
    zip: JSZip;
    manifest: MwpManifest;
    paths: string[];
    derived: boolean;
}

export type ArchiveInput = ArrayBuffer | Uint8Array | Blob;

export const safeArchivePath = (path: string): boolean => {
    if (!path || path.startsWith('/') || path.includes('\\')) return false;
    return !path.split('/').some(part => !part || part === '.' || part === '..');
};

export const isGitPath = (path: string): boolean => path.startsWith('.git/');

const filePaths = (zip: JSZip): string[] => Object.values(zip.files).filter(file => !file.dir)
    .map(file => file.name);

const readArchiveHead = async (zip: JSZip): Promise<{branch: string; head: string}> => {
    const entry = zip.file(MWP_HEAD);
    if (!entry) return {branch: '', head: ''};
    const value = (await readSmallText(entry)).trim();
    const branch = /^ref:\s*refs\/heads\/(\S+)$/.exec(value)?.[1];
    if (!branch) return {branch: '', head: value};
    const refEntry = zip.file(`.git/refs/heads/${branch}`);
    return {branch, head: refEntry ? (await readSmallText(refEntry)).trim() : ''};
};

const isProjectFolderArchive = (paths: string[]): boolean => (
    !paths.includes('project.json') &&
    !paths.includes(MWP_HEAD) &&
    !paths.some(isGitPath) &&
    paths.some(path => FRACTCH_SOURCE.test(path))
);

const deriveMwpManifest = async (zip: JSZip, paths: string[]): Promise<MwpManifest> => {
    const {branch, head} = await readArchiveHead(zip);
    return {
        projectFolder: !zip.file(MWP_HEAD),
        format: MWP_FORMAT,
        version: MWP_VERSION,
        createdWith: '',
        projectId: null,
        remixParent: null,
        baseCommit: null,
        branch,
        head,
        worktree: paths.some(path => path !== MWP_MANIFEST && !isGitPath(path)),
        baseHead: null,
        delta: false
    };
};

export const loadMwp = async (input: ArchiveInput): Promise<MwpArchive> => {
    const zip = await JSZip.loadAsync(input);
    const paths = filePaths(zip);
    if (paths.length > MAX_MWP_FILES || paths.some(path => path === '.git' || !safeArchivePath(path))) {
        throw new Error('Unsafe or oversized MistWarp project');
    }
    const entry = zip.file(MWP_MANIFEST);
    if (!entry || isProjectFolderArchive(paths)) {
        if (!zip.file(MWP_HEAD) && !isProjectFolderArchive(paths)) throw new Error('This file is missing mwp.json');
        return {zip, manifest: await deriveMwpManifest(zip, paths), paths, derived: true};
    }
    const manifest = JSON.parse(await readSmallText(entry)) as MwpManifest;
    if (manifest.format !== MWP_FORMAT || !MWP_VERSIONS.has(manifest.version)) {
        throw new Error('Unsupported MistWarp project version');
    }
    return {zip, manifest, paths, derived: false};
};

const firstBytes = (input: unknown): Uint8Array | null => {
    if (input instanceof ArrayBuffer) return new Uint8Array(input, 0, Math.min(2, input.byteLength));
    if (ArrayBuffer.isView(input)) {
        return new Uint8Array(input.buffer, input.byteOffset, Math.min(2, input.byteLength));
    }
    return null;
};

export const isMwpArchive = async (input: ArchiveInput): Promise<boolean> => {
    const bytes = firstBytes(input);
    if (bytes?.[0] !== 0x50 || bytes[1] !== 0x4b) return false;
    try {
        const zip = await JSZip.loadAsync(input);
        if (zip.file(MWP_MANIFEST) ?? zip.file(MWP_HEAD)) return true;
        return isProjectFolderArchive(filePaths(zip));
    } catch {
        return false;
    }
};
