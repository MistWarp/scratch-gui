import {afterEach, describe, expect, jest, test} from '@jest/globals';
import {local} from '../../src/modules/storage';
import {Theme} from '../../src/lib/themes/index.js';
import {ACCENTS} from '../../src/lib/themes/accents.js';
import {applyGuiColors} from '../../src/lib/themes/guiHelpers.js';

const accents = Object.fromEntries(
    ACCENTS.map(({name, accent}) => [name.toLowerCase(), accent.guiColors['looks-secondary']])
);

const root = document.documentElement;
const color = () => root.style.getPropertyValue('--splash-color');
const start = (prefersDark = false) => {
    const media = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', {configurable: true, value: () => ({matches: prefersDark})});
    Object.assign(globalThis, {SPLASH_ACCENTS: accents});
    try {
        jest.isolateModules(() => {
            jest.requireActual('../../src/playground/project-splash');
        });
    } finally {
        Reflect.deleteProperty(globalThis, 'SPLASH_ACCENTS');
        if (media) Object.defineProperty(window, 'matchMedia', media);
        else Reflect.deleteProperty(window, 'matchMedia');
    }
};

describe('the first project loading screen', () => {
    afterEach(() => {
        for (const key of ['tw:theme', 'tw:custom-themes', 'mw:loader-settings', 'mw:accent-menu-bar']) local.remove(key);
        root.removeAttribute('style');
    });

    test('uses the saved accent and animation preference before the editor mounts', () => {
        local.writeJSON('tw:theme', {gui: 'dark', accent: 'blue'});
        local.writeJSON('mw:loader-settings', {showAnimation: false});
        start();
        expect(color()).toBe(accents.blue);
        expect(root.style.getPropertyValue('--splash-spinner')).toBe('none');
    });

    test.each([['yellow', 'light'], ['rotur', 'dark'], ['orange', 'midnight']])(
        'matches the editor contrast adjustment for %s on %s',
        (accent, gui) => {
            local.writeJSON('tw:theme', {accent, gui});
            start();
            const first = color();
            applyGuiColors(new Theme(accent, gui, 'three'));
            expect(first).toBe(root.style.getPropertyValue('--menu-bar-background'));
        }
    );

    test('uses the system appearance when the saved theme only names the accent', () => {
        local.writeJSON('tw:theme', {accent: 'rotur'});
        start(true);
        const first = color();
        applyGuiColors(new Theme('rotur', 'dark', 'three'));
        expect(first).toBe(root.style.getPropertyValue('--menu-bar-background'));
    });

    test('adjusts inline colours against the custom panel before the editor renders', () => {
        local.writeJSON('tw:theme', {inlineCustomTheme: {
            gui: 'dark', colors: {ui: {panel: '#ffffff'}}, accent: {primaryColor: '#ffcc00'}
        }});
        start();
        expect(color()).toBe('rgb(180, 144, 0)');
    });

    test('reads the selected theme from the saved list', () => {
        local.writeJSON('tw:theme', {isCustom: true, customThemeUuid: 'selected'});
        local.writeJSON('tw:custom-themes', [null,
            {uuid: 'other', accent: 'red'},
            {uuid: 'selected', accent: {primaryColor: '#336633'}}
        ]);
        start();
        expect(color()).toBe('#336633');
    });

    test('starts with the primary colour of an edited theme', () => {
        local.writeJSON('tw:theme', {inlineCustomTheme: {accent: {colors: [{color: '#126744'}]}}});
        start();
        expect(color()).toBe('#126744');
    });

    test('does not use arbitrary CSS from storage', () => {
        local.writeJSON('tw:theme', {inlineCustomTheme: {accent: {primaryColor: 'url(image)'}}});
        start();
        expect(color()).toBe('');
    });

    test('uses the plain menu colour when the accent is disabled', () => {
        local.writeString('mw:accent-menu-bar', 'false');
        local.writeJSON('tw:theme', {inlineCustomTheme: {gui: 'dark', accent: {primaryColor: '#336633'}}});
        start();
        expect(color()).toBe('#333');
    });
});
