import type {ApiError} from '../platform-api';

export interface AssetLimits {
    assetBytes: number;
    projectBytes: number;
}

type FileData = Uint8Array | ArrayBuffer | string;

interface NamedAsset {
    file: string;
    label: string;
}

const MEGABYTE = 1024 * 1024;

const megabytes = (bytes: number): string => {
    const size = bytes / MEGABYTE;
    return size < 10 ? size.toFixed(1).replace(/\.0$/, '') : String(Math.ceil(size));
};

const fileSizes = (files: Record<string, FileData | undefined>): Record<string, number> => Object.fromEntries(
    Object.entries(files).map(([name, data]) =>
        [name, typeof data === 'string' ? new TextEncoder().encode(data).length : data?.byteLength ?? 0])
);

const readProject = (data: FileData | undefined): {targets?: unknown} => {
    if (data === undefined) return {};
    try {
        return JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)) as {targets?: unknown};
    } catch {
        return {};
    }
};

interface ProjectAsset {
    name?: string;
    assetId?: string;
    dataFormat?: string;
    md5ext?: string;
}

interface ProjectTarget {
    name?: string;
    costumes?: ProjectAsset[];
    sounds?: ProjectAsset[];
}

const projectAssets = (data: FileData | undefined): NamedAsset[] => {
    const {targets} = readProject(data);
    if (!Array.isArray(targets)) return [];
    return (targets as ProjectTarget[]).flatMap(target => [...target.costumes ?? [], ...target.sounds ?? []]
        .map(asset => ({
            file: asset.md5ext || `${asset.assetId ?? ''}.${asset.dataFormat ?? ''}`,
            label: `${asset.name ?? ''} (${target.name ?? ''})`
        })));
};

const tooLarge = (message: string): ApiError => Object.assign(new Error(message), {
    code: 'project_too_large',
    friendly: true
});

const uploadLimitError = (
    projectJson: FileData | undefined, sizes: Record<string, number>, missing: readonly string[],
    limits?: AssetLimits | null
): ApiError | null => {
    if (!limits || !(limits.assetBytes > 0) || !(limits.projectBytes > 0)) return null;
    const sizeOf = (name: string): number => sizes[name] ?? 0;
    const assets = projectAssets(projectJson);
    const oversized = missing.find(name => sizeOf(name) > limits.assetBytes);
    if (oversized) {
        const label = assets.find(asset => asset.file === oversized)?.label ?? oversized;
        return tooLarge(`${label} is ${megabytes(sizeOf(oversized))} MB. ` +
            `Your limit for one costume or sound is ${megabytes(limits.assetBytes)} MB.`);
    }
    const sent = new Set([...missing, ...assets.map(asset => asset.file)]);
    const total = [...sent].reduce((sum, name) => sum + sizeOf(name), 0);
    if (total <= limits.projectBytes) return null;
    return tooLarge(`This project's costumes and sounds add up to ${megabytes(total)} MB. ` +
        `Your limit is ${megabytes(limits.projectBytes)} MB.`);
};

export {fileSizes, uploadLimitError};
