import JSZip from '@turbowarp/jszip';
import {checkProjectSize, tooLarge} from './size-limits';

export const MWP_FORMAT = 'mistwarp-project';
export const MWP_VERSION = 1;
export const MWP_COMPACT_VERSION = 2;
export const MWP_MANIFEST = 'mwp.json';
export const MWP_HEAD = '.git/HEAD';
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

export const readEntry = (
    file: JSZip.JSZipObject, limit: number, refuse: () => Error = () => tooLarge('project')
): Promise<Uint8Array> => (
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
                reject(refuse());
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

class LargerThanStated extends Error {}

export const readWhole = (file: JSZip.JSZipObject): Promise<Uint8Array> => {
    const stated = (file as unknown as {_data?: {uncompressedSize?: number}})._data?.uncompressedSize;
    return readEntry(file, stated ?? Infinity, () => (
        new LargerThanStated('Corrupted zip: a file is larger than it should be')
    ));
};

const STORED = '\x00\x00';

export const checkEntrySizes = async (input: ArchiveInput): Promise<void> => {
    const zip = await JSZip.loadAsync(input).catch(() => null);
    if (!zip) return;
    for (const file of Object.values(zip.files)) {
        const {compression} = (file as unknown as {_data: {compression?: {magic: string}}})._data;
        if (!file.dir && compression?.magic !== STORED) {
            await readWhole(file).catch((error: unknown) => {
                if (error instanceof LargerThanStated) throw error;
            });
        }
    }
};

const readSmallText = async (file: JSZip.JSZipObject, anySize: boolean): Promise<string> => (
    new TextDecoder().decode(await readEntry(file, anySize ? Infinity : MAX_MANIFEST_BYTES))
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

const readArchiveHead = async (zip: JSZip, anySize: boolean): Promise<{branch: string; head: string}> => {
    const entry = zip.file(MWP_HEAD);
    if (!entry) return {branch: '', head: ''};
    const value = (await readSmallText(entry, anySize)).trim();
    const branch = /^ref:\s*refs\/heads\/(\S+)$/.exec(value)?.[1];
    if (!branch) return {branch: '', head: value};
    const refEntry = zip.file(`.git/refs/heads/${branch}`);
    return {branch, head: refEntry ? (await readSmallText(refEntry, anySize)).trim() : ''};
};

const isProjectFolderArchive = (paths: string[]): boolean => (
    !paths.includes('project.json') &&
    !paths.includes(MWP_HEAD) &&
    !paths.some(isGitPath) &&
    paths.some(path => FRACTCH_SOURCE.test(path))
);

const deriveMwpManifest = async (zip: JSZip, paths: string[], anySize: boolean): Promise<MwpManifest> => {
    const {branch, head} = await readArchiveHead(zip, anySize);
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

export const readBytes = (input: ArchiveInput): Promise<ArrayBuffer | Uint8Array> => {
    if (!(input instanceof Blob)) return Promise.resolve(input);
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            resolve(reader.result as ArrayBuffer);
        };
        reader.onerror = () => {
            reject(reader.error ?? new Error('Could not read the file'));
        };
        reader.readAsArrayBuffer(input);
    });
};

export interface OpenOptions {
    anySize?: boolean;
}

export const loadMwp = async (input: ArchiveInput, {anySize = false}: OpenOptions = {}): Promise<MwpArchive> => {
    const bytes = await readBytes(input);
    if (!anySize) checkProjectSize(bytes, {files: MAX_MWP_FILES, bytes: MAX_MWP_UNCOMPRESSED_BYTES});
    const zip = await JSZip.loadAsync(bytes);
    const paths = filePaths(zip);
    if (paths.some(path => path === '.git' || !safeArchivePath(path))) {
        throw new Error('Unsafe MistWarp project');
    }
    const entry = zip.file(MWP_MANIFEST);
    if (!entry || isProjectFolderArchive(paths)) {
        if (!zip.file(MWP_HEAD) && !isProjectFolderArchive(paths)) throw new Error('This file is missing mwp.json');
        return {zip, manifest: await deriveMwpManifest(zip, paths, anySize), paths, derived: true};
    }
    const manifest = JSON.parse(await readSmallText(entry, anySize)) as MwpManifest;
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
