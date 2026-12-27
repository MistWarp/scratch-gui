/** @jest-environment node */

import fs from 'fs';
import {join} from 'path';
import {IMPORT_AGENT, ImportAllowance, ImportDesk, importProject} from '../../workers/player-relay/src/imports.js';
import {importKey, importTag, newSecret} from '../../workers/player-relay/src/pass.js';

const DAY = 86400000;
const NOW = Date.UTC(2026, 0, 1);
const RELAY = 'https://relay.example.net';
const EDITOR = 'https://editor.mistwarp.org';
const PERSON = '198.51.100.7';
const [, DEPLOYED_ORIGINS] = fs.readFileSync(
    join(__dirname, '../../workers/player-relay/wrangler.jsonc'), 'utf8'
).match(/"IMPORT_ORIGINS": "([^"]+)"/);

const memoryStore = () => {
    const days = new Map();
    const embeds = new Map();
    let until = 0;
    return {
        read: day => days.get(day) || 0,
        write: (day, total) => days.set(day, total),
        readEmbeds: day => embeds.get(day) || 0,
        writeEmbeds: (day, total) => embeds.set(day, total),
        pausedUntil: () => until,
        pauseUntil: next => {
            until = next;
        }
    };
};

describe('the import allowance', () => {
    const limits = {perDay: 100, embedsPerDay: 60, perAddress: 50, perSecond: 2};
    const allowanceWith = (changes, store = memoryStore()) => new ImportAllowance(store, {...limits, ...changes});

    test('spaces out imports that arrive together, then says it is busy', () => {
        const allowance = allowanceWith();
        const answers = Array.from({length: 13}, (_, index) => allowance.take({now: NOW, address: `a${index}`}));
        expect(answers.slice(0, 3)).toEqual([{wait: 0}, {wait: 500}, {wait: 1000}]);
        expect(answers[10]).toEqual({wait: 5000});
        expect(answers.slice(11)).toEqual([{refusal: 'busy'}, {refusal: 'busy'}]);
        expect(allowance.take({now: NOW + 5500, address: 'later'})).toEqual({wait: 0});
    });

    test('never starts more than two a second', () => {
        const allowance = allowanceWith({perDay: 1000, perAddress: 1000});
        const starts = [];
        for (let now = NOW; now < NOW + 20000; now += 70) {
            const {wait} = allowance.take({now, address: 'a'});
            if (typeof wait === 'number') starts.push(now + wait);
        }
        expect(starts.length).toBeGreaterThan(40);
        for (let index = 1; index < starts.length; index++) {
            expect(starts[index] - starts[index - 1]).toBeGreaterThanOrEqual(500);
        }
    });

    test('stops one address and the whole day at their limits, and starts again the next day', () => {
        const allowance = allowanceWith({perDay: 3, perAddress: 2});
        const take = (step, address) => allowance.take({now: NOW + (step * 1000), address});
        expect([take(0, 'a'), take(1, 'a'), take(2, 'a'), take(3, 'b'), take(4, 'c')]).toEqual([
            {wait: 0}, {wait: 0}, {refusal: 'busy'}, {wait: 0}, {refusal: 'spent'}
        ]);
        expect(allowance.take({now: NOW + DAY, address: 'a'})).toEqual({wait: 0});
    });

    test('keeps the daily total and a pause when the counts in memory are lost', () => {
        const store = memoryStore();
        allowanceWith({perDay: 1}, store).take({now: NOW, address: 'a'});
        expect(allowanceWith({perDay: 1}, store).take({now: NOW, address: 'b'})).toEqual({refusal: 'spent'});
        allowanceWith({}, store).pause({now: NOW, seconds: 600});
        allowanceWith({}, store).pause({now: NOW, seconds: 60});
        expect(allowanceWith({}, store).take({now: NOW + 599000, address: 'c'})).toEqual({refusal: 'scratch'});
        expect(allowanceWith({}, store).take({now: NOW + 600000, address: 'c'})).toEqual({wait: 0});
    });
});

describe('the allowance for embeds', () => {
    const allowanceWith = (changes, store = memoryStore()) => new ImportAllowance(
        store, {perDay: 100, embedsPerDay: 60, perAddress: 50, perSecond: 2, ...changes}
    );

    test('runs out before the shared one, and stays out when memory is lost', () => {
        const store = memoryStore();
        const allowance = allowanceWith({embedsPerDay: 1}, store);
        expect(allowance.take({now: NOW, address: 'a', kind: 'embed'})).toEqual({wait: 0});
        expect(allowance.take({now: NOW + 1000, address: 'b', kind: 'embed'})).toEqual({refusal: 'spent'});
        expect(allowance.take({now: NOW + 1000, address: 'b', kind: 'import'})).toEqual({wait: 0});
        const restarted = allowanceWith({embedsPerDay: 1}, store);
        expect(restarted.take({now: NOW + 2000, address: 'c', kind: 'embed'})).toEqual({refusal: 'spent'});
        expect(restarted.take({now: NOW + DAY, address: 'c', kind: 'embed'})).toEqual({wait: 0});
    });

    test('counts toward the shared daily limit', () => {
        const allowance = allowanceWith({perDay: 1});
        allowance.take({now: NOW, address: 'a', kind: 'embed'});
        expect(allowance.take({now: NOW + 1000, address: 'b'})).toEqual({refusal: 'spent'});
    });

    test('leaves room in the queue and in the address limit for other lookups', () => {
        const allowance = allowanceWith({perAddress: 6});
        const embeds = Array.from({length: 9}, () => allowance.take({now: NOW, address: 'a', kind: 'embed'}));
        expect(embeds.filter(({refusal}) => refusal === 'busy')).toHaveLength(3);
        expect(allowance.take({now: NOW, address: 'a'})).toEqual({wait: 3000});
    });
});

describe('looking up a Scratch project', () => {
    const realFetch = global.fetch;
    const realCaches = global.caches;
    const token = `${Math.floor(Date.now() / 1000) + 300}_abc123`;
    const details = {author: 'someone', instructions: 'Press space', credits: 'Thanks'};
    let sent;
    let scratch;
    let kept;
    let desk;
    let store;
    let now;
    let sleepers;
    let withinLimit;
    let limited;

    const deskWith = limits => new ImportDesk(
        new ImportAllowance(store, {perDay: 1000, embedsPerDay: 1000, perAddress: 100, perSecond: 2, ...limits}),
        {
            clock: () => now,
            wait: milliseconds => new Promise(resolve => {
                sleepers.push({at: now + milliseconds, resolve});
            })
        }
    );
    const settle = () => new Promise(resolve => {
        setImmediate(resolve);
    });
    const wakeSleepers = () => {
        sleepers.filter(({at}) => at <= now).forEach(({resolve}) => resolve());
        sleepers = sleepers.filter(({at}) => at > now);
    };
    const passTime = async milliseconds => {
        for (const end = now + milliseconds; now < end;) {
            now += 100;
            wakeSleepers();
            await settle();
        }
    };

    beforeEach(() => {
        sent = [];
        kept = new Map();
        now = Date.now();
        sleepers = [];
        store = memoryStore();
        desk = deskWith();
        withinLimit = true;
        limited = [];
        scratch = () => Response.json({
            title: 'Cat',
            project_token: token,
            author: {id: 5, username: 'someone', profile: {bio: 'private'}},
            instructions: 'Press space',
            description: 'Thanks',
            remix: {},
            stats: {views: 1}
        });
        global.fetch = (url, init) => {
            sent.push({url, ...init});
            return Promise.resolve().then(scratch);
        };
        global.caches = {default: {
            match: key => Promise.resolve(kept.get(key)?.clone()),
            put: (key, response) => Promise.resolve(kept.set(key, response))
        }};
    });

    afterEach(() => {
        global.fetch = realFetch;
        global.caches = realCaches;
    });

    const ask = async (path, {origin = EDITOR, address = 'tag', env} = {}) => {
        const url = new URL(`${RELAY}/v1/scratch/${path}`);
        const request = new Request(url, {
            headers: {origin, 'cf-connecting-ip': PERSON, 'cookie': 'a=b', 'user-agent': 'Someone', 'accept-language': 'cy'}
        });
        const response = await importProject(request, url, {
            SCRATCH_IMPORTS: 'true',
            IMPORT_ORIGINS: DEPLOYED_ORIGINS,
            IMPORTS_PER_ADDRESS: {limit: ({key}) => {
                limited.push(key);
                return Promise.resolve({success: withinLimit});
            }},
            ...env
        }, {
            address,
            desk: {findImport: asked => desk.find(asked)}
        });
        return {status: response.status, text: await response.text(), headers: response.headers};
    };

    test('returns only the token and what the project page shows, to the editor alone', async () => {
        const {status, text, headers} = await ask('123');
        expect(status).toBe(200);
        expect(JSON.parse(text)).toEqual({title: 'Cat', token, ...details});
        expect(headers.get('access-control-allow-origin')).toBe(EDITOR);
        expect(headers.get('cache-control')).toBe('no-store');
    });

    test('limits the text and refuses an odd author name', async () => {
        scratch = () => Response.json({
            title: 'T'.repeat(300),
            project_token: token,
            author: {username: '<b>someone</b>'},
            instructions: 'a'.repeat(9000),
            description: {html: 'x'}
        });
        const found = JSON.parse((await ask('123')).text);
        expect(found.title).toHaveLength(200);
        expect(found.instructions).toHaveLength(5000);
        expect(found).toMatchObject({author: '', credits: ''});
    });

    test('sends Scratch the project ID and nothing about the person', async () => {
        await ask('123');
        expect(sent).toHaveLength(1);
        expect(sent[0].url).toBe('https://api.scratch.mit.edu/projects/123');
        expect(sent[0].headers).toEqual({'accept': 'application/json', 'user-agent': IMPORT_AGENT});
        expect(sent[0].redirect).toBe('manual');
        expect(sent[0].signal).toBeInstanceOf(AbortSignal);
        expect(JSON.stringify([sent, [...kept.keys()]])).not.toContain(PERSON);
    });

    test.each([
        '', '0', '012', '-1', '1.5', '1e3', 'abc', '123/remixes', '123/', '../users/a', '%31', '123%2Fremixes',
        '1234567890123', '１２３', '123;a'
    ])('refuses the ID %p without asking Scratch', async id => {
        expect((await ask(id)).status).toBe(400);
        expect(sent).toHaveLength(0);
    });

    test.each([
        '', 'null', 'https://example.com', 'http://editor.mistwarp.org', 'https://editor.mistwarp.org.example.com',
        'https://scratch-gui.pages.dev.example.com', 'https://a.b.scratch-gui.pages.dev', 'https://evilscratch-gui.pages.dev',
        'http://packager.mistwarp.org', 'https://packager.mistwarp.org.example.com', 'https://evil-packager.mistwarp.org',
        'https://a.packager.mistwarp.org', 'https://packager.warp.mistium.com.example.com', 'https://warp.mistium.com',
        'https://a.packager.warp.mistium.com', 'https://packager.mistwarp.org:8443',
        'https://evil-packager.warp.mistium.com', 'http://packager.warp.mistium.com'
    ])('refuses a page at %p', async origin => {
        const {status, headers} = await ask('123', {origin});
        expect(status).toBe(403);
        expect(headers.get('access-control-allow-origin')).toBeNull();
        expect(sent).toHaveLength(0);
    });

    test.each([
        'https://mistwarp.org', EDITOR, 'https://packager.mistwarp.org', 'https://packager.warp.mistium.com',
        'https://scratch-gui.pages.dev', 'https://a-branch.scratch-gui.pages.dev'
    ])('answers a page at %p', async origin => {
        const {status, headers} = await ask('123', {origin});
        expect(status).toBe(200);
        expect(headers.get('access-control-allow-origin')).toBe(origin);
    });

    test('ignores anything after the ID in the address', async () => {
        await ask('123?url=https://example.com');
        expect(sent[0].url).toBe('https://api.scratch.mit.edu/projects/123');
    });

    test('asks Scratch once for the same project', async () => {
        await ask('123');
        expect(JSON.parse((await ask('123')).text)).toEqual({title: 'Cat', token, ...details});
        now += 1000;
        await ask('124');
        expect(sent.map(({url}) => url.split('/').pop())).toEqual(['123', '124']);
    });

    test('lets a whole class open the same project with one lookup', async () => {
        const answers = await Promise.all(Array.from({length: 40}, () => ask('123')));
        expect(answers.every(({status}) => status === 200)).toBe(true);
        expect(sent).toHaveLength(1);
        withinLimit = false;
        expect((await ask('123')).status).toBe(200);
    });

    test('lets one address hold only five places in the queue', async () => {
        const mine = ['1', '2', '3', '4', '5', '8', '9'].map(id => ask(id, {address: 'a'}));
        await settle();
        const other = ask('6', {address: 'b'});
        await passTime(4000);
        expect((await Promise.all(mine)).filter(({text}) => text === 'busy')).toHaveLength(2);
        expect((await other).status).toBe(200);
        expect((await ask('7', {address: 'a'})).status).toBe(200);
    });

    test('lets a class behind one address open thirty different projects', async () => {
        const {lookUpScratchProject} = jest.requireActual('../../src/modules/scratch-import');
        const viaRelay = async address => {
            const {status, text} = await ask(address.split('/').pop());
            return new Response(text, {status});
        };
        const wait = milliseconds => new Promise(resolve => {
            sleepers.push({at: now + milliseconds, resolve});
        });
        const pupils = Array.from({length: 30}, (_, index) => lookUpScratchProject(`${index + 1}`, {fetch: viaRelay, wait}));
        await settle();
        await passTime(50000);
        expect((await Promise.all(pupils)).every(({title}) => title === 'Cat')).toBe(true);
        expect(sent).toHaveLength(30);
    });

    test('has at most five lookups unanswered when Scratch is slow', async () => {
        const replies = [];
        scratch = () => new Promise(resolve => {
            replies.push(() => resolve(Response.json({title: 'Cat', project_token: token})));
        });
        const answers = Array.from({length: 8}, (_, index) => ask(`${index + 1}`, {address: `a${index}`}));
        await settle();
        await passTime(6000);
        expect(sent).toHaveLength(5);
        replies.forEach(reply => reply());
        const texts = (await Promise.all(answers)).map(({status}) => status);
        expect(texts).toEqual([200, 200, 200, 200, 200, 429, 429, 429]);
        const next = ask('9');
        await settle();
        expect(sent).toHaveLength(6);
        replies.pop()();
        expect((await next).status).toBe(200);
    });

    test('drops the imports still waiting when Scratch refuses one', async () => {
        scratch = () => new Response('', {status: 429});
        const answers = Array.from({length: 10}, (_, index) => ask(`${index + 1}`, {address: `a${index}`}));
        await settle();
        await passTime(6000);
        expect((await Promise.all(answers)).every(({text}) => text === 'scratch')).toBe(true);
        expect(sent).toHaveLength(1);
        expect((await ask('99')).text).toBe('scratch');
        expect(sent).toHaveLength(1);
    });

    test('does not keep a token that is about to expire', async () => {
        const old = `${Math.floor(Date.now() / 1000) + 20}_abc`;
        scratch = () => Response.json({title: 'Cat', project_token: old});
        expect((await ask('123')).status).toBe(200);
        expect(kept.size).toBe(0);
    });

    const anotherPlace = () => kept.clear();

    test('answers other Cloudflare locations without another lookup, until the token is about to expire', async () => {
        now = NOW;
        jest.spyOn(Date, 'now').mockImplementation(() => now);
        const fresh = `${(NOW / 1000) + 300}_abc`;
        scratch = () => Response.json({title: 'Cat', project_token: fresh});
        try {
            await ask('123');
            anotherPlace();
            now += 60 * 1000;
            expect(JSON.parse((await ask('123', {address: 'b'})).text)).toMatchObject({title: 'Cat', token: fresh});
            expect(kept.get(`${RELAY}/v1/scratch/123`).headers.get('cache-control')).toBe('public, max-age=210');
            expect(sent).toHaveLength(1);
            expect(store.read(Math.floor(now / DAY))).toBe(1);
            now += 212 * 1000;
            await ask('123');
            expect(sent).toHaveLength(2);
        } finally {
            Date.now.mockRestore();
        }
    });

    test('goes by the time in the token, up to 270 seconds', async () => {
        const seconds = Math.floor(now / 1000);
        for (const [id, life, keptFor] of [['1', 100, 70], ['2', 90000, 270]]) {
            scratch = () => Response.json({title: 'Cat', project_token: `${seconds + life}_abc`});
            await ask(id);
            now += 1000;
            const {until} = await kept.get(`${RELAY}/v1/scratch/${id}`).json();
            expect(Math.abs(until - now - (keptFor * 1000))).toBeLessThan(2000);
        }
    });

    test('never repeats a cached token that is about to expire', async () => {
        const stale = {title: 'Old', token: '1_old', until: Date.now() - 1};
        kept.set(`${RELAY}/v1/scratch/123`, Response.json(stale));
        expect(JSON.parse((await ask('123')).text).title).toBe('Cat');
        kept.set(`${RELAY}/v1/scratch/124`, Response.json({title: 'Old', token: '1_old'}));
        now += 1000;
        expect(JSON.parse((await ask('124')).text).title).toBe('Cat');
    });

    test('forgets answers once they are too old', async () => {
        scratch = () => Response.json({title: 'Cat', project_token: `${Math.floor(now / 1000) + 300}_abc`});
        await ask('1');
        now += 271 * 1000;
        await ask('2');
        expect([...desk.answers.keys()]).toEqual(['2']);
        store.pauseUntil(now + DAY);
        now += 271 * 1000;
        expect((await ask('3')).text).toBe('scratch');
        expect(desk.answers.size).toBe(0);
    });

    test('counts an embed apart from the same person\'s other lookups', async () => {
        desk = deskWith({embedsPerDay: 0});
        expect(await ask('123?for=embed')).toMatchObject({status: 503, text: 'spent'});
        expect((await ask('123')).status).toBe(200);
        expect((await ask('123?for=embed')).status).toBe(200);
        expect(sent).toHaveLength(1);
        expect(limited).toEqual(['embed:tag', 'import:tag']);
        expect((await ask('123?for=embed', {origin: 'null'})).status).toBe(403);
    });

    test('keeps lookups free for people when embeds are waiting on Scratch', async () => {
        const replies = [];
        scratch = () => new Promise(resolve => {
            replies.push(() => resolve(Response.json({title: 'Cat', project_token: token})));
        });
        const embeds = Array.from({length: 5}, (_, index) => ask(`${index + 1}?for=embed`, {address: `a${index}`}));
        await settle();
        await passTime(3000);
        expect(sent).toHaveLength(3);
        const person = ask('9');
        await settle();
        await passTime(3000);
        expect(sent).toHaveLength(4);
        replies.forEach(reply => reply());
        expect((await person).status).toBe(200);
        expect((await Promise.all(embeds)).filter(({status}) => status === 429)).toHaveLength(2);
    });

    test('says when a project is missing or unshared', async () => {
        scratch = () => new Response('{"code":"NotFound"}', {status: 404});
        expect(await ask('123')).toMatchObject({status: 404, text: 'missing'});
        expect(await ask('123')).toMatchObject({status: 404, text: 'missing'});
        expect(sent).toHaveLength(1);
        scratch = () => Response.json({title: 'Cat'});
        now += 1000;
        expect((await ask('124')).text).toBe('missing');
    });

    test.each([
        [403, null, 600], [401, null, 600], [429, '5', 600], [429, '3600', 3600], [429, '99999999', 86400],
        [429, 'Wed, 21 Oct 2026 07:28:00 GMT', 600]
    ])('stops asking for a while on a %p that says %p', async (status, retryAfter, seconds) => {
        scratch = () => new Response('', {status, headers: retryAfter ? {'retry-after': retryAfter} : {}});
        expect(await ask('1')).toMatchObject({status: 502, text: 'scratch'});
        expect(store.pausedUntil()).toBe(now + (seconds * 1000));
        expect(kept.size).toBe(0);
    });

    test.each([
        ['an error', () => new Response('', {status: 500})],
        ['a redirect', () => new Response(null, {status: 302, headers: {location: 'https://example.com/'}})],
        ['something that is not JSON', () => new Response('<html>')],
        ['a very large answer', () => new Response('a'.repeat(300 * 1024))],
        ['no answer', () => Promise.reject(new Error('timed out'))]
    ])('gives up on %s without pausing everyone', async (name, answer) => {
        scratch = answer;
        expect(await ask('123')).toMatchObject({status: 502, text: 'scratch'});
        expect(sent).toHaveLength(1);
        expect(store.pausedUntil()).toBe(0);
        expect(kept.size).toBe(0);
    });

    test('does not ask Scratch when switched off or over a limit', async () => {
        expect(await ask('123', {env: {SCRATCH_IMPORTS: 'false'}})).toMatchObject({status: 503, text: 'off'});
        withinLimit = false;
        expect(await ask('123')).toMatchObject({status: 429, text: 'busy'});
        withinLimit = true;
        desk = deskWith({perDay: 0});
        expect(await ask('123')).toMatchObject({status: 503, text: 'spent'});
        expect(sent).toHaveLength(0);
    });

    test('says so when the lookup itself fails', async () => {
        desk = {find: () => Promise.reject(new Error('reset'))};
        const {status, text, headers} = await ask('123');
        expect({status, text}).toEqual({status: 502, text: 'scratch'});
        expect(headers.get('access-control-allow-origin')).toBe(EDITOR);
    });
});

test('import tags hide the address and group a home connection', async () => {
    const key = await importKey(newSecret());
    const tag = address => importTag(key, address, 1);
    expect(await tag(PERSON)).not.toContain('198');
    expect(await tag(PERSON)).not.toBe(await tag('198.51.100.8'));
    expect(await tag('2001:470:1:1200::5')).toBe(await tag('2001:470:1:12ff:9:9:9:9'));
    expect(await tag('2001:470:1:1200::5')).not.toBe(await tag('2001:470:1:1300::5'));
    expect(await tag('2001:470::5')).toBe(await tag('2001:470:0:00ff::1'));
});
