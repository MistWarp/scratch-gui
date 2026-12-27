/** @jest-environment node */

import vm from 'vm';
import {shellResponse} from '../../../functions/_share/player-shell.js';
import {ScratchImportError, lookUpScratchProject} from '../../../src/modules/scratch-import';
import {fetchFor} from '../../../src/modules/scratch-import/shell';

const RELAY = 'https://relay.example.net';
const open = [];

const openShell = async (address, relay) => {
    const response = shellResponse('https://mistwarp.org', RELAY, 'allow-scripts');
    const [, script] = (await response.text()).match(/<script>([\s\S]*)<\/script>/);
    const listeners = {};
    const outside = {postMessage: jest.fn()};
    const inside = {postMessage: jest.fn()};
    const frame = {contentWindow: inside, setAttribute: jest.fn(), addEventListener: jest.fn(), focus: jest.fn()};
    const asked = [];
    const window = {parent: outside, addEventListener: (type, listener) => (listeners[type] = listener)};
    const location = new URL(address);
    vm.runInNewContext(script, {
        window,
        location,
        URL,
        Promise,
        document: {createElement: () => frame, body: {append: jest.fn()}, hasFocus: () => false},
        fetch: url => {
            asked.push(url);
            return relay(url);
        }
    });
    const send = (source, data, ports = []) => listeners.message({source, data, ports});
    const player = {
        location: {search: new URL(frame.src).search},
        parent: {
            postMessage: (data, origin, ports) => {
                open.push(...ports);
                send(inside, data, ports);
            }
        }
    };
    return {asked, frame, inside, listeners, location, outside, player, response, send};
};

const found = () => Promise.resolve(Response.json({title: 'Cat', token: '1_a'}));
const lookUp = (id, player) => lookUpScratchProject(id, {fetch: fetchFor(player), wait: () => Promise.resolve()});

afterEach(() => {
    open.splice(0).forEach(port => port.close());
});

describe('the page around an embedded player', () => {
    test('looks up the project in its own address and tells only the player', async () => {
        const {asked, outside, player} = await openShell('https://mistwarp.org/embed?autoplay#123?x=1', found);
        expect(asked).toEqual([]);
        expect(await lookUp('123', player)).toMatchObject({title: 'Cat', token: '1_a'});
        expect(asked).toEqual([`${RELAY}/v1/scratch/123?for=embed`]);
        expect(outside.postMessage).not.toHaveBeenCalled();
    });

    test('ignores any project named by the player', async () => {
        const {asked, inside, send} = await openShell('https://mistwarp.org/embed#123', found);
        const {port1, port2} = new MessageChannel();
        open.push(port1, port2);
        const answer = new Promise(resolve => {
            port1.onmessage = resolve;
        });
        send(inside, {type: 'mw:scratch-lookup', id: '456', projectId: '456'}, [port2]);
        await answer;
        expect(asked).toEqual([`${RELAY}/v1/scratch/123?for=embed`]);
    });

    test.each(['', '#', '#mw-123', '#../pass', '#%31'])('looks nothing up for the address %p', async hash => {
        const {asked, player} = await openShell(`https://mistwarp.org/embed${hash}`, found);
        await expect(lookUp('123', player)).rejects.toMatchObject({reason: 'target'});
        expect(asked).toEqual([]);
    });

    test('keeps to the project the player opened with when the address changes', async () => {
        const {asked, listeners, location, player} = await openShell('https://mistwarp.org/embed#123', found);
        location.hash = '#456';
        listeners.hashchange();
        await lookUp('123', player);
        expect(asked).toEqual([`${RELAY}/v1/scratch/123?for=embed`]);
    });

    test('never looks anything up for the website around it', async () => {
        const {asked, inside, outside, send} = await openShell('https://mistwarp.org/embed#123', found);
        const {port1, port2} = new MessageChannel();
        open.push(port1, port2);
        send(outside, {type: 'mw:scratch-lookup'}, [port2]);
        send({postMessage: jest.fn()}, {type: 'mw:scratch-lookup'}, [port2]);
        expect(asked).toEqual([]);
        expect(inside.postMessage).toHaveBeenCalledTimes(1);
    });

    test('asks once for questions that arrive together', async () => {
        const {asked, player} = await openShell('https://mistwarp.org/embed#123', found);
        await Promise.all([lookUp('123', player), lookUp('123', player)]);
        expect(asked).toHaveLength(1);
        await lookUp('123', player);
        expect(asked).toHaveLength(2);
    });

    test('passes on refusals and tries again when busy', async () => {
        const missing = await openShell('https://mistwarp.org/embed#123',
            () => Promise.resolve(new Response('missing', {status: 404})));
        await expect(lookUp('123', missing.player)).rejects.toBeInstanceOf(ScratchImportError);
        await expect(lookUp('123', missing.player)).rejects.toMatchObject({reason: 'missing'});
        const answers = [new Response('busy', {status: 429}), Response.json({title: 'Cat', token: '1_a'})];
        const busy = await openShell('https://mistwarp.org/embed#123', () => Promise.resolve(answers.shift()));
        expect((await lookUp('123', busy.player)).title).toBe('Cat');
        const offline = await openShell('https://mistwarp.org/embed#123', () => Promise.reject(new TypeError('no')));
        await expect(lookUp('123', offline.player)).rejects.toMatchObject({reason: 'unreachable'});
    });

    test('still passes every other message between the website and the player', async () => {
        const {inside, outside, send} = await openShell('https://mistwarp.org/embed#123', found);
        send(inside, {type: 'mw:stage-size'});
        send(outside, 'theme');
        expect(outside.postMessage).toHaveBeenCalledWith({type: 'mw:stage-size'}, '*', []);
        expect(inside.postMessage).toHaveBeenCalledWith('theme', '*', []);
    });

    test('may contact only the lookup address', async () => {
        const {response} = await openShell('https://mistwarp.org/embed#123', found);
        expect(response.headers.get('content-security-policy').split('; ')
            .find(rule => rule.startsWith('connect-src'))).toBe(`connect-src ${RELAY}/v1/scratch/`);
    });
});

describe('choosing who to ask', () => {
    test('a page that is not inside the MistWarp frame asks the relay itself', () => {
        const top = {location: {search: '?mw_framed=1'}, parent: null};
        top.parent = top;
        expect(fetchFor(top)).toBe(fetch);
        expect(fetchFor({location: {search: ''}, parent: {postMessage: jest.fn()}})).toBe(fetch);
        expect(fetchFor()).toBe(fetch);
    });

    test('gives up when the frame does not answer', async () => {
        const parent = {postMessage: (data, origin, ports) => open.push(...ports)};
        const silent = {location: {search: '?mw_framed=1'}, parent};
        const stopped = new AbortController();
        const answer = fetchFor(silent)('', {signal: stopped.signal});
        stopped.abort();
        await expect(answer).rejects.toThrow('did not answer');
    });
});
