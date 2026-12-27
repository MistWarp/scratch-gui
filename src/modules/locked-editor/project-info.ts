import type {ProjectMeta} from '../project-metadata';
import {readProjectTheme, type ProjectTheme} from '../theme-values';

type Fields = Record<string, unknown>;

export interface EditorOptions {
    framerate: number;
    interpolation: boolean;
    highQualityPen: boolean;
    compilerOptions: {enabled: boolean; warpTimer: boolean};
    runtimeOptions: {
        maxClones: number;
        miscLimits: boolean;
        fencing: boolean;
        caseSensitiveLists: boolean;
        realLayerIndexes: boolean;
    };
}

export interface ProjectInfo {
    options: EditorOptions;
    meta: ProjectMeta;
    width: number;
    height: number;
    theme: ProjectTheme | null;
}

const MAX_THEME_LENGTH = 12 * 1024 * 1024;
const MAX_TEXT = 512;
const KEYS = ['agent', 'created', 'edited', 'createdAt', 'savedAt', 'semver', 'vm', 'cloudServer', 'cloudId'];

const fields = (value: unknown): Fields =>
    (value && typeof value === 'object' && !Array.isArray(value) ? value as Fields : {});

const selected = (value: unknown, keys: string[]): Fields => {
    const from = fields(value);
    const result: Fields = {};
    for (const key of keys) {
        const item = from[key];
        if (typeof item === 'string') result[key] = item.slice(0, MAX_TEXT);
    }
    return result;
};

export const openingMetadata = (value: unknown): ProjectMeta => {
    const input = fields(value);
    const meta = selected(input, KEYS);
    if (input.author) meta.author = selected(input.author, ['username', 'id']);
    if (input.platform) meta.platform = selected(input.platform, ['name', 'version']);
    return meta;
};

const stageLength = (value: unknown, fallback: number) =>
    (typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 4096 ? value : fallback);

const readOptions = (value: unknown): EditorOptions => {
    const options = fields(value);
    const runtime = fields(options.runtimeOptions);
    const compiler = fields(options.compilerOptions);
    const clones = runtime.maxClones;
    const fps = options.framerate;
    return {
        framerate: typeof fps === 'number' && fps >= 0 && Number.isFinite(fps) ? fps : 30,
        interpolation: options.interpolation === true,
        highQualityPen: options.highQualityPen === true,
        compilerOptions: {enabled: compiler.enabled !== false, warpTimer: compiler.warpTimer === true},
        runtimeOptions: {
            maxClones: clones === 'Infinity' || clones === Infinity ? Infinity :
                (typeof clones === 'number' && clones >= 0 && Number.isFinite(clones) ? clones : 300),
            miscLimits: runtime.miscLimits !== false,
            fencing: runtime.fencing !== false,
            caseSensitiveLists: runtime.caseSensitiveLists === true,
            realLayerIndexes: runtime.realLayerIndexes === true
        }
    };
};

export const writeProjectInfo = (info: Omit<ProjectInfo, 'meta'>): string => {
    const options = readOptions(info.options);
    const {runtimeOptions} = options;
    const maxClones = runtimeOptions.maxClones === Infinity ? 'Infinity' : runtimeOptions.maxClones;
    const data = {...info, options: {...options, runtimeOptions: {...runtimeOptions, maxClones}}};
    const serialized = JSON.stringify(data);
    return serialized.length <= MAX_THEME_LENGTH ? serialized : JSON.stringify({...data, theme: null});
};

const readFields = (value: unknown): Fields => {
    if (typeof value !== 'string' || value.length > MAX_THEME_LENGTH) return {};
    try {
        return fields(JSON.parse(value));
    } catch {
        return {};
    }
};

export const readProjectInfo = (value: unknown, metadata: string | null): ProjectInfo => {
    const info = readFields(value);
    return {
        meta: openingMetadata(readFields(metadata)),
        options: readOptions(info.options),
        width: stageLength(info.width, 480),
        height: stageLength(info.height, 360),
        theme: readProjectTheme(info.theme)
    };
};
