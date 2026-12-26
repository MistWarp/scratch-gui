import {FINAL_URL_HEADER, HEADER_PREFIX, PLAIN_HEADERS} from '../../../src/modules/player-relay/protocol';
import {isStylesheet, relayedStylesheet} from './stylesheet.js';
import {parseTarget, resolvesPublicly} from './target.js';

const DECODED_BY_FETCH = ['br', 'gzip'];
const MAX_REDIRECTS = 5;
const HEADER_TIMEOUT_MS = 20000;
export const USER_AGENT = 'Mozilla/5.0 (compatible; MistWarpPlayer/1.0; +https://mistwarp.org)';
const METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']);
const NEVER_SENT = new RegExp(`^(?:cf-|sec-|proxy-|x-forwarded-|mw-)|^(?:${[
    'accept-charset', 'accept-encoding', 'cdn-loop', 'client-ip', 'connection', 'content-length', 'cookie', 'cookie2',
    'date', 'dnt', 'expect', 'fastly-client-ip', 'forwarded', 'host', 'keep-alive', 'origin', 'referer', 'te',
    'trailer', 'transfer-encoding', 'true-client-ip', 'upgrade', 'via', 'x-client-ip', 'x-cluster-client-ip',
    'x-original-forwarded-for', 'x-real-ip'
].join('|')})$`);
const RETURNED = ['accept-ranges', 'age', 'cache-control', 'content-disposition', 'content-encoding',
    'content-language', 'content-length', 'content-range', 'content-type', 'cross-origin-resource-policy', 'etag',
    'expires', 'last-modified', 'retry-after', 'vary', 'x-content-type-options'];
const NEVER_RETURNED = new RegExp(`^(?:access-control-|content-security-policy|cross-origin-(?:embedder|opener))|^(?:${[
    'accept-ch', 'alt-svc', 'clear-site-data', 'connection', 'critical-ch', 'keep-alive', 'link', 'location',
    'nel', 'refresh', 'report-to', 'reporting-endpoints', 'service-worker-allowed',
    'sourcemap', 'speculation-rules', 'strict-transport-security', 'www-authenticate', 'x-sourcemap'
].join('|')})$`);
const ALWAYS_PERMITTED = ['accept', 'accept-language', 'content-language'];

export class Refused extends Error {
    constructor (reason) {
        super(reason);
        this.reason = reason;
    }
}

export const outgoingHeaders = incoming => {
    const headers = new Headers();
    for (const [name, value] of incoming) {
        if (PLAIN_HEADERS.includes(name)) headers.set(name, value);
        if (!name.startsWith(HEADER_PREFIX)) continue;
        const original = name.slice(HEADER_PREFIX.length);
        if (original && !NEVER_SENT.test(original)) headers.set(original, value);
    }
    if (!headers.has('user-agent')) headers.set('user-agent', USER_AGENT);
    headers.set('accept-encoding', 'identity');
    return headers;
};

const allowsPlayer = headers => ['*', 'null'].includes((headers.get('access-control-allow-origin') || '').trim());

const splitList = value => (value || '').split(',').map(item => item.trim())
    .filter(Boolean);

const nextRequest = (response, current) => {
    const {method, body, headers, url} = current;
    const location = response.headers.get('location');
    let next;
    try {
        next = new URL(location, url).href;
    } catch (e) {
        throw new Refused('unreachable');
    }
    const kept = new Headers(headers);
    if (new URL(next).origin !== url.origin) kept.delete('authorization');
    const becomesGet = (response.status === 303 && method !== 'HEAD') ||
        ([301, 302].includes(response.status) && method === 'POST');
    if (becomesGet) kept.delete('content-type');
    return {next, method: becomesGet ? 'GET' : method, body: becomesGet ? null : body, headers: kept};
};

export const checkedTarget = async (text, ownHost, now) => {
    const url = parseTarget(text, ownHost);
    if (!url) throw new Refused('target');
    let allowed;
    try {
        allowed = await resolvesPublicly(url.hostname, now);
    } catch (e) {
        throw new Refused('unreachable');
    }
    if (!allowed) throw new Refused('target');
    return url;
};

export const send = async (url, init) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HEADER_TIMEOUT_MS);
    try {
        return await fetch(url.href, {
            ...init, cache: 'no-store', redirect: 'manual', signal: controller.signal
        });
    } catch (e) {
        throw new Refused('unreachable');
    } finally {
        clearTimeout(timer);
    }
};

const capped = (body, limit) => {
    let size = 0;
    return body.pipeThrough(new TransformStream({
        transform (chunk, controller) {
            size += chunk.byteLength;
            if (size > limit) controller.error(new Error('Too large'));
            else controller.enqueue(chunk);
        }
    }));
};

const returnedResponse = (response, {url, readable, maxDownload}) => {
    const headers = new Headers();
    const exposed = splitList(response.headers.get('access-control-expose-headers')).map(name => name.toLowerCase());
    const exposesAll = exposed.includes('*');
    const visible = [];
    for (const [name, value] of response.headers) {
        const isExposed = readable && (exposesAll || exposed.includes(name));
        if (name === 'set-cookie' || name.startsWith('mw-')) continue;
        if (isExposed && !NEVER_RETURNED.test(name)) {
            headers.set(name, value);
            visible.push(name);
        } else if (RETURNED.includes(name)) headers.set(name, value);
    }
    if (readable) {
        headers.set('access-control-allow-origin', '*');
        headers.set(FINAL_URL_HEADER, url.href);
        headers.set('access-control-expose-headers', [...visible, FINAL_URL_HEADER].join(', '));
    }
    headers.set('content-security-policy', "default-src 'none'; sandbox");
    headers.set('referrer-policy', 'no-referrer');
    headers.append('vary', 'Origin, Sec-Fetch-Dest, Sec-Fetch-Mode');
    const length = Number(response.headers.get('content-length'));
    if (length > maxDownload) throw new Refused('size');
    const uncounted = !response.body || length > 0;
    if (!uncounted) {
        if (DECODED_BY_FETCH.includes(headers.get('content-encoding'))) headers.delete('content-encoding');
        headers.delete('content-length');
    }
    return new Response(uncounted ? response.body : capped(response.body, maxDownload), {
        status: response.status,
        statusText: response.statusText,
        headers
    });
};

const readUpTo = async (stream, limit) => {
    const chunks = [];
    let size = 0;
    for await (const chunk of stream) {
        size += chunk.byteLength;
        if (size > limit) throw new Refused('size');
        chunks.push(chunk);
    }
    const body = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        body.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return body;
};

const askSite = async (url, method, names) => {
    const headers = new Headers({
        'access-control-request-method': method,
        'origin': 'null',
        'user-agent': USER_AGENT
    });
    if (names.length) headers.set('access-control-request-headers', [...names].sort().join(','));
    const response = await send(url, {method: 'OPTIONS', headers});
    if (response.body) await response.body.cancel();
    if (!response.ok || !allowsPlayer(response.headers)) return null;
    const methods = splitList(response.headers.get('access-control-allow-methods'));
    const allowed = splitList(response.headers.get('access-control-allow-headers')).map(name => name.toLowerCase());
    return {
        methods: methods.includes('*') ? [method] : methods,
        permits: name => ALWAYS_PERMITTED.includes(name) || allowed.includes(name) ||
            (allowed.includes('*') && name !== 'authorization'),
        maxAge: Math.min(Number(response.headers.get('access-control-max-age')) || 5, 86400)
    };
};

const SIMPLE_METHODS = ['GET', 'HEAD', 'POST'];
const SIMPLE_CONTENT = /^(?:application\/x-www-form-urlencoded|multipart\/form-data|text\/plain)\s*(?:;|$)/i;
const ADDED_BY_RELAY = ['accept-encoding', 'origin', 'range', 'user-agent'];

const siteAgrees = async (url, method, headers) => {
    const names = [...headers.keys()].filter(name => !ALWAYS_PERMITTED.includes(name) &&
        !ADDED_BY_RELAY.includes(name) &&
        !(name === 'content-type' && SIMPLE_CONTENT.test(headers.get(name))));
    if (!names.length && SIMPLE_METHODS.includes(method)) return true;
    const answer = await askSite(url, method, names);
    return Boolean(answer) && names.every(answer.permits) &&
        (SIMPLE_METHODS.includes(method) || answer.methods.includes(method));
};

export const forward = async (request, target, {ownHost, relayed, maxDownload, maxUpload, now}) => {
    if (!METHODS.has(request.method)) throw new Refused('method');
    if (Number(request.headers.get('content-length')) > maxUpload) throw new Refused('size');
    const hasBody = !['GET', 'HEAD'].includes(request.method) && request.body;
    const body = hasBody ? await readUpTo(request.body, maxUpload) : null;
    const readable = request.headers.has('origin') && request.headers.get('sec-fetch-mode') !== 'no-cors';
    const headers = outgoingHeaders(request.headers);
    if (request.headers.has('origin')) headers.set('origin', 'null');

    let current = {next: target, method: request.method, body, headers};
    for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
        const url = await checkedTarget(current.next, ownHost, now);
        const {method, headers: sent, body: payload} = current;
        if (hops > 0 && readable && !await siteAgrees(url, method, sent)) return new Response(null, {status: 403});
        const response = await send(url, {method, headers: sent, body: payload});
        const permitted = readable && allowsPlayer(response.headers);
        if (![301, 302, 303, 307, 308].includes(response.status) || !response.headers.has('location')) {
            const returned = returnedResponse(response, {url, readable: permitted, maxDownload});
            return isStylesheet(request, returned) ?
                relayedStylesheet(returned, url, {ownHost, relayed, maxDownload}) : returned;
        }
        if (response.body) await response.body.cancel();
        if (readable && !permitted) return new Response(null, {status: 403});
        current = nextRequest(response, {...current, url});
    }
    throw new Refused('unreachable');
};

export const forwardPreflight = async (request, target, {ownHost, now}) => {
    const url = await checkedTarget(target, ownHost, now);
    const method = request.headers.get('access-control-request-method') || 'GET';
    const wanted = splitList(request.headers.get('access-control-request-headers')).map(name => name.toLowerCase());
    const originalName = name => (name.startsWith(HEADER_PREFIX) ? name.slice(HEADER_PREFIX.length) : name);
    const answer = await askSite(url, method, wanted.map(originalName));
    if (!answer) return new Response(null, {status: 403});
    return new Response(null, {
        status: 204,
        headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': answer.methods.join(', '),
            'access-control-allow-headers': wanted.filter(name => answer.permits(originalName(name))).join(', '),
            'access-control-max-age': String(answer.maxAge)
        }
    });
};
