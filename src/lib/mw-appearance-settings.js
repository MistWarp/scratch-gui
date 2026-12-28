import {local, readLegacyAddonSettings} from '../modules/storage';
const APPEARANCE_SETTINGS = [
    {
        id: 'square-stage-corners',
        css: '[class*="stage_stage"],[class*="stage_green-flag-overlay-wrapper"]{border-radius:0 !important;}'
    },
    {
        id: 'hide-delete-button',
        css: '[data-tabs] > :nth-child(3) div[class*="delete-button_delete-button_"],' +
            '[data-tabs] > :nth-child(4) div[class*="delete-button_delete-button_"],' +
            'div[class*="sprite-selector_sprite-wrapper_"] div[class*="delete-button_delete-button_"]{display:none;}'
    },
    {
        id: 'hide-extension-button',
        css: 'button:has(> [class*="extension-button"]){display:none !important;}'
    },
    {
        id: 'hide-backpack',
        css: '[class^="backpack_backpack-container"]{display:none;}'
    },
    {
        id: 'unclip-palette',
        default: true,
        css: '.injectionDiv:has(> .blocklyToolboxDiv:hover, > svg.blocklyFlyout:not(.sa-flyoutClose):hover)' +
            ' > svg.blocklyFlyout:not(.sa-flyoutClose){overflow:visible;}' +
            '.injectionDiv:has(> .blocklyToolboxDiv:hover, > svg.blocklyFlyout:not(.sa-flyoutClose):hover)' +
            ' #blocklyBlockMenuClipRect{width:100vw;}'
    }
];

const storageKey = id => `mw:${id}`;

const defaultValue = id => {
    const setting = APPEARANCE_SETTINGS.find(s => s.id === id);
    return !!(setting && setting.default);
};

const retiredAddons = {
    'square-stage-corners': 'remove-curved-stage-border',
    'hide-delete-button': 'hide-delete-button',
    'hide-extension-button': 'remove-extension-button',
    'hide-backpack': 'tw-remove-backpack'
};

const getAppearanceSetting = id => {
    const stored = local.readString(storageKey(id));
    if (stored !== null) return stored === 'true';
    const addonId = retiredAddons[id];
    if (addonId) {
        const enabled = readLegacyAddonSettings()[addonId]?.enabled;
        if (typeof enabled === 'boolean') {
            local.writeBoolean(storageKey(id), enabled);
            return enabled;
        }
    }
    return defaultValue(id);
};

const elementId = id => `mw-appearance-${id}`;

const applyAppearanceSetting = (id, enabled) => {
    const setting = APPEARANCE_SETTINGS.find(s => s.id === id);
    if (!setting) return;
    const existing = document.getElementById(elementId(id));
    if (enabled) {
        if (existing) return;
        const style = document.createElement('style');
        style.id = elementId(id);
        style.textContent = setting.css;
        document.head.appendChild(style);
    } else if (existing) {
        existing.remove();
    }
};

const setAppearanceSetting = (id, enabled) => {
    local.writeString(storageKey(id), String(enabled));
    applyAppearanceSetting(id, enabled);
};

const initAppearanceSettings = () => {
    for (const setting of APPEARANCE_SETTINGS) {
        applyAppearanceSetting(setting.id, getAppearanceSetting(setting.id));
    }
};

export {
    APPEARANCE_SETTINGS,
    getAppearanceSetting,
    setAppearanceSetting,
    applyAppearanceSetting,
    initAppearanceSettings
};
