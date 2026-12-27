import {TextDecoder, TextEncoder} from 'util';
import {afterEach, beforeEach, expect, jest, test} from '@jest/globals';
import {savedExtensionAddress} from '../../../src/modules/saved-extension';

const keyless = 'https://api.test/projects/p1/extensions/aa/source';
const address = `${keyless}?k=secret`;
const code = 'data:application/javascript,saved%20copy';
const savedFetch = global.fetch;
const reply = (ok: boolean) => ({ok, status: ok ? 200 : 404, text: () => Promise.resolve('saved copy')}) as Response;
const direct = jest.fn<typeof fetch>();

beforeEach(() => {
    Object.assign(global, {TextDecoder, fetch: direct});
    direct.mockReset();
    direct.mockResolvedValue(reply(true));
});

afterEach(() => {
    global.fetch = savedFetch;
});

test('without a page to ask, the copy is read and handed over as code', async () => {
    expect(await savedExtensionAddress(address, null)).toBe(code);
    expect(direct.mock.calls[0]?.[0]).toBe(address);
});

test('a page is asked for the copy without the key', async () => {
    const askPage = jest.fn(() => Promise.resolve(new TextEncoder().encode('saved copy').buffer));
    expect(await savedExtensionAddress(address, askPage)).toBe(code);
    expect(askPage).toHaveBeenCalledWith(keyless);
    expect(direct).not.toHaveBeenCalled();
});

test('a page from before an update refuses, so the copy is read directly', async () => {
    expect(await savedExtensionAddress(address, () => Promise.reject(new Error('refused')))).toBe(code);
    expect(direct.mock.calls[0]?.[0]).toBe(address);
});

test('a copy that cannot be read never leaves its key in the address', async () => {
    direct.mockResolvedValueOnce(reply(false));
    expect(await savedExtensionAddress(address, null)).toBe(keyless);
    direct.mockRejectedValueOnce(new Error('offline'));
    expect(await savedExtensionAddress(address, () => Promise.reject(new Error('refused')))).toBe(keyless);
});
