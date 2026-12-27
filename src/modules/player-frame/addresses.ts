const VIEW_KEY = 'k';
const SOURCE_FILE = /^[a-f0-9]{64}\/source$/;

interface PlayedProject {
    projectJsonUrl: string;
    extensionSources?: string | null;
}

const parse = (address: string): URL | null => {
    try {
        return new URL(address);
    } catch {
        return null;
    }
};

const withoutViewKey = (address: string): string => {
    const url = parse(address);
    if (!url?.searchParams.has(VIEW_KEY)) return address;
    url.searchParams.delete(VIEW_KEY);
    return url.href;
};

const withKeyOf = (address: string, keyed: string): string => {
    const key = parse(keyed)?.searchParams.get(VIEW_KEY);
    const url = parse(address);
    if (!key || !url) return address;
    url.searchParams.set(VIEW_KEY, key);
    return url.href;
};

const privateFileAddress = (requested: unknown, {projectJsonUrl, extensionSources}: PlayedProject): string | null => {
    if (typeof requested !== 'string') return null;
    if (requested === withoutViewKey(projectJsonUrl)) return projectJsonUrl;
    if (!extensionSources || !requested.startsWith(extensionSources)) return null;
    return SOURCE_FILE.test(requested.slice(extensionSources.length)) ? withKeyOf(requested, projectJsonUrl) : null;
};

export {privateFileAddress, withoutViewKey};
export type {PlayedProject};
