import {describe, expect, jest, test} from '@jest/globals';
import {frameResources} from '../../../src/modules/locked-editor';

const id = 'f'.repeat(32);
const data = JSON.stringify({
    targets: [{costumes: [
        {md5ext: `${id}.svg`},
        {md5ext: `${id}.svg`},
        {assetId: 'not-an-asset', dataFormat: 'jpg'}
    ]}]
});

describe('assets for the isolated editor', () => {
    const readFile = jest.fn<(address: string) => Promise<ArrayBuffer>>();
    test('public stores are sent without downloading the assets twice', async () => {
        const resources = await frameResources(data, {
            base: 'https://example.com/blobs/assets/',
            mirror: 'https://cdn.example.com/assets',
            readFile
        });
        expect(resources.assets).toEqual({base: 'https://example.com/blobs/assets', mirror: 'https://cdn.example.com/assets'});
        expect(readFile).not.toHaveBeenCalled();
    });

    test('only the bytes of named assets leave the page when a store has a view key', async () => {
        const file = new ArrayBuffer(5);
        readFile.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(file);
        const resources = await frameResources(data, {
            base: 'https://example.com/private/?k=read',
            mirror: 'https://mirror.example.com/assets?k=second',
            readFile
        });
        expect(readFile).toHaveBeenCalledTimes(2);
        expect(readFile).toHaveBeenLastCalledWith(`https://example.com/private/${id}.svg?k=read`);
        expect(resources.assetData).toEqual({[`${id}.svg`]: file});
        expect(resources.assets).toBeUndefined();
        expect(JSON.stringify(resources)).not.toContain('?k=');
    });

    test('no asset store or saved code for a local file', async () => {
        const sourceAddresses = jest.fn<() => Promise<Record<string, string>>>();
        const result = await frameResources(new Uint8Array([0x50, 0x4b]), {
            base: 'https://name@example.com/path', sourceAddresses, readFile
        });
        expect(result.assets).toBeUndefined();
        expect(result.sources).toEqual({});
        expect(sourceAddresses).not.toHaveBeenCalled();
    });
});
