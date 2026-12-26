const GALLERY_ORIGINS = new Set(['https://extensions.turbowarp.org', 'https://extensions.mistium.com']);

const CODE_RUNNING_EXTENSIONS = new Map([
    ['evalplus.js', 'EvalPlus'],
    ['python.js', 'Python'],
    ['htmlinputs.js', 'HTMLInputs']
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

const isGalleryUrl = (url: unknown): boolean => {
    const parsed = parse(url);
    return parsed !== null && GALLERY_ORIGINS.has(parsed.origin) && !parsed.username && !parsed.password;
};

const isReviewedUrl = (url: unknown): boolean => {
    if (!isGalleryUrl(url)) return false;
    const {origin, pathname} = new URL(url as string);
    return origin !== 'https://extensions.mistium.com' ||
        (/^\/featured\/[^/\\]+\.js$/.test(pathname) && !/[/\\]/.test(decodePath(pathname).slice('/featured/'.length)));
};

const codeRunningExtension = (url: unknown): string | null => {
    if (!isGalleryUrl(url)) return null;
    const file = decodePath(new URL(url as string).pathname).split(/[\\/]/)
        .filter(Boolean)
        .pop();
    return (file && CODE_RUNNING_EXTENSIONS.get(file.toLowerCase())) || null;
};

interface PageOrigin {
    origin: string;
    protocol: string;
}

const isLockedPage = (
    {origin, protocol}: PageOrigin = {origin: globalThis.origin, protocol: globalThis.location.protocol}
): boolean => origin === 'null' && (protocol === 'https:' || protocol === 'http:');

type PlayerEntry = 'run' | 'move' | 'stop';

const playerEntry = (
    page: {origin: string; pathname: string; locked: boolean}, accountOrigins: string[]
): PlayerEntry => {
    if (page.locked || !accountOrigins.includes(page.origin)) return 'run';
    return page.pathname === '/embed' ? 'stop' : 'move';
};

export {codeRunningExtension, isGalleryUrl, isLockedPage, isReviewedUrl, playerEntry};
export type {PageOrigin, PlayerEntry};
