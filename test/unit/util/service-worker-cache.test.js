/** @jest-environment node */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const setup = () => {
    const handlers = {};
    const cache = {match: jest.fn(), put: jest.fn(), keys: jest.fn(async () => []), delete: jest.fn()};
    const context = {
        self: {addEventListener: (type, handler) => {
            handlers[type] = handler;
        },
        clients: {claim: jest.fn()},
        location: {origin: 'https://mistwarp.org'}},
        caches: {open: jest.fn(async () => cache),
            keys: jest.fn(async () => ['mistwarp-old']),
            delete: jest.fn(async () => true)},
        fetch: jest.fn(),
        URL,
        console: {log: jest.fn()},
        setInterval: jest.fn()
    };
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,
        '../../../src/playground/service-worker.js'), 'utf8'), context);
    return {handlers, cache, context};
};

test('page navigation gets fresh HTML instead of stale chunk references', async () => {
    const {handlers, cache, context} = setup();
    const fresh = {status: 200, clone: () => 'fresh copy'};
    context.fetch.mockResolvedValue(fresh);
    cache.match.mockResolvedValue('stale HTML');
    const request = {url: 'https://mistwarp.org/', method: 'GET', mode: 'navigate'};
    let response;
    handlers.fetch({request,
        respondWith: promise => {
            response = promise;
        }});
    await expect(response).resolves.toBe(fresh);
    expect(cache.match).not.toHaveBeenCalled();
    expect(cache.put).toHaveBeenCalledWith(request, 'fresh copy');
});

test('offline page navigation still uses cached HTML', async () => {
    const {handlers, cache, context} = setup();
    context.fetch.mockRejectedValue(new Error('Offline'));
    cache.match.mockResolvedValue('cached HTML');
    let response;
    handlers.fetch({request: {url: 'https://mistwarp.org/', method: 'GET', mode: 'navigate'},
        respondWith: promise => {
            response = promise;
        }});
    await expect(response).resolves.toBe('cached HTML');
});

test('activation waits for cache cleanup before claiming clients', async () => {
    const {handlers, context} = setup();
    let pending;
    handlers.activate({waitUntil: promise => {
        pending = promise;
    }});
    await pending;
    expect(context.caches.delete).toHaveBeenCalledWith('mistwarp-old');
    expect(context.self.clients.claim).toHaveBeenCalledTimes(1);
});

test.each([
    ['https://mistwarp.org/package/', 0],
    ['https://mistwarp.org/package/js/p4.js', 0],
    ['https://mistwarp.org/packages', 1],
    ['https://elsewhere.example/package/', 1]
])('leaves the packager to its own worker: %s', async (url, answered) => {
    const {handlers, context} = setup();
    context.fetch.mockResolvedValue({status: 404});
    const respondWith = jest.fn();
    handlers.fetch({request: {url, method: 'GET', mode: 'navigate'}, respondWith});
    await Promise.all(respondWith.mock.calls.map(([response]) => response));
    expect(respondWith).toHaveBeenCalledTimes(answered);
});

test.each([
    ['/v1/me/extensions/clock/submissions/private', false],
    ['/v1/extensions/clock', true],
    ['/v1/extensions/clock', false],
    ['/v1/admin/store/extensions', true]
])('never reads or writes private extension data in the worker: %s', (pathname, authenticated) => {
    const {handlers, context} = setup();
    const respondWith = jest.fn();
    const headers = new Headers(authenticated ? {Authorization: 'Bearer synthetic'} : {});
    handlers.fetch({request: {url: `https://api.mistwarp.org${pathname}`, method: 'GET', headers}, respondWith});
    expect(respondWith).not.toHaveBeenCalled();
    expect(context.caches.open).not.toHaveBeenCalled();
});

test('activation removes cached owner data without losing page HTML or project data', async () => {
    const {handlers, cache, context} = setup();
    const owner = {url: 'https://api.mistwarp.org/v1/extensions/clock'};
    const draft = {url: 'https://api.mistwarp.org/v1/me/extensions/clock/submissions/private'};
    context.caches.keys.mockResolvedValue(['mistwarp-runtime-v2']);
    cache.keys.mockResolvedValue([owner, draft, {url: 'https://mistwarp.org/'},
        {url: 'https://api.mistwarp.org/v1/projects/x/editor'}]);
    const waitUntil = jest.fn();
    handlers.activate({waitUntil});
    await waitUntil.mock.calls[0][0];
    expect(context.caches.delete).not.toHaveBeenCalled();
    expect(cache.delete.mock.calls).toEqual([[owner], [draft]]);
});

test('a signed-in editor can still open cached projects offline', async () => {
    const {handlers, cache, context} = setup();
    context.fetch.mockRejectedValue(new Error('Offline'));
    cache.match.mockResolvedValue('saved project');
    const respondWith = jest.fn();
    const headers = new Headers({Authorization: 'Bearer synthetic'});
    handlers.fetch({request: {url: 'https://api.mistwarp.org/v1/projects/x/editor', method: 'GET', headers}, respondWith});
    await expect(respondWith.mock.calls[0][0]).resolves.toBe('saved project');
});
