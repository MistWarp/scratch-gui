import {getLoaderSettings} from '../lib/mw/loader-settings.js';
import {ensureColorContrast} from '../lib/themes/color-contrast.js';
import {local} from '../modules/storage';

declare const SPLASH_ACCENTS: Record<string, string>;

interface SplashTheme {
    gui?: string;
    colors?: {ui?: {panel?: string}};
    accent?: string | {
        primaryColor?: string;
        colors?: {color?: string}[];
        guiColors?: {'looks-secondary'?: string};
    };
}

interface StoredTheme extends SplashTheme {
    isCustom?: boolean;
    customThemeUuid?: string;
    inlineCustomTheme?: SplashTheme;
}

const readTheme = (): SplashTheme | null => {
    const stored = local.readJSON('tw:theme') as StoredTheme | null;
    if (stored?.isCustom && stored.customThemeUuid) {
        const themes = local.readJSON('tw:custom-themes') as ((SplashTheme & {uuid: string}) | null)[] | null;
        if (Array.isArray(themes)) {
            const saved = themes.find(theme => theme?.uuid === stored.customThemeUuid);
            if (saved) return saved;
        }
    }
    return stored?.inlineCustomTheme ?? stored;
};

const hex = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

const accentOf = (accent: SplashTheme['accent']): string | null => {
    if (typeof accent === 'string') {
        const color = SPLASH_ACCENTS[accent];
        return typeof color === 'string' ? color : null;
    }
    const color = accent?.primaryColor ?? accent?.colors?.[0]?.color ?? accent?.guiColors?.['looks-secondary'];
    return hex(color) ? color : null;
};

const root = document.documentElement;
root.setAttribute('data-splash', '');
const settings = getLoaderSettings() as {showAnimation: boolean};
if (!settings.showAnimation) root.style.setProperty('--splash-spinner', 'none');
const theme = readTheme();
const dark = theme?.gui ? theme.gui === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
const midnight = theme?.gui === 'midnight';
if (local.readString('mw:accent-menu-bar') === 'false') {
    if (dark) root.style.setProperty('--splash-color', '#333');
    if (midnight) root.style.setProperty('--splash-color', '#222');
} else {
    const accent = accentOf(theme?.accent);
    if (accent) {
        const panel = theme?.colors?.ui?.panel;
        const surface = hex(panel) ? panel : midnight ? '#000000' : dark ? '#111111' : '#ffffff';
        root.style.setProperty('--splash-color', ensureColorContrast(accent, surface, 3));
    }
}
