import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';
import {MessageChannel as NodeChannel} from 'worker_threads';

import {createFrameGuest, createFrameHost, type FrameHost, type Handlers} from '../../../src/modules/frame-link';

const wait = () => new Promise(resolve => {
    setTimeout(resolve, 20);
});

describe('frame link', () => {
    const realChannel = globalThis.MessageChannel;
    const opened: {close: () => void}[] = [];
    const source = {} as Window;
    let listeners: Set<(event: unknown) => void>;
    let host: FrameHost | null;

    const page = {
        addEventListener: (_type: string, listener: unknown) => {
            listeners.add(listener as (event: unknown) => void);
        },
        removeEventListener: (_type: string, listener: unknown) => {
            listeners.delete(listener as (event: unknown) => void);
        }
    } as unknown as Window;

    const receive = (event: unknown) => {
        for (const listener of listeners) listener(event);
    };

    const guestPage = (from: unknown = source) => ({
        parent: {postMessage: (data: unknown, _origin: unknown, ports?: unknown) => {
            receive({data, ports, source: from});
        }}
    });

    const makeHost = (handlers: Handlers, options = {}) => {
        host = createFrameHost({name: 'test', frame: () => source, page, handlers, ...options});
        return host;
    };

    beforeEach(() => {
        listeners = new Set();
        host = null;
        globalThis.MessageChannel = class {
            port1;
            port2;
            constructor () {
                const {port1, port2} = new NodeChannel();
                opened.push(port1, port2);
                this.port1 = port1;
                this.port2 = port2;
            }
        } as unknown as typeof MessageChannel;
    });

    afterEach(() => {
        host?.dispose();
        for (const port of opened.splice(0)) port.close();
        globalThis.MessageChannel = realChannel;
        jest.useRealTimers();
    });

    test('answers requests in both directions', async () => {
        const outside = makeHost({double: value => Number(value) * 2});
        const guest = createFrameGuest({name: 'test', page: guestPage(), handlers: {hello: name => `hi ${String(name)}`}});
        await expect(guest.request('double', 4)).resolves.toBe(8);
        await expect(outside.request('hello', 'mist')).resolves.toBe('hi mist');
    });

    test('passes errors back with their name and message', async () => {
        makeHost({fail: () => {
            throw new DOMException('No camera', 'NotFoundError');
        }});
        const guest = createFrameGuest({name: 'test', page: guestPage()});
        await expect(guest.request('fail')).rejects.toMatchObject({name: 'NotFoundError', message: 'No camera'});
        await expect(guest.request('missing')).rejects.toMatchObject({name: 'NotSupportedError'});
        await expect(guest.request('toString')).rejects.toMatchObject({name: 'NotSupportedError'});
    });

    test('ignores another window and another name', async () => {
        const handler = jest.fn();
        makeHost({go: handler});
        const elsewhere = createFrameGuest({name: 'test', page: guestPage({})});
        const otherName = createFrameGuest({name: 'other', page: guestPage()});
        for (const guest of [elsewhere, otherName]) guest.request('go').catch(() => null);
        await wait();
        expect(handler).not.toHaveBeenCalled();
    });

    test('refuses more requests than it can hold at once', async () => {
        makeHost({slow: () => new Promise(() => undefined)});
        const guest = createFrameGuest({name: 'test', page: guestPage()});
        for (let count = 0; count < 32; count++) guest.request('slow').catch(() => null);
        await expect(guest.request('slow')).rejects.toMatchObject({name: 'AbortError'});
    });

    test('tells both sides when the frame connects again or is closed', async () => {
        const onDisconnect = jest.fn();
        const outside = makeHost({}, {onDisconnect});
        const first = createFrameGuest({name: 'test', page: guestPage(), handlers: {who: () => 'first'}});
        first.send('hello');
        await expect(outside.request('who')).resolves.toBe('first');
        const second = createFrameGuest({name: 'test', page: guestPage(), handlers: {who: () => 'second'}});
        second.send('hello');
        expect(onDisconnect).toHaveBeenCalledTimes(1);
        await expect(outside.request('who')).resolves.toBe('second');
        const pending = outside.request('never answered');
        outside.dispose();
        await expect(pending).rejects.toMatchObject({name: 'AbortError'});
        await expect(outside.request('who')).rejects.toMatchObject({name: 'AbortError'});
    });

    test('a request that hides its number is refused, and an event is not a request', async () => {
        const event = jest.fn();
        const handler = jest.fn();
        makeHost({open: handler}, {events: {note: event}});
        const guest = createFrameGuest({name: 'test', page: guestPage()});
        guest.send('open');
        guest.send('note', 5);
        await expect(guest.request('note')).rejects.toMatchObject({name: 'NotSupportedError'});
        expect(handler).not.toHaveBeenCalled();
        expect(event).toHaveBeenCalledWith(5);
    });

    test('a frame that was replaced is let go, and a frame that is told so connects again', async () => {
        const every = jest.spyOn(globalThis, 'setInterval');
        const onDisconnect = jest.fn();
        const onLost = jest.fn();
        let current: unknown = source;
        const outside = makeHost({hello: () => 'hi'}, {onDisconnect, frame: () => current});
        const guest = createFrameGuest({name: 'test', page: guestPage(), onDisconnect: onLost});
        await expect(guest.request('hello')).resolves.toBe('hi');
        expect(outside.isConnected()).toBe(true);
        current = {};
        const [check, gap] = every.mock.calls[0] as unknown as [() => void, number];
        every.mockRestore();
        expect(gap).toBe(1000);
        check();
        expect(onDisconnect).toHaveBeenCalledTimes(1);
        expect(outside.isConnected()).toBe(false);
        current = source;
        await wait();
        expect(onLost).toHaveBeenCalledTimes(1);
        await expect(guest.request('hello')).resolves.toBe('hi');
    });

    test('gives up when nothing outside answers', async () => {
        jest.useFakeTimers();
        const guest = createFrameGuest({name: 'test', page: {parent: {postMessage: () => undefined}}});
        const asked = guest.request('hello').catch((error: unknown) => error);
        await jest.advanceTimersByTimeAsync(6000);
        await expect(asked).resolves.toMatchObject({name: 'NotAllowedError'});
    });
});
