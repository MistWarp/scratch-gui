import type {Json} from './types';

export const unusedName = (name: string, used: Set<string>): string => {
    if (!used.has(name)) return name;
    const base = name.replace(/\d+$/, '');
    let suffix = 2;
    while (used.has(`${base}${String(suffix)}`)) suffix++;
    return `${base}${String(suffix)}`;
};

export const nameOf = (value: Json | undefined): string => (typeof value === 'string' ? value : '');
