import {describe, expect, jest, test} from '@jest/globals';
import {
    PROJECT_CODE, canEmbedPage, canOpenPage, chooseExtension, createExtensionAccess, downloadAction, extensionAccess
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
        access.beginProject(({fromLink}) => fromLink);
        expect(access.withheld().map(({url}) => url)).toEqual(['b']);
        access.release('b');
        expect(access.isWithheld('b')).toBe(false);
        access.release('b');
        expect(listener).toHaveBeenCalledTimes(4);
        access.withhold({url: 'b', fromLink: true});
        access.beginProject();
        expect(access.withheld()).toEqual([]);
    });

    test('one the project wants is never described as coming from the link', () => {
        const access = createExtensionAccess();
        access.withhold({url: 'a', fromLink: true});
        access.withhold({url: 'a', name: 'A'});
        expect(access.withheld()).toEqual([{url: 'a', name: 'A', fromLink: false}]);
        access.withhold({url: 'a', fromLink: true});
        expect(access.withheld()).toEqual([{url: 'a', name: 'A', fromLink: false}]);
        access.withhold({url: 'b', source: 'copy of b'});
        expect(access.withheld()[1]).toEqual({url: 'b', name: null, fromLink: false, source: 'copy of b'});
        access.withhold({url: 'a', source: 'copy of a'});
        expect(access.withheld()[0]).toEqual({url: 'a', name: 'A', fromLink: false, source: 'copy of a'});
    });

    test('belongs to one VM', () => {
        const vm = {};
        extensionAccess(vm).withhold({url: 'a'});
        expect(extensionAccess(vm).isWithheld('a')).toBe(true);
        expect(extensionAccess({}).isWithheld('a')).toBe(false);
    });
});

describe('extensions someone picks themselves', () => {
    const makeVM = () => ({extensionManager: {setProjectCodeAllowed: jest.fn()}});

    test('Patching turns JavaScript on, other extensions do not', () => {
        const vm = makeVM();
        expect(chooseExtension(vm, 'pen')).toBe(true);
        expect(vm.extensionManager.setProjectCodeAllowed).not.toHaveBeenCalled();
        expect(chooseExtension(vm, 'patching')).toBe(true);
        expect(vm.extensionManager.setProjectCodeAllowed).toHaveBeenCalledWith(true);
    });

    test('one the project already wanted brings the notice back instead', () => {
        const vm = makeVM();
        const listener = jest.fn();
        extensionAccess(vm).withhold({url: PROJECT_CODE});
        extensionAccess(vm).subscribe(listener);
        expect(chooseExtension(vm, 'patching')).toBe(false);
        expect(listener).toHaveBeenCalledTimes(1);
        expect(vm.extensionManager.setProjectCodeAllowed).not.toHaveBeenCalled();
    });

    test('Patching added during a live session leaves JavaScript off', () => {
        const vm = makeVM();
        expect(chooseExtension(vm, 'patching', {live: true})).toBe(true);
        expect(vm.extensionManager.setProjectCodeAllowed).not.toHaveBeenCalled();
        expect(extensionAccess(vm).isWithheld(PROJECT_CODE)).toBe(true);
    });
});

describe('choosing an extension where the editor can be locked', () => {
    const evalPlus = 'https://extensions.mistium.com/featured/EvalPlus.js';
    const makeVM = () => ({extensionManager: {setProjectCodeAllowed: jest.fn()}});

    test('a live session makes no difference', () => {
        const vm = makeVM();
        expect(chooseExtension(vm, 'patching', {live: true, canLock: true})).toBe(false);
        expect(extensionAccess(vm).isWithheld(PROJECT_CODE)).toBe(true);
    });

    test.each([['patching', PROJECT_CODE], [evalPlus, evalPlus]])('%s is held back for the locked editor', (url, held) => {
        const vm = makeVM();
        expect(chooseExtension(vm, url, {canLock: true})).toBe(false);
        expect(extensionAccess(vm).isWithheld(held)).toBe(true);
        expect(vm.extensionManager.setProjectCodeAllowed).not.toHaveBeenCalled();
    });

    test('one from an unknown address is held back too, and only where the editor can be locked', () => {
        const url = 'https://example.com/a.js';
        const vm = makeVM();
        expect(chooseExtension(vm, url, {canLock: true, isTrusted: false})).toBe(false);
        expect(extensionAccess(vm).isWithheld(url)).toBe(true);
        expect(chooseExtension(makeVM(), url, {isTrusted: false})).toBe(true);
    });

    test('a reviewed extension loads as usual', () => {
        expect(chooseExtension(makeVM(), 'https://extensions.turbowarp.org/files.js', {canLock: true})).toBe(true);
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

    test('of the MistWarp sites it can embed only the player', () => {
        const sites = ['https://mistwarp.org', OWN];
        expect(canEmbedPage('https://mistwarp.org/123/embed', OWN, sites)).toBe(true);
        expect(canEmbedPage('https://mistwarp.org/account-frame', OWN, sites)).toBe(false);
        expect(canEmbedPage('https://mistwarp.org/', OWN, sites)).toBe(false);
        expect(canEmbedPage(`${OWN}/embed`, OWN, sites)).toBe(false);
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
        expect(downloadAction('data:,x')).toBe('allow');
        expect(downloadAction(`blob:${OWN}/1`)).toBe('allow');
        expect(downloadAction(`${OWN}/file.png`)).toBe('new-tab');
        expect(downloadAction('https://example.com/file.zip')).toBe('new-tab');
        expect(downloadAction('javascript:alert(1)')).toBe('deny');
        expect(downloadAction('nonsense')).toBe('deny');
    });
});
