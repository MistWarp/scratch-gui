import {afterAll, beforeAll, describe, expect, jest, test} from '@jest/globals';
import {CONFIG_ATTRIBUTE, installPlayerRelay, whenRelayReady} from '../../../src/modules/player-relay';

const RELAY = 'https://relay.example.net';
const opened: string[] = [];
let isWorking = false;

class FakeSocket extends EventTarget {
    constructor (url: string) {
        super();
        opened.push(url);
    }
}

const passRequests = jest.fn((url: string) => {
    if (!isWorking) return Promise.reject(new TypeError(`Could not reach ${url}`));
    return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({pass: 'pass1', expires: Date.now() + 1800000, trouble: null})
    });
});

const openAndFail = async () => {
    const socket = new WebSocket('wss://example.com/chat');
    socket.dispatchEvent(new Event('error'));
    await jest.advanceTimersByTimeAsync(10);
};

beforeAll(() => {
    jest.useFakeTimers();
    window.fetch = passRequests as unknown as typeof fetch;
    window.WebSocket = FakeSocket as unknown as typeof WebSocket;
    window.EventSource = FakeSocket as unknown as typeof EventSource;
    navigator.sendBeacon = () => true;
    document.documentElement.setAttribute(CONFIG_ATTRIBUTE, JSON.stringify({
        url: RELAY, embedPage: 'https://player.example.net/embed-site', direct: []
    }));
    installPlayerRelay(window, 'p1');
});

afterAll(() => {
    jest.useRealTimers();
});

describe('player relay after a failed start', () => {
    test('connections work again once the relay does, and never go to the site directly', async () => {
        await whenRelayReady();
        await openAndFail();
        expect(passRequests).toHaveBeenCalledTimes(1);

        isWorking = true;
        await jest.advanceTimersByTimeAsync(5000);
        await openAndFail();
        expect(passRequests).toHaveBeenCalledTimes(2);

        await openAndFail();
        expect(opened).toEqual([
            'wss://relay.example.net/v1/r/none/wss/example.com/chat',
            'wss://relay.example.net/v1/r/none/wss/example.com/chat',
            'wss://relay.example.net/v1/r/pass1/wss/example.com/chat'
        ]);
    });
});
