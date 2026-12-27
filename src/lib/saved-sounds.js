import md5 from 'js-md5';
import {
    compressSounds, isOggOpus, isWorthCompressing, opusToWav, readKeptOpus, rememberOpus, turnOpusIntoWav,
    withCompressedSounds
} from '../modules/sound-compression';
import log from './utils/log.js';
import {projectAssets, projectFiles, projectIdentity} from './locked-editor.js';

const compressedByProject = new WeakMap();

const compressedSoundsOf = vm => {
    const identity = projectIdentity(vm);
    if (!identity) return new Map();
    if (!compressedByProject.has(identity)) compressedByProject.set(identity, new Map());
    return compressedByProject.get(identity);
};

const recallSounds = async (vm, findInHistory) => {
    const compressed = compressedSoundsOf(vm);
    for (const asset of projectAssets(vm)) {
        if (asset?.dataFormat !== 'wav' || !asset.data) continue;
        const name = `${asset.assetId}.wav`;
        if (compressed.has(name)) continue;
        const kept = readKeptOpus(asset.data);
        if (!kept && !isWorthCompressing(asset.data)) continue;
        const {stored = false, opus = null} = await findInHistory(asset) || {};
        const known = stored ? null : opus || kept;
        if (known) rememberOpus(compressed, name, known, md5);
        else if (stored) compressed.set(name, null);
    }
};

const compressFiles = async (files, compressed, findMissing) => {
    try {
        return await compressSounds(files, {
            compressed,
            findMissing,
            hash: md5,
            onError: (message, error) => log.warn(message, error)
        });
    } catch (error) {
        log.warn('Could not compress the project sounds', error);
        return files;
    }
};

const getSavedProjectFiles = vm => withCompressedSounds(projectFiles(vm), compressedSoundsOf(vm));

const compressProjectSounds = (vm, files, findMissing) => compressFiles(files, compressedSoundsOf(vm), findMissing);

const compressSb3Sounds = async (zip, names) => {
    const files = {};
    for (const name of ['project.json', ...names]) files[name] = await zip.file(name).async('uint8array');
    const compressed = new Map();
    for (const name of names) {
        const kept = readKeptOpus(files[name]);
        if (kept) rememberOpus(compressed, name, kept, md5);
    }
    return compressFiles(files, compressed, wanted => Promise.resolve(wanted));
};

const convertSoundsToWav = (project, onSkipped) => turnOpusIntoWav(project, {hash: md5, onSkipped});

const makePortable = async project => {
    try {
        return await convertSoundsToWav(project);
    } catch (error) {
        log.warn('Could not turn the sounds of a downloaded file into WAV', error);
        return project;
    }
};

const makeSoundPortable = async ({assetType, data, dataFormat}) => {
    if (isOggOpus(data)) {
        try {
            const wav = await opusToWav(data);
            return {blob: new Blob([wav.data], {type: 'audio/wav'}), dataFormat: 'wav'};
        } catch (error) {
            log.warn('Could not turn a downloaded sound into WAV', error);
        }
    }
    return {blob: new Blob([data], {type: assetType.contentType}), dataFormat};
};

export {
    compressProjectSounds,
    compressSb3Sounds,
    convertSoundsToWav,
    getSavedProjectFiles,
    makePortable,
    makeSoundPortable,
    recallSounds
};
