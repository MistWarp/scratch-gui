import {
    BLOCKS_CUSTOM, BLOCKS_HIGH_CONTRAST, Theme, ACCENT_DEFAULT, GUI_DEFAULT, BLOCKS_THREE, MENUBAR_ALIGN_DEFAULT
} from './index.js';
import {CUSTOM_THEMES_STORAGE_KEY, customThemeManager, CustomTheme} from './custom-themes.js';
import {applyGuiColors} from './guiHelpers.js';
import {captureStoredAppearance, mergeStoredAppearance, applyAppearance} from './appearance.js';
import {local} from '../../modules/storage';

const matchMedia = query => (window.matchMedia ? window.matchMedia(query) : null);
const PREFERS_HIGH_CONTRAST_QUERY = matchMedia('(prefers-contrast: more)');
const PREFERS_DARK_QUERY = matchMedia('(prefers-color-scheme: dark)');

const STORAGE_KEY = 'tw:theme';
const THEME_CHANGE_EVENT = 'mw:theme-change';

const announceThemeChange = () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
};

/**
 * @returns {Theme} detected theme
 */
const systemPreferencesTheme = () => {
    const defaultsAvailable = Theme && Theme.defaults && Theme.defaults.light;
    if (defaultsAvailable) {
        if (PREFERS_HIGH_CONTRAST_QUERY && PREFERS_HIGH_CONTRAST_QUERY.matches) {
            const base = PREFERS_DARK_QUERY && PREFERS_DARK_QUERY.matches ? Theme.defaults.dark : Theme.defaults.light;
            return base.set('blocks', BLOCKS_HIGH_CONTRAST);
        }
        if (PREFERS_DARK_QUERY && PREFERS_DARK_QUERY.matches) {
            return Theme.defaults.dark;
        }
        return Theme.defaults.light;
    }

    // Fallback: construct a minimal Theme if Theme.defaults isn't initialized yet
    if (PREFERS_HIGH_CONTRAST_QUERY && PREFERS_HIGH_CONTRAST_QUERY.matches) {
        const gui = PREFERS_DARK_QUERY && PREFERS_DARK_QUERY.matches ? 'dark' : GUI_DEFAULT;
        return new Theme(ACCENT_DEFAULT, gui, BLOCKS_HIGH_CONTRAST, MENUBAR_ALIGN_DEFAULT);
    }
    if (PREFERS_DARK_QUERY && PREFERS_DARK_QUERY.matches) {
        return new Theme(ACCENT_DEFAULT, 'dark', BLOCKS_THREE, MENUBAR_ALIGN_DEFAULT);
    }
    return new Theme(ACCENT_DEFAULT, GUI_DEFAULT, BLOCKS_THREE, MENUBAR_ALIGN_DEFAULT);
};

/**
 * @param {function} onChange callback; no guarantees about arguments
 * @returns {function} call to remove event listeners to prevent memory leak
 */
const onSystemPreferenceChange = onChange => {
    if (
        !PREFERS_HIGH_CONTRAST_QUERY ||
        !PREFERS_DARK_QUERY ||
        // Some old browsers don't support addEventListener on media queries
        !PREFERS_HIGH_CONTRAST_QUERY.addEventListener ||
        !PREFERS_DARK_QUERY.addEventListener
    ) {
        return () => {};
    }

    PREFERS_HIGH_CONTRAST_QUERY.addEventListener('change', onChange);
    PREFERS_DARK_QUERY.addEventListener('change', onChange);

    return () => {
        PREFERS_HIGH_CONTRAST_QUERY.removeEventListener('change', onChange);
        PREFERS_DARK_QUERY.removeEventListener('change', onChange);
    };
};

/**
 * @returns {Theme} the theme
 */
const detectTheme = () => {
    const systemPreferences = systemPreferencesTheme();
    const storedAppearance = captureStoredAppearance();
    const addStoredAppearance = theme => {
        const missingStoredValue = Object.keys(storedAppearance)
            .some(key => typeof theme.appearance[key] === 'undefined');
        return missingStoredValue ? theme.set('appearance', mergeStoredAppearance(theme.appearance)) : theme;
    };

    try {
        const stored = local.readString(STORAGE_KEY);
        if (stored === null) {
            return addStoredAppearance(systemPreferences);
        }

        // Migrate legacy preferences
        if (stored === 'dark') {
            return addStoredAppearance(Theme.defaults.dark);
        }
        if (stored === 'light') {
            return addStoredAppearance(Theme.defaults.light);
        }

        const parsed = JSON.parse(stored);
        if (!parsed || typeof parsed !== 'object') {
            return addStoredAppearance(systemPreferences);
        }

        // Check if this is a custom theme
        if (parsed.isCustom && parsed.customThemeUuid) {
            const customTheme = customThemeManager.getTheme(parsed.customThemeUuid);
            if (customTheme) {
                const migratedTheme = addStoredAppearance(customTheme);
                return migratedTheme === customTheme ? customTheme :
                    customThemeManager.updateTheme(customTheme.uuid, {appearance: migratedTheme.appearance});
            }
            // Fall back to system preferences if custom theme not found
            console.warn(`Custom theme ${parsed.customThemeUuid} not found, falling back to system preferences`);
        }

        if (parsed.inlineCustomTheme && typeof parsed.inlineCustomTheme === 'object') {
            try {
                return addStoredAppearance(CustomTheme.import(parsed.inlineCustomTheme));
            } catch (e) {
                console.warn('Failed to import inline custom theme, falling back to system preferences', e);
            }
        }
        
        // Any invalid values in storage will be handled by Theme itself
        const wallpaper = parsed.wallpaper || {url: '', opacity: 0.3, darkness: 0, gridVisible: true, history: []};
        
        // Add backward compatibility for gridVisible
        if (typeof wallpaper.gridVisible === 'undefined') {
            wallpaper.gridVisible = true;
        }

        const legacyAppearance = {
            ...(parsed.menuBarLayout ? {menuBarLayout: parsed.menuBarLayout} : {}),
            ...(parsed.styleSettings ? {styles: parsed.styleSettings} : {})
        };

        return new Theme(
            parsed.accent || systemPreferences.accent,
            parsed.gui || systemPreferences.gui,
            parsed.blocks || systemPreferences.blocks,
            parsed.menuBarAlign || systemPreferences.menuBarAlign,
            wallpaper,
            parsed.fonts || {system: [], google: [], history: []},
            null,
            {...storedAppearance, ...legacyAppearance, ...(parsed.appearance || {})}
        );
    } catch (e) {
        // ignore
    }

    return addStoredAppearance(systemPreferences);
};

/**
 * @param {Theme} theme the theme
 */
const persistTheme = theme => {
    const systemPreferences = systemPreferencesTheme();
    const nonDefaultSettings = {};

    // Handle custom themes differently
    if (theme instanceof CustomTheme) {
        const savedCustomTheme = customThemeManager.getTheme(theme.uuid);
        if (savedCustomTheme) {
            nonDefaultSettings.customThemeUuid = theme.uuid;
            nonDefaultSettings.isCustom = true;
            if (JSON.stringify(savedCustomTheme.appearance) !== JSON.stringify(theme.appearance)) {
                customThemeManager.updateTheme(theme.uuid, {appearance: theme.appearance});
            }
        } else {
            // Modified/unselected custom theme: persist inline so it can be restored.
            nonDefaultSettings.inlineCustomTheme = theme.export();
        }
    } else {
        if (theme.accent !== systemPreferences.accent) {
            nonDefaultSettings.accent = theme.accent;
        }
        if (theme.gui !== systemPreferences.gui) {
            nonDefaultSettings.gui = theme.gui;
        }
        // custom blocks are managed by addon at runtime, don't save here
        if (theme.blocks !== systemPreferences.blocks && theme.blocks !== BLOCKS_CUSTOM) {
            nonDefaultSettings.blocks = theme.blocks;
        }
        if (theme.menuBarAlign !== systemPreferences.menuBarAlign) {
            nonDefaultSettings.menuBarAlign = theme.menuBarAlign;
        }
        if (Object.keys(theme.appearance).length > 0) {
            nonDefaultSettings.appearance = theme.appearance;
        }
        // Always save wallpaper settings if they exist
        if (theme.wallpaper && (theme.wallpaper.url || theme.wallpaper.history.length > 0)) {
            nonDefaultSettings.wallpaper = theme.wallpaper;
        }

        // Always save fonts settings if they exist
        if (theme.fonts &&
            (theme.fonts.system.length > 0 ||
             theme.fonts.google.length > 0 ||
             theme.fonts.history.length > 0)) {
            nonDefaultSettings.fonts = theme.fonts;
        }
    }

    const previous = local.readString(STORAGE_KEY);
    const next = Object.keys(nonDefaultSettings).length === 0 ? null : JSON.stringify(nonDefaultSettings);
    if (next === null) {
        local.remove(STORAGE_KEY);
    } else {
        local.writeString(STORAGE_KEY, next);
    }

    if (next !== previous) {
        try {
            require('../rotur/cloud-sync.js').notifyLocalChange('theme');
        } catch (_) {
            // cloud sync optional
        }
    }
};

let previewedTheme = null;

/**
 * Apply a theme to the GUI pipeline without persisting it.
 * Use for boot, storage events, and forced themes (embeds); persistence
 * must only happen on an explicit user change via applyTheme.
 * @param {Theme} theme the theme
 */
const applyThemeVisuals = (theme, {persistAppearance = false} = {}) => {
    const shownTheme = previewedTheme || theme;
    try {
        applyGuiColors(shownTheme);
    } catch (e) {
        console.error('Failed to apply GUI colors for theme:', e);
    }

    applyAppearance(shownTheme.appearance, {persist: persistAppearance});
};

/**
 * Apply a theme to the GUI pipeline and persist settings.
 * This centralizes application so loading and manual changes behave the same.
 * @param {Theme} theme the theme
 */
const applyTheme = theme => {
    previewedTheme = null;
    applyThemeVisuals(theme, {persistAppearance: true});
    persistTheme(theme);
    announceThemeChange();
};

const previewTheme = theme => {
    previewedTheme = theme;
    applyThemeVisuals(theme);
    return () => {
        if (previewedTheme !== theme) return;
        previewedTheme = null;
        applyThemeVisuals(detectTheme());
    };
};

if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
        if ([STORAGE_KEY, CUSTOM_THEMES_STORAGE_KEY].includes(event.key)) customThemeManager.loadCustomThemes(true);
        if (event.key === STORAGE_KEY) {
            applyThemeVisuals(detectTheme());
            announceThemeChange();
        }
    });
}

try {
    applyThemeVisuals(detectTheme());
} catch (e) {
    console.error('Failed to apply theme:', e);
}

export {
    onSystemPreferenceChange,
    detectTheme,
    persistTheme,
    applyTheme,
    applyThemeVisuals,
    previewTheme,
    THEME_CHANGE_EVENT
};
