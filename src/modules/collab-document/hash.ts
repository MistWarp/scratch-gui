import type {Json, JsonRecord} from './types';

const recordHashes = new WeakMap<JsonRecord, [number, number]>();

const canonicalText = (value: Json): string => {
    if (typeof value !== 'object' || value === null) return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonicalText).join(',')}]`;
    const keys = Object.keys(value).sort();
    return `{${keys.map(key => `${JSON.stringify(key)}:${canonicalText(value[key] ?? null)}`).join(',')}}`;
};

const digest = (text: string, seedA: number, seedB: number): [number, number] => {
    let a = 0xdeadbeef ^ seedA;
    let b = 0x41c6ce57 ^ seedB;
    for (let index = 0; index < text.length; index++) {
        const code = text.charCodeAt(index);
        a = Math.imul(a ^ code, 2654435761);
        b = Math.imul(b ^ code, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return [a >>> 0, b >>> 0];
};

export const entryHash = (key: string, value: JsonRecord): [number, number] => {
    let content = recordHashes.get(value);
    if (!content) {
        content = digest(canonicalText(value), 0, 0);
        recordHashes.set(value, content);
    }
    return digest(key, content[0], content[1]);
};
