import {customThemeManager} from '../lib/themes/custom-themes.js';

const exportCurrentTheme = theme => customThemeManager
    .describeTheme(theme, theme.name || 'My MistWarp Theme', theme.description || '')
    .export();

export {exportCurrentTheme};
