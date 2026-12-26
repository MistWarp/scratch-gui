export type PlayerSounds = ReadonlyMap<string, string>;

const HASH = /^[0-9a-f]{32}$/;
const PAIR_SEPARATOR = '-';
const LIST_SEPARATOR = '.';
const MAX_LISTED = 100;
const OGG_SIGNATURE = [0x4f, 0x67, 0x67, 0x53];

const toPlayerSounds = (pairs: Iterable<readonly unknown[]>): PlayerSounds => {
    const sounds = new Map<string, string>();
    for (const [source, copy] of pairs) {
        if (typeof source !== 'string' || typeof copy !== 'string' || !HASH.test(source) || !HASH.test(copy)) continue;
        sounds.set(`${source}.wav`, `${copy}.ogg`);
    }
    return sounds;
};

export const readPlayerSounds = (value: unknown): PlayerSounds => (
    toPlayerSounds(value && typeof value === 'object' ? Object.entries(value) : [])
);

export const playerSoundsFromParam = (value: string | null | undefined): PlayerSounds => (
    toPlayerSounds((value ?? '').split(LIST_SEPARATOR).map(pair => pair.split(PAIR_SEPARATOR)))
);

export const playerSoundsToParam = (sounds: PlayerSounds): string => Array.from(sounds)
    .slice(0, MAX_LISTED)
    .map(files => files.map(file => file.split('.')[0]).join(PAIR_SEPARATOR))
    .join(LIST_SEPARATOR);

export const fetchPlayerFile = async <T>(
    sounds: PlayerSounds | null | undefined, file: string, fetchFile: (file: string) => Promise<T>
): Promise<T> => {
    const copy = sounds?.get(file);
    if (!copy) return fetchFile(file);
    try {
        return await fetchFile(copy);
    } catch {
        return fetchFile(file);
    }
};

export const playerFileFormat = (dataFormat: string, data: Uint8Array): string => (
    dataFormat === 'wav' && OGG_SIGNATURE.every((byte, index) => data[index] === byte) ? 'ogg' : dataFormat
);
