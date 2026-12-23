type Seed = Record<string, string>;

const encodeSeed = (seed: Seed): string => {
    const bytes = encodeURIComponent(JSON.stringify(seed))
        .replace(/%(..)/g, (match, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    return btoa(bytes).replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/[=]+$/, '');
};

const decodeSeed = (raw: string): unknown => {
    const bytes = atob(raw.replace(/-/g, '+').replace(/_/g, '/'));
    const escaped = Array.from(bytes, byte => `%${byte.charCodeAt(0).toString(16)
        .padStart(2, '0')}`).join('');
    return JSON.parse(decodeURIComponent(escaped));
};

const seedSize = (seed: Seed): number => {
    const bytes = encodeURIComponent(JSON.stringify(seed)).replace(/%../g, 'x').length;
    return Math.ceil(bytes * 4 / 3);
};

export {decodeSeed, encodeSeed, seedSize};
