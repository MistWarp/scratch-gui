import {
    cachedFetchBuffer,
    clearContentCache,
    preloadContent,
    fetchWithoutKeeping
} from '../../src/lib/community/cached-fetch.js';

describe('community project content cache', () => {
    const url = 'https://projects.example/project.sb3';
    let originalResponse;

    beforeEach(async () => {
        originalResponse = global.Response;
        global.Response = jest.fn((body, options) => ({body, options}));
        global.caches = {
            delete: jest.fn(() => Promise.resolve()),
            open: jest.fn(() => Promise.resolve(null))
        };
        global.fetch = jest.fn();
        clearContentCache();
    });

    afterEach(() => {
        global.Response = originalResponse;
        delete global.caches;
        delete global.fetch;
    });

    test('retries HTML fallback responses without caching them', async () => {
        const html = Uint8Array.from(Array.from('<!DOCTYPE html><html>App</html>'), c => c.charCodeAt(0)).buffer;
        const project = new Uint8Array([80, 75, 3, 4]).buffer;
        global.fetch.mockResolvedValueOnce({ok: true, arrayBuffer: async () => html})
            .mockResolvedValueOnce({ok: true, arrayBuffer: async () => project});
        await expect(cachedFetchBuffer(url)).resolves.toBe(project);
        expect(global.fetch).toHaveBeenLastCalledWith(url, {cache: 'reload'});
    });

    test('reports a persistent HTML fallback as a project download failure', async () => {
        const html = Uint8Array.from(Array.from('<!DOCTYPE html>'), c => c.charCodeAt(0)).buffer;
        global.fetch.mockResolvedValue({ok: true, arrayBuffer: async () => html});
        await expect(cachedFetchBuffer(url)).rejects.toThrow('project server returned a web page');
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test('refetches an empty project download and never caches it', async () => {
        const project = new Uint8Array([80, 75, 3, 4]).buffer;
        global.fetch.mockResolvedValueOnce({ok: true, arrayBuffer: async () => new ArrayBuffer(0)})
            .mockResolvedValueOnce({ok: true, arrayBuffer: async () => project});
        await expect(cachedFetchBuffer(url)).resolves.toBe(project);
        expect(global.fetch).toHaveBeenLastCalledWith(url, {cache: 'reload'});

        clearContentCache();
        global.fetch.mockReset();
        global.fetch.mockResolvedValue({ok: true, arrayBuffer: async () => new ArrayBuffer(0)});
        await expect(cachedFetchBuffer(url)).rejects.toThrow('project server returned an empty file');
        expect(global.Response).not.toHaveBeenCalledWith(expect.any(ArrayBuffer), expect.anything());
    });

    test('hands a preloaded project to the loader without copying it', async () => {
        const buffer = new Uint8Array([1, 2, 3]).buffer;
        global.fetch.mockResolvedValue({
            ok: true,
            arrayBuffer: () => Promise.resolve(buffer)
        });

        await preloadContent(url);
        const loaded = await cachedFetchBuffer(url);

        expect(loaded).toBe(buffer);
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('a retry makes a new request after a failed download', async () => {
        const buffer = new ArrayBuffer(1);
        global.fetch
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce({
                ok: true,
                arrayBuffer: () => Promise.resolve(buffer)
            });

        await expect(cachedFetchBuffer(url)).rejects.toThrow('offline');
        await expect(cachedFetchBuffer(url)).resolves.toBe(buffer);
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test('concurrent consumers share one network request', async () => {
        const buffer = new ArrayBuffer(2);
        global.fetch.mockResolvedValue({
            ok: true,
            arrayBuffer: () => Promise.resolve(buffer)
        });

        const [first, second] = await Promise.all([
            cachedFetchBuffer(url),
            cachedFetchBuffer(url)
        ]);

        expect(first).toBe(buffer);
        expect(second).toBe(buffer);
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });

    test('clearing the cache does not let an older request replace a newer one', async () => {
        const stale = new ArrayBuffer(1);
        const fresh = new ArrayBuffer(2);
        const resolvers = {stale: null, fresh: null};
        global.fetch
            .mockImplementationOnce(() => new Promise(resolve => {
                resolvers.stale = resolve;
            }))
            .mockImplementationOnce(() => new Promise(resolve => {
                resolvers.fresh = resolve;
            }));

        const first = cachedFetchBuffer(url);
        for (let i = 0; i < 5 && !resolvers.stale; i++) await Promise.resolve();
        clearContentCache();
        const second = cachedFetchBuffer(url);
        for (let i = 0; i < 5 && !resolvers.fresh; i++) await Promise.resolve();
        resolvers.stale({
            ok: true,
            arrayBuffer: () => Promise.resolve(stale)
        });
        await expect(first).resolves.toBe(stale);

        const third = cachedFetchBuffer(url);
        resolvers.fresh({
            ok: true,
            arrayBuffer: () => Promise.resolve(fresh)
        });
        await expect(Promise.all([second, third])).resolves.toEqual([fresh, fresh]);
        expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    test('preloading waits until another page can read the persistent cache', async () => {
        const persistentUrl = `${url}?persistent=1`;
        const buffer = new ArrayBuffer(1);
        let finishCacheWrite;
        const cache = {
            match: jest.fn(() => Promise.resolve(null)),
            put: jest.fn(() => new Promise(resolve => {
                finishCacheWrite = resolve;
            }))
        };
        global.caches.open.mockResolvedValue(cache);
        global.fetch.mockResolvedValue({
            ok: true,
            arrayBuffer: () => Promise.resolve(buffer)
        });
        let preloadFinished = false;

        const preload = preloadContent(persistentUrl).then(() => {
            preloadFinished = true;
        });
        for (let i = 0; i < 10 && cache.put.mock.calls.length === 0; i++) {
            await Promise.resolve();
        }

        expect(cache.put).toHaveBeenCalledTimes(1);
        expect(preloadFinished).toBe(false);
        finishCacheWrite();
        await preload;
        expect(preloadFinished).toBe(true);
    });

    test('revalidates expired entry with If-None-Match and reuses buffer on 304', async () => {
        const buffer = new ArrayBuffer(4);
        const headerMap = {
            'x-mw-cached-at': String(Date.now() - (10 * 60 * 1000)), // expired
            'x-mw-etag': '"project-123"'
        };
        const cachedResponse = {
            headers: {
                get: name => headerMap[name.toLowerCase()] || null
            },
            arrayBuffer: () => Promise.resolve(buffer)
        };

        const cache = {
            match: jest.fn(() => Promise.resolve(cachedResponse)),
            put: jest.fn(() => Promise.resolve())
        };
        global.caches.open.mockResolvedValue(cache);
        global.fetch.mockResolvedValue({
            status: 304,
            ok: false
        });

        const loaded = await cachedFetchBuffer(url);
        expect(global.fetch).toHaveBeenCalledWith(url, {
            headers: {
                'If-None-Match': '"project-123"'
            }
        });
        expect(loaded).toBe(buffer);
        expect(cache.put).toHaveBeenCalledTimes(1);
    });

    test('uses a cached immutable file without revalidating it', async () => {
        const assetUrl = 'https://assets.example/0123456789abcdef0123456789abcdef.png';
        const cached = new Uint8Array([7, 8, 9]).buffer;
        const tenMinutesAgo = String(Date.now() - (10 * 60 * 1000));
        global.caches.open = jest.fn(() => Promise.resolve({
            match: jest.fn(() => Promise.resolve({
                arrayBuffer: async () => cached,
                headers: {get: name => (name === 'x-mw-cached-at' ? tenMinutesAgo : null)}
            })),
            put: jest.fn(() => Promise.resolve()),
            delete: jest.fn(() => Promise.resolve())
        }));

        await expect(cachedFetchBuffer(assetUrl, {immutable: true})).resolves.toBe(cached);
        expect(global.fetch).not.toHaveBeenCalled();

        clearContentCache();
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            headers: {get: () => null},
            arrayBuffer: async () => cached
        });
        await cachedFetchBuffer(assetUrl);
        expect(global.fetch).toHaveBeenCalledTimes(1);
    });
});

test('a file that must not be kept is neither read from nor written to the cache', async () => {
    const {caches: savedCaches, fetch: savedFetch} = global;
    const open = jest.fn();
    global.caches = {open};
    global.fetch = jest.fn(() => Promise.resolve({
        ok: true, status: 200, arrayBuffer: () => Promise.resolve(new Uint8Array([1, 2]).buffer)
    }));
    const url = 'https://api.test/evidence/project.json?k=key';
    expect(new Uint8Array(await fetchWithoutKeeping(url))).toHaveLength(2);
    expect(global.fetch).toHaveBeenCalledWith(url, {cache: 'no-store'});
    global.fetch.mockResolvedValue({ok: false, status: 404});
    await expect(fetchWithoutKeeping(url)).rejects.toThrow('404');
    expect(open).not.toHaveBeenCalled();
    global.caches = savedCaches;
    global.fetch = savedFetch;
});
