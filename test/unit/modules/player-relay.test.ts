import {beforeAll, beforeEach, describe, expect, jest, test} from '@jest/globals';
import {
    type Trouble, CONFIG_ATTRIBUTE, installPlayerRelay, isRelayed, onRelayTrouble, whenRelayReady
} from '../../../src/modules/player-relay';

const RELAY = 'https://relay.example.net';
const EMBED_PAGE = 'https://mistwarp.org/embed-site';
const DIRECT = 'https://api.mistwarp.org/v1/';
const RELAYED = `${RELAY}/v1/r/pass1/https/`;

const calls: {url: string; init: RequestInit | undefined}[] = [];
let respond: (url: string) => Response | Promise<Response>;

class FakeResponse {
    headers: Headers;
    ok: boolean;
    status: number;
    body: string;
    constructor (body = '', {status = 200, headers = {}}: {status?: number; headers?: Record<string, string>} = {}) {
        this.body = body;
        this.status = status;
        this.ok = status < 400;
        this.headers = new Headers(headers);
    }
    json () {
        return Promise.resolve(JSON.parse(this.body) as unknown);
    }
    clone () {
        return new FakeResponse(this.body, {status: this.status});
    }
}

const answer = (body?: string, init?: {status?: number; headers?: Record<string, string>}) => (
    new FakeResponse(body, init) as unknown as Response
);

class FakeSocket extends EventTarget {
    static opened: string[] = [];
    constructor (url: string) {
        super();
        FakeSocket.opened.push(url);
    }
}

beforeAll(async () => {
    window.fetch = jest.fn((url: string, init?: RequestInit) => {
        calls.push({url, init});
        if (url.includes('/v1/pass')) {
            return Promise.resolve(answer(JSON.stringify({pass: 'pass1', expires: Date.now() + 1800000, trouble: url.includes('&check') ? 'busy' : null})));
        }
        return Promise.resolve(respond(url));
    }) as unknown as typeof fetch;
    window.WebSocket = FakeSocket as unknown as typeof WebSocket;
    window.EventSource = FakeSocket as unknown as typeof EventSource;
    (window as unknown as Record<string, unknown>).RTCPeerConnection = FakeSocket;
    navigator.sendBeacon = () => true;

    expect(installPlayerRelay(window, 'p1')).toBe(false);
    expect(isRelayed()).toBe(false);
    document.documentElement.setAttribute(CONFIG_ATTRIBUTE, JSON.stringify({
        url: RELAY, embedPage: EMBED_PAGE, direct: [DIRECT]
    }));
    expect(installPlayerRelay(window, 'p1')).toBe(true);
    await whenRelayReady();
});

beforeEach(() => {
    calls.length = 0;
    FakeSocket.opened.length = 0;
    respond = () => answer('ok');
});

describe('player relay', () => {
    test('asks for a pass for the project before extensions run', () => {
        expect(isRelayed()).toBe(true);
        expect((window as unknown as Record<string, unknown>).RTCPeerConnection).toBeUndefined();
    });

    test('sends images, media and scripts through the relay and still reports their own address', () => {
        const image = document.createElement('img');
        image.src = 'https://example.com/a.png?b=1';
        expect(image.getAttribute('src')).toBe(`${RELAYED}example.com/a.png?b=1`);
        expect(image.src).toBe('https://example.com/a.png?b=1');
        const script = document.createElement('script');
        script.setAttribute('src', 'http://example.com/a.js');
        expect(script.getAttribute('src')).toBe(`${RELAYED}example.com/a.js`);
        expect(new Audio('https://example.com/a.mp3').getAttribute('src')).toBe(`${RELAYED}example.com/a.mp3`);
    });

    test('leaves MistWarp files, data and page-made addresses alone', () => {
        const image = document.createElement('img');
        for (const url of [`${DIRECT}projects/1/thumb`, 'data:image/png;base64,AA', 'blob:null/1']) {
            image.src = url;
            expect(image.getAttribute('src')).toBe(url);
        }
        image.src = 'https://api.mistwarp.org/elsewhere';
        expect(image.getAttribute('src')).toContain(RELAYED);
    });

    test('shows websites through the page that asks first', () => {
        const frame = document.createElement('iframe');
        frame.src = 'https://example.com/page';
        expect(frame.getAttribute('src')).toBe(`${EMBED_PAGE}#${encodeURIComponent('https://example.com/page')}`);
        frame.src = 'about:blank';
        expect(frame.getAttribute('src')).toBe('about:blank');
    });

    test('rewrites addresses in markup and styles', async () => {
        const holder = document.createElement('div');
        document.body.append(holder);
        holder.innerHTML = '<img src="https://example.com/b.png"><p style="background: url(https://example.com/c.png)"></p>';
        await new Promise(resolve => {
            setTimeout(resolve);
        });
        expect(holder.querySelector('img')?.getAttribute('src')).toBe(`${RELAYED}example.com/b.png`);
        expect(holder.querySelector('p')?.getAttribute('style')).toContain(`url(${RELAYED}example.com/c.png)`);
    });

    test('leaves an emptied source empty', () => {
        const audio = new Audio('https://example.com/a.mp3');
        audio.setAttribute('src', '');
        expect(audio.getAttribute('src')).toBe('');
        const frame = document.createElement('iframe');
        frame.src = '';
        expect(frame.getAttribute('src')).toBe('');
    });

    test('rewrites a style sheet that is filled in later', async () => {
        const style = document.createElement('style');
        document.head.append(style);
        const settle = () => new Promise(resolve => {
            setTimeout(resolve);
        });
        await settle();
        style.append('p { background: url(https://example.com/d.png); }');
        await settle();
        expect(style.textContent).toContain(`url(${RELAYED}example.com/d.png)`);
    });

    test('rewrites style sheets a project builds in a shadow root', async () => {
        const root = document.createElement('div').attachShadow({mode: 'open'});
        root.innerHTML = '<style>p { background: url("https://example.com/e.svg#f"); }</style>';
        await new Promise(resolve => {
            setTimeout(resolve);
        });
        expect(root.querySelector('style')?.textContent).toContain(`url("${RELAYED}example.com/e.svg#f")`);
    });

    test('drops hints that open a connection early', () => {
        const link = document.createElement('link');
        link.setAttribute('rel', 'preconnect');
        expect(link.getAttribute('rel')).toBe('');
        link.rel = 'prerender stylesheet';
        expect(link.getAttribute('rel')).toBe(' stylesheet');
    });

    test('opens sockets through the relay', () => {
        const socket = new WebSocket('wss://example.com/chat');
        expect(FakeSocket.opened).toEqual(['wss://relay.example.net/v1/r/pass1/wss/example.com/chat']);
        expect(socket.url).toBe('wss://example.com/chat');
        expect(socket).toBeInstanceOf(WebSocket);
    });

    test('reports trouble once and never tries the site directly', async () => {
        const troubles: Trouble[] = [];
        const stop = onRelayTrouble(trouble => troubles.push(trouble));
        respond = () => answer('', {status: 503, headers: {'mw-relay-refusal': 'spent'}});
        class FakeRequest {
            url: string;
            method = 'GET';
            mode = 'cors';
            redirect = 'follow';
            headers = new Headers({'X-Api-Key': 'key', 'Accept': 'text/plain'});
            constructor (url: string) {
                this.url = url;
            }
        }
        window.Request = FakeRequest as unknown as typeof Request;
        await expect(window.fetch('https://example.com/data')).rejects.toThrow(TypeError);
        await expect(window.fetch('https://example.com/data')).rejects.toThrow(TypeError);
        stop();
        expect(troubles).toEqual(['spent']);
        expect(calls.map(({url}) => url)).toEqual(Array(2).fill(`${RELAYED}example.com/data`));
        expect(Object.fromEntries(calls[0]?.init?.headers as Headers)).toEqual({'accept': 'text/plain', 'mw-h-x-api-key': 'key'});
    });

    test('says why an image did not load without trying the site directly', async () => {
        const troubles: Trouble[] = [];
        const stop = onRelayTrouble(trouble => troubles.push(trouble));
        const image = document.createElement('img');
        document.body.append(image);
        image.src = 'https://example.com/stopped.png';
        image.dispatchEvent(new Event('error'));
        await new Promise(resolve => {
            setTimeout(resolve);
        });
        stop();
        expect(troubles[troubles.length - 1]).toBe('busy');
        expect(calls.map(({url}) => url)).toEqual([`${RELAY}/v1/pass?project=p1&pass=pass1&check`]);
    });
});
