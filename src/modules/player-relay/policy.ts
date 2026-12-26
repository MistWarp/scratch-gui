interface RelayConfig {
    url: string;
    embedPage: string;
    direct: string[];
}

const isStringList = (value: unknown): value is string[] => Array.isArray(value) &&
    value.every(item => typeof item === 'string');

const readConfig = (raw: string | null): RelayConfig | null => {
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Record<keyof RelayConfig, unknown>>;
    if (typeof value.url !== 'string' || typeof value.embedPage !== 'string' || !isStringList(value.direct)) {
        throw new Error('The player relay is not set up correctly.');
    }
    return {url: value.url, embedPage: value.embedPage, direct: value.direct};
};

const SECURE: Record<string, string> = {'http:': 'https:', 'ws:': 'wss:'};

type Route =
    {kind: 'direct'; url: string} |
    {kind: 'relay'; target: URL};

const isDirect = (config: RelayConfig, url: URL): boolean => [config.embedPage, `${config.url}/`, ...config.direct]
    .some(prefix => url.href.startsWith(prefix));

const routeFor = (config: RelayConfig, text: string, base: string, upgrade = false): Route => {
    let url;
    try {
        url = new URL(text, base);
    } catch {
        return {kind: 'direct', url: text};
    }
    if (isDirect(config, url)) return {kind: 'direct', url: text};
    if (upgrade) url.protocol = SECURE[url.protocol] ?? url.protocol;
    if (!['https:', 'wss:'].includes(url.protocol)) return {kind: 'direct', url: text};
    return {kind: 'relay', target: url};
};

export {readConfig, routeFor};
export type {RelayConfig, Route};
