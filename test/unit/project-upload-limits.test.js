import {fileSizes, uploadLimitError} from '../../src/modules/project-upload';

const big = '0123456789abcdef0123456789abcdef.png';
const small = 'fedcba9876543210fedcba9876543210.wav';
const project = JSON.stringify({targets: [{
    name: 'Cat',
    costumes: [{name: 'run', md5ext: big}],
    sounds: [{name: 'meow', assetId: 'fedcba9876543210fedcba9876543210', dataFormat: 'wav'}]
}]});
const MB = 1024 * 1024;
const files = {'project.json': project, [big]: new Uint8Array(3 * MB), [small]: new Uint8Array(1 * MB)};

const limitError = (all, missing, limits) =>
    uploadLimitError(all['project.json'], fileSizes(all), missing, limits);

test('projects within the limits pass, and so does an API without limits', () => {
    expect(limitError(files, [big, small], {assetBytes: 3 * MB, projectBytes: 4 * MB})).toBeNull();
    expect(limitError(files, [big, small])).toBeNull();
});

test('a new costume over the limit is named', () => {
    const error = limitError(files, [big], {assetBytes: 2 * MB, projectBytes: 40 * MB});
    expect(error.code).toBe('project_too_large');
    expect(error.message).toBe('run (Cat) is 3 MB. Your limit for one costume or sound is 2 MB.');
});

test('a costume the server already has is not refused for its own size', () => {
    expect(limitError(files, [], {assetBytes: 2 * MB, projectBytes: 40 * MB})).toBeNull();
});

test('the total counts stored files too', () => {
    const error = limitError(files, [], {assetBytes: 5 * MB, projectBytes: 3.5 * MB});
    expect(error.message).toBe('This project\'s costumes and sounds add up to 4 MB. Your limit is 3.5 MB.');
});

test('files the project does not use are left to the server', () => {
    const font = '00000000000000000000000000000000.ttf';
    expect(limitError({...files, [font]: new Uint8Array(9 * MB)}, [],
        {assetBytes: 5 * MB, projectBytes: 4 * MB})).toBeNull();
});
