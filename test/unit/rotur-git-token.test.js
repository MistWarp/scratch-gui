jest.mock('@isomorphic-git/lightning-fs', () => class MemorylessFs {
    constructor () {
        this.promises = {};
    }
});

const TOKEN = 'secret-token';

const http = require('isomorphic-git/http/web');
const {getAuth, getGitUsername, isRoturGitUrl, listBranches} = require('../../src/lib/rotur/git-api.js');
const {local} = require('../../src/modules/storage');
const {corsProxyForUrl, git} = require('../../src/lib/git/browser-git.js');

const originalFetch = global.fetch;

// A Git server that asks for credentials, the way any server can.
const signedIn = () => Promise.resolve({ok: true, status: 200, json: () => Promise.resolve({login: 'sophie'})});

const recordRequests = () => {
    const requests = [];
    global.fetch = jest.fn((url, init = {}) => {
        requests.push({url: String(url), headers: {...(init.headers || {})}});
        if (String(url) === 'https://git.rotur.dev/api/v1/user') return signedIn();
        return Promise.resolve({
            url: String(url),
            status: 401,
            statusText: 'Unauthorized',
            headers: new Map([['www-authenticate', 'Basic realm="git"']]),
            body: null,
            arrayBuffer: () => Promise.resolve(new ArrayBuffer(0))
        });
    });
    return requests;
};

beforeEach(() => local.writeJSON('mw:rotur-git-token', {username: 'sophie', token: TOKEN, owner: 'sophie'}));

afterEach(() => {
    global.fetch = originalFetch;
});

test('Rotur Git credentials are only given to Rotur Git over https', async () => {
    global.fetch = jest.fn(signedIn);
    await expect(getAuth('https://git.rotur.dev/sophie/game.git'))
        .resolves.toEqual({username: 'sophie', password: TOKEN});
    for (const url of [
        'https://evil.example/repo.git',
        'http://git.rotur.dev/sophie/game.git',
        'https://git.rotur.dev.evil.example/sophie/game.git',
        'https://user:pass@git.rotur.dev/sophie/game.git',
        'https://cors.isomorphic-git.org/git.rotur.dev/sophie/game.git',
        undefined
    ]) {
        expect(isRoturGitUrl(url)).toBe(false);
        await expect(getAuth(url)).resolves.toEqual({cancel: true});
    }
});

test('a server that answers 401 never receives the Rotur Git token', async () => {
    const requests = recordRequests();
    // This is what ?clone=<url> did: clone any URL with Rotur Git's onAuth.
    await expect(git.getRemoteInfo({
        http,
        corsProxy: corsProxyForUrl('https://evil.example/repo.git'),
        url: 'https://evil.example/repo.git',
        onAuth: getAuth
    })).rejects.toThrow();
    expect(requests.map(request => request.url)).toEqual([
        'https://cors.isomorphic-git.org/evil.example/repo.git/info/refs?service=git-upload-pack'
    ]);
    expect(JSON.stringify(requests)).not.toContain(Buffer.from(`sophie:${TOKEN}`).toString('base64'));
    expect(requests[0].headers.Authorization).toBeUndefined();
});

test('Rotur Git never goes through the CORS proxy', () => {
    for (const url of [
        'https://git.rotur.dev/sophie/game.git',
        'http://git.rotur.dev/sophie/game.git',
        'https://GIT.ROTUR.DEV/sophie/game.git'
    ]) {
        expect(corsProxyForUrl(url)).toBeNull();
    }
    expect(corsProxyForUrl('https://github.com/MistWarp/scratch-gui.git')).toBe('https://cors.isomorphic-git.org');
});

test('Rotur Git is asked directly, so its token never reaches the proxy', async () => {
    const requests = recordRequests();
    const url = 'https://git.rotur.dev/sophie/game.git';
    await expect(git.getRemoteInfo({http, corsProxy: corsProxyForUrl(url), url, onAuth: getAuth}))
        .rejects.toThrow();
    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) {
        expect(request.url.startsWith('https://git.rotur.dev/')).toBe(true);
    }
});

test('pushing without a connection says how to connect', async () => {
    local.remove('mw:rotur-git-token');
    await expect(getAuth('https://git.rotur.dev/sophie/game.git')).rejects.toThrow('Connect Rotur Git first');
});

test('a connection ended on Rotur Git is forgotten and says so', async () => {
    global.fetch = jest.fn(() => Promise.resolve({ok: false, status: 401, json: () => Promise.resolve({})}));
    await expect(getAuth('https://git.rotur.dev/sophie/game.git')).rejects.toThrow('ended this connection');
    expect(getGitUsername()).toBeNull();
});

test('a public repository still opens after the connection has ended', async () => {
    global.fetch = jest.fn((url, init = {}) => Promise.resolve(init.headers && init.headers.Authorization ?
        {ok: false, status: 401, json: () => Promise.resolve({})} :
        {ok: true, status: 200, json: () => Promise.resolve([{name: 'main', commit: {id: 'abc'}}])}));
    await expect(listBranches('someone', 'game')).resolves.toEqual([{name: 'main', sha: 'abc'}]);
    expect(getGitUsername()).toBeNull();
});
