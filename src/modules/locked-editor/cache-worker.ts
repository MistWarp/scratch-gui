export {};

interface ModuleSource {
    integrity: string;
    locale?: string;
    changes: [number, number, string | null, boolean?][];
}

declare const publicEditor: {
    boot: string;
    modules: Record<string, ModuleSource>;
    entry: string[];
    css: [string, string][];
};

const base = new URL('../', self.location.href).href;
const address = (file: string) => new URL(file, base).href;
const read = async (name: string, integrity: string) => {
    const response = await fetch(address(name), {
        mode: 'same-origin', redirect: 'error', cache: 'force-cache', integrity
    });
    if (!response.ok) throw new Error('The editor asset is unavailable.');
    return response.text();
};

const script = async ([name, {integrity, changes}]: [string, ModuleSource]) => {
    const source = await read(name, integrity);
    const parts: string[] = [];
    const original = JSON.stringify(address(name));
    const meta = `({url:${original},resolve:import.meta.resolve&&` +
        `(file=>import.meta.resolve(new URL(file,${original}).href))})`;
    let offset = 0;
    for (const [start, end, path, dynamic] of changes) {
        const url = path ? address(path) : '';
        const specifier = dynamic ? JSON.stringify(url) : url;
        parts.push(source.slice(offset, start), path ? specifier : meta);
        offset = end;
    }
    parts.push(source.slice(offset));
    return [address(name), parts.join('')];
};

const assemble = async (language: string) => {
    const files = Object.entries(publicEditor.modules).filter(([, {locale}]) => (
        !locale || language === locale || language.startsWith(`${locale}-`)
    ));
    const [scripts, styles] = await Promise.all([
        Promise.all(files.map(script)),
        Promise.all(publicEditor.css.map(async ([name, integrity]) => [address(name), await read(name, integrity)]))
    ]);
    const data = JSON.stringify({scripts, styles, entry: publicEditor.entry.map(address)}).replaceAll('<', '\\u003c');
    const html = [
        '<!DOCTYPE html><html translate="no"><head><meta charset="utf-8">',
        '<meta name="referrer" content="no-referrer">',
        '<meta name="viewport" content="width=device-width,initial-scale=1">',
        `<base href="${base}"></head><body><div id="app"></div>`,
        '<script>{const cachedEditor=', data, ';', publicEditor.boot,
        '}document.currentScript.remove()</script></body></html>'
    ];
    return new Blob(html, {type: 'text/html'});
};

self.onmessage = ({data}: MessageEvent<string>) => {
    void assemble(data).then(result => {
        self.postMessage(result);
    }, () => {
        self.postMessage(null);
    });
};
