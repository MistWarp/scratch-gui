/** @jest-environment node */

import relay, {RelayLedger} from '../../workers/player-relay/src/index.js';
import {newSecret} from '../../workers/player-relay/src/pass.js';

jest.mock('cloudflare:workers', () => ({
    DurableObject: class {}
}), {virtual: true});

const RELAY = 'https://relay.example.net';
const EXTENSION = 'extensions.example.org/a.js';
const realFetch = global.fetch;

const createStorage = () => {
    const days = new Map();
    const secret = newSecret();
    return {
        sql: {
            exec: (query, ...values) => {
                if (query.startsWith('INSERT OR REPLACE')) days.set(values[0], values[1]);
                return {
                    toArray: () => (days.has(values[0]) ? [{requests: days.get(values[0])}] : []),
                    one: () => ({value: secret})
                };
            }
        }
    };
};

const allow = {limit: () => Promise.resolve({success: true})};
const env = {
    ENABLED: 'true',
    ALLOWED_ORIGINS: 'null',
    EXTENSION_HOSTS: 'extensions.example.org',
    DAILY_REQUESTS: '1000',
    DAILY_EXTENSION_REQUESTS: '100',
    DAILY_PER_PROJECT: '10',
    DAILY_PER_PLAY: '5',
    PLAYS_PER_ADDRESS: '2',
    DAILY_PER_ADDRESS: '200',
    MAX_DOWNLOAD_MB: '1',
    MAX_UPLOAD_MB: '1',
    PASSES_PER_ADDRESS: allow,
    PER_PASS: allow,
    PER_ADDRESS: allow,
    SOCKETS_PER_ADDRESS: allow
};
const ledger = new RelayLedger({storage: createStorage()}, env);
env.LEDGER = {idFromName: name => name, get: () => ledger};

const get = (path, address) => relay.fetch(new Request(`${RELAY}${path}`, {
    headers: {'origin': 'null', 'cf-connecting-ip': address}
}), env);
const passFor = async (project, address, extra = '') => (
    (await get(`/v1/pass?project=${project}${extra}`, address)).json()
);
const load = async (pass, target, address) => (
    (await get(`/v1/r/${pass}/https/${target}`, address)).headers.get('mw-relay-refusal')
);
const countServed = async (pass, address) => {
    let served = 0;
    while (served < 100 && !await load(pass, 'example.com/data.js', address)) served++;
    return served;
};

beforeAll(() => {
    global.fetch = jest.fn(url => Promise.resolve(String(url).includes('dns-query') ?
        Response.json({Status: 0, Answer: [{type: 1, data: '93.184.216.34', TTL: 60}]}) :
        new Response('ok', {headers: {'access-control-allow-origin': '*'}})));
});

afterAll(() => {
    global.fetch = realFetch;
});

describe('relay limits for a project', () => {
    test('a project that runs out still loads gallery extensions, and only those', async () => {
        const {pass} = await passFor('one', '198.51.100.1');
        expect(await countServed(pass, '198.51.100.1')).toBe(15);
        expect(await load(pass, 'example.com/a.js', '198.51.100.1')).toBe('busy');
        expect(await load(pass, 'extensions.example.org/a.json', '198.51.100.1')).toBe('busy');
        expect(await load(pass, 'extensions.example.org.example.com/a.js', '198.51.100.1')).toBe('busy');
        expect(await load(pass, EXTENSION, '198.51.100.1')).toBeNull();
        expect((await passFor('one', '198.51.100.1', `&pass=${pass}&check`)).trouble).toBe('busy');
    });

    test('renewing a pass is the same play, refreshes stop earning, and new players keep earning', async () => {
        const first = await passFor('two', '198.51.100.2');
        expect(await countServed(first.pass, '198.51.100.2')).toBe(15);
        const renewed = await passFor('two', '198.51.100.2', `&pass=${first.pass}`);
        expect(await countServed(renewed.pass, '198.51.100.2')).toBe(0);
        const otherProject = await passFor('three', '198.51.100.2', `&pass=${first.pass}`);
        expect(otherProject.pass.split('.')[2]).not.toBe(first.pass.split('.')[2]);
        const refreshes = [];
        for (let refresh = 0; refresh < 3; refresh++) {
            refreshes.push(await countServed((await passFor('two', '198.51.100.2')).pass, '198.51.100.2'));
        }
        expect(refreshes).toEqual([5, 0, 0]);
        expect(await countServed((await passFor('two', '198.51.100.3')).pass, '198.51.100.3')).toBe(5);
    });
});
