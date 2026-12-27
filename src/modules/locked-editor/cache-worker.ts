import type {EditorFiles} from './protocol';

interface ModuleSource {
    integrity: string;
    locale?: string;
    changes: [number, number, string | null, boolean?][];
}

declare const publicEditor: {
    file: string;
    modules: Record<string, ModuleSource>;
    entry: string[];
    css: [string, string][];
};

const base = new URL('../', self.location.href).href;
const address = (file: string) => new URL(file, base).href;
const download = async (name: string, integrity: string, cache: RequestCache) => {
    const response = await fetch(address(name), {
        mode: 'same-origin', redirect: 'error', cache, integrity
    });
    if (!response.ok) throw new Error('The editor asset is unavailable.');
    return response.text();
};

const read = (name: string, integrity: string) => (
    download(name, integrity, 'force-cache').catch(() => download(name, integrity, 'reload'))
);

const script = async ([name, {integrity, changes}]: [string, ModuleSource]): Promise<[string, Blob]> => {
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
    return [address(name), new Blob([parts.join('')], {type: 'text/javascript'})];
};

const assemble = async (language: string): Promise<EditorFiles> => {
    if (address(publicEditor.file) !== self.location.href) throw new Error('The editor build changed.');
    const files = Object.entries(publicEditor.modules).filter(([, {locale}]) => (
        !locale || language === locale || language.startsWith(`${locale}-`)
    ));
    const [scripts, styles] = await Promise.all([
        Promise.all(files.map(script)),
        Promise.all(publicEditor.css.map(async ([name, integrity]): Promise<[string, string]> => (
            [address(name), await read(name, integrity)]
        )))
    ]);
    return {base, scripts, styles, entry: publicEditor.entry.map(address)};
};

self.onmessage = ({data, ports}: MessageEvent<string>) => {
    void assemble(data).then(files => {
        ports[0]?.postMessage(files);
        ports[0]?.close();
        self.postMessage(files);
    }, () => {
        self.postMessage(null);
    });
};
