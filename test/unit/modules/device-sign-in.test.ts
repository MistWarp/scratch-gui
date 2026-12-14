import {beforeEach, expect, jest, test} from '@jest/globals';

import {createDeviceSignIn} from '../../../src/modules/device-sign-in';
import {local} from '../../../src/modules/storage';

const KEY = 'mw:rotur-git-token';
const HOST = 'https://git.example';
const REQUEST = {deviceName: 'Firefox (Linux)', owner: 'mist'};

const json = (status: number, body: unknown) => ({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body)
} as Response);

const codes = json(200, {
    device_code: 'device',
    user_code: 'ABCD-EFGH',
    verification_uri: `${HOST}/login/device`,
    expires_in: 600,
    interval: 5
});

const server = (answers: Response[], polled: Promise<void> = Promise.resolve()) => {
    const calls: string[] = [];
    const waits: number[] = [];
    const signIn = createDeviceSignIn({
        host: HOST,
        clientId: 'mistwarp',
        storageKey: KEY,
        store: local,
        fetch: (url, init) => {
            const path = url.slice(HOST.length);
            calls.push(`${init?.method ?? 'GET'} ${path}`);
            if (path === '/login/device/code') return Promise.resolve(codes);
            if (path === '/api/v1/user') return Promise.resolve(json(200, {login: 'mist'}));
            if (path === '/api/v1/token') return Promise.resolve(json(204, null));
            const answer = answers.shift();
            return polled.then(() => answer ?? Promise.reject(new TypeError('offline')));
        },
        wait: milliseconds => {
            waits.push(milliseconds);
            return Promise.resolve();
        }
    });
    return {signIn, calls, waits};
};

const pending = () => json(400, {error: 'authorization_pending'});
const token = () => json(200, {access_token: 'secret'});

beforeEach(() => {
    local.remove(KEY);
});

test('an approved code is remembered, and signing out ends its token', async () => {
    const {signIn, calls, waits} = server([pending(), json(400, {error: 'slow_down'}), token()]);
    const changed = jest.fn();
    signIn.subscribe(changed);

    const started = await signIn.start(REQUEST);
    expect(started.userCode).toBe('ABCD-EFGH');
    expect(signIn.current()).toBeNull();
    await expect(started.finished).resolves.toEqual({username: 'mist', token: 'secret', owner: 'mist'});
    expect(signIn.current()).toEqual({username: 'mist', token: 'secret', owner: 'mist'});
    expect(waits).toEqual([5000, 5000, 10000]);
    expect(changed).toHaveBeenCalledTimes(1);

    await signIn.signOut();
    expect(signIn.current()).toBeNull();
    expect(calls.at(-1)).toBe('DELETE /api/v1/token');
    expect(changed).toHaveBeenCalledTimes(2);
});

test.each([
    ['denied', json(400, {error: 'access_denied'})],
    ['expired', json(400, {error: 'expired_token'})]
])('a sign-in that is %s leaves nothing behind', async (code, answer) => {
    const {signIn} = server([answer]);
    const {finished} = await signIn.start(REQUEST);
    await expect(finished).rejects.toMatchObject({code});
    expect(signIn.current()).toBeNull();
});

test('a lost connection keeps waiting for the answer', async () => {
    const {signIn} = server([pending(), json(502, null), token()]);
    const {finished} = await signIn.start(REQUEST);
    await expect(finished).resolves.toMatchObject({username: 'mist'});
});

test.each(['cancel', 'signOut'] as const)('%s while the token arrives ends that token', async how => {
    let arrive: () => void = () => undefined;
    const {signIn, calls} = server([token()], new Promise(resolve => {
        arrive = resolve;
    }));
    const started = await signIn.start(REQUEST);
    if (how === 'cancel') started.cancel();
    else await signIn.signOut();
    arrive();
    await expect(started.finished).rejects.toMatchObject({code: 'cancelled'});
    expect(signIn.current()).toBeNull();
    expect(calls.at(-1)).toBe('DELETE /api/v1/token');
});

test('only a page of the server itself is offered for the code', async () => {
    const signIn = createDeviceSignIn({
        host: HOST,
        clientId: 'mistwarp',
        storageKey: KEY,
        store: local,
        fetch: () => Promise.resolve(json(200, {
            device_code: 'device',
            user_code: 'ABCD-EFGH',
            verification_uri: 'https://git.example.evil/login/device'
        }))
    });
    await expect(signIn.start(REQUEST)).rejects.toMatchObject({code: 'unavailable'});
});

test('signing out before the code arrives cancels the sign-in', async () => {
    const {signIn, calls} = server([token()]);
    const starting = signIn.start(REQUEST);
    await signIn.signOut();
    await expect(starting).rejects.toMatchObject({code: 'cancelled'});
    expect(calls).toEqual(['POST /login/device/code']);
});

test('a connection only stays for the account that made it', async () => {
    const {signIn, calls} = server([token()]);
    await (await signIn.start(REQUEST)).finished;
    await signIn.keepFor('mist');
    expect(signIn.current()).not.toBeNull();
    await signIn.keepFor('someone');
    expect(signIn.current()).toBeNull();
    expect(calls.at(-1)).toBe('DELETE /api/v1/token');
});

test('a token that cannot be saved is ended', async () => {
    const {signIn, calls} = server([token()]);
    const writeJSON = jest.spyOn(local, 'writeJSON').mockReturnValue(false);
    const {finished} = await signIn.start(REQUEST);
    await expect(finished).rejects.toMatchObject({code: 'unsaved'});
    writeJSON.mockRestore();
    expect(calls.at(-1)).toBe('DELETE /api/v1/token');
});

test('connecting again ends the token it replaces', async () => {
    const {signIn, calls} = server([token(), token()]);
    await (await signIn.start(REQUEST)).finished;
    await (await signIn.start(REQUEST)).finished;
    expect(signIn.current()).not.toBeNull();
    expect(calls.filter(call => call === 'DELETE /api/v1/token')).toHaveLength(1);
});

test('connecting before signing in stays when the same person signs in', async () => {
    const {signIn} = server([token()]);
    await (await signIn.start({...REQUEST, owner: ''})).finished;
    await signIn.keepFor('mist');
    expect(signIn.current()?.owner).toBe('mist');
    await signIn.keepFor('');
    expect(signIn.current()).toBeNull();
});

test('signing in while the code is on screen keeps the code', async () => {
    const {signIn} = server([token()]);
    const starting = signIn.start({...REQUEST, owner: ''});
    await signIn.keepFor('mist');
    const {finished} = await starting;
    await expect(finished).resolves.toMatchObject({owner: 'mist'});
    await signIn.keepFor('mist');
    expect(signIn.current()).not.toBeNull();
});

test('another tab connecting or disconnecting is noticed', () => {
    const {signIn} = server([]);
    const changed = jest.fn();
    signIn.subscribe(changed);
    globalThis.dispatchEvent(new StorageEvent('storage', {key: KEY}));
    globalThis.dispatchEvent(new StorageEvent('storage', {key: 'other'}));
    expect(changed).toHaveBeenCalledTimes(1);
});
