import JSZip from '@turbowarp/jszip';
import {opusToWav} from './decode';
import {isOggOpus, readOggOpus} from './ogg-opus';
import {soundFileName, type SavedProject, type SavedSound, type SavedTarget} from './project-files';

const STORED_FILES = /\.(?:png|jpe?g|gif|webp|mp3|ogg)$/i;

const MAX_WAV_BYTES = 2 * 1024 * 1024 * 1024;

export interface WavExportOptions {
    hash: (bytes: Uint8Array) => string;
    convert?: typeof opusToWav;
    onSkipped?: () => void;
}

export const hasOpusSounds = (assets: Iterable<{data?: Uint8Array | null} | null | undefined>): boolean => {
    for (const asset of assets) {
        if (asset?.data && isOggOpus(asset.data)) return true;
    }
    return false;
};

export const turnOpusIntoWav = async (
    project: Blob, {hash, convert = opusToWav, onSkipped}: WavExportOptions
): Promise<Blob> => {
    const zip = await JSZip.loadAsync(project);
    const projectFile = zip.file('project.json') ?? zip.file('sprite.json');
    if (!projectFile || !zip.file(/\.ogg$/i).length) return project;
    const saved = JSON.parse(await projectFile.async('string')) as SavedProject & SavedTarget;
    const sounds = (saved.targets ?? [saved]).flatMap(target => target.sounds ?? [])
        .filter(({dataFormat}) => dataFormat.toLowerCase() === 'ogg');
    let total = 0;
    const converted = new Map<string, Pick<SavedSound, 'assetId' | 'rate' | 'sampleCount'> | null>();
    for (const sound of sounds) {
        const fileName = soundFileName(sound);
        let replacement = converted.get(fileName);
        if (typeof replacement === 'undefined') {
            const file = zip.file(fileName);
            const data = file && await file.async('uint8array');
            if (!file || !data || !isOggOpus(data)) {
                converted.set(fileName, null);
                continue;
            }
            const {channels, samples} = readOggOpus(data);
            const size = samples * channels * 2;
            if (total + size > MAX_WAV_BYTES) {
                converted.set(fileName, null);
                onSkipped?.();
                continue;
            }
            total += size;
            const {data: wav, rate, sampleCount} = await convert(data);
            replacement = {assetId: hash(wav), rate, sampleCount};
            converted.set(fileName, replacement);
            zip.file(`${replacement.assetId}.wav`, wav, {date: file.date});
            zip.remove(fileName);
        }
        if (!replacement) continue;
        Object.assign(sound, replacement, {dataFormat: 'wav', md5ext: `${replacement.assetId}.wav`});
    }
    if (!Array.from(converted.values()).some(Boolean)) return project;
    zip.file(projectFile.name, JSON.stringify(saved), {date: projectFile.date});
    for (const file of Object.values(zip.files)) {
        file.options.compression = STORED_FILES.test(file.name) ? 'STORE' : 'DEFLATE';
    }
    return zip.generateAsync({type: 'blob', mimeType: project.type || 'application/x.scratch.sb3'});
};
