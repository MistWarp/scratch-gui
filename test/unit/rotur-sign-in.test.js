const mockOauth = {session: null, signIn: jest.fn()};
jest.mock('../../src/lib/rotur/oauth.js', () => ({
    readSession: () => mockOauth.session,
    getAccessToken: () => Promise.resolve(mockOauth.session && mockOauth.session.accessToken),
    signIn: (...args) => mockOauth.signIn(...args),
    signOut: jest.fn(() => {
        mockOauth.session = null;
    }),
    completeRedirect: () => Promise.resolve(null),
    onSessionChange: jest.fn()
}));
const mockRotur = {abilities: null, me: {'username': 'sam', 'sys.id': 'id-1'}, created: 0};
jest.mock('rotur-sdk', () => ({
    Rotur: class {
        constructor () {
            mockRotur.created += 1;
            this.token = null;
            this.socket = {};
            this.me = {
                get: jest.fn(() => Promise.resolve(mockRotur.me)),
                abilities: () => Promise.resolve(mockRotur.abilities)
            };
        }
        get loggedIn () {
            return Boolean(this.token);
        }
        setToken (token) {
            this.token = token;
        }
        logout () {
            this.token = null;
        }
    }
}));

const client = require('../../src/lib/rotur/client.js');

const signInWith = scopes => {
    mockOauth.signIn.mockImplementation(asked => {
        mockOauth.session = {accessToken: 'rotur_st_new', scopes: ['profile', ...(scopes || asked)], subject: 'id-1'};
        return Promise.resolve(mockOauth.session);
    });
};

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    mockOauth.session = null;
    mockOauth.signIn.mockReset();
    mockRotur.abilities = null;
    mockRotur.me = {'username': 'sam', 'sys.id': 'id-1'};
});

test('restoring while signed out does not construct a Rotur SDK client', async () => {
    await expect(client.restoreSession()).resolves.toBeNull();
    expect(mockRotur.created).toBe(0);
    expect(client.isLoggedIn()).toBe(false);
    expect(client.getCurrentToken()).toBeNull();
});

test('restoring from the session cache does not construct a Rotur SDK client until needed', async () => {
    mockOauth.session = {accessToken: 'rotur_st_cached', scopes: ['profile'], subject: 'id-1'};
    sessionStorage.setItem('mw:rotur-restore', JSON.stringify({
        user: {username: 'sam', id: 'id-1', avatarUrl: 'https://avatars.rotur.dev/sam', bio: null},
        at: Date.now(),
        account: 'id-1'
    }));
    await expect(client.restoreSession()).resolves.toMatchObject({username: 'sam', id: 'id-1'});
    expect(mockRotur.created).toBe(0);
    expect(client.isLoggedIn()).toBe(true);
    expect(client.getCurrentToken()).toBe('rotur_st_cached');

    client.logout();
    expect(mockRotur.created).toBe(0);
    expect(client.isLoggedIn()).toBe(false);
    expect(client.getCurrentToken()).toBeNull();
});

test('signing in asks for nothing that spends credits, changes settings or reads secrets', async () => {
    signInWith();
    await client.login();
    const asked = mockOauth.signIn.mock.calls[0][0];
    for (const scope of [
        'credits:transfer', 'credits:manage', 'gifts:create', 'items:buy', 'cosmetics:buy', 'cosmetics:gift',
        'account:settings', 'signing:private', 'tokens:manage', 'account:delete', 'groups:manage', 'email'
    ]) {
        expect(asked).not.toContain(scope);
    }
    expect(asked).toEqual(expect.arrayContaining(['offline_access', 'account:view', 'notifications:view', 'signing:keys']));
    expect(new Set(asked).size).toBe(asked.length);
    // The sign-in buttons may fall back to a redirect.
    expect(mockOauth.signIn.mock.calls[0][1]).toEqual({redirectFallback: true});
});

test('someone on the old sign-in stays signed in and is offered a reconnect', async () => {
    localStorage.setItem('mw:rotur-token', 'rotur_legacy');
    await expect(client.restoreSession()).resolves.toMatchObject({username: 'sam', id: 'id-1'});
    expect(client.getCurrentToken()).toBe('rotur_legacy');
    expect(client.needsReconnect()).toBe(true);
    expect(client.accountKey()).toBe('rotur_legacy');
});

test('reconnecting replaces the old token with a Sign in with Rotur session', async () => {
    localStorage.setItem('mw:rotur-token', 'rotur_legacy');
    signInWith();
    await client.login();
    expect(localStorage.getItem('mw:rotur-token')).toBeNull();
    expect(client.getCurrentToken()).toBe('rotur_st_new');
    expect(client.needsReconnect()).toBe(false);
    expect(client.accountKey()).toBe('id-1');
    expect(JSON.stringify(sessionStorage)).not.toContain('rotur_st_new');
});

test('switching scopes off on the consent screen never nags or leaves the page', async () => {
    // They turned off groups on Rotur's consent screen.
    mockOauth.session = {accessToken: 'rotur_st_a', scopes: ['profile', 'account:view'], subject: 'id-1'};
    expect(client.needsReconnect()).toBe(false);
    await expect(client.ensureScopes(['groups:view'])).resolves.toBe(false);
    expect(mockOauth.signIn).not.toHaveBeenCalled();
    await expect(client.ensureScopes(['account:view'])).resolves.toBe(true);

    // A click can still ask, in a popup only.
    signInWith(['account:view', 'groups:view']);
    await expect(client.ensureScopes(['groups:view'], {prompt: true})).resolves.toBe(true);
    expect(mockOauth.signIn.mock.calls[0][0]).toEqual(expect.arrayContaining(['groups:view', 'account:view']));
    expect(mockOauth.signIn.mock.calls[0][1]).toEqual({redirectFallback: false});
});

test('the old sign-in reports the permissions its token really has', async () => {
    localStorage.setItem('mw:rotur-token', 'rotur_legacy');
    await client.restoreSession();
    mockRotur.abilities = {token_type: 'sub', permissions: ['account:view', 'credits:view']};
    await expect(client.ensureScopes(['credits:view'])).resolves.toBe(true);
    await expect(client.ensureScopes(['signing:private'])).resolves.toBe(false);
    mockRotur.abilities = {token_type: 'main', permissions: []};
    await expect(client.ensureScopes(['signing:private'])).resolves.toBe(true);
});

test('the cached profile only counts for the account it was saved for', async () => {
    mockOauth.session = {accessToken: 'rotur_st_a', scopes: ['profile'], subject: 'id-1'};
    await expect(client.restoreSession()).resolves.toMatchObject({username: 'sam'});
    // Another tab switched account.
    mockOauth.session = {accessToken: 'rotur_st_b', scopes: ['profile'], subject: 'id-2'};
    mockRotur.me = {'username': 'kit', 'sys.id': 'id-2'};
    await expect(client.restoreSession()).resolves.toMatchObject({username: 'kit', id: 'id-2'});
});

test('presence asks for status:update and still takes an older login with account:profile', async () => {
    signInWith();
    await client.login();
    expect(mockOauth.signIn.mock.calls[0][0]).toEqual(expect.arrayContaining(['status:update', 'account:profile']));
    for (const [permissions, supported] of [
        [['status:update'], true],
        [['account:profile'], true],
        [['account:view'], false]
    ]) {
        mockRotur.abilities = {token_type: 'app', permissions};
        await expect(client.presenceSupported()).resolves.toBe(supported);
    }
});

test('a session with account:profile covers status:update without asking again', async () => {
    mockOauth.session = {accessToken: 'rotur_st_old', scopes: ['profile', 'account:view', 'account:profile'], subject: 'id-1'};
    await expect(client.ensureScopes(['status:update'], {prompt: true})).resolves.toBe(true);
    expect(mockOauth.signIn).not.toHaveBeenCalled();
    mockOauth.session = {accessToken: 'rotur_st_old', scopes: ['profile', 'account:view'], subject: 'id-1'};
    await expect(client.ensureScopes(['status:update'])).resolves.toBe(false);
    expect(mockOauth.signIn).not.toHaveBeenCalled();
});

test('failing to load the Rotur SDK during restore throws a transient error', async () => {
    let isolatedClient;
    jest.isolateModules(() => {
        jest.doMock('../../src/lib/import-with-retry.js', () => ({
            importWithRetry: () => Promise.reject(new Error('Failed to fetch dynamically imported module'))
        }));
        isolatedClient = require('../../src/lib/rotur/client.js');
    });
    mockOauth.session = {accessToken: 'rotur_st_net', scopes: ['profile'], subject: 'id-1'};
    await expect(isolatedClient.restoreSession()).rejects.toMatchObject({transient: true});
});

test('logging out while the Rotur SDK is loading does not attach the old token', async () => {
    let resolveLoad;
    const setToken = jest.fn();
    let isolatedClient;
    jest.isolateModules(() => {
        jest.doMock('../../src/lib/import-with-retry.js', () => ({
            importWithRetry: () => new Promise(resolve => {
                resolveLoad = resolve;
            })
        }));
        isolatedClient = require('../../src/lib/rotur/client.js');
    });
    mockOauth.session = {accessToken: 'rotur_st_race', scopes: ['profile'], subject: 'id-1'};
    const restoring = isolatedClient.restoreSession();
    await new Promise(resolve => setTimeout(resolve, 0));
    isolatedClient.logout();
    resolveLoad({
        Rotur: class {
            constructor () {
                this.token = null;
            }
            get loggedIn () {
                return Boolean(this.token);
            }
            setToken (token) {
                setToken(token);
                this.token = token;
            }
            logout () {
                this.token = null;
            }
        }
    });
    await expect(restoring).resolves.toBeNull();
    expect(setToken).not.toHaveBeenCalled();
    expect(isolatedClient.isLoggedIn()).toBe(false);
});

const delayedSdk = () => {
    let finish;
    let api;
    let sessionChanged;
    const load = jest.fn(() => new Promise(resolve => {
        finish = resolve;
    }));
    jest.isolateModules(() => {
        jest.doMock('../../src/lib/import-with-retry.js', () => ({importWithRetry: load}));
        api = require('../../src/lib/rotur/client.js');
        sessionChanged = require('../../src/lib/rotur/oauth.js').onSessionChange.mock.calls.slice(-1)[0][0];
    });
    const socket = {connected: true, on: jest.fn(), getKey: () => ({tier: 'Plus'}), onKeyChange: jest.fn()};
    const instance = {
        socket,
        setToken: jest.fn(token => {
            instance.loggedIn = true;
            instance.token = token;
        }),
        loggedIn: false,
        logout: jest.fn()
    };
    return {
        api,
        instance,
        load,
        change: session => {
            mockOauth.session = session;
            sessionChanged(session);
        },
        finish: () => finish({Rotur: jest.fn(() => instance)})
    };
};

test.each(['oauth', 'legacy'])('a remote %s sign-out before the SDK arrives never opens a socket', async kind => {
    const sdk = delayedSdk();
    if (kind === 'oauth') mockOauth.session = {accessToken: 'old', subject: 'id-1'};
    else localStorage.setItem('mw:rotur-token', 'old');
    const restoring = sdk.api.restoreSession();
    await new Promise(resolve => setTimeout(resolve, 0));
    if (kind === 'oauth') sdk.change(null);
    else localStorage.removeItem('mw:rotur-token');
    sdk.finish();
    await expect(restoring).resolves.toBeNull();
    expect(sdk.instance.setToken).not.toHaveBeenCalled();
    expect(sdk.api.isLoggedIn()).toBe(false);
});

test('a legacy permission check fails if another account signs in while loading', async () => {
    localStorage.setItem('mw:rotur-token', 'old');
    const sdk = delayedSdk();
    const permission = sdk.api.ensureScopes(['credits:daily']);
    sdk.change({accessToken: 'new', subject: 'id-2'});
    sdk.finish();
    await expect(permission).rejects.toThrow('account changed');
});

test('a later SDK load connects pending subscriptions but skips cancelled ones', async () => {
    const sdk = delayedSdk();
    sdk.change({accessToken: 'new', subject: 'id-2'});
    sdk.load.mockRejectedValueOnce(new Error('offline'));
    const tier = jest.fn();
    const cancelled = jest.fn();
    sdk.api.subscribeNotifications(jest.fn());
    sdk.api.subscribeTier(tier);
    sdk.api.subscribeTier(cancelled)();
    await new Promise(resolve => setTimeout(resolve, 0));
    const retry = sdk.api.loadRotur();
    sdk.finish();
    await retry;
    expect(sdk.instance.socket.on).toHaveBeenCalledWith('notification', expect.any(Function));
    expect(tier).toHaveBeenCalledWith('Plus');
    expect(cancelled).not.toHaveBeenCalled();
});

test('a refreshed credential survives a delayed session broadcast while restoring', async () => {
    const sdk = delayedSdk();
    mockOauth.session = {accessToken: 'old', subject: 'id-1'};
    const restoring = sdk.api.restoreSession();
    await new Promise(resolve => setTimeout(resolve, 0));
    mockOauth.session = {accessToken: 'refreshed', subject: 'id-1'};
    sdk.finish();
    await expect(restoring).rejects.toMatchObject({transient: true});
    expect(mockOauth.session.accessToken).toBe('refreshed');
    expect(sdk.instance.setToken).not.toHaveBeenCalled();
});
