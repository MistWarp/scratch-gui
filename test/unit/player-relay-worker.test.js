/** @jest-environment node */

import {forward, forwardPreflight, outgoingHeaders} from '../../workers/player-relay/src/forward.js';
import {FIRST_LEASE, LEASE_LIMIT, Leases, Ledger} from '../../workers/player-relay/src/ledger.js';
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

    test('refuses its own address however it is written', () => {
        for (const host of [OWN_HOST, `${OWN_HOST}.`, `${OWN_HOST}..`, OWN_HOST.toUpperCase()]) {
            expect(parseTarget(`https://${host}/v1/pass`, OWN_HOST)).toBeNull();
            expect(parseTarget(`https://${host}/v1/pass`, `${OWN_HOST}.`)).toBeNull();
        }
        expect(parseTarget('https://printer.internal../', OWN_HOST)).toBeNull();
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

    test('stay the same play when renewed', async () => {
        const key = await importKey(newSecret());
        const first = await readPass(key, (await issuePass(key, 'p123', NOW)).pass, NOW);
        const renewed = await issuePass(key, 'p123', NOW + 1000, first.id);
        expect(renewed.expires).toBe(NOW + 1000 + (24 * 60 * 60 * 1000));
        expect((await readPass(key, renewed.pass, NOW + 1000)).id).toBe(first.id);
        expect((await readPass(key, (await issuePass(key, 'p123', NOW)).pass, NOW)).id).not.toBe(first.id);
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
    const DAY = 86400000;
    const limits = {
        requests: 100000, essentialRequests: 10000, perProject: 500, perPlay: 100, playsPerAddress: 10, perAddress: 2000
    };
    const memoryStore = () => {
        const days = new Map();
        return {read: day => days.get(day) || 0, write: (day, total) => days.set(day, total)};
    };
    const ledgerWith = (changes, store = memoryStore()) => new Ledger(store, {...limits, ...changes});
    const request = extra => ({now: NOW, project: 'a', address: 'x', play: 'one', wanted: 1, ...extra});
    const drain = (ledger, extra) => {
        let total = 0;
        for (;;) {
            const {granted, refusal} = ledger.take(request({wanted: LEASE_LIMIT, ...extra}));
            if (!granted) return {total, refusal};
            total += granted;
        }
    };

    test('stops at the daily total, keeps a reserve for extensions and starts again the next day', () => {
        const ledger = ledgerWith({requests: 40, essentialRequests: 5});
        const take = (index, extra) => ledger.take(request({project: `p${index}`, address: `a${index}`, ...extra}));
        for (let index = 0; index < 40; index++) expect(take(index).granted).toBe(1);
        expect(take(41)).toEqual({granted: 0, refusal: 'spent'});
        expect(ledger.trouble(request())).toBe('spent');
        for (let index = 0; index < 5; index++) expect(take(index, {essential: true}).granted).toBe(1);
        expect(take(6, {essential: true}).refusal).toBe('spent');
        expect(take(1, {now: NOW + DAY}).granted).toBe(1);
    });

    test('gives a quiet project its starting amount and one play', () => {
        const ledger = ledgerWith();
        expect(ledger.trouble(request())).toBeNull();
        expect(drain(ledger)).toEqual({total: 600, refusal: 'busy'});
        expect(ledger.trouble(request())).toBe('busy');
        expect(ledger.trouble(request({play: 'two'}))).toBeNull();
        expect(drain(ledger, {project: 'b'}).total).toBe(600);
    });

    test('lets a project grow with its plays, with no maximum of its own', () => {
        const ledger = ledgerWith();
        let total = 0;
        for (let player = 0; player < 200; player++) total += drain(ledger, {address: `a${player}`, play: `p${player}`}).total;
        expect(total).toBe(500 + (200 * 100));
        expect(drain(ledger, {address: 'next', play: 'next'}).total).toBe(100);
    });

    test('counts a play once and stops counting refreshes from one address after ten', () => {
        const ledger = ledgerWith();
        expect(drain(ledger).total).toBe(600);
        expect(drain(ledger).total).toBe(0);
        let total = 0;
        for (let refresh = 0; refresh < 50; refresh++) total += drain(ledger, {play: `again${refresh}`}).total;
        expect(total).toBe(900);
    });

    test('counts ten players at a shared address, and players elsewhere on top', () => {
        const ledger = ledgerWith();
        for (let player = 0; player < 30; player++) {
            expect(ledger.take(request({address: 'school', play: `p${player}`, wanted: 5})).granted).toBe(5);
        }
        expect(drain(ledger, {address: 'school', play: 'p0'}).total).toBe(1500 - 150);
        expect(drain(ledger, {address: 'home', play: 'home'}).total).toBe(100);
    });

    test('keeps the limit for one address across projects', () => {
        const ledger = ledgerWith();
        let total = 0;
        for (let project = 0; project < 10; project++) total += drain(ledger, {project: `p${project}`}).total;
        expect(total).toBe(2000);
        expect(ledger.trouble(request({project: 'fresh'}))).toBe('busy');
        expect(ledger.projects.has('p9')).toBe(false);
    });

    test('still loads extensions when a project has run out, without using its requests', () => {
        const ledger = ledgerWith();
        expect(ledger.take(request({wanted: 5, essential: true})).granted).toBe(5);
        expect(drain(ledger)).toEqual({total: 600, refusal: 'busy'});
        expect(ledger.take(request({wanted: 5, essential: true})).granted).toBe(5);
    });

    test('starts plays and project counts again on a new day', () => {
        const ledger = ledgerWith();
        for (let refresh = 0; refresh < 12; refresh++) drain(ledger, {play: `p${refresh}`});
        expect(drain(ledger, {play: 'late'}).total).toBe(0);
        expect(drain(ledger, {now: NOW + DAY}).total).toBe(600);
    });

    test('losing the counts in memory keeps the daily total and lets players in progress count again', () => {
        const store = memoryStore();
        const small = {requests: 1000};
        expect(drain(ledgerWith(small, store)).total).toBe(600);
        const restarted = ledgerWith(small, store);
        expect(drain(restarted)).toEqual({total: 400, refusal: 'spent'});
        expect(restarted.trouble(request())).toBe('spent');
    });
});

describe('leases', () => {
    const ask = {kind: 'request', holder: 'pass', now: NOW};
    const immediately = () => Promise.resolve();

    test('grow with use and never let through more than was granted', async () => {
        const leases = new Leases();
        const asked = [];
        let granted = 0;
        const grant = wanted => {
            asked.push(wanted);
            const amount = Math.min(wanted, 150 - granted);
            granted += amount;
            return Promise.resolve(amount ? {granted: amount} : {granted: 0, refusal: 'spent'});
        };
        let allowed = 0;
        for (let index = 0; index < 200; index++) if (!await leases.use(ask, grant)) allowed++;
        expect(allowed).toBe(150);
        expect(asked).toEqual([5, 10, 20, 40, 40, 40, 40]);
    });

    test('are shared by requests made at the same time', async () => {
        const leases = new Leases({wait: immediately});
        const grant = jest.fn(async wanted => {
            for (let step = 0; step < 5; step++) await null;
            return {granted: wanted};
        });
        const results = await Promise.all(Array.from({length: 5}, () => leases.use(ask, grant)));
        expect(results).toEqual(Array(5).fill(null));
        expect(grant).toHaveBeenCalledTimes(1);
    });

    test.each([[50, 60], [100, 60], [200, 45]])('serve %i requests at once when counting is slow', async (count, steps) => {
        const leases = new Leases({wait: immediately});
        let granted = 0;
        const grant = async wanted => {
            for (let step = 0; step < steps; step++) await immediately();
            const amount = Math.min(wanted, 600 - granted);
            granted += amount;
            return amount ? {granted: amount} : {granted: 0, refusal: 'busy'};
        };
        const results = await Promise.all(Array.from({length: count}, () => leases.use(ask, grant)));
        expect(results).toEqual(Array(count).fill(null));
        expect(granted).toBeLessThanOrEqual(count + LEASE_LIMIT);
    });

    test('do not take far more than is used when requests keep arriving and counting is slow', async () => {
        jest.useFakeTimers({now: NOW});
        const leases = new Leases();
        let granted = 0;
        const grant = wanted => new Promise(resolve => {
            granted += wanted;
            setTimeout(() => resolve({granted: wanted}), 1300);
        });
        const results = [];
        for (let index = 0; index < 120; index++) {
            results.push(leases.use({...ask, now: Date.now()}, grant));
            await jest.advanceTimersByTimeAsync(40);
        }
        await jest.advanceTimersByTimeAsync(5000);
        expect(await Promise.all(results)).toEqual(Array(120).fill(null));
        expect(granted).toBeLessThanOrEqual(120 + (2 * LEASE_LIMIT));
        jest.useRealTimers();
    });

    test('go ahead alone when the request being waited for never finishes', async () => {
        const leases = new Leases({wait: immediately});
        const grant = jest.fn(wanted => Promise.resolve({granted: wanted}));
        leases.use(ask, () => new Promise(() => null));
        expect(await leases.use(ask, grant)).toBeNull();
        expect(grant).toHaveBeenLastCalledWith(1);
        expect(await leases.use({...ask, now: NOW + 10000}, grant)).toBeNull();
        expect(grant).toHaveBeenLastCalledWith(FIRST_LEASE);
    });

    test('remember a refusal for a minute, for everyone when the total is spent', async () => {
        const leases = new Leases();
        const busy = jest.fn(() => Promise.resolve({granted: 0, refusal: 'busy'}));
        expect(await leases.use(ask, busy)).toBe('busy');
        expect(await leases.use(ask, busy)).toBe('busy');
        expect(busy).toHaveBeenCalledTimes(1);
        const spent = jest.fn(() => Promise.resolve({granted: 0, refusal: 'spent'}));
        expect(await leases.use({...ask, holder: 'second'}, spent)).toBe('spent');
        expect(await leases.use({...ask, holder: 'third'}, spent)).toBe('spent');
        expect(spent).toHaveBeenCalledTimes(1);
        const grant = wanted => Promise.resolve({granted: wanted});
        expect(await leases.use({...ask, kind: 'extension', holder: 'third'}, grant)).toBeNull();
        expect(await leases.use({...ask, now: NOW + 60001}, grant)).toBeNull();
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

    describe('a stylesheet', () => {
        const relayed = url => `https://relay.example.net/v1/r/p/https/${url.host}${url.pathname}${url.search}`;
        const css = (body, headers) => () => new Response(body, {headers: {'content-type': 'text/css', ...headers}});
        const load = (url, headers) => forward(new Request('https://relay.example.net/v1/r/x', {
            headers: {'sec-fetch-dest': 'style', 'sec-fetch-mode': 'no-cors', ...headers}
        }), url, {...OPTIONS, relayed, now: NOW});
        const SHEET = 'https://css.example.com/a/site.css';

        test('has its links sent through the relay, starting from its address after redirects', async () => {
            sites['https://open.example.com/old.css'] = redirect('https://css.example.com/a/site.css');
            sites[SHEET] = css('@import "more.css";a{src:url(../f.woff2);b:url(/g.png?c=1#d);c:url(//h.example/i)}', {
                'content-length': '86', 'etag': '"a"'
            });
            const response = await load('https://open.example.com/old.css');
            const start = 'https://relay.example.net/v1/r/p/https/';
            expect(await response.text()).toBe(`@import "${start}css.example.com/a/more.css";` +
                `a{src:url(${start}css.example.com/f.woff2);b:url(${start}css.example.com/g.png?c=1#d);` +
                `c:url(${start}h.example/i)}`);
            expect(response.headers.get('etag')).toBeNull();
            expect(response.headers.get('content-length')).toBeNull();
            expect(response.headers.get('content-security-policy')).toContain('sandbox');
        });

        test('keeps data, fragments and unusual addresses as they are', async () => {
            const body = 'a{a:url(data:font/woff2;base64,AA==);b:url(#c);d:url("blob:null/1");e:url("https://")}';
            sites[SHEET] = css(body);
            expect(await (await load(SHEET)).text()).toBe(body);
        });

        test('is not changed when a project reads it or may check its integrity', async () => {
            sites[SHEET] = css('a{b:url(/c)}', {'access-control-allow-origin': '*'});
            const read = {'origin': 'null', 'sec-fetch-dest': 'empty', 'sec-fetch-mode': 'cors'};
            expect(await (await load(SHEET, read)).text()).toBe('a{b:url(/c)}');
            expect(await (await load(SHEET, {'origin': 'null', 'sec-fetch-mode': 'cors'})).text()).toBe('a{b:url(/c)}');
            sites[SHEET] = () => new Response('url(/c)', {headers: {'content-type': 'image/png'}});
            expect(await (await load(SHEET)).text()).toBe('url(/c)');
        });

        test('is recognised when the browser says where the page is from or sends no details', async () => {
            sites[SHEET] = css('a{b:url(/c)}');
            for (const headers of [{'sec-fetch-dest': 'style', 'sec-fetch-mode': 'no-cors', 'origin': 'null'}, {}]) {
                const request = new Request('https://relay.example.net/v1/r/x', {headers});
                const response = await forward(request, SHEET, {...OPTIONS, relayed, now: NOW});
                expect(await response.text()).toContain('/v1/r/p/https/css.example.com/c');
            }
        });

        test('keeps its text when it is not written in UTF-8', async () => {
            const latin = Uint8Array.from('a{content:"\u00e9";b:url(/c)}', char => char.charCodeAt(0));
            sites[SHEET] = css(latin, {'content-type': 'text/css; charset=iso-8859-1'});
            const response = await load(SHEET);
            expect(response.headers.get('content-type')).toBe('text/css; charset=utf-8');
            expect(await response.text()).toContain('"\u00e9"');
        });

        test('is passed on unchanged when it is large, has too many links or is still compressed', async () => {
            const loose = {...OPTIONS, relayed, maxDownload: 9e6, now: NOW};
            const read = async (body, headers) => {
                sites[SHEET] = css(body, headers);
                const response = await forward(new Request('https://relay.example.net/v1/r/x'), SHEET, loose);
                expect(await response.text()).toBe(body);
                return response;
            };
            const large = 'a{b:url(/c)}'.repeat(200000);
            await read(large);
            await read(large, {'content-length': String(large.length)});
            await read('url(a)'.repeat(100000));
            await read('url(#)url(blob:)'.repeat(15000));
            const packed = await read('a{b:url(/c)}', {'content-encoding': 'zstd', 'content-length': '12'});
            expect(packed.headers.get('content-encoding')).toBe('zstd');
        });

        test('still respects the download limit', async () => {
            sites[SHEET] = css('a'.repeat(1001));
            expect(await load(SHEET).then(() => 'loaded', () => 'refused')).toBe('refused');
            sites[SHEET] = css('a'.repeat(3e6));
            const read = forward(new Request('https://relay.example.net/v1/r/x'), SHEET, {
                ...OPTIONS, relayed, maxDownload: 25e5, now: NOW
            }).then(response => response.text());
            expect(await read.then(() => 'loaded', () => 'refused')).toBe('refused');
            sites[SHEET] = css(new Blob(['a'.repeat(3e6)]).stream(), {'content-encoding': 'gzip', 'content-length': '3'});
            const squeezed = forward(new Request('https://relay.example.net/v1/r/x'), SHEET, {
                ...OPTIONS, relayed, maxDownload: 25e5, now: NOW
            }).then(response => response.text());
            expect(await squeezed.then(() => 'loaded', () => 'refused')).toBe('refused');
        });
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
