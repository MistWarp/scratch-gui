import {getLoaderSettings} from '../lib/mw/loader-settings.js';
import {local} from '../modules/storage';

interface SplashTheme {
    gui?: string;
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

const root = document.documentElement;
const settings = getLoaderSettings() as {showAnimation: boolean};
if (!settings.showAnimation) root.style.setProperty('--splash-blocks', 'none');
const theme = readTheme();
if (local.readString('mw:accent-menu-bar') === 'false') {
    const dark = theme?.gui ? theme.gui === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    if (dark) root.style.setProperty('--splash-color', '#333');
    if (theme?.gui === 'midnight') root.style.setProperty('--splash-color', '#222');
} else if (typeof theme?.accent === 'string') {
    root.dataset.splashAccent = theme.accent;
} else if (theme?.accent) {
    const accent = theme.accent;
    const color = accent.primaryColor ?? accent.colors?.[0]?.color ?? accent.guiColors?.['looks-secondary'];
    if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) root.style.setProperty('--splash-color', color);
}
