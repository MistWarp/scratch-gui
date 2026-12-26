type Fields = Record<string, unknown>;

const LOOK = ['gui', 'blocks', 'accent', 'colors', 'menuBarAlign', 'menuBarForeground'];
const WALLPAPER = ['url', 'opacity', 'darkness', 'gridVisible'];
const FONTS = ['system', 'google'];

const fieldsOf = (value: unknown): Fields => (typeof value === 'object' && value !== null ? value as Fields : {});

const inOrder = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(inOrder);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value)
        .sort(([first], [second]) => (first < second ? -1 : 1))
        .map(([name, field]) => [name, inOrder(field)]));
};

const isSame = (first: unknown, second: unknown): boolean =>
    JSON.stringify(inOrder(first)) === JSON.stringify(inOrder(second));

const sameFields = (names: string[], first: unknown, second: unknown): boolean =>
    names.every(name => isSame(fieldsOf(first)[name], fieldsOf(second)[name]));

export const hasSameLook = (shared: Fields, saved: Fields): boolean => sameFields(LOOK, shared, saved) &&
    sameFields(WALLPAPER, shared.wallpaper, saved.wallpaper) &&
    sameFields(FONTS, shared.fonts, saved.fonts) &&
    sameFields(Object.keys(fieldsOf(shared.appearance)), shared.appearance, saved.appearance);
