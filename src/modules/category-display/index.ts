import {local, readLegacyAddonSettings} from '../storage';

const key = 'mw:category-display';
const changed = `${key}-changed`;

interface Display {
    icons: boolean;
    names: boolean;
    spacing: number;
    scale: number;
}

let unsaved: Display | undefined;
const defaults: Display = {icons: false, names: true, spacing: 50, scale: 100};
const validPercent = (value: unknown, min: number, max: number, fallback: number): number =>
    (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback);

const fromLegacy = (previous: Display, icons: unknown, hidden: unknown, spacing: unknown, scale: unknown): Display => ({
    icons: typeof icons === 'boolean' ? icons : previous.icons,
    names: typeof hidden === 'boolean' ? !hidden : previous.names,
    spacing: validPercent(spacing, 10, 200, previous.spacing),
    scale: validPercent(scale, 50, 300, previous.scale)
});

const isDisplay = (value: unknown): value is Display =>
    typeof value === 'object' && value !== null &&
    'icons' in value && typeof value.icons === 'boolean' &&
    'names' in value && typeof value.names === 'boolean' &&
    'spacing' in value && validPercent(value.spacing, 10, 200, -1) !== -1 &&
    'scale' in value && validPercent(value.scale, 50, 300, -1) !== -1;

export const getCategoryDisplay = (): Display => {
    if (unsaved) return unsaved;
    const current = local.readJSON(key);
    if (isDisplay(current)) return current;
    const legacy = readLegacyAddonSettings();
    const icons = legacy['block-palette-icons'];
    const hidden = legacy['no-category-text'];
    const display = fromLegacy(defaults, icons?.enabled, hidden?.enabled, hidden?.iconSpacing, hidden?.iconScale);
    if (icons || hidden) local.writeJSON(key, display);
    return display;
};

export const setCategoryDisplay = (display: Display): void => {
    if (!isDisplay(display)) return;
    unsaved = local.writeJSON(key, display) ? undefined : display;
    window.dispatchEvent(new Event(changed));
};

export const followCategoryDisplay = (listener: () => void): (() => void) => {
    const storage = (event: StorageEvent): void => {
        if (event.key === key || event.key === null) {
            unsaved = undefined;
            listener();
        }
    };
    window.addEventListener(changed, listener);
    window.addEventListener('storage', storage);
    return () => {
        window.removeEventListener(changed, listener);
        window.removeEventListener('storage', storage);
    };
};

export const exportCategoryDisplay = (): Record<string, LegacyEntry> => {
    const {icons, names, spacing, scale} = getCategoryDisplay();
    return {
        'block-palette-icons': {enabled: icons, settings: {}},
        'no-category-text': {enabled: !names, settings: {iconSpacing: spacing, iconScale: scale}}
    };
};

interface LegacyEntry {
    enabled?: unknown;
    settings?: Record<string, unknown>;
}

export const importCategoryDisplay = (addons: Partial<Record<string, LegacyEntry>>): void => {
    const icons = addons['block-palette-icons'];
    const hidden = addons['no-category-text'];
    if (!icons && !hidden) return;
    setCategoryDisplay(fromLegacy(getCategoryDisplay(), icons?.enabled, hidden?.enabled,
        hidden?.settings?.iconSpacing, hidden?.settings?.iconScale));
};

export const attachCategoryDisplay = (element: HTMLElement): (() => void) => {
    const refresh = (): void => {
        const {icons, names, spacing, scale} = getCategoryDisplay();
        element.toggleAttribute('data-category-icons', icons);
        element.toggleAttribute('data-category-compact', !names);
        element.style.setProperty('--category-gap', `${String(spacing / 200)}rem`);
        element.style.setProperty('--category-size', `${String(scale / 40)}rem`);
    };
    refresh();
    return followCategoryDisplay(refresh);
};

interface Category {
    createDom: () => void;
    item_: HTMLElement;
    label_: HTMLElement;
    parent_: {parent_: {setSelectedItem: (category: Category) => void}};
}

export const installCategoryButtons = (toolbox?: {Category?: {prototype: Category}}): void => {
    const category = toolbox?.Category?.prototype;
    if (!category) return;
    const createDom = category.createDom;
    category.createDom = function (this: Category) {
        createDom.call(this);
        const item = this.item_;
        item.title = this.label_.textContent;
        item.setAttribute('role', 'button');
        item.tabIndex = 0;
        item.addEventListener('keydown', event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            event.stopPropagation();
            this.parent_.parent_.setSelectedItem(this);
        });
    };
};
