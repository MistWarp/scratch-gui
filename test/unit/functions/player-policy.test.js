/** @jest-environment node */

import {onRequest} from '../../../functions/_middleware.js';
import {extensionFreePlayerPolicy, playerPolicy, relayConfig, relayUrl} from '../../../functions/_share/player-policy.js';
import {MISTWARP_CLOUD_HOST, TURBOWARP_CLOUD_HOST} from '../../../src/modules/cloud-server';

const RELAY = 'https://relay.example.net';
let attributes;

beforeEach(() => {
    attributes = {};
    global.HTMLRewriter = class {
        on (selector, handler) {
            if (selector === 'html') handler.element({setAttribute: (name, value) => (attributes[name] = value)});
            return this;
        }
        transform (response) {
            return response;
        }
    };
});

afterEach(() => {
    delete global.HTMLRewriter;
});

const load = (path, env) => onRequest({
    request: new Request(`https://mistwarp.org${path}`),
    env,
    next: () => Promise.resolve(new Response('<html></html>', {headers: {'content-type': 'text/html', 'etag': '"1"'}}))
});

describe('the player\'s page rule', () => {
    test('changes nothing until a relay is set', async () => {
        const response = await load('/embed', {});
        expect(response.headers.get('content-security-policy')).toMatch(/^sandbox [a-z -]+$/);
        expect(attributes).toEqual({});
    });

    test('lets the player load stored files from both asset addresses', () => {
        const policy = playerPolicy(RELAY, 'https://mistwarp.org');
        expect(policy).toContain('https://mwassets.mistium.com/assets/');
        expect(policy).toContain('https://assets.mistwarp.org/assets/');
    });

    test('locks the player to the relay and MistWarp files', async () => {
        const response = await load('/embed', {PLAYER_RELAY_URL: RELAY});
        const policy = response.headers.get('content-security-policy');
        expect(policy).toContain('sandbox allow-scripts');
        expect(policy).toContain("default-src 'none'");
        expect(policy).toContain('wss://relay.example.net/v1/');
        expect(JSON.parse(attributes['data-player-relay'])).toEqual(relayConfig(RELAY, 'https://mistwarp.org'));
        expect(response.headers.get('etag')).toBeNull();
    });

    test('lets the player connect straight to both cloud variable servers', () => {
        const connect = playerPolicy(RELAY, 'https://mistwarp.org').split('; ')
            .find(rule => rule.startsWith('connect-src'));
        for (const host of [MISTWARP_CLOUD_HOST, TURBOWARP_CLOUD_HOST]) {
            expect(connect).toContain(` ${host}/`);
            expect(relayConfig(RELAY, 'https://mistwarp.org').direct).toContain(`${host}/`);
        }
    });

    test('stops community pages from framing other websites', async () => {
        const url = {PLAYER_RELAY_URL: RELAY};
        expect((await load('/explore', url)).headers.get('content-security-policy')).toContain("frame-src 'self'");
        expect((await load('/explore', {})).headers.get('content-security-policy')).toBeNull();
    });

    test('sends the rule again when a browser checks its saved copy', async () => {
        let asked;
        const response = await onRequest({
            request: new Request('https://mistwarp.org/explore', {headers: {'If-None-Match': '"1"'}}),
            env: {PLAYER_RELAY_URL: RELAY},
            next: request => {
                asked = request;
                return Promise.resolve(new Response('', {headers: {'content-type': 'text/html', 'etag': '"1"'}}));
            }
        });
        expect(asked.headers.get('if-none-match')).toBeNull();
        expect(response.headers.get('etag')).toBeNull();
    });

    test('puts a frame around the player unless a MistWarp page already does', async () => {
        const open = (path, destination, site, env = {PLAYER_RELAY_URL: RELAY}) => onRequest({
            request: new Request(`https://mistwarp.org${path}`, {
                headers: {'Sec-Fetch-Dest': destination, 'Sec-Fetch-Site': site}
            }),
            env,
            next: () => Promise.resolve(new Response('player', {headers: {'content-type': 'text/html'}}))
        }).then(response => response.text());
        expect(await open('/embed?mw=1', 'document', 'none')).toContain("createElement('iframe')");
        const shell = await open('/embed?mw=1', 'iframe', 'cross-site');
        expect(shell).toContain('mw_framed');
        expect(shell).not.toMatch(/geolocation|camera|microphone|clipboard-read/);
        expect(await open('/embed?mw=1', 'iframe', 'same-origin')).toBe('player');
        expect(await open('/embed?mw=1&mw_framed=1', 'iframe', 'cross-site')).toBe('player');
        expect(await open('/embed?mw=1', 'document', 'none', {})).toBe('player');
    });

    test('allows exact paths rather than whole sites', () => {
        const whole = playerPolicy(RELAY, 'https://mistwarp.org').split('; ')
            .filter(rule => /^(?:connect|script)-src/.test(rule))
            .join(' ')
            .split(' ')
            .filter(source => /^https?:\/\/[^/]+\/?$/.test(source));
        expect(whole.filter((source, index) => whole.indexOf(source) === index))
            .toEqual(['https://projects.scratch.mit.edu/']);
    });

    test('ignores a relay address that could add rules', () => {
        expect(relayUrl({PLAYER_RELAY_URL: 'https://x.example; script-src *'})).toBeNull();
        expect(relayUrl({PLAYER_RELAY_URL: 'http://x.example'})).toBeNull();
        expect(relayUrl()).toBeNull();
    });
});

describe('the page rule of the player host', () => {
    const PLAYER = 'https://play.example.net';
    const rules = Object.fromEntries(extensionFreePlayerPolicy(PLAYER, 'https://example.net').split('; ')
        .map(rule => [rule.split(' ')[0], rule.split(' ').slice(1)]));

    test('names every address it allows', () => {
        const addresses = Object.values(rules).flat()
            .filter(value => !/^('[a-z-]+'|blob:|data:)$/.test(value));
        const hosts = [...new Set(addresses.map(address => new URL(address).host))];
        expect(hosts.sort()).toEqual([
            '127.0.0.1:20111', 'api.mistwarp.org', 'assets.mistwarp.org', 'assets.scratch.mit.edu', 'avatars.rotur.dev',
            'cloud.mistwarp.org', 'clouddata.turbowarp.org', 'device-manager.scratch.mit.edu:20110',
            'example.net', 'mwapi.mistium.com', 'mwassets.mistium.com', 'play.example.net',
            'projects.scratch.mit.edu', 'synthesis-service.scratch.mit.edu', 'trampoline.turbowarp.org'
        ]);
        expect(rules['default-src']).toEqual(["'none'"]);
        expect(rules['frame-src']).toEqual(["'none'"]);
    });

    test('runs scripts only from its own files and the project', () => {
        expect(rules['script-src'].filter(value => value.startsWith('http'))
            .every(value => value.startsWith(`${PLAYER}/`))).toBe(true);
    });

    test('both players may reach the cloud servers', () => {
        for (const server of ['wss://clouddata.turbowarp.org/', 'wss://cloud.mistwarp.org/']) {
            expect(rules['connect-src']).toContain(server);
            expect(playerPolicy(RELAY, 'https://mistwarp.org')).toContain(server);
        }
    });
});
