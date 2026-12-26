const RELAY_URL = /^https:\/\/[a-z0-9.-]+$/;
const LOCAL_RELAY_URL = /^http:\/\/localhost:\d+$/;
const SITE_PATHS = ['/assets/', '/static/', '/js/', '/images/'];
const EMBED_PAGE = '/embed-site';

const PROJECT_FILES = [
    'https://api.mistwarp.org/v1/',
    'https://api.mistwarp.org/blobs/',
    'https://mwapi.mistium.com/v1/',
    'https://mwapi.mistium.com/blobs/',
    'https://mwapi.mistium.com/thumbnails/',
    'https://mwassets.mistium.com/assets/',
    'https://assets.mistwarp.org/assets/'
];
const SCRATCH_FILES = [
    'https://projects.scratch.mit.edu/',
    'https://assets.scratch.mit.edu/internalapi/asset/',
    'https://synthesis-service.scratch.mit.edu/synth',
    'https://trampoline.turbowarp.org/api/',
    'https://trampoline.turbowarp.org/proxy/',
    'https://trampoline.turbowarp.org/translate/',
    'https://trampoline.turbowarp.org/avatars/'
];
const CLOUD_VARIABLES = ['wss://clouddata.turbowarp.org/', 'wss://cloud.mistwarp.org/'];
const AVATARS = 'https://avatars.rotur.dev/';
const SCRATCH_LINK = ['wss://device-manager.scratch.mit.edu:20110/', 'ws://127.0.0.1:20111/'];

export const relayUrl = env => {
    const value = env && env.PLAYER_RELAY_URL;
    return value && (RELAY_URL.test(value) || LOCAL_RELAY_URL.test(value)) ? value : null;
};

const sitePaths = origin => SITE_PATHS.map(path => `${origin}${path}`);

const directAddresses = origin => [
    ...sitePaths(origin),
    ...PROJECT_FILES,
    ...SCRATCH_FILES,
    ...CLOUD_VARIABLES,
    ...SCRATCH_LINK
];

const policyText = sources => Object.entries(sources).map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');

export const relayConfig = (relay, origin) => ({
    url: relay,
    embedPage: `${origin}${EMBED_PAGE}`,
    direct: directAddresses(origin)
});

export const playerPolicy = (relay, origin) => {
    const {embedPage, direct} = relayConfig(relay, origin);
    const relayed = `${relay}/v1/`;
    const files = direct.filter(url => url.startsWith('http'));
    return policyText({
        'default-src': ["'none'"],
        'script-src': ["'unsafe-inline'", "'unsafe-eval'", 'blob:', 'data:', relayed, ...files],
        'worker-src': ['blob:', 'data:', ...sitePaths(origin)],
        'style-src': ["'unsafe-inline'", 'blob:', 'data:', relayed, ...files],
        'font-src': ['blob:', 'data:', relayed, ...files],
        'img-src': ['blob:', 'data:', relayed, ...files, AVATARS],
        'media-src': ['blob:', 'data:', relayed, ...files],
        'connect-src': ['blob:', 'data:', relayed, relayed.replace(/^http/, 'ws'), ...direct],
        'frame-src': ['blob:', 'data:', embedPage],
        'form-action': ["'none'"],
        'base-uri': ["'none'"],
        'object-src': ["'none'"]
    });
};

export const extensionFreePlayerPolicy = (origin, framedBy) => {
    const site = sitePaths(origin);
    const direct = directAddresses(origin);
    const files = direct.filter(url => url.startsWith('http'));
    return policyText({
        'default-src': ["'none'"],
        'script-src': ["'unsafe-inline'", "'unsafe-eval'", 'blob:', 'data:', ...site],
        'worker-src': ['blob:', 'data:', ...site],
        'style-src': ["'unsafe-inline'", 'blob:', 'data:', ...site],
        'font-src': ['blob:', 'data:', ...files],
        'img-src': ['blob:', 'data:', ...files, AVATARS],
        'media-src': ['blob:', 'data:', ...files],
        'connect-src': ['blob:', 'data:', ...direct, AVATARS],
        'frame-src': ["'none'"],
        'form-action': ["'none'"],
        'base-uri': ["'none'"],
        'object-src': ["'none'"],
        'frame-ancestors': [framedBy]
    });
};

export const framingPolicy = playerOrigin => (
    `frame-src 'self' ${playerOrigin} https://rotur.dev https://*.rotur.dev`
);
