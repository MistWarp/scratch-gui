const WEB = ['http:', 'https:'];

export type LinkAction = 'allow' | 'new-tab' | 'deny';

const parse = (url: string): URL | null => {
    try {
        return new URL(url);
    } catch {
        return null;
    }
};

const PLAYER_PAGE = /^\/(?:(?:\d+|p[A-Za-z0-9]+)\/)?embed\/?$/;

export const canEmbedPage = (url: string, ownOrigin: string, siteOrigins: string[] = []): boolean => {
    const parsed = parse(url);
    if (parsed === null || ![...WEB, 'data:'].includes(parsed.protocol) || parsed.origin === ownOrigin) return false;
    return !siteOrigins.includes(parsed.origin) || PLAYER_PAGE.test(parsed.pathname);
};

export const canOpenPage = (url: string): boolean => {
    const parsed = parse(url);
    return parsed !== null && [...WEB, 'mailto:', 'steam:', 'calculator:'].includes(parsed.protocol);
};

export const downloadAction = (url: string): LinkAction => {
    const parsed = parse(url);
    if (parsed === null) return 'deny';
    if (parsed.protocol === 'data:' || parsed.protocol === 'blob:') return 'allow';
    return WEB.includes(parsed.protocol) ? 'new-tab' : 'deny';
};
