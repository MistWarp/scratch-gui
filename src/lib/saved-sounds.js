import md5 from 'js-md5';
import {compressSounds, turnOpusIntoWav, withCompressedSounds} from '../modules/sound-compression';
import log from './utils/log.js';

const compressedByProject = new WeakMap();

const compressedSoundsOf = vm => {
    const stage = vm.runtime?.getTargetForStage?.();
    if (!stage) return new Map();
    if (!compressedByProject.has(stage)) compressedByProject.set(stage, new Map());
    return compressedByProject.get(stage);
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

const getSavedProjectFiles = vm => withCompressedSounds(vm.saveProjectSb3DontZip(), compressedSoundsOf(vm));

const compressProjectSounds = (vm, files, findMissing) => compressFiles(files, compressedSoundsOf(vm), findMissing);

const compressSb3Sounds = async (zip, names) => {
    const files = {};
    for (const name of ['project.json', ...names]) files[name] = await zip.file(name).async('uint8array');
    return compressFiles(files, new Map(), wanted => Promise.resolve(wanted));
};

const convertSoundsToWav = project => turnOpusIntoWav(project, {hash: md5});

export {
    compressProjectSounds,
    compressSb3Sounds,
    convertSoundsToWav,
    getSavedProjectFiles
};
