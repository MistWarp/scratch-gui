import {Rotur} from 'rotur-sdk';
import {
    PROJECT_METHODS,
    authorizeProjectCall,
    grantsSilently,
    invokeProjectMethod,
    projectMethod,
    validateProjectScopes,
    appFilePath
} from '../../src/lib/rotur/project-methods.js';
import {grantedScopesFor, hasFullGrant} from '../../src/lib/rotur/extension-bridge.js';

const roturExtensions = require('scratch-vm/src/extensions/rotur/index.js');

// Run every block of every built-in Rotur extension against a recording host,
// so the allowlist is checked against what the extensions really send.
const recordExtensionCalls = async () => {
    const calls = [];
    for (const Extension of Object.values(roturExtensions)) {
        let consented = [];
        const host = {
            whenReady: () => Promise.resolve(),
            getUser: () => ({loggedIn: true, username: 'player', id: '1'}),
            projectId: () => 'project-1',
            projectName: () => 'Project',
            projectImage: () => '',
            ensureConsent: scopes => {
                consented = scopes;
                return Promise.resolve(true);
            },
            call: (method, args, opts) => {
                calls.push({method, args, opts, scopes: consented});
                return Promise.resolve({});
            }
        };
        const runtime = {roturHost: host, targets: []};
        const extension = new Extension(runtime);
        for (const block of extension.getInfo().blocks) {
            if (!block.opcode) continue;
            const args = Object.fromEntries(Object.entries(block.arguments)
                .map(([name, arg]) => [name, arg.defaultValue]));
            consented = [];
            await extension[block.opcode](args);
        }
    }
    return calls;
};

test('every method the built-in Rotur extensions call is allowlisted with its scope', async () => {
    const calls = await recordExtensionCalls();
    expect(calls.length).toBeGreaterThan(80);
    for (const {method, opts, scopes} of calls) {
        const spec = projectMethod(method);
        expect({method, allowed: Boolean(spec)}).toEqual({method, allowed: true});
        // A block's scope is what the host grants for it, after mapping.
        for (const scope of validateProjectScopes(scopes)) {
            expect({method, scope, covered: spec.scopes.includes(scope)})
                .toEqual({method, scope, covered: true});
        }
        if (opts && opts.sensitive) {
            expect({method, confirmed: Boolean(spec.confirm)}).toEqual({method, confirmed: true});
        }
    }
    const used = new Set(calls.map(call => call.method));
    expect(Object.keys(PROJECT_METHODS).filter(method => !used.has(method))).toEqual([]);
});

test.each([
    '_http.getToken',
    '_http.post',
    'constructor',
    'constructor.constructor',
    '__proto__.toString',
    'toString',
    'hasOwnProperty',
    'setToken',
    'logout',
    'tokens.create',
    'tokens.list',
    'validators.generate',
    'signing.sign',
    'me.deleteAccount',
    'me.update',
    'admin.transferCredits',
    'me.transfer',
    'me.transfer.call',
    'me.claimTime',
    'me.transactions',
    'gifts.create',
    'keys.buy',
    'groups.sendTip',
    'groups.purchaseProduct',
    'items.buy',
    'cosmetics.purchase',
    'socket.token',
    'socket.send',
    ''
])('rejects %j', method => {
    expect(projectMethod(method)).toBeNull();
    expect(() => authorizeProjectCall(method, [], ['credits:transfer'], 'project-1'))
        .toThrow('Projects cannot call Rotur method');
});

test('rejects non-string method names', () => {
    for (const method of [null, undefined, 1, {}, ['me', 'get']]) {
        expect(() => authorizeProjectCall(method, [], [], 'project-1')).toThrow('Projects cannot call');
    }
});

test('the token is never reachable through the dispatcher', async () => {
    const client = new Rotur({token: 'rotur_secret-token'});
    await expect(invokeProjectMethod(client, '_http.getToken', [])).rejects.toThrow('Projects cannot call');
    await expect(invokeProjectMethod(client, 'socket.token', [])).rejects.toThrow('Projects cannot call');
});

test('a scoped method needs a grant for one of its scopes', () => {
    expect(() => authorizeProjectCall('posts.create', ['hi'], [], 'p')).toThrow('not granted');
    expect(() => authorizeProjectCall('posts.create', ['hi'], ['posts:like'], 'p')).toThrow('not granted');
    expect(authorizeProjectCall('posts.create', ['hi'], ['posts:create'], 'p').args).toEqual(['hi']);
    expect(authorizeProjectCall('me.get', [], ['account:view'], 'p').confirm).toBeNull();
    expect(() => authorizeProjectCall('me.get', [], ['credits:view'], 'p')).toThrow('not granted');
    expect(authorizeProjectCall('profiles.get', ['someone'], [], 'p').args).toEqual(['someone']);
});

test('actions that give something away or destroy it are confirmed with text the host builds', () => {
    expect(authorizeProjectCall('items.transfer', ['hat', 'sam'], [], 'p').confirm.label).toBe('give item hat to @sam');
    expect(authorizeProjectCall('gifts.claim', ['CODE'], [], 'p').confirm.label).toBe('claim gift code CODE');
    for (const method of [
        'gifts.claim', 'keys.cancel', 'keys.delete', 'posts.delete', 'items.transfer'
    ]) {
        expect({method, confirm: Boolean(projectMethod(method).confirm)}).toEqual({method, confirm: true});
    }
});

test('project storage always uses the host project id', () => {
    expect(authorizeProjectCall('storage.get', ['other-project'], ['storage:view'], 'mine').args)
        .toEqual(['mine']);
    expect(authorizeProjectCall('storage.set', ['other-project', 'k', 'v'], ['storage:manage'], 'mine').args)
        .toEqual(['mine', 'k', 'v']);
    expect(authorizeProjectCall('storage.delete', ['x', 'k'], ['storage:delete'], '').args)
        .toEqual(['mistwarp', 'k']);
});

test('projects may only ask for scopes their blocks can use', () => {
    expect(validateProjectScopes(['posts:create', 'posts:create', 'account:view']))
        .toEqual(['posts:create', 'account:view']);
    for (const scope of ['credits:view', 'credits:daily', 'tokens:manage', 'account:delete', 'signing:private', 'account:settings',
        'validators:generate', 'full', 'constructor', 7]) {
        expect(validateProjectScopes(['posts:create', scope])).toBeNull();
    }
    expect(validateProjectScopes('posts:create')).toBeNull();
});

test('only public read scopes and per-call-confirmed scopes are granted without asking', () => {
    expect(grantsSilently(['account:view'])).toBe(true);
    for (const scope of ['notifications', 'blocked', 'friends', 'gifts', 'keys']) {
        expect(grantsSilently([`${scope}:view`])).toBe(false);
    }
    expect(grantsSilently(['gifts:claim'])).toBe(true);
    expect(grantsSilently(['posts:delete'])).toBe(true);
    expect(grantsSilently(['posts:create'])).toBe(false);
    expect(grantsSilently(['keys:manage'])).toBe(false);
    expect(grantsSilently(['account:view', 'storage:manage'])).toBe(false);
});

describe('project files stay in MistWarp\'s own Origin FS folder', () => {
    const root = '/application data/app_1938b6a87799f862@mist';
    const home = 'origin/(c) users/sam/application data/app_1938b6a87799f862@mist';
    const client = () => ({
        files: {
            pathIndex: jest.fn(() => Promise.resolve({root, username: 'Sam', index: {}})),
            getByPath: jest.fn(path => Promise.resolve({path}))
        }
    });

    test('a whole-drive request gets the app folder instead', () => {
        expect(validateProjectScopes(['files:view', 'files:manage', 'posts:create']))
            .toEqual(['files:app', 'posts:create']);
        expect(projectMethod('files.getByPath').scopes).toEqual(['files:app']);
        expect(grantsSilently(['files:app'])).toBe(false);
    });

    test.each([
        '/save.txt', 'save.txt', 'Save.TXT', `${root}/save.txt`, `${home}/save.txt`
    ])('%j is the folder\'s save.txt', async path => {
        await expect(appFilePath(client(), path)).resolves.toBe(`${home}/save.txt`);
    });

    test.each([
        'origin/(c) users/sam/documents/diary.txt',
        'origin/(c) users/kit/application data/app_1938b6a87799f862@mist/save.txt', `${home}x/save.txt`
    ])('%j outside the folder is refused', async path => {
        await expect(appFilePath(client(), path)).rejects.toThrow(`Projects can only read files in MistWarp's folder, ${root}`);
    });

    test.each(['../secrets.txt', './save.txt', 'a//b.txt', 'a\\b.txt', '', '/'])(
        '%j is refused before Rotur is asked',
        async path => {
            const rotur = client();
            await expect(appFilePath(rotur, path)).rejects.toThrow('Projects can only read files in MistWarp\'s folder');
            expect(rotur.files.pathIndex).not.toHaveBeenCalled();
        }
    );

    test('the folder is read once per token', async () => {
        const rotur = {...client(), token: 'a'};
        await appFilePath(rotur, 'one.txt');
        await appFilePath(rotur, 'two.txt');
        expect(rotur.files.pathIndex).toHaveBeenCalledTimes(1);
        rotur.token = 'b';
        await appFilePath(rotur, 'one.txt');
        expect(rotur.files.pathIndex).toHaveBeenCalledTimes(2);
    });

    test('a token Rotur gives no folder to reads nothing', async () => {
        const unscoped = {files: {pathIndex: () => Promise.resolve({index: {}, username: 'sam'})}};
        await expect(appFilePath(unscoped, '/save.txt')).rejects.toThrow('folder of its own');
    });

    test('the bridge reads by path inside the folder', async () => {
        const rotur = client();
        await invokeProjectMethod(rotur, 'files.getByPath', ['/levels/1.json']);
        expect(rotur.files.getByPath).toHaveBeenCalledWith(`${home}/levels/1.json`);
        await expect(invokeProjectMethod(rotur, 'files.getByPath', ['../x'])).rejects.toThrow('MistWarp\'s folder');
        expect(rotur.files.getByPath).toHaveBeenCalledTimes(1);
    });
});

describe('Rotur results handed to projects', () => {
    const token = 'tok_0123456789abcdef+/=';
    const makeClient = overrides => ({token, ...overrides});

    test('me.get on an old sign-in drops the token, account secrets and private system fields', async () => {
        const client = makeClient({me: {get: jest.fn(async () => ({
            'username': 'mist',
            'sys.id': 'u1',
            'sys.banned': false,
            'sys.reset_token': 'reset-secret-123456',
            'sys.email_verify_token': 'verify-secret-123456',
            'sys.logins': [{ip: '1.2.3.4'}],
            'sys.ip_hmacs': ['abc'],
            'sys.billing': {stripe_customer_id: 'cus_1'},
            'email': 'mist@example.com',
            'key': token,
            'refresh_token': 'refresh-secret-value',
            'theme': 'dark',
            'nested': {note: `Bearer ${token}`, keep: 'yes', password: 'x'},
            'bio': 'hello'
        }))}});
        const result = await invokeProjectMethod(client, 'me.get', []);
        expect(result).toEqual({
            'username': 'mist',
            'sys.id': 'u1',
            'sys.banned': false,
            'theme': 'dark',
            'nested': {note: null, keep: 'yes'},
            'bio': 'hello'
        });
        expect(JSON.stringify(result)).not.toContain('secret');
    });

    test('any method drops values that contain the token, even URL encoded, but keeps ordinary fields', async () => {
        const client = makeClient({gifts: {get: jest.fn(async () => ({
            id: 'p1',
            key: 'public-key-id',
            text: `leaked ${token}`,
            link: `https://x/?t=${encodeURIComponent(token)}`
        }))}});
        const result = await invokeProjectMethod(client, 'gifts.get', ['p1']);
        expect(result).toEqual({id: 'p1', key: 'public-key-id', text: null, link: null});
    });

    test('a token that changes during the call is still removed', async () => {
        const client = makeClient({});
        client.gifts = {get: jest.fn(async () => {
            const old = client.token;
            client.token = 'tok_new_value_9876543210';
            return {old, fresh: client.token};
        })};
        await expect(invokeProjectMethod(client, 'gifts.get', ['x'])).resolves.toEqual({old: null, fresh: null});
    });

    test('gift codes and key webhooks never reach projects', async () => {
        const client = makeClient({
            gifts: {mine: jest.fn(async () => [{id: 'g1', code: 'GIFT-SECRET', amount: 5}])},
            keys: {mine: jest.fn(async () => [{key: 'k1', name: 'VIP', webhook: 'https://discord.com/api/webhooks/1/x'}])}
        });
        await expect(invokeProjectMethod(client, 'gifts.mine', [])).resolves.toEqual([{id: 'g1', amount: 5}]);
        await expect(invokeProjectMethod(client, 'keys.mine', [])).resolves.toEqual([{key: 'k1', name: 'VIP'}]);
    });

    test('item private data and token types are handled', async () => {
        const client = makeClient({
            items: {get: jest.fn(async () => ({id: 'i1', name: 'Sword', private_data: 'secret contents'}))},
            me: {abilities: jest.fn(async () => ({token_type: 'main', permissions: ['full']}))}
        });
        await expect(invokeProjectMethod(client, 'items.get', ['i1'])).resolves.toEqual({id: 'i1', name: 'Sword'});
        await expect(invokeProjectMethod(client, 'me.abilities', [])).resolves
            .toEqual({token_type: 'main', permissions: ['full']});
    });

    test('field names holding the token are dropped and __proto__ stays an ordinary field', async () => {
        const client = makeClient({
            storage: {get: jest.fn(async () => JSON.parse(
                `{"data": {"__proto__": {"inherited": "yes"}, "${token}": 1, "score": 3}}`
            ))},
            profiles: {get: jest.fn(async () => ({username: 'mist', discord_verified: true}))}
        });
        const bag = await invokeProjectMethod(client, 'storage.get', ['mistwarp']);
        expect(Object.keys(bag.data)).toEqual(['__proto__', 'score']);
        expect(bag.data.inherited).toBeUndefined();
        expect(Object.getPrototypeOf(bag.data)).toBe(Object.prototype);
        await expect(invokeProjectMethod(client, 'profiles.get', ['mist'])).resolves
            .toEqual({username: 'mist', discord_verified: true});
    });

    test('errors reach projects as plain messages without the response or token', async () => {
        const apiError = Object.assign(new Error('Email address not verified'), {
            status: 403,
            data: {token: 'main-key-should-not-leak'}
        });
        const client = makeClient({me: {get: jest.fn(async () => {
            throw apiError;
        })}});
        const error = await invokeProjectMethod(client, 'me.get', []).catch(e => e);
        expect(error.message).toBe('Email address not verified');
        expect(error.status).toBe(403);
        expect(error.data).toBeUndefined();
        const leaky = makeClient({me: {get: jest.fn(async () => {
            throw new Error(`bad token ${token}`);
        })}});
        await expect(invokeProjectMethod(leaky, 'me.get', [])).rejects.toThrow('The Rotur request failed');
    });
});

describe('scopes and methods renamed for rotur-sdk 3', () => {
    test('the 3.x method names are allowed and the removed ones are not', () => {
        expect(projectMethod('friends.requests').scopes).toEqual(['friends:view']);
        expect(projectMethod('avatars.url').scopes).toEqual([]);
        expect(projectMethod('accounts.bannedCheck').scopes).toEqual([]);
        for (const method of ['me.requests', 'profiles.getAvatarUrl', 'check.banned']) {
            expect(projectMethod(method)).toBeNull();
        }
    });

    test('calls need the permission the SDK lists for them', () => {
        expect(projectMethod('keys.cancel').scopes).toEqual(['keys:manage']);
        expect(projectMethod('items.setPrice').scopes).toEqual(['items:manage']);
        expect(projectMethod('me.checkAuth').scopes).toEqual(['account:view']);
        expect(() => authorizeProjectCall('items.setPrice', ['hat', 5], ['items:sell'], 'p')).toThrow('not granted');
        expect(authorizeProjectCall('items.setPrice', ['hat', 5], ['items:manage'], 'p').args).toEqual(['hat', 5]);
        for (const method of ['socket.setStatus', 'socket.addActivity', 'socket.removeActivity']) {
            expect(projectMethod(method).scopes).toEqual(['status:update']);
        }
        expect(() => authorizeProjectCall('socket.setStatus', ['hi'], ['account:view'], 'p')).toThrow('not granted');
    });

    test('a request for account:profile is a request for status:update', () => {
        expect(validateProjectScopes(['account:profile'])).toEqual(['status:update']);
        expect(validateProjectScopes(['account:profile', 'status:update', 'posts:create']))
            .toEqual(['status:update', 'posts:create']);
    });

    test('a saved account:profile grant counts as status:update', () => {
        localStorage.setItem('mw:rotur-grants', JSON.stringify({'id:p1': ['account:profile', 'account:view']}));
        expect(grantedScopesFor({projectId: 'p1'})).toEqual(['status:update', 'account:view']);
        expect(hasFullGrant({projectId: 'p1'}, ['status:update'])).toBe(true);
        expect(hasFullGrant({projectId: 'p1'}, ['posts:create'])).toBe(false);
        localStorage.removeItem('mw:rotur-grants');
    });
});

test('private reads a project got without asking are asked for again, once', () => {
    localStorage.clear();
    localStorage.setItem('mw:rotur-grants', JSON.stringify({'id:p1': ['account:view', 'notifications:view', 'posts:create']}));
    expect(grantedScopesFor({projectId: 'p1'})).toEqual(['account:view', 'posts:create']);
    localStorage.setItem('mw:rotur-grants', JSON.stringify({'id:p1': ['notifications:view']}));
    expect(hasFullGrant({projectId: 'p1'}, ['notifications:view'])).toBe(true);
    localStorage.clear();
});
