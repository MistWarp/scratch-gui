import type {ProjectMeta} from '../project-metadata';
import {readProjectTheme, type ProjectTheme} from '../theme-values';

type Fields = Record<string, unknown>;

export interface ProjectInfo {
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

export const writeProjectInfo = (info: ProjectInfo): string => {
    const serialized = JSON.stringify(info);
    return serialized.length <= MAX_THEME_LENGTH ? serialized : JSON.stringify({...info, theme: null});
};

export const readProjectInfo = (value: unknown): ProjectInfo => {
    let info: Fields = {};
    if (typeof value === 'string' && value.length <= MAX_THEME_LENGTH) {
        try {
            info = fields(JSON.parse(value));
        } catch {
            info = {};
        }
    }
    return {
        meta: openingMetadata(info.meta),
        width: stageLength(info.width, 480),
        height: stageLength(info.height, 360),
        theme: readProjectTheme(info.theme)
    };
};
