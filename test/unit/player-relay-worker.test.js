/** @jest-environment node */

import {forward, forwardPreflight, outgoingHeaders} from '../../workers/player-relay/src/forward.js';
import {LEASE_LIMIT, Leases, Ledger} from '../../workers/player-relay/src/ledger.js';
import {addressTag, importKey, issuePass, newSecret, readPass} from '../../workers/player-relay/src/pass.js';
import {joinSockets} from '../../workers/player-relay/src/socket.js';
import {isPublicAddress, parseTarget} from '../../workers/player-relay/src/target.js';

const OWN_HOST = 'relay.example.net';
const NOW = Date.UTC(2026, 0, 1);
const OPTIONS = {ownHost: OWN_HOST, maxDownload: 1000, maxUpload: 10};

describe('relay targets', () => {
    test.each([
        'https://example.com/a?b=c',
        'https://example.com:8443/',
        'https://example.com./path'
    ])('accepts %s', url => {
        expect(parseTarget(url, OWN_HOST)).not.toBeNull();
    });

    test.each([
        'http://example.com/', 'https://localhost/', 'https://printer/', 'https://127.0.0.1/', 'https://2130706433/',
        'https://0x7f.1/', 'https://[::1]/', 'https://nas.local/', 'https://nas.local./', 'https://x.internal/',
        'https://example.com:22/', 'https://user:key@example.com/', 'https://example.com/cdn-cgi/trace',
        'https://example.com//cdn-cgi/trace', 'https://example.com/%63dn-cgi/trace', `https://${OWN_HOST}/v1/pass`, 'nonsense'
    ])('refuses %s', url => {
        expect(parseTarget(url, OWN_HOST)).toBeNull();
    });

    test('tells public addresses from private ones', () => {
        for (const address of ['93.184.216.34', '2606:4700::1111', '172.32.0.1', '100.128.0.1']) {
            expect(isPublicAddress(address)).toBe(true);
        }
        for (const address of [
            '10.1.2.3', '127.0.0.1', '169.254.169.254', '172.31.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1',
            '255.255.255.255', '::1', '::', '::ffff:10.0.0.1', 'fd00::1', 'fe80::1', '2002:7f00:1::', '2001:db8::1',
            '64:ff9b::a00:1', 'garbage'
        ]) expect(isPublicAddress(address)).toBe(false);
    });
});

describe('relay passes', () => {
    test('only accept what was issued, for its project, until it expires', async () => {
        const key = await importKey(newSecret());
        const {pass, expires} = await issuePass(key, 'p123', NOW);
        expect(await readPass(key, pass, NOW)).toMatchObject({project: 'p123'});
        expect(await readPass(key, pass, expires)).toBeNull();
        expect(await readPass(key, pass.replace('p123', 'p124'), NOW)).toBeNull();
        expect(await readPass(await importKey(newSecret()), pass, NOW)).toBeNull();
        expect(await readPass(key, 'none', NOW)).toBeNull();
        expect(await issuePass(key, 'not a project', NOW)).toBeNull();
    });

    test('address tags hide the address, change daily and group an IPv6 network', async () => {
        const key = await importKey(newSecret());
        const tag = await addressTag(key, '198.51.100.7', 1);
        expect(tag).not.toContain('198');
        expect(await addressTag(key, '198.51.100.7', 2)).not.toBe(tag);
        expect(await addressTag(key, '2001:470:1:2::5', 1)).toBe(await addressTag(key, '2001:470:1:2:9:9:9:9', 1));
        expect(await addressTag(key, '2001:470:1:3::5', 1)).not.toBe(await addressTag(key, '2001:470:1:2::5', 1));
    });
});

describe('the daily ledger', () => {
    const limits = {requests: 40, essentialRequests: 5, perProject: 30, perAddress: 20};
    const memoryStore = () => {
        const days = new Map();
        return {read: day => days.get(day) || 0, write: (day, total) => days.set(day, total)};
    };
    const request = extra => ({now: NOW, project: 'a', address: 'x', wanted: 1, ...extra});

    test('stops at the daily total, keeps a reserve for extensions and starts again the next day', () => {
        const ledger = new Ledger(memoryStore(), limits);
        const take = (index, extra) => ledger.take(request({project: `p${index}`, address: `a${index}`, ...extra}));
        for (let index = 0; index < 40; index++) expect(take(index).granted).toBe(1);
        expect(take(41)).toEqual({granted: 0, refusal: 'spent'});
        expect(ledger.spent(NOW)).toBe(true);
        for (let index = 0; index < 5; index++) expect(take(index, {essential: true}).granted).toBe(1);
        expect(take(6, {essential: true}).refusal).toBe('spent');
        expect(take(1, {now: NOW + 86400000}).granted).toBe(1);
    });

    test('remembers the total after a restart', () => {
        const store = memoryStore();
        new Ledger(store, limits).take(request({wanted: 10}));
        expect(new Ledger(store, {...limits, requests: 10}).take(request()).refusal).toBe('spent');
    });

    test('gives one address or project only its share', () => {
        const ledger = new Ledger(memoryStore(), limits);
        expect(ledger.take(request({wanted: 16})).granted).toBe(16);
        expect(ledger.take(request({wanted: 16})).granted).toBe(4);
        expect(ledger.take(request())).toEqual({granted: 0, refusal: 'busy'});
        expect(ledger.take(request({address: 'y', wanted: 16})).granted).toBe(10);
        expect(ledger.take(request({address: 'z'})).refusal).toBe('busy');
    });

    test('leases grow with use and never let through more than was granted', async () => {
        const leases = new Leases();
        const asked = [];
        let granted = 0;
        const grant = wanted => {
            asked.push(wanted);
            const amount = Math.min(wanted, 50 - granted);
            granted += amount;
            return Promise.resolve(amount ? {granted: amount} : {granted: 0, refusal: 'spent'});
        };
        let allowed = 0;
        for (let index = 0; index < 80; index++) if (!await leases.use('pass', NOW, grant)) allowed++;
        expect(allowed).toBe(50);
        expect(asked.slice(0, 5)).toEqual([1, 2, 4, 8, 16]);
        expect(Math.max(...asked)).toBe(LEASE_LIMIT);
    });
});

describe('joined sockets', () => {
    class Socket extends EventTarget {
        sent = [];
        closed = null;
        send (data) {
            this.sent.push(data);
        }
        close (code) {
            this.closed = code;
        }
        receive (type, details) {
            this.dispatchEvent(Object.assign(new Event(type), details));
        }
    }
    const join = limits => {
        const sockets = [new Socket(), new Socket()];
        joinSockets(...sockets, {maxBytes: 10, maxMinutes: 1, ...limits});
        return sockets;
    };

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test('pass messages both ways and close together', () => {
        const [player, site] = join();
        player.receive('message', {data: 'hi'});
        site.receive('message', {data: new Uint8Array(3).buffer});
        expect(site.sent).toEqual(['hi']);
        expect(player.sent[0].byteLength).toBe(3);
        site.receive('close', {code: 4001, reason: 'done'});
        expect(player.closed).toBe(4001);
    });

    test('close at the size limit and the time limit', () => {
        const [player, site] = join();
        site.receive('message', {data: 'x'.repeat(11)});
        expect(player.sent).toEqual([]);
        expect([player.closed, site.closed]).toEqual([1009, 1009]);
        const [late] = join();
        jest.advanceTimersByTime(60000);
        expect(late.closed).toBe(1001);
    });
});

describe('forwarding', () => {
    let sent;
    let sites;
    const realFetch = global.fetch;
    const addresses = {'private.example.com': ['10.0.0.1'], 'mixed.example.com': ['93.184.216.34', '10.0.0.1']};

    beforeEach(() => {
        sent = [];
        sites = {};
        global.fetch = (url, init) => {
            const parsed = new URL(url);
            if (parsed.hostname === 'cloudflare-dns.com') {
                const name = parsed.searchParams.get('name');
                const answers = parsed.searchParams.get('type') === 'A' ? addresses[name] || ['93.184.216.34'] : [];
                return Promise.resolve(Response.json({Status: name === 'broken.example.com' ? 2 : 0, Answer: answers.map(data => ({type: 1, data}))}));
            }
            sent.push({url, ...init, headers: Object.fromEntries(init.headers)});
            const site = sites[url];
            return Promise.resolve(site ? site() : new Response('ok', {headers: {'access-control-allow-origin': '*'}}));
        };
    });

    afterEach(() => {
        global.fetch = realFetch;
    });

    const incoming = (init = {}) => new Request('https://relay.example.net/v1/r/x', {
        ...init,
        headers: {'origin': 'null', 'sec-fetch-mode': 'cors', ...init.headers}
    });
    const redirect = (location, headers = {'access-control-allow-origin': '*'}) => () => (
        new Response(null, {status: 302, headers: {location, ...headers}})
    );
    const reasonFor = promise => promise.then(() => 'allowed', error => error.reason);

    test('sends only headers chosen by the project', () => {
        const headers = Object.fromEntries(outgoingHeaders(new Headers({
            'accept': 'image/png',
            'accept-language': 'cy-GB',
            'cf-connecting-ip': '198.51.100.7',
            'cookie': 'a=b',
            'mw-h-cf-connecting-ip': '1.1.1.1',
            'mw-h-x-forwarded-for': '1.1.1.1',
            'mw-h-x-real-ip': '1.1.1.1',
            'mw-h-x-api-key': 'key',
            'referer': 'https://mistwarp.org/project/1',
            'user-agent': 'Player browser',
            'x-forwarded-for': '198.51.100.7',
            'x-real-ip': '198.51.100.7',
            'x-unmarked': 'value'
        })));
        expect(Object.keys(headers).sort()).toEqual(['accept', 'accept-encoding', 'user-agent', 'x-api-key']);
        expect(headers['user-agent']).not.toContain('Player browser');
    });

    test('lets a project read only what the site shares', async () => {
        sites['https://closed.example.com/'] = () => new Response('private');
        const open = await forward(incoming(), 'https://open.example.com/', {...OPTIONS, now: NOW});
        const closed = await forward(incoming(), 'https://closed.example.com/', {...OPTIONS, now: NOW});
        expect(open.headers.get('access-control-allow-origin')).toBe('*');
        expect(closed.headers.get('access-control-allow-origin')).toBeNull();
    });

    test('drops cookies and page-level headers from the answer', async () => {
        sites['https://open.example.com/'] = () => new Response('ok', {
            headers: {
                'access-control-allow-origin': '*',
                'access-control-expose-headers': '*',
                'alt-svc': 'h3="example.com:443"',
                'link': '<https://example.com>; rel=preconnect',
                'mw-relay-refusal': 'spent',
                'set-cookie': 'a=b',
                'x-total': '7'
            }
        });
        const {headers} = await forward(incoming(), 'https://open.example.com/', {...OPTIONS, now: NOW});
        expect(headers.get('x-total')).toBe('7');
        for (const name of ['alt-svc', 'link', 'mw-relay-refusal', 'set-cookie']) expect(headers.get(name)).toBeNull();
        expect(headers.get('content-security-policy')).toContain('sandbox');
    });

    test.each([
        ['https://private.example.com/', 'target'],
        ['https://127.0.0.1/', 'target'],
        ['http://open.example.com/', 'target'],
        ['https://open.example.com/start', 'unreachable']
    ])('checks a redirect to %s', async (location, reason) => {
        sites['https://open.example.com/start'] = redirect(location);
        expect(await reasonFor(
            forward(incoming(), 'https://open.example.com/start', {...OPTIONS, now: NOW})
        )).toBe(reason);
        expect(sent.every(({url}) => url === 'https://open.example.com/start')).toBe(true);
    });

    test('refuses a name with any private address', async () => {
        expect(await reasonFor(forward(incoming(), 'https://mixed.example.com/', {...OPTIONS, now: NOW}))).toBe('target');
        expect(await reasonFor(
            forward(incoming(), 'https://broken.example.com/', {...OPTIONS, now: NOW})
        )).toBe('unreachable');
        expect(sent).toHaveLength(0);
    });

    test('asks the next site before repeating an unusual request there', async () => {
        const headers = {'access-control-allow-origin': '*', 'location': 'https://other.example.com/'};
        sites['https://open.example.com/moved'] = () => new Response(null, {status: 307, headers});
        sites['https://other.example.com/'] = () => new Response(null, {status: 204});
        const answer = await forward(incoming({
            method: 'PUT', body: 'x', headers: {'mw-h-x-api-key': 'key'}
        }), 'https://open.example.com/moved', {...OPTIONS, now: NOW});
        expect(answer.status).toBe(403);
        expect(sent.map(({method}) => method)).toEqual(['PUT', 'OPTIONS']);
        expect(sent[1].headers['x-api-key']).toBeUndefined();
    });

    test('does not take credentials to another site or follow a redirect the project may not read', async () => {
        sites['https://open.example.com/a'] = redirect('https://other.example.com/');
        sites['https://open.example.com/b'] = redirect('https://other.example.com/b', {});
        const headers = {'mw-h-authorization': 'secret'};
        const followed = await forward(incoming({headers}), 'https://open.example.com/a', {...OPTIONS, now: NOW});
        expect(followed.headers.get('mw-relay-url')).toBe('https://other.example.com/');
        expect(sent.map(request => request.headers.authorization)).toEqual(['secret', void 0]);
        const refused = await forward(incoming(), 'https://open.example.com/b', {...OPTIONS, now: NOW});
        expect(refused.status).toBe(403);
        expect(sent.some(({url}) => url === 'https://other.example.com/b')).toBe(false);
    });

    test('limits the size of uploads and downloads', async () => {
        const upload = incoming({method: 'POST', body: 'x'.repeat(11)});
        expect(await reasonFor(forward(upload, 'https://open.example.com/', {...OPTIONS, now: NOW}))).toBe('size');
        sites['https://open.example.com/big'] = () => new Response('x', {headers: {'content-length': '1001'}});
        sites['https://open.example.com/unknown'] = () => new Response('x'.repeat(1001));
        expect(await reasonFor(
            forward(incoming(), 'https://open.example.com/big', {...OPTIONS, now: NOW})
        )).toBe('size');
        const unknown = await forward(incoming(), 'https://open.example.com/unknown', {...OPTIONS, now: NOW});
        await expect(unknown.text()).rejects.toThrow();
    });

    test('passes on the site\'s own answer about extra headers and methods', async () => {
        sites['https://open.example.com/'] = () => new Response(null, {
            status: 204,
            headers: {
                'access-control-allow-headers': 'x-api-key',
                'access-control-allow-methods': 'PUT',
                'access-control-allow-origin': '*'
            }
        });
        const ask = target => forwardPreflight(incoming({
            method: 'OPTIONS',
            headers: {
                'access-control-request-headers': 'mw-h-authorization,mw-h-x-api-key',
                'access-control-request-method': 'PUT'
            }
        }), target, {...OPTIONS, now: NOW});
        const answer = await ask('https://open.example.com/');
        expect(sent[0].headers['access-control-request-headers']).toBe('authorization,x-api-key');
        expect(answer.headers.get('access-control-allow-headers')).toBe('mw-h-x-api-key');
        expect(answer.headers.get('access-control-allow-methods')).toBe('PUT');
        sites['https://closed.example.com/'] = () => new Response(null, {status: 204});
        expect((await ask('https://closed.example.com/')).status).toBe(403);
    });
});
