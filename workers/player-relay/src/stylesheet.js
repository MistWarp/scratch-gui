import {rewriteStyleUrls} from '../../../src/modules/player-relay/styles';

const LARGEST = 2 * 1024 * 1024;
const MOST_ADDED = 4 * 1024 * 1024;
const MOST_LINKS = 20000;
const DECODED_BY_FETCH = [null, 'identity', 'gzip', 'br'];
const STYLESHEET = /^\s*text\/css\s*(?:;|$)/i;
const HEADER_CHARSET = /;\s*charset\s*=\s*"?([^\s;"]+)/i;
const OWN_CHARSET = /^@charset "([^"]{1,40})";/;
const BYTE_ORDER_MARKS = [['utf-8', [0xef, 0xbb, 0xbf]], ['utf-16be', [0xfe, 0xff]], ['utf-16le', [0xff, 0xfe]]];
const DESCRIBES_ORIGINAL = ['accept-ranges', 'content-encoding', 'content-length', 'etag'];

const isPlainLink = headers => (headers.has('sec-fetch-mode') ?
    headers.get('sec-fetch-mode') === 'no-cors' && headers.get('sec-fetch-dest') === 'style' :
    !headers.has('origin'));

export const isStylesheet = (request, response) => request.method === 'GET' && response.status === 200 &&
    Boolean(response.body) && isPlainLink(request.headers) &&
    DECODED_BY_FETCH.includes(response.headers.get('content-encoding')) &&
    STYLESHEET.test(response.headers.get('content-type') || '') &&
    !(Number(response.headers.get('content-length')) > LARGEST);

const decoderFor = label => {
    try {
        return new TextDecoder(label);
    } catch (e) {
        return new TextDecoder();
    }
};

const decode = (bytes, contentType) => {
    const [marked] = BYTE_ORDER_MARKS.find(([, mark]) => mark.every((byte, index) => bytes[index] === byte)) || [];
    if (marked) return decoderFor(marked).decode(bytes);
    const [, named] = HEADER_CHARSET.exec(contentType) || [];
    const [, declared = 'utf-8'] = OWN_CHARSET.exec(String.fromCharCode(...bytes.subarray(0, 64))) || [];
    return decoderFor(named || (/^utf-16/i.test(declared) ? 'utf-8' : declared)).decode(bytes);
};

const relayedLink = (link, base, {ownHost, relayed}) => {
    if (link.startsWith('#')) return null;
    let url;
    try {
        url = new URL(link, base);
    } catch (e) {
        return null;
    }
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.protocol !== 'https:') return null;
    return url.hostname === ownHost ? url.href : `${relayed(url)}${url.hash}`;
};

const readStart = async reader => {
    const chunks = [];
    let size = 0;
    while (size <= LARGEST) {
        const {done, value} = await reader.read();
        if (done) return {chunks, size, isWhole: true};
        chunks.push(value);
        size += value.byteLength;
    }
    return {chunks, size, isWhole: false};
};

const join = (chunks, size) => {
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return bytes;
};

const continued = ({chunks, size}, reader, maxDownload) => new ReadableStream({
    start: controller => chunks.forEach(chunk => controller.enqueue(chunk)),
    pull: async controller => {
        const {done, value} = await reader.read();
        size += done ? 0 : value.byteLength;
        if (done) controller.close();
        else if (size > maxDownload) {
            controller.error(new Error('Too large'));
            await reader.cancel();
        } else controller.enqueue(value);
    },
    cancel: reason => reader.cancel(reason)
});

const rewritten = (text, base, options) => {
    let added = 0;
    let links = 0;
    const isOver = () => added > MOST_ADDED || links > MOST_LINKS;
    const styles = rewriteStyleUrls(text, link => {
        links++;
        if (isOver()) return null;
        const next = relayedLink(link, base, options);
        added += next === null ? 0 : next.length;
        return next;
    });
    return isOver() ? null : styles;
};

export const relayedStylesheet = async (response, base, options) => {
    const headers = new Headers(response.headers);
    DESCRIBES_ORIGINAL.forEach(name => headers.delete(name));
    const reader = response.body.getReader();
    const start = await readStart(reader);
    if (start.size > options.maxDownload) {
        await reader.cancel();
        throw new Error('Too large');
    }
    if (!start.isWhole) return new Response(continued(start, reader, options.maxDownload), {headers});
    const bytes = join(start.chunks, start.size);
    const styles = rewritten(decode(bytes, headers.get('content-type')), base, options);
    if (styles === null) return new Response(bytes, {headers});
    headers.set('content-type', 'text/css; charset=utf-8');
    return new Response(styles, {headers});
};
