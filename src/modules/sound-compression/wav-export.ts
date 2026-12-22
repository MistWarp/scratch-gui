import JSZip from '@turbowarp/jszip';
import {decodeSound, type DecodeSound} from './decode';
import {isOggOpus} from './ogg-opus';
import {soundFileName, type SavedProject, type SavedSound} from './project-files';
import {encodeWav} from './wav';

const STORED_FILES = /\.(?:png|jpe?g|gif|webp|mp3|ogg)$/i;

export interface WavExportOptions {
    hash: (bytes: Uint8Array) => string;
    decode?: DecodeSound;
}

export const hasOpusSounds = (assets: Iterable<{data?: Uint8Array | null} | null | undefined>): boolean => {
    for (const asset of assets) {
        if (asset?.data && isOggOpus(asset.data)) return true;
    }
    return false;
};

export const turnOpusIntoWav = async (
    project: Blob, {hash, decode = decodeSound}: WavExportOptions
): Promise<Blob> => {
    const zip = await JSZip.loadAsync(project);
    const projectFile = zip.file('project.json');
    if (!projectFile || !zip.file(/\.ogg$/i).length) return project;
    const saved = JSON.parse(await projectFile.async('string')) as SavedProject;
    const sounds = (saved.targets ?? []).flatMap(target => target.sounds ?? [])
        .filter(({dataFormat}) => dataFormat.toLowerCase() === 'ogg');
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
            const {channels, sampleRate} = await decode(data);
            const wav = encodeWav(channels, sampleRate);
            replacement = {assetId: hash(wav), rate: sampleRate, sampleCount: channels[0]?.length ?? 0};
            converted.set(fileName, replacement);
            zip.file(`${replacement.assetId}.wav`, wav, {date: file.date});
            zip.remove(fileName);
        }
        if (!replacement) continue;
        Object.assign(sound, replacement, {dataFormat: 'wav', md5ext: `${replacement.assetId}.wav`});
    }
    if (!Array.from(converted.values()).some(Boolean)) return project;
    zip.file('project.json', JSON.stringify(saved), {date: projectFile.date});
    for (const file of Object.values(zip.files)) {
        file.options.compression = STORED_FILES.test(file.name) ? 'STORE' : 'DEFLATE';
    }
    return zip.generateAsync({type: 'blob', mimeType: project.type || 'application/x.scratch.sb3'});
};
