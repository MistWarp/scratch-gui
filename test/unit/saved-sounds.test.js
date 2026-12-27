import JSZip from '@turbowarp/jszip';
import {
    compressProjectSounds, compressSb3Sounds, getSavedProjectFiles, makePortable, makeSoundPortable, recallSounds
} from '../../src/lib/saved-sounds.js';
import {lockedEditor} from '../../src/lib/locked-editor.js';
import {createHistorySounds} from '../../src/lib/git/history-sounds.js';
import {encodeOggOpus, opusToWav} from '../../src/modules/sound-compression';
import {encodeWav} from '../helpers/wav';
import {prepareSparseProjectUpload} from '../../src/lib/community/api.js';
import git from 'isomorphic-git';
import fs from 'fs';
import os from 'os';
import path from 'path';

const mockCompressWav = jest.fn();

jest.mock('../../src/modules/sound-compression/compress', () => ({
    ...jest.requireActual('../../src/modules/sound-compression/compress'),
    compressWav: (...args) => mockCompressWav(...args)
}));

const song = `${'a'.repeat(32)}.wav`;
const project = {
    targets: [{sounds: [{name: 'song', assetId: 'a'.repeat(32), dataFormat: 'wav', md5ext: song}]}]
};
const makeFiles = () => ({
    'project.json': new TextEncoder().encode(JSON.stringify(project)),
    [song]: encodeWav([new Float32Array(96000)], 48000)
});
const makeVm = () => {
    const vm = {stage: {}, saveProjectSb3DontZip: makeFiles};
    vm.runtime = {getTargetForStage: () => vm.stage};
    return vm;
};
const askServer = names => Promise.resolve(names);
const OPUS_FILE = '5289df737df57326fcdd22597afb1fac.ogg';

beforeEach(() => {
    mockCompressWav.mockReset().mockResolvedValue({data: Uint8Array.of(1, 2, 3), rate: 48000, sampleCount: 96000});
});

test('history built after a save holds the same files as the upload', async () => {
    const vm = makeVm();
    expect(Object.keys(getSavedProjectFiles(vm))).toContain(song);
    const uploaded = await compressProjectSounds(vm, vm.saveProjectSb3DontZip(), askServer);
    expect(Object.keys(uploaded).sort()).toEqual([OPUS_FILE, 'project.json']);
    expect(getSavedProjectFiles(vm)).toEqual(uploaded);
});

test('another project opened in the same editor starts fresh', async () => {
    const vm = makeVm();
    await compressProjectSounds(vm, vm.saveProjectSb3DontZip(), askServer);
    vm.stage = {};
    expect(Object.keys(getSavedProjectFiles(vm))).toContain(song);
});

test('a save goes on with the original files when the server cannot be asked', async () => {
    const vm = makeVm();
    const files = vm.saveProjectSb3DontZip();
    await expect(compressProjectSounds(vm, files, () => Promise.reject(new Error('offline')))).resolves.toBe(files);
});

test('an uploaded sb3 has its new large sounds compressed', async () => {
    const zip = new JSZip();
    for (const [name, data] of Object.entries(makeFiles())) zip.file(name, data);
    const saved = await compressSb3Sounds(zip, [song]);
    expect(Object.keys(saved).sort()).toEqual([OPUS_FILE, 'project.json']);
    expect(JSON.parse(new TextDecoder().decode(saved['project.json'])).targets[0].sounds[0]).toMatchObject({
        name: 'song', dataFormat: 'ogg', md5ext: OPUS_FILE
    });
});

const loadLibrary = () => Promise.resolve({
    createEncoder: () => Promise.resolve({
        getLookahead: () => 312,
        encodeFloat: () => Uint8Array.of(1, 2, 3),
        free: () => null
    }),
    createDecoder: () => Promise.resolve({decodeFloat: () => new Float32Array(960), free: () => null})
});
const makeOpus = sourceId => encodeOggOpus({channels: 1, frames: 960, read: () => null}, sourceId, loadLibrary);

test('an isolated project remembers compressed files without a stage in the outer VM', async () => {
    const vm = {addLoadProjectInterceptor: jest.fn(), runtime: {}};
    const editor = lockedEditor(vm);
    editor.isolate();
    const files = makeFiles();
    editor.files = () => files;
    const opus = await makeOpus('a'.repeat(32));
    await recallSounds(vm, () => Promise.resolve({opus}));
    expect(Object.values(getSavedProjectFiles(vm))).toContainEqual(opus);
    await compressProjectSounds(vm, files, askServer);
    expect(mockCompressWav).not.toHaveBeenCalled();
});

describe('sounds that the project history already holds', () => {
    let dir;
    const commit = async files => {
        for (const [name, data] of Object.entries(files)) {
            fs.mkdirSync(path.dirname(path.join(dir, name)), {recursive: true});
            fs.writeFileSync(path.join(dir, name), data);
            await git.add({fs, dir, filepath: name});
        }
        return git.commit({fs, dir, message: 'save', author: {name: 'cat', email: 'cat@example.com'}});
    };
    const openVm = () => {
        const vm = makeVm();
        vm.assets = [{assetId: 'a'.repeat(32), dataFormat: 'wav', data: makeFiles()[song]}];
        return vm;
    };

    beforeEach(async () => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'history-sounds-'));
        await git.init({fs, dir, defaultBranch: 'main'});
    });
    afterEach(() => fs.rmSync(dir, {recursive: true, force: true}));

    test('a WAV in the history stays a WAV on the first upload', async () => {
        const vm = openVm();
        const find = createHistorySounds({getFs: () => fs, dir});
        await recallSounds(vm, find);
        await commit({'sprites/Cat/sounds/song.wav': vm.assets[0].data});
        await recallSounds(vm, find);
        const files = vm.saveProjectSb3DontZip();
        await expect(compressProjectSounds(vm, files, askServer)).resolves.toBe(files);
        expect(mockCompressWav).not.toHaveBeenCalled();
    });

    test('a WAV whose Opus file is in the history gives that same file again', async () => {
        const opus = await makeOpus('a'.repeat(32));
        await commit({'sprites/Cat/sounds/song.ogg': opus, 'sprites/Cat/sounds/other.ogg': Buffer.from('OggS')});
        const vm = openVm();
        await recallSounds(vm, createHistorySounds({getFs: () => fs, dir}));
        const saved = getSavedProjectFiles(vm);
        const name = Object.keys(saved).find(file => file.endsWith('.ogg'));
        expect(Array.from(saved[name])).toEqual(Array.from(opus));
        expect(saved[song]).toBeUndefined();
    });

    test('a short WAV made from an Opus file goes back to that file', async () => {
        const opus = await makeOpus('b'.repeat(32));
        const vm = openVm();
        vm.assets[0].data = (await opusToWav(opus, loadLibrary)).data;
        await recallSounds(vm, () => Promise.resolve(null));
        const saved = getSavedProjectFiles(vm);
        expect(Object.values(saved)).toContainEqual(opus);
        expect(saved[song]).toBeUndefined();
    });

    test('a sound the history does not know is still compressed', async () => {
        await commit({'sprites/Cat/sounds/other.wav': 'something else'});
        const vm = openVm();
        await recallSounds(vm, createHistorySounds({getFs: () => fs, dir}));
        await compressProjectSounds(vm, vm.saveProjectSb3DontZip(), askServer);
        expect(mockCompressWav).toHaveBeenCalledTimes(1);
    });
});

test('a download goes on with the original file when a sound cannot be converted', async () => {
    const zip = new JSZip();
    zip.file('project.json', JSON.stringify({targets: [{sounds: [{name: 'x', assetId: 'aa', dataFormat: 'ogg'}]}]}));
    zip.file('aa.ogg', new Uint8Array([
        ...new TextEncoder().encode('OggS'), ...new Uint8Array(23), ...new TextEncoder().encode('OpusHead'), 1, 9
    ]));
    const download = await zip.generateAsync({type: 'blob'});
    await expect(makePortable(download)).resolves.toBe(download);
});

test('a single sound that is not Opus is downloaded as it is', async () => {
    const data = Uint8Array.of(1, 2, 3);
    const {blob, dataFormat} = await makeSoundPortable({assetType: {contentType: 'audio/mp3'}, data, dataFormat: 'mp3'});
    expect({size: blob.size, type: blob.type, dataFormat}).toEqual({size: 3, type: 'audio/mp3', dataFormat: 'mp3'});
});

test('upload limits count the compressed sound, not the WAV it came from', async () => {
    const zip = new JSZip();
    Object.entries(makeFiles()).forEach(([name, data]) => zip.file(name, data));
    const archive = await zip.generateAsync({type: 'blob'});
    window.fetch = jest.fn(() => Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ok: true, missing: [song], limits: {assetBytes: 1000, projectBytes: 1000}})
    }));

    const sparse = await JSZip.loadAsync(await prepareSparseProjectUpload('project-1', archive));
    expect(Object.keys(sparse.files).sort()).toEqual([OPUS_FILE, 'project.json']);

    mockCompressWav.mockRejectedValue(new Error('no encoder'));
    await expect(prepareSparseProjectUpload('project-1', archive)).rejects.toMatchObject({code: 'project_too_large'});
});
