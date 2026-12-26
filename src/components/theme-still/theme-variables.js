import {contrastRatio, ensureColorContrast, parseColor} from '../../lib/themes/color-contrast.js';
import {MENU_BAR_TEXT_DARK, MENU_BAR_TEXT_LIGHT} from '../../lib/themes/menu-bar-accent.js';

const BLOCKS = [
    'motion', 'looks', 'sounds', 'event', 'control', 'sensing', 'operators', 'data', 'data_lists', 'more', 'pen'
];

const alphaHex = amount => Math.round(Math.min(1, Math.max(0, amount)) * 255).toString(16)
    .padStart(2, '0');

const wallpaperImage = (wallpaper, workspace) => {
    const url = wallpaper && typeof wallpaper.url === 'string' ? wallpaper.url.trim() : '';
    if (!/^(https?:|data:image\/)/i.test(url)) return 'none';
    const veil = `rgba(${parseColor(workspace).join(', ')}, ${1 - (wallpaper.opacity ?? 0.3)})`;
    const shade = `#000000${alphaHex(wallpaper.darkness || 0)}`;
    return `linear-gradient(${shade}, ${shade}), linear-gradient(${veil}, ${veil}), ` +
        `url("${url.replace(/["\\\n\r]/g, encodeURIComponent)}")`;
};

const themeVariables = theme => {
    const gui = theme.getGuiColors();
    const blocks = theme.getBlockColors();
    const accent = ensureColorContrast(gui['looks-secondary'], gui['ui-white'], 3);
    const onAccent = gui['menu-bar-foreground'] && theme.customAccent?.guiColors?.['menu-bar-foreground'] ?
        gui['menu-bar-foreground'] :
        contrastRatio(MENU_BAR_TEXT_LIGHT, accent) >= 1.91 ? MENU_BAR_TEXT_LIGHT : MENU_BAR_TEXT_DARK;
    const variables = {
        ...Object.fromEntries(Object.entries(gui).filter(([, value]) => typeof value === 'string')),
        'looks-secondary': accent,
        'menu-bar-background': accent,
        'menu-bar-foreground': onAccent,
        'accent-foreground': onAccent,
        'accent-text': ensureColorContrast(accent, gui['ui-white'], 4.5),
        'text-primary-default': gui['text-primary'],
        'theme-font': [
            ...(theme.fonts?.system || []), 'Helvetica Neue', 'Helvetica', 'Arial', 'sans-serif'
        ].join(', '),
        'blocks-palette-width': '310px',
        'zoom-filter': blocks.zoomIconFilter || 'none',
        'workspace': blocks.workspace,
        'wallpaper': wallpaperImage(theme.wallpaper, blocks.workspace),
        'toolbox': blocks.toolbox,
        'toolbox-chosen': blocks.toolboxSelected,
        'toolbox-text': blocks.toolboxText,
        'flyout': blocks.flyout,
        'scrollbar': blocks.scrollbar,
        'grid': theme.wallpaper?.gridVisible === false ? 'transparent' : blocks.gridColor || '#dddddd',
        'block-text': blocks.text,
        'block-input': blocks.textField,
        'block-input-text': blocks.textFieldText
    };
    for (const name of BLOCKS) {
        variables[`block-${name}`] = blocks[name].primary;
        variables[`block-${name}-field`] = blocks[name].secondary;
        variables[`block-${name}-edge`] = blocks[name].tertiary;
    }
    return variables;
};

export default themeVariables;
