import {rewriteStyleUrls} from '../../../src/modules/player-relay/styles';

const LARGEST = 8 * 1024 * 1024;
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

export const relayedStylesheet = async (response, base, {readUpTo, ...options}) => {
    const bytes = await readUpTo(response.body, LARGEST);
    const text = decode(bytes, response.headers.get('content-type'));
    const headers = new Headers(response.headers);
    DESCRIBES_ORIGINAL.forEach(name => headers.delete(name));
    headers.set('content-type', 'text/css; charset=utf-8');
    return new Response(rewriteStyleUrls(text, link => relayedLink(link, base, options)), {headers});
};
