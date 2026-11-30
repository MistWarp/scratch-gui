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
