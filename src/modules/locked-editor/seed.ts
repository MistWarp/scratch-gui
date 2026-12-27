import {isLockedPage} from '../extension-trust';
import type {Store} from '../storage';

const NAME_PREFIX = 'mw-locked-editor:';

const SHARED_KEYS = new Set([
    'mw:accent-menu-bar', 'mw:blocks-only', 'mw:cat-blocks', 'mw:cat-blocks-watch', 'mw:category-order',
    'mw:code-mode:explorer-open', 'mw:code-mode:explorer-width', 'mw:code-mode:palette-open',
    'mw:code-mode:panel-open', 'mw:compact-save', 'mw:disable-cloud-variables', 'mw:disable-compiler',
    'mw:editor-mode', 'mw:editor-welcome', 'mw:extension-view',
    'mw:hide-backpack', 'mw:hide-delete-button', 'mw:hide-extension-button', 'mw:hide-operator-arrows',
    'mw:jump-to-definition', 'mw:loader-settings', 'mw:menu-bar-text', 'mw:square-stage-corners', 'mw:stage-size',
    'mw:two-column-categories', 'mw:unclip-palette', 'mw:vanilla-palette', 'tw:addons', 'tw:custom-themes',
    'tw:language', 'tw:shortcuts', 'tw:theme'
]);

const SHARED_PREFIXES = [
    'mw:debugger:', 'mw:menu-bar:', 'mw:stage-controls:', 'mw:style-', 'mw:varmanager:'
];

const LAYOUT_KEYS = new Set([
    'mw:code-mode:explorer-open', 'mw:code-mode:explorer-width', 'mw:code-mode:palette-open',
    'mw:code-mode:panel-open', 'mw:editor-mode', 'mw:editor-welcome'
]);

const LAYOUT_PREFIXES = ['mw:debugger:', 'mw:varmanager:'];

const PLAIN_VALUE = /^[\w.-]{1,40}$/;

const KEPT_EDITOR_KEYS = new Set(['mw:code-mode:layouts']);

const EDITOR_PREFIXES = ['mw:', 'tw:'];

export const PROJECT_DATA_LINK = 'mw:project-data';

const SHARED_PARAMETERS = [
    'clones', 'fps', 'hqpen', 'interpolate', 'limitless', 'nocompile', 'offscreen', 'size', 'stuck', 'turbo',
    'warp_timer'
];

export type Settings = Record<string, string>;

export const isSharedSetting = (key: string): boolean => (
    SHARED_KEYS.has(key) || SHARED_PREFIXES.some(prefix => key.startsWith(prefix))
);

const isLayoutKey = (key: string): boolean => (
    LAYOUT_KEYS.has(key) || (key.length <= 80 && LAYOUT_PREFIXES.some(prefix => key.startsWith(prefix)))
);

export const isLayoutSetting = (key: string, value: string): boolean => isLayoutKey(key) && PLAIN_VALUE.test(value);

export const isKeptInProject = (key: string): boolean => (
    KEPT_EDITOR_KEYS.has(key) || !EDITOR_PREFIXES.some(prefix => key.startsWith(prefix))
);

export const isKeptOutside = (key: string): boolean => isLayoutKey(key) || isKeptInProject(key);

export const readSharedSettings = (store: Pick<Store, 'keys' | 'readString'>): Settings => {
    const settings: Settings = {};
    for (const key of store.keys()) {
        const value = isSharedSetting(key) ? store.readString(key) : null;
        if (value !== null) settings[key] = value;
    }
    return settings;
};

export const changedSettings = (before: Settings, after: Settings): [string, string | null][] => [
    ...Object.entries(after).filter(([key, value]) => before[key] !== value),
    ...Object.keys(before).filter(key => !(key in after))
        .map((key): [string, null] => [key, null])
];

export const nameWithSettings = (settings: Settings): string => `${NAME_PREFIX}${JSON.stringify(settings)}`;

export const settingsFromName = (name: string): Settings | null => {
    if (!name.startsWith(NAME_PREFIX)) return null;
    try {
        return JSON.parse(name.slice(NAME_PREFIX.length)) as Settings;
    } catch {
        return {};
    }
};

export const guestSettings = (page: Window = window): Settings | null => (
    page.parent !== page && isLockedPage({origin: page.origin, protocol: page.location.protocol}) ?
        settingsFromName(page.name) : null
);

type Address = Pick<Location, 'pathname' | 'search'>;
interface Change {
    initial: string | null;
    current: string | null;
}
const changes = new WeakMap<Address, Map<string, Change>>();

export const rememberOptionChanges = (address: Address, next: URLSearchParams): void => {
    const before = new URLSearchParams(address.search);
    const changed = changes.get(address) ?? new Map<string, Change>();
    for (const key of SHARED_PARAMETERS) {
        const previous = before.get(key);
        const current = next.get(key);
        if (previous === current) continue;
        const last = changed.get(key);
        const initial = last?.current === previous ? last.initial : previous;
        if (initial === current) changed.delete(key);
        else changed.set(key, {initial, current});
    }
    if (changed.size) changes.set(address, changed);
    else changes.delete(address);
};

const nextProjectParameters = (address: Address): URLSearchParams => {
    const params = new URLSearchParams(address.search);
    for (const [key, {current, initial}] of changes.get(address) ?? []) {
        if (params.get(key) !== current) continue;
        if (initial === null) params.delete(key);
        else params.set(key, initial);
    }
    return params;
};

export const resetOptionChanges = (address: Address): URLSearchParams | null => {
    if (!changes.has(address)) return null;
    const params = nextProjectParameters(address);
    changes.delete(address);
    return params;
};

const sharedParameters = (current: URLSearchParams): URLSearchParams => {
    const kept = new URLSearchParams();
    for (const key of SHARED_PARAMETERS) {
        const value = current.get(key);
        if (value !== null) kept.set(key, value);
    }
    for (const key of ['locale', 'lang']) {
        for (const value of current.getAll(key)) {
            if (/^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,2}$/i.test(value)) kept.append(key, value);
        }
    }
    return kept;
};

export const editorParameters = (
    {protocol, search, hash}: Pick<Location, 'protocol' | 'search' | 'hash'> = location
): URLSearchParams => (
    protocol === 'blob:' && hash.startsWith('#?') ?
        sharedParameters(new URLSearchParams(hash.slice(1))) : new URLSearchParams(search)
);

export const lockedEditorAddress = (address: Address): string => {
    const query = sharedParameters(nextProjectParameters(address)).toString();
    return `${address.pathname}${query ? `?${query}` : ''}`;
};
