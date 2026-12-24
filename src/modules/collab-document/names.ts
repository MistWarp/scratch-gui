import type {Json} from './types';

export const unusedName = (
    name: string, isUsed: (name: string) => boolean, tried = new Map<string, number>()
): string => {
    if (!isUsed(name)) return name;
    const base = name.replace(/\d+$/, '');
    let suffix = tried.get(base) ?? 2;
    while (isUsed(`${base}${String(suffix)}`)) suffix++;
    tried.set(base, suffix + 1);
    return `${base}${String(suffix)}`;
};

export const nameOf = (value: Json | undefined): string => (typeof value === 'string' ? value : '');
