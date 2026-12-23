import diff3 from 'diff3';

interface Clash {
    a: string[];
    b: string[];
    o: string[];
}

const same = (a: string[], b: string[]): boolean => a.length === b.length && a.every((line, at) => line === b[at]);

const addedAround = (edited: string[], base: string[], replacement: string[]): string[] | null => {
    if (!base.length || edited.length <= base.length || replacement.length !== base.length) return null;
    if (same(edited.slice(0, base.length), base)) return [...replacement, ...edited.slice(base.length)];
    const start = edited.length - base.length;
    if (same(edited.slice(start), base)) return [...edited.slice(0, start), ...replacement];
    return null;
};

const mergeLines = (base: string, mine: string, theirs: string): string | null => {
    const merged: string[] = [];
    for (const chunk of diff3(mine.split('\n'), base.split('\n'), theirs.split('\n'))) {
        if ('ok' in chunk) {
            merged.push(...chunk.ok);
        } else {
            const {a, b, o} = chunk.conflict as Clash;
            const lines = addedAround(a, o, b) ?? addedAround(b, o, a);
            if (!lines) return null;
            merged.push(...lines);
        }
    }
    return merged.join('\n');
};

export {mergeLines};
