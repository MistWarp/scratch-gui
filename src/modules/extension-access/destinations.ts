const WEB = ['http:', 'https:'];

export type LinkAction = 'allow' | 'new-tab' | 'deny';

const parse = (url: string): URL | null => {
    try {
        return new URL(url);
    } catch {
        return null;
    }
};

const usesOwnOrigin = (parsed: URL, ownOrigin: string): boolean => (
    parsed.protocol === 'blob:' || parsed.origin === ownOrigin
);

export const canEmbedPage = (url: string, ownOrigin: string): boolean => {
    const parsed = parse(url);
    return parsed !== null && [...WEB, 'data:'].includes(parsed.protocol) && !usesOwnOrigin(parsed, ownOrigin);
};

export const canOpenPage = (url: string): boolean => {
    const parsed = parse(url);
    return parsed !== null && [...WEB, 'mailto:', 'steam:', 'calculator:'].includes(parsed.protocol);
};

export const downloadAction = (url: string, ownOrigin: string): LinkAction => {
    const parsed = parse(url);
    if (parsed === null) return 'deny';
    if (parsed.protocol === 'data:' || parsed.protocol === 'blob:') return 'allow';
    if (!WEB.includes(parsed.protocol)) return 'deny';
    return parsed.origin === ownOrigin ? 'allow' : 'new-tab';
};
