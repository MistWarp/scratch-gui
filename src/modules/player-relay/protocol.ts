const HEADER_PREFIX = 'mw-h-';
const REFUSAL_HEADER = 'mw-relay-refusal';
const FINAL_URL_HEADER = 'mw-relay-url';
const PASS_PATH = '/v1/pass';
const RELAY_PATH = '/v1/r/';

const REFUSALS = {
    pass: 403,
    target: 403,
    method: 405,
    size: 413,
    busy: 429,
    spent: 503,
    off: 503,
    unreachable: 502
} as const;

type Refusal = keyof typeof REFUSALS;

const PLAIN_HEADERS = ['accept', 'content-type', 'range'];

const relayUrl = (relay: string, pass: string, target: URL): string => {
    const scheme = target.protocol === 'wss:' ? 'wss' : 'https';
    const base = scheme === 'wss' ? relay.replace(/^http/, 'ws') : relay;
    return `${base}${RELAY_PATH}${pass}/${scheme}/${target.host}${target.pathname}${target.search}`;
};

export {
    FINAL_URL_HEADER, HEADER_PREFIX, PASS_PATH, PLAIN_HEADERS, REFUSALS, REFUSAL_HEADER, RELAY_PATH, relayUrl
};
export type {Refusal};
