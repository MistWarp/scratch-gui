import JSZip from '@turbowarp/jszip';
import {compressProjectSounds, compressSb3Sounds, getSavedProjectFiles} from '../../src/lib/saved-sounds.js';
import {encodeWav} from '../../src/modules/sound-compression';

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
