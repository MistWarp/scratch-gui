import {afterEach, describe, expect, jest, test} from '@jest/globals';
import {local} from '../../src/modules/storage';

const root = document.documentElement;
const color = () => root.style.getPropertyValue('--splash-color');
const start = () => {
    jest.isolateModules(() => {
        jest.requireActual('../../src/playground/project-splash');
    });
};

describe('the first project loading screen', () => {
    afterEach(() => {
        for (const key of ['tw:theme', 'tw:custom-themes', 'mw:loader-settings', 'mw:accent-menu-bar']) local.remove(key);
        root.style.removeProperty('--splash-color');
        root.style.removeProperty('--splash-blocks');
        delete root.dataset.splashAccent;
    });

    test('uses the saved accent and animation preference before the editor mounts', () => {
        local.writeJSON('tw:theme', {accent: 'blue'});
        local.writeJSON('mw:loader-settings', {showAnimation: false});
        start();
        expect(root.dataset.splashAccent).toBe('blue');
        expect(root.style.getPropertyValue('--splash-blocks')).toBe('none');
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
