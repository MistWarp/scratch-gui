import {Theme} from '../../../lib/themes';
import {CustomTheme} from '../../../lib/themes/custom-themes.js';
import {applyThemeVisuals, detectTheme} from '../../../lib/themes/themePersistance';
import {local} from '../../../modules/storage';

const EMBED_STORAGE_BLOCKED_PREFIXES = ['mw:', 'tw:'];

const PROJECT_THEME_MODE_KEY = 'mw:project-theme-mode';
export const getProjectThemeMode = () => local.readString(PROJECT_THEME_MODE_KEY) || 'all';

export const storeProjectThemeMode = mode => local.writeString(PROJECT_THEME_MODE_KEY, String(mode));

export const buildProjectTheme = payload => {
    try {
        if (payload && payload.kind === 'custom' && payload.data) {
            return CustomTheme.import(payload.data);
        }
        if (payload && payload.kind === 'standard' && payload.data) {
            const d = payload.data;
            return new Theme(d.accent, d.gui, d.blocks, d.menuBarAlign, d.wallpaper, d.fonts, null, d.appearance || {});
        }
    } catch (e) {
        // ignore malformed payloads
    }
    return null;
};

export const isBlockedProjectStorageKey = key => EMBED_STORAGE_BLOCKED_PREFIXES.some(prefix => key.startsWith(prefix));

export const restoreUserTheme = () => {
    try {
        applyThemeVisuals(detectTheme());
    } catch (e) {
        // ignore
    }
};

export const analyzeBlocks = summary => ({total: Number(summary && summary.total) || 0});

export const stageRatio = ({width, height}) => {
    const ratio = Number(height) / Number(width);
    return Number.isFinite(ratio) && ratio > 0 ? Math.min(3, Math.max(0.25, ratio)) : 0.75;
};
