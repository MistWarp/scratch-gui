import type {Json, JsonRecord} from './types';

export const isRecord = (value: unknown): value is JsonRecord =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

export const textOf = (value: Json | undefined): string | null => (
    typeof value === 'string' && value !== '' ? value : null
);

export const recordOf = (value: Json | undefined): JsonRecord => (isRecord(value) ? value : {});

export const listOf = (value: Json | undefined): string[] => (
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
);

export const sameValue = (a: unknown, b: unknown): boolean => {
    if (a === b) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
        if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
        return a.every((item, index) => sameValue(item, b[index]));
    }
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    for (const key in left) {
        if (left[key] !== undefined && !sameValue(left[key], right[key])) return false;
    }
    for (const key in right) {
        if (right[key] !== undefined && left[key] === undefined) return false;
    }
    return true;
};

export const plainCopy = (value: unknown): Json => JSON.parse(JSON.stringify(value ?? null)) as Json;
