import {type RelayConfig, type Route, routeFor} from './policy';
import {FINAL_URL_HEADER, HEADER_PREFIX, PLAIN_HEADERS, REFUSAL_HEADER, relayUrl} from './protocol';
import type {PassSource} from './pass';

type PageWindow = Window & typeof globalThis;

interface RelayContext {
    page: PageWindow;
    config: RelayConfig;
    pass: PassSource;
}

const UNREACHABLE = 'This project could not reach that address.';
const NO_PASS = 'none';

const route = ({page, config}: RelayContext, url: string, upgrade = false): Route => (
    routeFor(config, url, page.document.baseURI, upgrade)
);

const rewriteNow = (context: RelayContext, target: URL): string => (
    relayUrl(context.config.url, context.pass.current() ?? NO_PASS, target)
);

const relayHeaderName = (name: string): string => {
    const lower = name.toLowerCase();
    return PLAIN_HEADERS.includes(lower) ? lower : `${HEADER_PREFIX}${lower}`;
};

const describeResponse = (response: Response, original: string): Response => {
    const finalUrl = response.headers.get(FINAL_URL_HEADER) ?? original;
    const copy = response.clone.bind(response);
    Object.defineProperties(response, {
        url: {value: finalUrl},
        redirected: {value: finalUrl !== original},
        clone: {value: () => describeResponse(copy(), original)}
    });
    return response;
};

const installFetch = (context: RelayContext): void => {
    const {page, config, pass} = context;
    const nativeFetch = page.fetch.bind(page);

    const sendThroughRelay = async (request: Request, target: URL): Promise<Response> => {
        const headers = new Headers();
        for (const [name, value] of request.headers) headers.set(relayHeaderName(name), value);
        const body = ['GET', 'HEAD'].includes(request.method) ? null : await request.arrayBuffer();
        const attempt = async (retry: boolean): Promise<Response> => {
            const response = await nativeFetch(relayUrl(config.url, await pass.ready(), target), {
                method: request.method,
                mode: request.mode,
                cache: request.cache,
                integrity: request.integrity,
                keepalive: request.keepalive,
                signal: request.signal,
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
                headers,
                body: body?.byteLength ? body : null
            });
            const refusal = response.headers.get(REFUSAL_HEADER);
            if (!refusal) return response;
            pass.report(refusal);
            if (refusal === 'pass' && retry) return attempt(false);
            throw new TypeError(UNREACHABLE);
        };
        const original = new URL(target.href);
        original.hash = '';
        const response = describeResponse(await attempt(true), original.href);
        if (response.redirected && request.redirect !== 'follow') throw new TypeError(UNREACHABLE);
        return response;
    };

    page.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = input instanceof page.Request ? input.url : String(input);
        const chosen = route(context, url);
        if (chosen.kind === 'direct') return nativeFetch(input, init);
        const request = new page.Request(input, init);
        if (request.mode === 'same-origin') return nativeFetch(request);
        return sendThroughRelay(request, chosen.target);
    };
};

const installXhr = (context: RelayContext): void => {
    const {page, pass} = context;
    const prototype = page.XMLHttpRequest.prototype;
    const relayed = new WeakMap<XMLHttpRequest, string>();
    /* eslint-disable @typescript-eslint/unbound-method */
    const {open, send, setRequestHeader} = prototype;
    /* eslint-enable @typescript-eslint/unbound-method */
    const responseUrl = Object.getOwnPropertyDescriptor(prototype, 'responseURL');

    prototype.open = function (
        this: XMLHttpRequest, method: string, url: string | URL, async = true,
        user?: string | null, password?: string | null
    ) {
        const chosen = route(context, String(url));
        relayed.delete(this);
        if (chosen.kind === 'direct') {
            Reflect.apply(open, this, [method, url, async, user, password]);
            return;
        }
        relayed.set(this, chosen.target.href);
        Reflect.apply(open, this, [method, rewriteNow(context, chosen.target), async]);
    };
    prototype.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
        setRequestHeader.call(this, relayed.has(this) ? relayHeaderName(name) : name, value);
    };
    prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
        if (relayed.has(this)) {
            this.withCredentials = false;
            this.addEventListener('loadend', () => {
                if (this.getAllResponseHeaders().includes(REFUSAL_HEADER)) {
                    pass.report(this.getResponseHeader(REFUSAL_HEADER));
                }
            }, {once: true});
        }
        send.call(this, body);
    };
    Object.defineProperty(prototype, 'responseURL', {
        configurable: true,
        get (this: XMLHttpRequest) {
            const original = relayed.get(this);
            const native = responseUrl?.get?.call(this) as string | undefined;
            if (!original || !native) return native ?? '';
            return this.getAllResponseHeaders().includes(FINAL_URL_HEADER) ?
                this.getResponseHeader(FINAL_URL_HEADER) : original;
        }
    });
};

type Connector = new (url: string, options?: unknown) => EventTarget;

const relayedConnector = <Constructor extends Connector>(
    context: RelayContext, native: Constructor, keepOptions: boolean
): Constructor => new Proxy(native, {
        construct: (target, args: [string | URL, unknown?], newTarget) => {
            const [url, options] = args;
            const chosen = route(context, String(url));
            if (chosen.kind === 'direct') return Reflect.construct(target, args, newTarget) as EventTarget;
            const rewritten = rewriteNow(context, chosen.target);
            const passed = keepOptions && options !== undefined ? [rewritten, options] : [rewritten];
            const connection = Reflect.construct(target, passed, newTarget) as EventTarget;
            Object.defineProperty(connection, 'url', {value: chosen.target.href});
            connection.addEventListener('error', () => {
                context.pass.check();
            }, {once: true});
            return connection;
        }
    });

const installConnections = (context: RelayContext): void => {
    const {page} = context;
    page.WebSocket = relayedConnector(context, page.WebSocket as unknown as Connector, true) as typeof WebSocket;
    page.EventSource = relayedConnector(context, page.EventSource as unknown as Connector, false) as typeof EventSource;
    const sendBeacon = page.navigator.sendBeacon.bind(page.navigator);
    page.navigator.sendBeacon = (url, data) => {
        const chosen = route(context, String(url));
        return sendBeacon(chosen.kind === 'direct' ? url : rewriteNow(context, chosen.target), data);
    };
};

const PEER_CONNECTIONS = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'mozRTCPeerConnection'];

const removePeerConnections = (page: PageWindow): void => {
    for (const name of PEER_CONNECTIONS) {
        if (name in page) Object.defineProperty(page, name, {value: undefined, configurable: false, writable: false});
    }
};

const installNetwork = (context: RelayContext): void => {
    installFetch(context);
    installXhr(context);
    installConnections(context);
    removePeerConnections(context.page);
};

export {installNetwork, rewriteNow, route};
export type {PageWindow, RelayContext};
