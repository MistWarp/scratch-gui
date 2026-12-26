jest.mock('../../../src/lib/account/origins.js', () => ({
    ACCOUNT_ORIGIN: 'https://mistwarp.org',
    EDITOR_ORIGIN: 'https://editor.mistwarp.org',
    isSplitEditor: () => true,
    isEditorOrigin: origin => origin === 'https://editor.mistwarp.org'
}));

const mockIdentityListeners = new Set();
let mockIdentity = {status: 'ready', user: {username: 'mist', id: 'u1', bio: null}, banMessage: null};
const mockCall = jest.fn();
let mockTokens = 0;
jest.mock('../../../src/lib/account/bridge.js', () => ({
    connect: jest.fn(() => {
        for (const listener of mockIdentityListeners) listener(mockIdentity);
        return Promise.resolve();
    }),
    call: (...args) => mockCall(...args),
    getIdentity: () => mockIdentity,
    subscribeIdentity: listener => {
        mockIdentityListeners.add(listener);
        return () => mockIdentityListeners.delete(listener);
    }
}));

jest.mock('../../../src/lib/rotur/git-api.js', () => ({keepGitFor: jest.fn()}));

const {keepGitFor} = require('../../../src/lib/rotur/git-api.js');
const identity = require('../../../src/lib/rotur/identity.js');
const {request, loadSession} = require('../../../src/lib/community/api.js');
const {isLoggedIn, getAccessToken, accountKey, syncActivity, clearActivity} = require('../../../src/lib/rotur/client.js');

beforeEach(() => {
    localStorage.clear();
    mockCall.mockReset();
    mockCall.mockImplementation(async method => {
        if (method === 'editorSession') {
            mockTokens += 1;
            return {token: `editor-${mockTokens}`, expiresAt: Date.now() + 3600000};
        }
        if (method === 'signOut') return {status: 'idle', user: null};
        return null;
    });
});

test('restoring the split editor uses the account frame and never stores credentials', async () => {
    const user = await identity.restore();
    expect(user).toMatchObject({username: 'mist', id: 'u1', avatarUrl: expect.stringContaining('mist')});
    expect(loadSession()).toMatch(/^editor-\d+$/);
    expect(isLoggedIn()).toBe(true);
    await expect(getAccessToken()).resolves.toBeNull();
    expect(accountKey()).toBe('u1');
    expect(localStorage.getItem('mw:mistwarp-session')).toBeNull();
    expect(localStorage.getItem('mw:rotur-oauth')).toBeNull();
    expect(localStorage.getItem('mw:rotur-token')).toBeNull();
});

test('a rejected editor token is replaced through the account frame once', async () => {
    await identity.restore();
    const auth = [];
    window.fetch = jest.fn((url, options) => {
        auth.push(options.headers.Authorization);
        return Promise.resolve(auth.length === 1 ?
            {ok: false, status: 401, json: () => Promise.resolve({error: 'not authenticated'})} :
            {ok: true, status: 200, json: () => Promise.resolve({ok: true, value: 1})});
    });
    await expect(request('/me/quota', {cache: false})).resolves.toMatchObject({value: 1});
    expect(auth).toEqual([expect.stringMatching(/^Bearer editor-/), expect.stringMatching(/^Bearer editor-/)]);
    expect(auth[0]).not.toBe(auth[1]);
});

test('signing out asks the account frame and clears the editor token', async () => {
    await identity.restore();
    await identity.logout();
    expect(mockCall).toHaveBeenCalledWith('signOut');
    expect(identity.getState().user).toBeNull();
    expect(loadSession()).toBeNull();
});

test('sharing a saved project asks the account frame to publish it', async () => {
    await identity.restore();
    mockCall.mockClear();
    mockCall.mockResolvedValueOnce({ok: true});

    await identity.shareProject('p123');

    expect(mockCall).toHaveBeenCalledWith('publishProject', {id: 'p123'});

    const aiDisclosure = {level: 'none', uses: []};
    await identity.shareProject('p123', aiDisclosure);
    expect(mockCall).toHaveBeenLastCalledWith('publishProject', {id: 'p123', aiDisclosure});
});

test('replacing history asks the account frame and stops when the answer is no', async () => {
    await identity.restore();
    mockCall.mockResolvedValueOnce({approval: 'approval-1'});
    await expect(identity.approveHistoryReplacement('p123', 'rev-1')).resolves.toBe('approval-1');
    expect(mockCall).toHaveBeenLastCalledWith('replaceHistory', {id: 'p123', revision: 'rev-1'});
    mockCall.mockResolvedValueOnce(null);
    await expect(identity.approveHistoryReplacement('p123', 'rev-1'))
        .rejects.toMatchObject({code: 'replacement_declined'});
});

test('a sign-out the user cancels in the frame keeps the editor signed in', async () => {
    await identity.restore();
    const before = loadSession();
    mockCall.mockImplementation(async method => (method === 'signOut' ? mockIdentity : null));
    await identity.logout();
    expect(identity.getState().user).toMatchObject({username: 'mist'});
    expect(loadSession()).toBe(before);
});

test('a rejected token is reported to the frame as stale', async () => {
    await identity.restore();
    const first = loadSession();
    window.fetch = jest.fn(() => Promise.resolve({ok: false, status: 401, json: () => Promise.resolve({})}));
    await request('/me/quota', {cache: false}).catch(() => null);
    expect(mockCall).toHaveBeenCalledWith('editorSession', {stale: first});
});

test('several requests rejected at once still report the token as stale', async () => {
    await identity.restore();
    const first = loadSession();
    mockCall.mockClear();
    window.fetch = jest.fn(() => Promise.resolve({ok: false, status: 401, json: () => Promise.resolve({})}));
    await Promise.all([
        request('/me/quota', {cache: false}).catch(() => null),
        request('/me/settings', {cache: false}).catch(() => null),
        request('/notifications', {cache: false}).catch(() => null)
    ]);
    const sessionCalls = mockCall.mock.calls.filter(([method]) => method === 'editorSession');
    expect(sessionCalls.length).toBeGreaterThan(0);
    expect(sessionCalls[sessionCalls.length - 1][1]).toEqual({stale: expect.any(String)});
    expect(sessionCalls.every(([, args]) => args.stale)).toBe(true);
    expect(sessionCalls[0][1]).toEqual({stale: first});
});

test('signing out elsewhere reaches the editor', async () => {
    await identity.restore();
    mockIdentity = {status: 'idle', user: null, banMessage: null};
    for (const listener of mockIdentityListeners) listener(mockIdentity);
    expect(identity.getState().user).toBeNull();
    expect(loadSession()).toBeNull();
    mockIdentity = {status: 'ready', user: {username: 'mist', id: 'u1', bio: null}, banMessage: null};
});

test('only a confirmed sign-out ends the Rotur Git connection', async () => {
    await identity.restore();
    const tell = next => Promise.all([...mockIdentityListeners].map(listener => listener(next)));
    keepGitFor.mockClear();
    await tell({status: 'idle', user: null, banMessage: null, unconfirmed: true});
    expect(keepGitFor).not.toHaveBeenCalled();
    await tell({status: 'restoring', user: null, banMessage: null});
    await tell({status: 'idle', user: null, banMessage: null, unconfirmed: false});
    expect(keepGitFor).toHaveBeenCalledWith(null);
});

test('the editor learns who is signed in only once it holds an editor token', async () => {
    await identity.restore();
    await identity.logout();
    let release;
    mockCall.mockImplementation(method => (method === 'editorSession' ?
        new Promise(resolve => {
            release = () => resolve({token: 'late-token', expiresAt: Date.now() + 3600000});
        }) :
        Promise.resolve(null)));
    const seen = [];
    const unsubscribe = identity.subscribe(state => seen.push(state.user ? loadSession() : 'signed out'));
    for (const listener of mockIdentityListeners) listener(mockIdentity);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(identity.getState().user).toBeNull();
    release();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(identity.getState().user).toMatchObject({username: 'mist'});
    expect(seen.filter(value => value !== 'signed out')).toEqual(['late-token']);
    unsubscribe();
});

test('switching accounts drops the old editor token', async () => {
    await identity.restore();
    const before = loadSession();
    expect(before).toBeTruthy();
    for (const listener of mockIdentityListeners) {
        listener({status: 'ready', user: {username: 'someone-else', id: 'u2', bio: null}, banMessage: null});
    }
    expect(loadSession()).toBeNull();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(identity.getState().user).toMatchObject({username: 'someone-else'});
    expect(loadSession()).not.toBe(before);
});

test('one editor load mints one token even when the frame announces the user while connecting', async () => {
    await identity.logout();
    mockCall.mockClear();
    await identity.restore();
    expect(mockCall.mock.calls.filter(([method]) => method === 'editorSession')).toHaveLength(1);
});

test('a failed mint is not retried on every request', async () => {
    await identity.logout();
    mockCall.mockImplementation(method => (method === 'editorSession' ?
        Promise.reject(new Error('rate limited')) :
        Promise.resolve(null)));
    await identity.restore();
    window.fetch = jest.fn(() => Promise.resolve({ok: true, status: 200, json: () => Promise.resolve({ok: true})}));
    await request('/me/quota', {cache: false});
    await request('/me/quota', {cache: false});
    expect(mockCall.mock.calls.filter(([method]) => method === 'editorSession')).toHaveLength(1);
});

test('editing presence goes to the account frame with only the presence fields', async () => {
    await identity.restore();
    mockCall.mockClear();
    await syncActivity({projectTitle: 'Game',
        doing: 'Editing',
        collaborating: false,
        url: 'https://mistwarp.org/project/p1',
        editingSince: 5,
        token: 'nope'});
    expect(mockCall).toHaveBeenCalledWith('activity', {
        action: 'set',
        context: {projectTitle: 'Game',
            doing: 'Editing',
            collaborating: false,
            url: 'https://mistwarp.org/project/p1',
            editingSince: 5}
    });
    clearActivity();
    expect(mockCall).toHaveBeenCalledWith('activity', {action: 'clear'});
});

test('a request made before the account frame connects waits for it and uses an editor token', async () => {
    jest.resetModules();
    const signedIn = mockIdentity;
    mockIdentity = {status: 'restoring', user: null, banMessage: null};
    const bridge = require('../../../src/lib/account/bridge.js');
    let finishConnecting = null;
    const connected = new Promise(resolve => {
        finishConnecting = () => {
            mockIdentity = signedIn;
            for (const listener of mockIdentityListeners) listener(mockIdentity);
            resolve();
        };
    });
    bridge.connect.mockImplementation(() => connected);
    const fresh = require('../../../src/lib/rotur/identity.js');
    const api = require('../../../src/lib/community/api.js');
    const auth = [];
    window.fetch = jest.fn((url, options) => {
        auth.push(options.headers.Authorization);
        return Promise.resolve({ok: true, status: 200, json: () => Promise.resolve({ok: true, project: {}})});
    });
    const restoring = fresh.restore();
    const loading = api.request('/projects/p1/editor', {cache: false});
    await Promise.resolve();
    expect(window.fetch).not.toHaveBeenCalled();
    finishConnecting();
    await loading;
    await restoring;
    expect(auth).toEqual([expect.stringMatching(/^Bearer editor-/)]);
    bridge.connect.mockImplementation(() => {
        for (const listener of mockIdentityListeners) listener(mockIdentity);
        return Promise.resolve();
    });
});

test('after the account frame fails to connect, later requests stop waiting for it', async () => {
    jest.resetModules();
    const signedIn = mockIdentity;
    mockIdentity = {status: 'restoring', user: null, banMessage: null};
    const bridge = require('../../../src/lib/account/bridge.js');
    bridge.connect.mockImplementation(() => Promise.reject(Object.assign(new Error('unreachable'), {code: 'bridge'})));
    const fresh = require('../../../src/lib/rotur/identity.js');
    const api = require('../../../src/lib/community/api.js');
    window.fetch = jest.fn(() => Promise.resolve({ok: true, status: 200, json: () => Promise.resolve({ok: true})}));
    await fresh.restore().catch(() => null);
    await api.request('/projects/p1', {cache: false}).catch(() => null);
    const attempts = bridge.connect.mock.calls.length;
    expect(attempts).toBeGreaterThan(0);
    await api.request('/projects/p2', {cache: false}).catch(() => null);
    expect(bridge.connect.mock.calls.length).toBe(attempts);
    expect(window.fetch).toHaveBeenCalledTimes(2);
    mockIdentity = signedIn;
    bridge.connect.mockImplementation(() => {
        for (const listener of mockIdentityListeners) listener(mockIdentity);
        return Promise.resolve();
    });
});

test('a class account gets student protections before its editor token arrives', async () => {
    jest.resetModules();
    const signedIn = mockIdentity;
    mockIdentity = {status: 'ready', user: {username: 'ada~k7p2q', displayName: 'Ada', isStudent: true}, banMessage: null};
    let finishMint = null;
    mockCall.mockImplementation(method => (method === 'editorSession' ? new Promise(resolve => {
        finishMint = () => resolve({token: 'editor-student', expiresAt: Date.now() + 3600000});
    }) : Promise.resolve(null)));
    const fresh = require('../../../src/lib/rotur/identity.js');
    const flag = require('../../../src/lib/rotur/student-flag.js');
    const restoring = fresh.restore();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(flag.isStudentSession()).toBe(true);
    finishMint();
    await restoring;
    expect(fresh.getState().user).toMatchObject({username: 'ada~k7p2q', isStudent: true});
    mockIdentity = signedIn;
});
