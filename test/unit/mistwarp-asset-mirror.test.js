import storage from '../../src/lib/persistence/storage';
import {cachedFetchBuffer} from '../../src/lib/community/cached-fetch';

jest.mock('../../src/lib/community/cached-fetch', () => ({
    cachedFetchBuffer: jest.fn(),
    isContentAddressedFile: jest.requireActual('../../src/lib/community/cached-fetch').isContentAddressedFile
}));

jest.mock('../../src/lib/community/embed-bridge', () => ({
    hasBridge: () => false,
    bridgeFetch: jest.fn()
}));

const assetId = '0123456789abcdef0123456789abcdef';
const bytes = new Uint8Array([137, 80, 78, 71]).buffer;

const loadAsset = () => storage.load(storage.AssetType.ImageBitmap, assetId, 'png');

beforeEach(() => {
    cachedFetchBuffer.mockReset();
});

test('loads assets from the mirror without asking the API', async () => {
    storage.addMistWarpAssetStore('https://api.test/blobs/assets', 'https://r2.test/assets/');
    cachedFetchBuffer.mockResolvedValue(bytes);

    const asset = await loadAsset();

    expect(asset.assetId).toBe(assetId);
    expect(cachedFetchBuffer).toHaveBeenCalledTimes(1);
    expect(cachedFetchBuffer).toHaveBeenCalledWith(`https://r2.test/assets/${assetId}.png`, {immutable: true});
});

test('falls back to the API when the mirror does not have the asset yet', async () => {
    storage.addMistWarpAssetStore('https://api.test/blobs/assets', 'https://r2.test/assets');
    cachedFetchBuffer
        .mockRejectedValueOnce(Object.assign(new Error('Request returned status 404'), {status: 404}))
        .mockResolvedValueOnce(bytes);

    const asset = await loadAsset();

    expect(asset.assetId).toBe(assetId);
    expect(cachedFetchBuffer.mock.calls.map(call => call[0])).toEqual([
        `https://r2.test/assets/${assetId}.png`,
        `https://api.test/blobs/assets/${assetId}.png`
    ]);
});

test('uses only the API when no mirror is offered', async () => {
    storage.addMistWarpAssetStore('https://api.test/blobs/assets', null);
    cachedFetchBuffer.mockResolvedValue(bytes);

    await loadAsset();

    expect(cachedFetchBuffer.mock.calls.map(call => call[0])).toEqual([`https://api.test/blobs/assets/${assetId}.png`]);
});

test('only caches md5-named assets as immutable', async () => {
    storage.addMistWarpAssetStore('https://api.test/blobs/assets', null);
    cachedFetchBuffer.mockResolvedValue(bytes);

    await storage.load(storage.AssetType.ImageBitmap, 'hand-made-id', 'png');

    expect(cachedFetchBuffer).toHaveBeenCalledWith('https://api.test/blobs/assets/hand-made-id.png', {immutable: false});
});

test('falls through to official Scratch web stores when MistWarp does not have the asset', async () => {
    storage.setAssetHost('https://assets.scratch.mit.edu');
    storage.addOfficialScratchWebStores();
    storage.addMistWarpAssetStore('https://api.test/blobs/assets', 'https://r2.test/assets');

    const svgBytes = new Uint8Array([60, 115, 118, 103, 47, 62]);
    const getSpy = jest.spyOn(storage.webHelper.assetTool, 'get').mockResolvedValue(svgBytes);
    cachedFetchBuffer.mockRejectedValue(Object.assign(new Error('Request returned status 404'), {status: 404}));

    try {
        const asset = await storage.load(storage.AssetType.ImageVector, assetId, 'svg');

        expect(asset).not.toBeNull();
        expect(asset.assetId).toBe(assetId);
        expect(asset.data).toEqual(svgBytes);
        expect(cachedFetchBuffer.mock.calls.map(call => call[0])).toEqual([
            `https://r2.test/assets/${assetId}.svg`,
            `https://api.test/blobs/assets/${assetId}.svg`
        ]);
        expect(getSpy).toHaveBeenCalledTimes(1);
        expect(getSpy).toHaveBeenCalledWith({
            url: `https://assets.scratch.mit.edu/internalapi/asset/${assetId}.svg/get/`
        });
    } finally {
        getSpy.mockRestore();
        storage.webHelper.stores = [];
    }
});

test('does not ask the MistWarp asset store for project JSON', async () => {
    storage.setProjectHost('https://projects.scratch.mit.edu');
    storage.addOfficialScratchWebStores();
    storage.addMistWarpAssetStore('https://api.test/blobs/assets', 'https://r2.test/assets');

    const projectBytes = new Uint8Array([123, 125]);
    const getSpy = jest.spyOn(storage.webHelper.projectTool, 'get').mockResolvedValue(projectBytes);

    try {
        const asset = await storage.load(storage.AssetType.Project, '123456', storage.DataFormat.JSON);

        expect(asset).not.toBeNull();
        expect(cachedFetchBuffer).not.toHaveBeenCalled();
        expect(getSpy).toHaveBeenCalledTimes(1);
        expect(getSpy).toHaveBeenCalledWith({
            url: 'https://projects.scratch.mit.edu/123456'
        });
    } finally {
        getSpy.mockRestore();
        storage.webHelper.stores = [];
    }
});

test('returns null without retrying MistWarp through webHelper when neither store has the asset', async () => {
    storage.setAssetHost('https://assets.scratch.mit.edu');
    storage.addOfficialScratchWebStores();
    storage.addMistWarpAssetStore('https://api.test/blobs/assets', 'https://r2.test/assets');

    const getSpy = jest.spyOn(storage.webHelper.assetTool, 'get').mockResolvedValue(null);
    cachedFetchBuffer.mockRejectedValue(Object.assign(new Error('Request returned status 404'), {status: 404}));

    try {
        const asset = await storage.load(storage.AssetType.ImageVector, assetId, 'svg');

        expect(asset).toBeNull();
        expect(getSpy).toHaveBeenCalledTimes(1);
        expect(getSpy).toHaveBeenCalledWith({
            url: `https://assets.scratch.mit.edu/internalapi/asset/${assetId}.svg/get/`
        });
    } finally {
        getSpy.mockRestore();
        storage.webHelper.stores = [];
    }
});

describe('sounds with a player copy', () => {
    const ogg = new TextEncoder().encode('OggS and the rest').buffer;
    const copy = 'fedcba9876543210fedcba9876543210';
    const loadSound = () => storage.load(storage.AssetType.Sound, assetId, 'wav');

    beforeEach(() => storage.addMistWarpAssetStore('https://api.test/blobs/assets', 'https://r2.test/assets'));
    afterEach(() => storage.setPlayerSounds(null));

    test('load the copy under the name the project uses', async () => {
        storage.setPlayerSounds(new Map([[`${assetId}.wav`, `${copy}.ogg`]]));
        cachedFetchBuffer.mockResolvedValue(ogg);

        const asset = await loadSound();

        expect(cachedFetchBuffer.mock.calls.map(([url]) => url)).toEqual([`https://r2.test/assets/${copy}.ogg`]);
        expect([asset.assetId, asset.dataFormat]).toEqual([assetId, 'ogg']);
    });

    test('keep their format in the editor, which never uses copies', async () => {
        cachedFetchBuffer.mockResolvedValue(ogg);

        const asset = await loadSound();

        expect(cachedFetchBuffer.mock.calls.map(([url]) => url)).toEqual([`https://r2.test/assets/${assetId}.wav`]);
        expect(asset.dataFormat).toBe('wav');
    });
});
