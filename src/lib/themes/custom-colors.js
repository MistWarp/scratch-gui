import {parseColor} from './color-contrast.js';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const UI_KEYS = ['page', 'panel', 'text', 'workspace', 'palette'];
const BLOCK_KEYS = [
    'motion', 'looks', 'sounds', 'event', 'control', 'sensing', 'operators', 'data', 'data_lists', 'more', 'pen'
];

const toHex = channels => `#${channels.map(channel => Math.round(channel).toString(16)
    .padStart(2, '0')).join('')}`;

const mix = (from, to, amount) => {
    const start = parseColor(from);
    const end = parseColor(to);
    if (!start || !end) return from;
    return toHex(start.map((channel, index) => channel + ((end[index] - channel) * amount)));
};

const isDarkColor = color => {
    const channels = parseColor(color);
    return Boolean(channels) && (Math.max(...channels) + Math.min(...channels)) / 510 < 0.5;
};

const pickColors = (given, keys) => Object.fromEntries(keys
    .filter(key => given && typeof given === 'object' && typeof given[key] === 'string' && HEX_COLOR.test(given[key]))
    .map(key => [key, given[key].toLowerCase()]));

const readCustomColors = given => {
    const source = given && typeof given === 'object' ? given : {};
    return {ui: pickColors(source.ui, UI_KEYS), blocks: pickColors(source.blocks, BLOCK_KEYS)};
};

const hasCustomColors = colors => Object.keys(colors.ui).length + Object.keys(colors.blocks).length > 0;

const surfaces = (ui, gui) => {
    const panel = ui.panel || toHex(parseColor(gui['ui-white']) || [255, 255, 255]);
    const text = ui.text || toHex(parseColor(gui['text-primary']) || [87, 94, 117]);
    return {panel, text, raised: mix(panel, text, 0.06), hover: mix(panel, text, 0.12)};
};

const customGuiColors = ({ui}, gui) => {
    const colors = {};
    if (ui.page) {
        Object.assign(colors, {
            'ui-primary': ui.page,
            'ui-modal-overlay': `${ui.page}cc`,
            'fullscreen-background': ui.page
        });
    }
    if (!ui.panel && !ui.text) return colors;
    const {panel, text, raised, hover} = surfaces(ui, gui);
    const dark = isDarkColor(panel);
    return Object.assign(colors, {
        'color-scheme': dark ? 'dark' : 'light',
        'ui-secondary': raised,
        'ui-tertiary': hover,
        'ui-white': panel,
        'ui-white-dim': `${panel}bf`,
        'ui-white-transparent': `${panel}40`,
        'ui-transparent': `${panel}00`,
        'ui-black-transparent': `${text}26`,
        'ui-modal-background': panel,
        'ui-modal-foreground': text,
        'text-primary': text,
        'text-primary-transparent': `${text}bf`,
        'assets-background': panel,
        'input-background': mix(panel, text, 0.04),
        'popover-background': raised,
        'badge-background': raised,
        'badge-border': hover,
        'fullscreen-accent': raised,
        'page-background': panel,
        'page-foreground': text,
        'filter-icon-black': dark ? 'invert(100%)' : 'none',
        'filter-icon-gray': dark ? 'grayscale(100%) brightness(1.7)' : 'grayscale(100%)',
        'filter-icon-white': dark ? 'brightness(0) invert(100%)' : 'none',
        'paint-filter-icon-gray': dark ? 'brightness(1.7)' : 'none'
    });
};

const customBlockColors = ({ui, blocks}, blockStyle, gui, base) => {
    const colors = {};
    if (ui.panel || ui.text) {
        const {panel, text, raised, hover} = surfaces(ui, gui);
        Object.assign(colors, {
            toolboxSelected: hover,
            valueReportBackground: raised,
            valueReportBorder: hover,
            valueReportForeground: text,
            contextMenuBackground: panel,
            contextMenuBorder: `${text}26`,
            contextMenuForeground: text,
            contextMenuActiveBackground: hover,
            contextMenuDisabledForeground: `${text}80`,
            checkboxInactiveBackground: raised,
            buttonActiveBackground: raised,
            buttonForeground: text,
            zoomIconFilter: isDarkColor(panel) ? 'invert(100%)' : 'none'
        });
    }
    if (ui.text) Object.assign(colors, {toolboxText: ui.text, flyoutLabelColor: ui.text});
    const list = ui.palette || ui.panel;
    if (list) Object.assign(colors, {toolbox: list, flyout: list});
    if (ui.workspace || ui.text) {
        const workspace = ui.workspace || base.workspace;
        const {text} = surfaces(ui, gui);
        Object.assign(colors, {
            workspace,
            scrollbar: mix(workspace, text, 0.3),
            scrollbarHover: mix(workspace, text, 0.4),
            gridColor: mix(workspace, text, 0.15)
        });
    }
    for (const [category, color] of Object.entries(blocks)) {
        colors[category] = blockStyle === 'dark' ? {
            primary: mix(color, '#000000', 0.8),
            tertiary: color,
            quaternary: color
        } : {
            primary: color,
            secondary: mix(color, '#000000', 0.1),
            tertiary: mix(color, '#000000', 0.2),
            quaternary: mix(color, '#000000', 0.2)
        };
    }
    return colors;
};

export {customBlockColors, customGuiColors, hasCustomColors, readCustomColors};
