const LIFETIME_MS = 24 * 60 * 60 * 1000;
const PROJECT = /^[A-Za-z0-9]{1,64}$/;
const ENCODER = new TextEncoder();

const toBase64Url = bytes => btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/[=]+$/, '');

const fromBase64Url = text => Uint8Array.from(
    atob(text.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0)
);

export const importKey = secret => crypto.subtle.importKey(
    'raw', fromBase64Url(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign', 'verify']
);

export const newSecret = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

const sign = async (key, text) => new Uint8Array(await crypto.subtle.sign('HMAC', key, ENCODER.encode(text)));

export const issuePass = async (key, project, now, play = null) => {
    if (!PROJECT.test(project)) return null;
    const expires = now + LIFETIME_MS;
    const nonce = play || toBase64Url(crypto.getRandomValues(new Uint8Array(9)));
    const body = `${expires.toString(36)}.${project}.${nonce}`;
    return {pass: `${body}.${toBase64Url(await sign(key, `pass:${body}`))}`, expires};
};

export const readPass = async (key, pass, now) => {
    const parts = pass.split('.');
    if (parts.length !== 4) return null;
    const [expires, project, nonce, signature] = parts;
    if (!/^[0-9a-z]{1,12}$/.test(expires) || !PROJECT.test(project) || !/^[\w-]{43}$/.test(signature)) return null;
    const valid = await crypto.subtle.verify(
        'HMAC', key, fromBase64Url(signature), ENCODER.encode(`pass:${expires}.${project}.${nonce}`)
    );
    return valid && parseInt(expires, 36) > now ? {project, id: nonce} : null;
};

const firstFourGroups = address => {
    const [head, tail] = address.split('::');
    const start = head ? head.split(':') : [];
    const end = tail ? tail.split(':') : [];
    const zeros = typeof tail === 'string' ? 8 - start.length - end.length : 0;
    return [...start, ...Array(Math.max(0, zeros)).fill('0'), ...end].slice(0, 4).join(':');
};

export const addressTag = async (key, address, day) => {
    const network = address.includes(':') ? firstFourGroups(address.toLowerCase()) : address;
    return toBase64Url((await sign(key, `address:${day}:${network}`)).slice(0, 12));
};
