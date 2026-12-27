/** @jest-environment node */

import {IMPORT_AGENT, ImportAllowance, importProject} from '../../workers/player-relay/src/imports.js';

const DAY = 86400000;
const NOW = Date.UTC(2026, 0, 1);
const RELAY = 'https://relay.example.net';
const EDITOR = 'https://editor.mistwarp.org';
const PERSON = '198.51.100.7';

const memoryStore = () => {
    const days = new Map();
    let until = 0;
    return {
        read: day => days.get(day) || 0,
        write: (day, total) => days.set(day, total),
        pausedUntil: () => until,
        pauseUntil: next => {
            until = next;
        }
    };
};

describe('the import allowance', () => {
    const limits = {perDay: 100, perAddress: 50, perSecond: 2};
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

describe('importing a Scratch project', () => {
    const realFetch = global.fetch;
    const realCaches = global.caches;
    const token = `${Math.floor(Date.now() / 1000) + 300}_abc123`;
    let sent;
    let scratch;
    let kept;
    let taken;
    let pauses;
    let refusal;
    let withinLimit;

    beforeEach(() => {
        sent = [];
        kept = new Map();
        taken = [];
        pauses = [];
        refusal = null;
        withinLimit = true;
        scratch = () => Response.json({title: 'Cat', project_token: token, author: {username: 'someone'}});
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

    const ask = async (path, {origin = EDITOR, env} = {}) => {
        const url = new URL(`${RELAY}/v1/scratch/${path}`);
        const request = new Request(url, {
            headers: {origin, 'cf-connecting-ip': PERSON, 'cookie': 'a=b', 'user-agent': 'Someone', 'accept-language': 'cy'}
        });
        const response = await importProject(request, url, {
            SCRATCH_IMPORTS: 'true',
            IMPORT_ORIGINS: `https://mistwarp.org,${EDITOR},*.scratch-gui.pages.dev`,
            IMPORTS_PER_ADDRESS: {limit: () => Promise.resolve({success: withinLimit})},
            ...env
        }, {
            address: 'tag',
            allowance: {
                takeImport: request_ => {
                    taken.push(request_);
                    return Promise.resolve(refusal ? {refusal} : {wait: 0});
                },
                pauseImports: ({seconds}) => {
                    pauses.push(seconds);
                    return Promise.resolve();
                }
            }
        });
        return {status: response.status, text: await response.text(), headers: response.headers};
    };

    test('returns only the title and token, to the editor alone', async () => {
        const {status, text, headers} = await ask('123');
        expect(status).toBe(200);
        expect(JSON.parse(text)).toEqual({title: 'Cat', token});
        expect(headers.get('access-control-allow-origin')).toBe(EDITOR);
        expect(headers.get('cache-control')).toBe('no-store');
    });

    test('sends Scratch the project ID and nothing about the person', async () => {
        await ask('123');
        expect(sent).toHaveLength(1);
        expect(sent[0].url).toBe('https://api.scratch.mit.edu/projects/123');
        expect(sent[0].headers).toEqual({'accept': 'application/json', 'user-agent': IMPORT_AGENT});
        expect(sent[0].redirect).toBe('manual');
        expect(sent[0].signal).toBeInstanceOf(AbortSignal);
        expect(JSON.stringify([sent, taken, [...kept.keys()]])).not.toContain(PERSON);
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
        'https://scratch-gui.pages.dev.example.com', 'https://a.b.scratch-gui.pages.dev', 'https://evilscratch-gui.pages.dev'
    ])('refuses a page at %p', async origin => {
        const {status, headers} = await ask('123', {origin});
        expect(status).toBe(403);
        expect(headers.get('access-control-allow-origin')).toBeNull();
        expect(sent).toHaveLength(0);
    });

    test('allows preview builds', async () => {
        expect((await ask('123', {origin: 'https://a-branch.scratch-gui.pages.dev'})).status).toBe(200);
    });

    test('ignores anything after the ID in the address', async () => {
        await ask('123?url=https://example.com');
        expect(sent[0].url).toBe('https://api.scratch.mit.edu/projects/123');
    });

    test('asks Scratch once for the same project', async () => {
        await ask('123');
        expect(JSON.parse((await ask('123')).text)).toEqual({title: 'Cat', token});
        await ask('124');
        expect(sent.map(({url}) => url.split('/').pop())).toEqual(['123', '124']);
        expect(taken).toHaveLength(2);
    });

    test('does not keep a token that is about to expire', async () => {
        const old = `${Math.floor(Date.now() / 1000) + 20}_abc`;
        scratch = () => Response.json({title: 'Cat', project_token: old});
        expect((await ask('123')).status).toBe(200);
        expect(kept.size).toBe(0);
    });

    test('says when a project is missing or unshared', async () => {
        scratch = () => new Response('{"code":"NotFound"}', {status: 404});
        expect(await ask('123')).toMatchObject({status: 404, text: 'missing'});
        expect(await ask('123')).toMatchObject({status: 404, text: 'missing'});
        expect(sent).toHaveLength(1);
        scratch = () => Response.json({title: 'Cat'});
        expect((await ask('124')).text).toBe('missing');
    });

    test('stops asking for a while when Scratch refuses', async () => {
        scratch = () => new Response('', {status: 403});
        expect(await ask('1')).toMatchObject({status: 502, text: 'scratch'});
        scratch = () => new Response('', {status: 429, headers: {'retry-after': '3600'}});
        await ask('2');
        scratch = () => new Response('', {status: 429, headers: {'retry-after': '99999999'}});
        await ask('3');
        expect(pauses).toEqual([600, 3600, 86400]);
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
        expect(pauses).toEqual([]);
        expect(kept.size).toBe(0);
    });

    test('does not ask Scratch when switched off or over a limit', async () => {
        expect(await ask('123', {env: {SCRATCH_IMPORTS: 'false'}})).toMatchObject({status: 503, text: 'off'});
        withinLimit = false;
        expect(await ask('123')).toMatchObject({status: 429, text: 'busy'});
        withinLimit = true;
        for (const [reason, status] of [['busy', 429], ['spent', 503], ['scratch', 502]]) {
            refusal = reason;
            expect(await ask('123')).toMatchObject({status, text: reason});
        }
        expect(sent).toHaveLength(0);
    });
});
