import type {OpenMessage} from './protocol';
import {projectBytes} from './project-copy';

type Fields = Record<string, unknown>;

export interface FrameResources {
    assets?: OpenMessage['assets'];
    assetData?: Record<string, ArrayBuffer>;
    sources: Record<string, string>;
}

interface ProjectLocation {
    base?: string | null;
    mirror?: string | null;
    readFile: (address: string) => Promise<ArrayBuffer>;
    sourceAddresses?: (project: Fields) => Promise<Record<string, string>>;
}

const object = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

const readProject = (input: unknown): Fields | null => {
    const bytes = new Uint8Array(projectBytes(input));
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) return null;
    try {
        const project: unknown = JSON.parse(new TextDecoder().decode(bytes));
        return object(project) && Array.isArray(project.targets) ? project : null;
    } catch {
        return null;
    }
};

const storeAddress = (address?: string | null): URL | null => {
    if (!address) return null;
    try {
        const url = new URL(address);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
        if (url.username || url.password) return null;
        url.hash = '';
        url.pathname = url.pathname.replace(/\/+$/, '');
        return url;
    } catch {
        return null;
    }
};

const assetFiles = (project: Fields): Set<string> => {
    const names = new Set<string>();
    const add = (files: unknown) => {
        if (!Array.isArray(files)) return;
        for (const file of files) {
            if (!object(file)) continue;
            const name = typeof file.md5ext === 'string' ? file.md5ext :
                typeof file.assetId === 'string' && typeof file.dataFormat === 'string' ?
                    `${file.assetId}.${file.dataFormat}` : '';
            if (/^[a-f0-9]{32}\.[a-z0-9_-]{1,32}$/i.test(name)) names.add(name);
        }
    };
    if (Array.isArray(project.targets)) {
        for (const target of project.targets) {
            if (!object(target)) continue;
            add(target.costumes);
            add(target.sounds);
        }
    }
    add(project.customFonts);
    add(project.customAssets);
    return names;
};

const readAssets = async (project: Fields, stores: URL[], read: ProjectLocation['readFile']) => {
    const names = assetFiles(project).values();
    const files: Record<string, ArrayBuffer> = {};
    const copy = async () => {
        for (const name of names) {
            for (const store of stores) {
                const address = new URL(store);
                address.pathname = `${address.pathname}/${name}`;
                try {
                    const data = await read(address.href);
                    files[name] = data;
                    break;
                } catch {
                    continue;
                }
            }
        }
    };
    await Promise.all(Array.from({length: 6}, copy));
    return files;
};

export const frameResources = async (input: unknown, {
    base, mirror, readFile, sourceAddresses
}: ProjectLocation): Promise<FrameResources> => {
    const primary = storeAddress(base);
    const secondary = storeAddress(mirror);
    const publicStore = (url: URL) => !url.search && /^\/(?:blobs\/)?assets$/.test(url.pathname);
    const useBytes = primary && (!publicStore(primary) || (secondary && !publicStore(secondary)));
    const project = useBytes || sourceAddresses ? readProject(input) : null;
    const stores = secondary && primary ? [secondary, primary] : primary ? [primary] : [];
    const [sources, assetData] = await Promise.all([
        project && sourceAddresses ? sourceAddresses(project) : {},
        project && useBytes ? readAssets(project, stores, readFile) : void 0
    ]);
    const assets = primary && !useBytes ? {base: primary.href, mirror: secondary?.href} : void 0;
    return {assets, assetData, sources};
};

const resourcesForLoad = Symbol('project resources');

interface Options {
    [resourcesForLoad]?: FrameResources;
}

export const frameOptions = (resources?: FrameResources): Options =>
    (resources ? {[resourcesForLoad]: resources} : {});

export const resourcesOf = (options: unknown): FrameResources | undefined =>
    (options as Options | null)?.[resourcesForLoad];
