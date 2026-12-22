import {compressWav, isWorthCompressing, type CompressedWav} from './compress';

export type ProjectFiles = Record<string, Uint8Array>;

export interface SavedSound {
    assetId: string;
    md5ext?: string;
    dataFormat: string;
    rate?: number;
    sampleCount?: number;
}

export interface SavedProject {
    targets?: {sounds?: SavedSound[]}[];
}

interface CompressedSound {
    assetId: string;
    data: Uint8Array;
    rate: number;
    sampleCount: number;
}

export type CompressedSounds = Map<string, CompressedSound | null>;

export interface CompressFilesOptions {
    compressed: CompressedSounds;
    findMissing: (names: string[]) => Promise<string[]>;
    hash: (bytes: Uint8Array) => string;
    onError: (message: string, error: unknown) => void;
    compress?: (data: Uint8Array) => Promise<CompressedWav>;
}

export const soundFileName = (sound: SavedSound): string => sound.md5ext ?? `${sound.assetId}.${sound.dataFormat}`;

const readProject = (files: ProjectFiles): SavedProject | null => {
    const bytes = files['project.json'];
    return bytes ? JSON.parse(new TextDecoder().decode(bytes)) as SavedProject : null;
};

const soundsOf = (project: SavedProject | null): SavedSound[] =>
    (project?.targets ?? []).flatMap(target => target.sounds ?? []);

export const withCompressedSounds = (files: ProjectFiles, compressed: CompressedSounds): ProjectFiles => {
    if (!Object.keys(files).some(name => compressed.get(name))) return files;
    const project = readProject(files);
    const saved = {...files};
    const replaced = new Set<string>();
    for (const sound of soundsOf(project)) {
        const name = soundFileName(sound);
        const replacement = compressed.get(name);
        if (!replacement || !files[name]) continue;
        const {assetId, data, rate, sampleCount} = replacement;
        const md5ext = `${assetId}.ogg`;
        Object.assign(sound, {assetId, dataFormat: 'ogg', md5ext, rate, sampleCount});
        saved[md5ext] = data;
        replaced.add(name);
    }
    if (!replaced.size) return files;
    const text = JSON.stringify(project);
    saved['project.json'] = new TextEncoder().encode(text);
    return Object.fromEntries(Object.entries(saved).filter(([name]) => !replaced.has(name) || text.includes(name)));
};

export const compressSounds = async (
    files: ProjectFiles,
    {compress = compressWav, compressed, findMissing, hash, onError}: CompressFilesOptions
): Promise<ProjectFiles> => {
    const large = Object.keys(files).filter(name => {
        const data = files[name];
        return name.endsWith('.wav') && data && !compressed.has(name) && isWorthCompressing(data);
    });
    if (large.length) {
        const sounds = new Set(soundsOf(readProject(files)).map(soundFileName));
        const candidates = large.filter(name => sounds.has(name));
        const missing = candidates.length ? new Set(await findMissing(candidates)) : new Set();
        for (const name of candidates) {
            const data = files[name];
            if (!data || !missing.has(name)) continue;
            try {
                const {data: opus, rate, sampleCount} = await compress(data);
                compressed.set(name, {assetId: hash(opus), data: opus, rate, sampleCount});
            } catch (error) {
                compressed.set(name, null);
                onError(`Could not compress the sound ${name}`, error);
            }
        }
    }
    return withCompressedSounds(files, compressed);
};
