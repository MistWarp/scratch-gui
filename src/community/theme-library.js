import {CustomTheme, buildProjectTheme, customThemeManager} from '../lib/themes/custom-themes.js';
import {hasSameLook, readSharedTheme} from '../modules/theme-import';

const openSharedTheme = file => {
    const shared = readSharedTheme(file);
    if (!shared) return null;
    try {
        const theme = CustomTheme.import(shared);
        const preview = buildProjectTheme({kind: 'custom', data: shared});
        preview.getGuiColors();
        preview.getBlockColors();
        return {
            shared,
            theme,
            preview,
            leftOut: {
                picture: Boolean(shared.wallpaper.url) && !preview.wallpaper.url,
                fonts: shared.fonts.google.length > 0
            }
        };
    } catch (error) {
        return null;
    }
};

const findInLibrary = (theme, themeId) => {
    const saved = customThemeManager.getAllThemes();
    const look = theme.export();
    const copies = themeId ? saved.filter(item => item.sourceId === themeId || item.uuid === themeId) : [];
    const sameLook = [...copies, ...saved].find(item => hasSameLook(look, item.export()));
    if (sameLook) return {saved: sameLook, changed: false};
    return copies.length ? {saved: copies[0], changed: true} : null;
};

const addToLibrary = (shared, themeId) => customThemeManager.addFromExportData(shared, {sourceId: themeId});

const libraryPath = uuid => `/mystuff?${new URLSearchParams({section: 'themes', ...(uuid ? {saved: uuid} : {})})}`;

export {addToLibrary, findInLibrary, libraryPath, openSharedTheme};
