import {describe, expect, jest, test} from '@jest/globals';
import {
    canEmbedPage, canOpenPage, createExtensionAccess, downloadAction, extensionAccess
} from '../../../src/modules/extension-access';

const OWN = 'https://editor.mistwarp.org';

describe('withheld extensions', () => {
    test('each one is listed once, and a new project starts empty', () => {
        const access = createExtensionAccess();
        const listener = jest.fn();
        access.subscribe(listener);
        access.withhold({url: 'a', name: 'A'});
        access.withhold({url: 'a', name: 'A'});
        access.withhold({url: 'b', fromLink: true});
        expect(access.withheld().map(({url}) => url)).toEqual(['a', 'b']);
        expect(listener).toHaveBeenCalledTimes(2);
        access.beginProject();
        expect(access.withheld().map(({url}) => url)).toEqual(['b']);
        access.release('b');
        expect(access.isWithheld('b')).toBe(false);
        access.release('b');
        expect(listener).toHaveBeenCalledTimes(4);
    });

    test('one that a link also asked for outlives the project load', () => {
        const access = createExtensionAccess();
        access.withhold({url: 'a', name: 'A'});
        access.withhold({url: 'a', fromLink: true});
        access.withhold({url: 'a'});
        access.beginProject();
        expect(access.withheld()).toEqual([{url: 'a', name: null, fromLink: true}]);
    });

    test('belongs to one VM', () => {
        const vm = {};
        extensionAccess(vm).withhold({url: 'a'});
        expect(extensionAccess(vm).isWithheld('a')).toBe(true);
        expect(extensionAccess({}).isWithheld('a')).toBe(false);
    });
});

describe('where a project may send people', () => {
    test('it can embed other sites but nothing that shares the editor origin', () => {
        expect(canEmbedPage('https://example.com/', OWN)).toBe(true);
        expect(canEmbedPage('data:text/html,hello', OWN)).toBe(true);
        for (const url of [`${OWN}/x`, `blob:${OWN}/1`, 'javascript:alert(1)', 'file:///etc/passwd', 'nonsense']) {
            expect(canEmbedPage(url, OWN)).toBe(false);
        }
    });

    test('it can open web pages and apps but not local or script addresses', () => {
        for (const url of ['https://example.com/', 'mailto:a@example.com', 'steam://run/1']) {
            expect(canOpenPage(url)).toBe(true);
        }
        for (const url of [`blob:${OWN}/1`, 'data:text/html,x', 'javascript:alert(1)', 'nonsense']) {
            expect(canOpenPage(url)).toBe(false);
        }
    });

    test('a download never moves the editor to another site', () => {
        expect(downloadAction('data:,x', OWN)).toBe('allow');
        expect(downloadAction(`blob:${OWN}/1`, OWN)).toBe('allow');
        expect(downloadAction(`${OWN}/file.png`, OWN)).toBe('allow');
        expect(downloadAction('https://example.com/file.zip', OWN)).toBe('new-tab');
        expect(downloadAction('javascript:alert(1)', OWN)).toBe('deny');
        expect(downloadAction('nonsense', OWN)).toBe('deny');
    });
});
