import {projectAssetFiles, warmProjectAssets} from '../../src/community/project-assets.js';
import {cachedFetchBuffer} from '../../src/lib/community/cached-fetch.js';

jest.mock('../../src/lib/community/cached-fetch.js', () => ({
    cachedFetchBuffer: jest.fn(),
    isContentAddressedFile: jest.requireActual('../../src/lib/community/cached-fetch.js').isContentAddressedFile
}));

const id = number => String(number).padStart(32, '0');
const encode = value => new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value)).buffer;
const project = costumes => encode({targets: [{costumes, sounds: []}]});

describe('project asset warming', () => {
    beforeEach(() => cachedFetchBuffer.mockReset());

    test('lists each content addressed costume and sound once', () => {
        const buffer = encode({targets: [
            {costumes: [{md5ext: `${id(1)}.svg`}, {md5ext: '../secrets.json'}], sounds: [{assetId: id(2), dataFormat: 'wav'}]},
            {costumes: [{md5ext: `${id(1)}.svg`}], sounds: [null]},
            {}
        ]});
        expect(projectAssetFiles(buffer)).toEqual([`${id(1)}.svg`, `${id(2)}.wav`]);
    });

    test.each(['PK\u0003\u0004', '{}', 'null', '{"targets":5}'])('has nothing to warm for %j', content => {
        expect(projectAssetFiles(encode(content))).toEqual([]);
    });

    test('loads every file from the store and survives missing ones', async () => {
        cachedFetchBuffer.mockRejectedValueOnce(new Error('missing')).mockResolvedValue(new ArrayBuffer(1));
        const costumes = Array.from({length: 20}, (_, index) => ({md5ext: `${id(index)}.png`}));
        await warmProjectAssets(project(costumes), 'https://r2.test/assets/').done;
        expect(cachedFetchBuffer).toHaveBeenCalledTimes(20);
        expect(cachedFetchBuffer).toHaveBeenCalledWith(`https://r2.test/assets/${id(0)}.png`, {immutable: true});
    });

    test('warms the copy of a sound instead of the sound', async () => {
        cachedFetchBuffer.mockResolvedValue(new ArrayBuffer(1));
        const buffer = encode({targets: [{sounds: [{md5ext: `${id(1)}.wav`}, {md5ext: `${id(2)}.wav`}]}]});
        const sounds = new Map([[`${id(1)}.wav`, `${id(3)}.ogg`]]);
        await warmProjectAssets(buffer, 'https://r2.test/assets', sounds).done;
        expect(cachedFetchBuffer.mock.calls.map(([url]) => url)).toEqual([
            `https://r2.test/assets/${id(3)}.ogg`,
            `https://r2.test/assets/${id(2)}.wav`
        ]);
    });

    test('stops asking for files when the page is left', async () => {
        const finish = [];
        cachedFetchBuffer.mockImplementation(() => new Promise(resolve => finish.push(resolve)));
        const costumes = Array.from({length: 20}, (_, index) => ({md5ext: `${id(index)}.png`}));
        const warming = warmProjectAssets(project(costumes), 'https://r2.test/assets');
        const started = finish.length;
        warming.stop();
        finish.forEach(resolve => resolve());
        await warming.done;
        expect(started).toBeLessThan(20);
        expect(cachedFetchBuffer).toHaveBeenCalledTimes(started);
    });
});
