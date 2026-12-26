import {fontNames, imageAddress, isThemeColor} from '../theme-values';

type Fields = Record<string, unknown>;

export interface SharedTheme {
    name: string;
    description: string;
    author: string;
    gui: string;
    blocks: string;
    accent: unknown;
    colors: unknown;
    menuBarAlign: string;
    menuBarForeground: string | null;
    appearance: Fields;
    wallpaper: {url: string; opacity: number; darkness: number; gridVisible: boolean; history: string[]};
    fonts: {system: string[]; google: string[]; history: string[]};
}

const MAX_NAME = 100;
const MAX_DESCRIPTION = 500;
const MAX_FONTS = 10;

const isFields = (value: unknown): value is Fields =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const fieldsOf = (value: unknown): Fields => (isFields(value) ? value : {});

const lineOf = (value: unknown, length: number): string => (typeof value === 'string' ? value : '')
    .replace(/[\s\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, ' ')
    .trim()
    .slice(0, length)
    .trim();

const numberIn = (value: unknown, most: number, fallback: number): number =>
    (typeof value === 'number' && Number.isFinite(value) ? Math.min(most, Math.max(0, value)) : fallback);

const readAppearance = (theme: Fields): Fields => {
    const appearance = isFields(theme.appearance) ? theme.appearance :
        {menuBarLayout: theme.menuBarLayout, styles: theme.styleSettings};
    return Object.fromEntries(['menuBarLayout', 'styles'].flatMap(part => {
        const value = appearance[part];
        return isFields(value) ? [[part, value] as const] : [];
    }));
};

const themeIn = (file: unknown): Fields => {
    const fields: Fields = fieldsOf(file);
    const stored: unknown = fields.inlineCustomTheme;
    if (isFields(stored)) return stored;
    const themes: unknown = fields.themes;
    return Array.isArray(themes) ? fieldsOf(themes[0]) : fields;
};

export const readSharedTheme = (file: unknown): SharedTheme | null => {
    const theme = themeIn(file);
    const name = lineOf(theme.name, MAX_NAME);
    if (!name || typeof theme.gui !== 'string' || typeof theme.blocks !== 'string') return null;
    const wallpaper = fieldsOf(theme.wallpaper);
    const fonts = fieldsOf(theme.fonts);
    return {
        name,
        description: lineOf(theme.description, MAX_DESCRIPTION),
        author: lineOf(theme.author, MAX_NAME),
        gui: theme.gui,
        blocks: theme.blocks,
        accent: theme.accent,
        colors: theme.colors,
        menuBarAlign: typeof theme.menuBarAlign === 'string' ? theme.menuBarAlign : '',
        menuBarForeground: isThemeColor(theme.menuBarForeground) ? theme.menuBarForeground : null,
        appearance: readAppearance(theme),
        wallpaper: {
            url: imageAddress(wallpaper.url),
            opacity: numberIn(wallpaper.opacity, 1, 0.3),
            darkness: numberIn(wallpaper.darkness, 1, 0),
            gridVisible: wallpaper.gridVisible !== false,
            history: []
        },
        fonts: {
            system: fontNames(fonts.system).slice(0, MAX_FONTS),
            google: fontNames(fonts.google).slice(0, MAX_FONTS),
            history: []
        }
    };
};
