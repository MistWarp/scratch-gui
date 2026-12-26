import {RELAY_PATH, relayUrl} from './protocol';

const MODULE_HOSTS = [
    'cdn.jsdelivr.net', 'cdn.skypack.dev', 'cdnjs.cloudflare.com', 'esm.run', 'esm.sh', 'esm.unpkg.com', 'ga.jspm.io',
    'raw.githubusercontent.com', 'unpkg.com'
];

const moduleImports = (relay: string, pass: string): {
    imports: Record<string, string>;
    scopes: Record<string, Record<string, string>>;
} => {
    const hosts = MODULE_HOSTS.map(host => `https://${host}/`);
    const relayed = (host: string) => relayUrl(relay, pass, new URL(host));
    const imports = Object.fromEntries(hosts.map(host => [host, relayed(host)]));
    const scopes = Object.fromEntries(hosts.map(host => [relayed(host), {
        ...imports,
        [`${relay}/`]: relayed(host),
        [`${relay}${RELAY_PATH}`]: `${relay}${RELAY_PATH}`
    }]));
    return {imports, scopes};
};

const installImports = (document: Document, relay: string, pass: string): void => {
    const script = document.createElement('script');
    script.type = 'importmap';
    script.textContent = JSON.stringify(moduleImports(relay, pass));
    document.head.append(script);
    script.remove();
};

export {installImports, moduleImports};
