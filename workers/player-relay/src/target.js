const PORTS = new Set(['', '443', '2053', '2083', '2087', '2096', '8443']);
const LOCAL_SUFFIXES = ['.localhost', '.local', '.internal', '.intranet', '.lan', '.home', '.corp', '.private',
    '.home.arpa', '.arpa', '.onion', '.test', '.invalid'];
const RESOLVER = 'https://cloudflare-dns.com/dns-query';
const RESOLVE_TIMEOUT_MS = 5000;
const REMEMBER_MS = 60 * 1000;
const REMEMBER_LIMIT = 500;
const NO_ERROR = 0;
const NO_SUCH_NAME = 3;
const RECORD_TYPES = {A: 1, AAAA: 28};

const PRIVATE_V4 = [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
    ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
    ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]
];

const v4Number = address => address.split('.').reduce((total, part) => (total * 256) + Number(part), 0);

const isPublicV4 = address => {
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) return false;
    const value = v4Number(address);
    return !PRIVATE_V4.some(([network, bits]) => {
        const size = 2 ** (32 - bits);
        return Math.floor(value / size) === Math.floor(v4Number(network) / size);
    });
};

const isPublicV6 = address => {
    const first = parseInt(address.split(':')[0], 16);
    if (!(first >= 0x2000 && first <= 0x3fff)) return false;
    const second = parseInt(address.split(':')[1] || '0', 16);
    if (first === 0x2001 && (second < 0x200 || second === 0xdb8)) return false;
    return first !== 0x2002 && first !== 0x3fff;
};

export const isPublicAddress = address => (address.includes(':') ? isPublicV6(address) : isPublicV4(address));

const withoutTrailingDots = host => host.replace(/\.+$/, '');

export const parseTarget = (text, ownHost) => {
    let url;
    try {
        url = new URL(text);
    } catch (e) {
        return null;
    }
    const host = withoutTrailingDots(url.hostname);
    if (url.protocol !== 'https:' || url.username || url.password || !PORTS.has(url.port)) return null;
    if (!host.includes('.') || host.startsWith('[') || /(?:^|\.)\d+$/.test(host)) return null;
    if (host === withoutTrailingDots(ownHost) || LOCAL_SUFFIXES.some(suffix => host.endsWith(suffix))) return null;
    if (/^\/+cdn-cgi(?:\/|$)/i.test(url.pathname.replace(/%([0-7][0-9a-f])/gi,
        (match, hex) => String.fromCharCode(parseInt(hex, 16))).replace(/\\/g, '/'))) return null;
    url.hostname = host;
    url.hash = '';
    return url;
};

const lookUp = async (host, type) => {
    const response = await fetch(`${RESOLVER}?name=${encodeURIComponent(host)}&type=${type}`, {
        headers: {accept: 'application/dns-json'},
        signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS)
    });
    if (!response.ok) throw new Error('resolver');
    const {Answer: answers, Status: status} = await response.json();
    if (![NO_ERROR, NO_SUCH_NAME].includes(status)) throw new Error('resolver');
    return (answers || []).filter(answer => answer.type === RECORD_TYPES[type]).map(answer => String(answer.data));
};

const remembered = new Map();

export const resolvesPublicly = async (host, now) => {
    const known = remembered.get(host);
    if (known && known.until > now) return known.allowed;
    const addresses = (await Promise.all([lookUp(host, 'A'), lookUp(host, 'AAAA')])).flat();
    const allowed = addresses.length > 0 && addresses.every(isPublicAddress);
    if (remembered.size >= REMEMBER_LIMIT) remembered.clear();
    remembered.set(host, {allowed, until: now + REMEMBER_MS});
    return allowed;
};
