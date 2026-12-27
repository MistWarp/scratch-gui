const GALLERY_ORIGINS = new Set(['https://extensions.turbowarp.org', 'https://extensions.mistium.com']);

const STORE_URL = /^https:\/\/api\.mistwarp\.org\/v1\/extensions\/([a-z0-9-]{1,80})\/(\d+(?:\.\d+){0,2})\/\1\.js$/;

const CODE_RUNNING_EXTENSIONS = new Map([
    ['evalplus.js', 'EvalPlus'],
    ['python.js', 'Python'],
    ['htmlinputs.js', 'HTMLInputs'],
    ['javascript.js', 'JavaScript'],
    ['lambda.js', 'Lambda'],
    ['prism.js', 'Prism']
]);

const parse = (url: unknown): URL | null => {
    if (typeof url !== 'string') return null;
    try {
        return new URL(url);
    } catch {
        return null;
    }
};

const decodePath = (pathname: string): string => {
    try {
        return decodeURIComponent(pathname);
    } catch {
        return pathname;
    }
};

const storeExtensionId = (url: unknown): string | null => (
    (typeof url === 'string' && STORE_URL.exec(url)?.[1]) || null
);

const storeExtensionVersion = (url: unknown): string | null => (
    (typeof url === 'string' && STORE_URL.exec(url)?.[2]) || null
);

const isGalleryUrl = (url: unknown): boolean => {
    if (storeExtensionId(url)) return true;
    const parsed = parse(url);
    return parsed !== null && GALLERY_ORIGINS.has(parsed.origin) && !parsed.username && !parsed.password;
};

const isReviewedUrl = (url: unknown): boolean => {
    if (!isGalleryUrl(url)) return false;
    const {origin, pathname} = new URL(url as string);
    return origin !== 'https://extensions.mistium.com' ||
        (/^\/featured\/[^/\\]+\.js$/.test(pathname) && !/%(?:2f|5c)/i.test(pathname));
};

const storeCodeRunners = new Map<string, string | null>();

const codeRunningExtension = (url: unknown): string | null => {
    const id = storeExtensionId(url);
    if (id) {
        const known = storeCodeRunners.get(url as string);
        return typeof known === 'undefined' ? id : known;
    }
    if (!isGalleryUrl(url)) return null;
    const file = decodePath(new URL(url as string).pathname).split(/[\\/]/)
        .filter(Boolean)
        .pop();
    return (file && CODE_RUNNING_EXTENSIONS.get(file.toLowerCase())) || null;
};

interface StoreAnswer {
    extension: {name: string};
    versions: {version: string; permissions?: string[]}[];
}

const checkStoreExtension = async (
    url: unknown, get: (path: string) => Promise<StoreAnswer>
): Promise<void> => {
    const id = storeExtensionId(url);
    if (!id || storeCodeRunners.has(url as string)) return;
    try {
        const {extension, versions} = await get(`/extensions/${id}`);
        const loaded = versions.find(({version}) => version === storeExtensionVersion(url));
        const isSafe = loaded?.permissions && !loaded.permissions.includes('runs-code');
        if (loaded) storeCodeRunners.set(url as string, isSafe ? null : extension.name);
    } catch {
        return;
    }
};

interface PageOrigin {
    origin: string;
    protocol: string;
}

const isLockedPage = (
    {origin, protocol}: PageOrigin = {origin: globalThis.origin, protocol: globalThis.location.protocol}
): boolean => origin === 'null' && (protocol === 'https:' || protocol === 'http:' || protocol === 'blob:');

type PlayerEntry = 'run' | 'move' | 'stop';

const playerEntry = (
    page: {origin: string; pathname: string; locked: boolean}, accountOrigins: string[]
): PlayerEntry => {
    if (page.locked || !accountOrigins.includes(page.origin)) return 'run';
    return page.pathname === '/embed' ? 'stop' : 'move';
};

export {
    checkStoreExtension, codeRunningExtension, isGalleryUrl, isLockedPage, isReviewedUrl, playerEntry,
    storeExtensionId, storeExtensionVersion
};
export type {PageOrigin, PlayerEntry};
