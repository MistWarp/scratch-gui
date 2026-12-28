// Keep generic store and legacy migration coverage independent of retired UI addons.
jest.mock('../../../src/addons/generated/addon-manifests', () => ({
    __esModule: true,
    default: {
        ...jest.requireActual('../../../src/addons/generated/addon-manifests').default,
        'sample-settings': {
            enabledByDefault: true,
            dynamicDisable: true,
            settings: [
                {id: 'default', type: 'boolean', default: false},
                {id: 'next', type: 'integer', min: 0, max: 100, default: 0},
                {id: 'mode', type: 'select', default: 'merge', potentialValues: [{id: 'merge'}, {id: 'tint'}]},
                {id: 'beforeTint', type: 'color', default: '#FF0000'}
            ]
        },
        'cat-blocks': {enabledByDefault: false},
        'clones': {enabledByDefault: false},
        'mute-project': {enabledByDefault: true},
        'remove-curved-stage-border': {enabledByDefault: false},
        'tw-remove-backpack': {enabledByDefault: false}
    }
}));

import SettingStore from '../../../src/addons/settings-store';
import upstreamMeta from '../../../src/addons/generated/upstream-meta.json';

class LocalStorageShim {
    constructor () {
        this.storage = Object.create(null);
    }
    getItem (key) {
        return this.storage[key];
    }
    setItem (key, value) {
        this.storage[key] = value.toString();
    }
}

Object.defineProperty(global, 'localStorage', {
    value: new LocalStorageShim(),
    writable: true,
    configurable: true
});

beforeEach(() => {
    global.localStorage = new LocalStorageShim();
});

const lightTheme = {
    isDark: () => false
};

const darkTheme = {
    isDark: () => true
};

test('enabled, event', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    expect(store.getAddonEnabled('editor-devtools')).toBe(true);
    expect('enabled' in store.store['editor-devtools']).toBe(false);
    store.setAddonEnabled('editor-devtools', false);
    expect(store.getAddonEnabled('editor-devtools')).toBe(false);
    expect('enabled' in store.store['editor-devtools']).toBe(true);
    store.setAddonEnabled('editor-devtools', true);
    store.setAddonEnabled('cat-blocks', true);
    expect('enabled' in store.store['cat-blocks']).toBe(true);
    store.setAddonEnabled('cat-blocks', null);
    expect('enabled' in store.store['cat-blocks']).toBe(false);
    expect(fn).toHaveBeenCalledTimes(4);
    expect(fn.mock.calls[0][0].detail.addonId).toBe('editor-devtools');
    expect(fn.mock.calls[0][0].detail.settingId).toBe('enabled');
    expect(fn.mock.calls[0][0].detail.value).toBe(false);
    expect(fn.mock.calls[1][0].detail.addonId).toBe('editor-devtools');
    expect(fn.mock.calls[1][0].detail.settingId).toBe('enabled');
    expect(fn.mock.calls[1][0].detail.value).toBe(true);
    expect(fn.mock.calls[2][0].detail.addonId).toBe('cat-blocks');
    expect(fn.mock.calls[2][0].detail.settingId).toBe('enabled');
    expect(fn.mock.calls[2][0].detail.value).toBe(true);
    expect(fn.mock.calls[3][0].detail.addonId).toBe('cat-blocks');
    expect(fn.mock.calls[3][0].detail.settingId).toBe('enabled');
    expect(fn.mock.calls[3][0].detail.value).toBe(false);
});

test('settings, event, default values', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    expect(store.getAddonSetting('sample-settings', 'default')).toBe(false);
    expect('default' in store.store['sample-settings']).toBe(false);
    store.addEventListener('setting-changed', fn);
    store.setAddonSetting('sample-settings', 'default', true);
    expect(store.getAddonSetting('sample-settings', 'default')).toBe(true);
    expect('default' in store.store['sample-settings']).toBe(true);
    store.setAddonSetting('sample-settings', 'default', null);
    expect('default' in store.store['sample-settings']).toBe(false);
    expect(store.getAddonSetting('sample-settings', 'default')).toBe(false);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls[0][0].detail.addonId).toBe('sample-settings');
    expect(fn.mock.calls[0][0].detail.settingId).toBe('default');
    expect(fn.mock.calls[0][0].detail.value).toBe(true);
    expect(fn.mock.calls[1][0].detail.addonId).toBe('sample-settings');
    expect(fn.mock.calls[1][0].detail.settingId).toBe('default');
    expect(fn.mock.calls[1][0].detail.value).toBe(false);
});

test('no actual change emits no event', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    for (let i = 0; i < 5; i++) store.setAddonEnabled('cat-blocks', true);
    expect(fn).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) store.setAddonEnabled('cat-blocks', false);
    expect(fn).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 5; i++) store.setAddonSetting('sample-settings', 'default', true);
    expect(fn).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 5; i++) store.setAddonSetting('sample-settings', 'default', false);
    expect(fn).toHaveBeenCalledTimes(4);
});

test('changing enabled throws on unknown addons', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    expect(() => store.setAddonEnabled('egriohergoijergijregojiergdfoijre', true)).toThrow();
    expect(fn).toHaveBeenCalledTimes(0);
});

test('changing settings throws on unknown settings', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    expect(() => store.setAddonSetting('sample-settings', 'sdlkjfslkdjfljksd', true)).toThrow();
    expect(() => store.setAddonSetting('ergfoijgi', 'sdflkjsfdlkj', true)).toThrow();
    expect(fn).toHaveBeenCalledTimes(0);
});

test('changing enabled throws on invalid values', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    expect(() => store.setAddonEnabled('cat-blocks', 'sdfjlksdflk')).toThrow();
    expect(() => store.setAddonEnabled('cat-blocks', 0)).toThrow();
    expect(() => store.setAddonEnabled('cat-blocks', [])).toThrow();
    expect(() => store.setAddonEnabled('cat-blocks', {})).toThrow();
    expect(fn).toHaveBeenCalledTimes(0);
});

test('changing settings checks value validity and throws', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    // boolean
    expect(() => store.setAddonSetting('sample-settings', 'default', '#abcdef')).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'default', [])).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'default', {})).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'default', '')).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'default', 1)).toThrow();
    // integer
    expect(() => store.setAddonSetting('sample-settings', 'next', '#abcdef')).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'next', [])).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'next', {})).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'next', '')).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'next', '3')).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'next', false)).toThrow();
    // select
    expect(() => store.setAddonSetting('sample-settings', 'mode', '#abcdef')).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'mode', [])).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'mode', {})).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'mode', '')).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'mode', false)).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'mode', 1)).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'mode', 'tint')).not.toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'mode', 'merge')).not.toThrow();
    // color
    expect(() => store.setAddonSetting('sample-settings', 'beforeTint', '#abcdef')).not.toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'beforeTint', '#abcDE1')).not.toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'beforeTint', [])).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'beforeTint', {})).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'beforeTint', '')).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'beforeTint', false)).toThrow();
    expect(() => store.setAddonSetting('sample-settings', 'beforeTint', 1)).toThrow();
    expect(fn).toHaveBeenCalledTimes(4);
});

test('colors with alpha channel', () => {
    const store = new SettingStore();
    store.setAddonSetting('sample-settings', 'beforeTint', '#123456');
    expect(store.getAddonSetting('sample-settings', 'beforeTint')).toBe('#123456');
    store.setAddonSetting('sample-settings', 'beforeTint', '#234567ff');
    expect(store.getAddonSetting('sample-settings', 'beforeTint')).toBe('#234567');
    store.setAddonSetting('sample-settings', 'beforeTint', '#abc67800');
    expect(store.getAddonSetting('sample-settings', 'beforeTint')).toBe('#abc678');
    store.import({
        addons: {
            'sample-settings': {
                settings: {
                    beforeTint: '#56789aff'
                }
            }
        }
    });
    expect(store.getAddonSetting('sample-settings', 'beforeTint')).toBe('#56789a');
});

test('reset does not change enabled', () => {
    const store = new SettingStore();
    store.setAddonEnabled('cat-blocks', true);
    store.resetAddon('cat-blocks');
    expect(store.getAddonEnabled('cat-blocks')).toBe(true);
});

test('reset settings, event', () => {
    const store = new SettingStore();
    store.setAddonSetting('sample-settings', 'default', true);
    store.setAddonSetting('sample-settings', 'next', 3);
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    store.resetAddon('sample-settings');
    expect(store.getAddonSetting('sample-settings', 'default')).toBe(false);
    expect(store.getAddonSetting('sample-settings', 'next')).toBe(0);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls[0][0].detail.addonId).toBe('sample-settings');
    expect(fn.mock.calls[0][0].detail.settingId).toBe('default');
    expect(fn.mock.calls[0][0].detail.value).toBe(false);
    expect(fn.mock.calls[1][0].detail.addonId).toBe('sample-settings');
    expect(fn.mock.calls[1][0].detail.settingId).toBe('next');
    expect(fn.mock.calls[1][0].detail.value).toBe(0);
});

test('reset all addons', () => {
    const store = new SettingStore();
    store.setAddonEnabled('cat-blocks', true);
    store.setAddonSetting('sample-settings', 'default', true);
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    store.resetAllAddons();
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls.map(call => call[0].detail)).toEqual(expect.arrayContaining([
        {addonId: 'cat-blocks', settingId: 'enabled', value: false, reloadRequired: true},
        {addonId: 'sample-settings', settingId: 'default', value: false, reloadRequired: true}
    ]));
});

test('apply preset', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    store.setAddonSetting('editor-theme3', 'motion-color', '#abcdef');
    store.applyAddonPreset('editor-theme3', 'original');
    expect(fn.mock.calls.length).toBeGreaterThan(5);
    expect(store.getAddonSetting('editor-theme3', 'motion-color')).toBe('#4a6cd4');
    // TODO: test that settings not specified in the preset don't change
});

test('unknown preset throws', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    store.addEventListener('setting-changed', fn);
    expect(() => store.applyAddonPreset('alksdfjlksdf', 'jksdflkjsdf')).toThrow();
    expect(() => store.applyAddonPreset('editor-theme3', 'jksdflkjsdf')).toThrow();
    expect(fn).toHaveBeenCalledTimes(0);
});

test('export core', () => {
    const store = new SettingStore();
    const exported = store.export({theme: lightTheme});
    expect(exported.core.version).toMatch(/tw/);
    expect(exported.core.lightTheme).toBe(true);
    const dark = store.export({theme: darkTheme});
    expect(dark.core.lightTheme).toBe(false);
});

test('export settings', () => {
    const store = new SettingStore();
    let exported = store.export({theme: lightTheme});
    expect(exported.addons['remove-sprite-confirm'].enabled).toBe(false);
    expect(exported.addons['remove-sprite-confirm'].settings).toEqual({});
    expect(exported.addons['sample-settings'].enabled).toBe(true);
    expect(exported.addons['sample-settings'].settings.default).toEqual(false);
    store.setAddonEnabled('remove-sprite-confirm', true);
    store.setAddonSetting('sample-settings', 'default', true);
    exported = store.export({theme: lightTheme});
    expect(exported.addons['remove-sprite-confirm'].enabled).toBe(true);
    expect(exported.addons['remove-sprite-confirm'].settings).toEqual({});
    expect(exported.addons['sample-settings'].enabled).toBe(true);
    expect(exported.addons['sample-settings'].settings.default).toEqual(true);
});

test('export theme', () => {
    const store = new SettingStore();
    const exported = store.export({theme: lightTheme});
    expect(exported.core.lightTheme).toBe(true);
    const exported2 = store.export({theme: darkTheme});
    expect(exported2.core.lightTheme).toBe(false);
});

test('import, event', () => {
    const store = new SettingStore();
    store.setAddonEnabled('sample-settings', false);
    store.setAddonSetting('sample-settings', 'next', 5);
    const newStore = new SettingStore();
    newStore.setAddonSetting('sample-settings', 'next', 10);
    const fn = jest.fn();
    newStore.addEventListener('setting-changed', fn);
    newStore.import(store.export({theme: lightTheme}));
    expect(newStore.getAddonEnabled('sample-settings')).toBe(false);
    expect(newStore.getAddonSetting('sample-settings', 'next')).toBe(5);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls[0][0].detail.addonId).toBe('sample-settings');
    expect(fn.mock.calls[0][0].detail.settingId).toBe('enabled');
    expect(fn.mock.calls[0][0].detail.value).toBe(false);
    expect(fn.mock.calls[1][0].detail.addonId).toBe('sample-settings');
    expect(fn.mock.calls[1][0].detail.settingId).toBe('next');
    expect(fn.mock.calls[1][0].detail.value).toBe(5);
});

test('export is identical after import', () => {
    const store = new SettingStore();
    const fn = jest.fn();
    const exported = store.export({theme: lightTheme});
    store.import(exported);
    expect(fn).toHaveBeenCalledTimes(0);
    expect(store.export({theme: lightTheme})).toEqual(exported);
});

test('import format', () => {
    const store = new SettingStore();
    store.setAddonEnabled('cat-blocks', true);
    store.import({
        core: {
            version: 'lksd',
            lightTheme: false
        },
        addons: {
            'sample-settings': {
                enabled: false,
                settings: {
                    next: 7
                }
            }
        }
    });
    expect(store.getAddonEnabled('sample-settings')).toBe(false);
    expect(store.getAddonSetting('sample-settings', 'next')).toBe(7);
    expect(store.getAddonEnabled('cat-blocks')).toBe(true);
});

test('invalid imports', () => {
    const store = new SettingStore();
    expect(() => store.import({
        addons: {}
    })).not.toThrow();
    expect(() => store.import({
        addons: {
            'sample-settings': {
                enabled: false,
                settings: {
                    dsjfokosdfj: 5
                }
            }
        }
    })).not.toThrow();
    expect(() => store.import({
        addons: {
            grfdjiklk: {
                enabled: true,
                settings: {}
            }
        }
    })).not.toThrow();
    expect(() => store.import({
        addons: {
            'sample-settings': {
                enabled: '4',
                settings: {
                    default: '3'
                }
            }
        }
    })).not.toThrow();
    expect(store.getAddonEnabled('sample-settings')).toBe(false);
    expect(store.getAddonSetting('sample-settings', 'default')).toBe(false);
});

test('local storage', () => {
    const store = new SettingStore();
    store.setAddonEnabled('cat-blocks', true);
    store.setAddonSetting('sample-settings', 'default', true);
    const newStore = new SettingStore();
    newStore.readLocalStorage();
    expect(newStore.store).toEqual(store.store);
});

test('local storage is resistent to errors', () => {
    global.localStorage = new LocalStorageShim();
    const store = new SettingStore();
    localStorage.getItem = () => {
        throw new Error(':(');
    };
    store.readLocalStorage();
    localStorage.getItem = () => 'eoiru4jtg)(R(';
    store.readLocalStorage();
    localStorage.setItem = () => {
        throw new Error(':(');
    };
    store.setAddonEnabled('cat-blocks', true);
    // eslint-disable-next-line no-undefined
    global.localStorage = undefined;
    store.readLocalStorage();
    store.setAddonEnabled('cat-blocks', false);
});

test('setStore diffing', () => {
    const settingsStore = new SettingStore();
    const pageStore = new SettingStore();
    settingsStore.setAddonEnabled('editor-devtools', false);
    pageStore.setAddonEnabled('editor-devtools', false);
    const fn = jest.fn();
    pageStore.addEventListener('addon-changed', fn);
    pageStore.setStore(settingsStore.store);
    expect(fn).toHaveBeenCalledTimes(0);
    settingsStore.setAddonEnabled('editor-devtools', true);
    settingsStore.setAddonSetting('sample-settings', 'next', 10);
    pageStore.setStore(settingsStore.store);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls[0][0].detail.addonId).toBe('editor-devtools');
    expect(fn.mock.calls[1][0].detail.addonId).toBe('sample-settings');
});

test('setStore dynamic enable/disable', () => {
    const settingsStore = new SettingStore();
    const pageStore = new SettingStore();
    settingsStore.setAddonEnabled('block-palette-icons', false);
    pageStore.setStore(settingsStore.store);
    const fn = jest.fn();
    pageStore.addEventListener('addon-changed', fn);
    settingsStore.setAddonEnabled('block-palette-icons', true);
    pageStore.setStore(settingsStore.store);
    expect(fn.mock.calls[0][0].detail.addonId).toBe('block-palette-icons');
    expect(fn.mock.calls[0][0].detail.dynamicEnable).toBe(true);
    expect(fn.mock.calls[0][0].detail.dynamicDisable).toBe(false);
    settingsStore.setAddonEnabled('block-palette-icons', false);
    pageStore.setStore(settingsStore.store);
    expect(fn.mock.calls[1][0].detail.addonId).toBe('block-palette-icons');
    expect(fn.mock.calls[1][0].detail.dynamicEnable).toBe(false);
    expect(fn.mock.calls[1][0].detail.dynamicDisable).toBe(true);
});

test('setStore weird values', () => {
    const settingsStore = new SettingStore();
    expect(settingsStore.getAddonEnabled('block-switching')).toBe(true);
    settingsStore.setAddonEnabled('block-switching', false);
    settingsStore.setAddonEnabled('clones', true);
    settingsStore.setStore({
        'invalid0': {},
        'invalid1': null,
        'block-switching': null
    });
    expect(settingsStore.getAddonEnabled('block-switching')).toBe(false);
});

test('resetting an addon through setStore', () => {
    const store = new SettingStore();
    expect(store.getAddonSetting('custom-block-shape', 'paddingSize')).toBe(100);
    store.setAddonSetting('custom-block-shape', 'paddingSize', 50);
    expect(store.getAddonSetting('custom-block-shape', 'paddingSize')).toBe(50);
    const store2 = new SettingStore();
    store.setStore(store2.store);
    expect(store.getAddonSetting('custom-block-shape', 'paddingSize')).toBe(100);
});

test('setStoreWithVersionCheck', () => {
    const store = new SettingStore();
    store.setStore = jest.fn();
    store.setStoreWithVersionCheck({
        store: '1234',
        version: upstreamMeta.commit
    });
    expect(store.setStore).toHaveBeenCalledTimes(1);
    expect(store.setStore).toHaveBeenCalledWith('1234');
    store.setStore = jest.fn();
    store.setStoreWithVersionCheck({
        store: '1234',
        version: 'something invalid'
    });
    expect(store.setStore).toHaveBeenCalledTimes(0);
});

test('parseUrlParameter', () => {
    const store = new SettingStore();
    expect(store.getAddonEnabled('block-switching')).toBe(true);
    expect(store.getAddonEnabled('mute-project')).toBe(true);
    expect(store.getAddonEnabled('remove-curved-stage-border')).toBe(false);
    expect(store.remote).toBe(false);
    store.parseUrlParameter('block-switching,remove-curved-stage-border,,invalid addon??43t987(*&$');
    expect(store.getAddonEnabled('block-switching')).toBe(true);
    expect(store.getAddonEnabled('mute-project')).toBe(false);
    expect(store.getAddonEnabled('remove-curved-stage-border')).toBe(true);
    expect(store.remote).toBe(true);
});

test('Settings migration 1 -> 2', () => {
    const store = new SettingStore();

    // eslint-disable-next-line max-len
    global.localStorage.getItem = () => `{"_":1,"tw-project-info":{"enabled":false},"tw-interface-customization":{"enabled":false,"removeFeedback":true,"removeBackpack":true}}`;
    store.readLocalStorage();
    expect(store.getAddonEnabled('tw-remove-backpack')).toBe(false);

    // eslint-disable-next-line max-len
    global.localStorage.getItem = () => `{"_":1,"tw-project-info":{"enabled":true},"tw-interface-customization":{"enabled":true,"removeFeedback":true,"removeBackpack":true}}`;
    store.readLocalStorage();
    expect(store.getAddonEnabled('tw-remove-backpack')).toBe(true);
});

test('Settings migration 2 -> 3', () => {
    const store = new SettingStore();

    global.localStorage.getItem = () => JSON.stringify({
        '_': 2,
        'hide-flyout': {
            enabled: true
        }
    });
    store.readLocalStorage();
    expect(store.getAddonSetting('hide-flyout', 'toggle')).toBe('hover');
});

test('Settings migration 3 -> 4', () => {
    const store = new SettingStore();

    global.localStorage.getItem = () => JSON.stringify({
        _: 3
    });
    store.readLocalStorage();
    expect(store.getAddonEnabled('editor-devtools')).toBe(true);

    global.localStorage.getItem = () => JSON.stringify({
        '_': 3,
        'editor-devtools': {
            enabled: false
        }
    });
    store.readLocalStorage();
    expect(store.getAddonEnabled('editor-devtools')).toBe(false);
});

test('if', () => {
    const store = new SettingStore();
    store.setAddonEnabled('editor-devtools', true);
    store.setAddonEnabled('sample-settings', false);
    store.setAddonSetting('editor-theme3', 'motion-color', '#000000');
    store.setAddonSetting('editor-theme3', 'looks-color', '#FFFFFF');

    // eslint-disable-next-line no-undefined
    expect(store.evaluateCondition('editor-theme3', undefined)).toBe(true);
    expect(store.evaluateCondition('editor-theme3', null)).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {})).toBe(true);

    expect(store.evaluateCondition('editor-theme3', {
        addonEnabled: ['sample-settings']
    })).toBe(false);
    expect(store.evaluateCondition('editor-theme3', {
        addonEnabled: 'sample-settings'
    })).toBe(false);
    expect(store.evaluateCondition('editor-theme3', {
        addonEnabled: ['editor-devtools']
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        addonEnabled: 'editor-devtools'
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        addonEnabled: ['editor-devtools', 'sample-settings']
    })).toBe(true);

    expect(store.evaluateCondition('editor-theme3', {
        settings: {}
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'motion-color': '#000000'
        }
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'looks-color': '#FFFFFF'
        }
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'looks-color': '#FFFFFE'
        }
    })).toBe(false);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'motion-color': '#000000',
            'looks-color': '#FFFFFF'
        }
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'motion-color': '#000001',
            'looks-color': '#FFFFFF'
        }
    })).toBe(false);

    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'looks-color': ['#FFFFFF']
        }
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'looks-color': ['#FFFFFE', '#FFFFFF']
        }
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'looks-color': ['#FFFFFF', '#FFFFFE']
        }
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'looks-color': ['#FFFFFE']
        }
    })).toBe(false);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'looks-color': ['#FFFFFE', '#FFFFFD']
        }
    })).toBe(false);
    expect(store.evaluateCondition('editor-theme3', {
        settings: {
            'looks-color': []
        }
    })).toBe(false);

    expect(store.evaluateCondition('editor-theme3', {
        addonEnabled: ['editor-devtools'],
        settings: {
            'motion-color': '#000000'
        }
    })).toBe(true);
    expect(store.evaluateCondition('editor-theme3', {
        addonEnabled: ['sample-settings'],
        settings: {
            'motion-color': '#000000'
        }
    })).toBe(false);
    expect(store.evaluateCondition('editor-theme3', {
        addonEnabled: ['editor-devtools'],
        settings: {
            'motion-color': '#000001'
        }
    })).toBe(false);
    expect(store.evaluateCondition('editor-theme3', {
        addonEnabled: ['sample-settings'],
        settings: {
            'motion-color': '#000001'
        }
    })).toBe(false);
});

test('Settings migration 4 -> 5', () => {
    const store = new SettingStore();

    // implied default settings
    global.localStorage.getItem = () => JSON.stringify({
        _: 4
    });
    store.readLocalStorage();
    expect(store.getAddonSetting('fullscreen', 'toolbar')).toBe('show');

    // also implied default settings
    global.localStorage.getItem = () => JSON.stringify({
        _: 4,
        fullscreen: {}
    });
    store.readLocalStorage();
    expect(store.getAddonSetting('fullscreen', 'toolbar')).toBe('show');

    // explicit default settings
    global.localStorage.getItem = () => JSON.stringify({
        _: 4,
        fullscreen: {
            hideToolbar: false
        }
    });
    store.readLocalStorage();
    expect(store.getAddonSetting('fullscreen', 'toolbar')).toBe('show');

    // explicit hide, implied default hover setting
    global.localStorage.getItem = () => JSON.stringify({
        _: 4,
        fullscreen: {
            hideToolbar: true
        }
    });
    store.readLocalStorage();
    expect(store.getAddonSetting('fullscreen', 'toolbar')).toBe('hover');

    // explicit hide and default hover
    global.localStorage.getItem = () => JSON.stringify({
        _: 4,
        fullscreen: {
            hideToolbar: true,
            hoverToolbar: true
        }
    });
    store.readLocalStorage();
    expect(store.getAddonSetting('fullscreen', 'toolbar')).toBe('hover');

    // explicit hide, no hover
    global.localStorage.getItem = () => JSON.stringify({
        _: 4,
        fullscreen: {
            hideToolbar: true,
            hoverToolbar: false
        }
    });
    store.readLocalStorage();
    expect(store.getAddonSetting('fullscreen', 'toolbar')).toBe('hide');
});

test('saving keeps settings of addons that were retired into native features', () => {
    localStorage.setItem('tw:addons', JSON.stringify({
        '_': 5,
        'tw-disable-restore-points': {enabled: true},
        'vol-slider': {enabled: true, defaultVolume: 40},
        'mute-project': {enabled: false}
    }));
    const store = new SettingStore();
    store.readLocalStorage();

    store.setAddonEnabled('mute-project', true);

    const saved = JSON.parse(localStorage.getItem('tw:addons'));
    expect(saved['tw-disable-restore-points']).toEqual({enabled: true});
    expect(saved['vol-slider']).toEqual({enabled: true, defaultVolume: 40});
    expect(saved['mute-project'].enabled).toBe(true);
});

test('custom input insertion survives a legacy import and a native backup', () => {
    const store = new SettingStore();
    const preference = 'mw:reorder-custom-inputs:InsertInputsAfter';
    const id = 'reorder-custom-inputs';
    const backup = () => store.export({theme: lightTheme}).addons[id];
    localStorage.setItem('tw:addons', JSON.stringify({[id]: {enabled: true, InsertInputsAfter: true}}));
    expect(backup().settings.InsertInputsAfter).toBe(true);
    expect(localStorage.getItem(preference)).toBe('true');
    localStorage.setItem(preference, 'false');
    expect(backup().settings.InsertInputsAfter).toBe(false);
    store.import({addons: {[id]: {enabled: true, settings: {InsertInputsAfter: true}}}});
    expect(backup().settings.InsertInputsAfter).toBe(true);
    store.import({addons: {[id]: {settings: {InsertInputsAfter: 'false'}}}});
    expect(backup().settings.InsertInputsAfter).toBe(true);
});

test('disabled legacy input insertion stays off', () => {
    const entry = {enabled: false, InsertInputsAfter: true};
    localStorage.setItem('tw:addons', JSON.stringify({'reorder-custom-inputs': entry}));
    const backup = new SettingStore().export({theme: lightTheme});
    expect(backup.addons['reorder-custom-inputs'].settings.InsertInputsAfter).toBe(false);
});

test('costume color layout imports and exports the previous picker setting', () => {
    const store = new SettingStore();
    const id = '2d-color-picker';
    const read = () => store.export({theme: lightTheme}).addons[id];
    expect(read().enabled).toBe(false);
    store.import({addons: {[id]: {enabled: true, settings: {}}}});
    expect(read()).toEqual({enabled: true, settings: {}});
    store.import({addons: {[id]: {enabled: 'false'}}});
    expect(read().enabled).toBe(true);
    store.import({addons: {[id]: {enabled: false, settings: {}}}});
    expect(read().enabled).toBe(false);
});

test('native onion settings accept an older backup and round-trip both tints', () => {
    const store = new SettingStore();
    const settings = {default: true, next: 2, beforeTint: '#ff8800ff', afterTint: '#3377ff', opacityStep: 0};
    store.import({addons: {'onion-skinning': {enabled: false, settings}}});
    expect(store.export({theme: lightTheme}).addons['onion-skinning'].settings).toMatchObject({
        default: false, next: 2, beforeTint: '#ff8800', afterTint: '#3377ff', opacityStep: 0
    });
});
