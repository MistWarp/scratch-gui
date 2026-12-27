import {expect, test} from '@jest/globals';
import {
    checkStoreExtension, codeRunningExtension, isGalleryUrl, isLockedPage, isReviewedUrl, playerEntry, storeExtensionId,
    storeExtensionVersion
} from '../../../src/modules/extension-trust';

const FEATURED = 'https://extensions.mistium.com/featured';

test('extensions that let a project run its own code are found however the address is written', () => {
    for (const url of [
        `${FEATURED}/EvalPlus.js`,
        `${FEATURED}/EvalPlus.js?1`,
        `${FEATURED}/EvalPlus.js#x`,
        `${FEATURED}/Eval%50lus.js`,
        `${FEATURED}//EvalPlus.js`,
        `${FEATURED}/x/..%2FEvalPlus.js`,
        `${FEATURED}/EvalPlus.js/`,
        ` ${FEATURED}/EvalPlus.js`
    ]) expect(codeRunningExtension(url)).toBe('EvalPlus');
    expect(codeRunningExtension(`${FEATURED}/Python.js`)).toBe('Python');
    expect(codeRunningExtension(`${FEATURED}/HTMLInputs.js`)).toBe('HTMLInputs');
    const ports = 'https://extensions.mistium.com/files/penguinmod';
    for (const name of ['JavaScript', 'Lambda', 'Prism']) {
        expect(codeRunningExtension(`${ports}/${name}.js`)).toBe(name);
    }
});

test('other extensions are not mistaken for them', () => {
    for (const url of ['https://example.com/EvalPlus.js', `${FEATURED}/Skins.js`, `${FEATURED}/a.js?EvalPlus.js`, 'patching', '', null, `${FEATURED}/%E0%A4%A.js`]) {
        expect(codeRunningExtension(url)).toBe(null);
    }
});

test('only the two galleries themselves count as galleries', () => {
    expect(isGalleryUrl('https://extensions.turbowarp.org/a.js')).toBe(true);
    expect(isGalleryUrl(`${FEATURED}/a.js`)).toBe(true);
    for (const url of [
        'http://extensions.turbowarp.org/a.js',
        'https://extensions.turbowarp.org.evil.example/a.js',
        'https://extensions.turbowarp.org@evil.example/a.js',
        'https://user@extensions.turbowarp.org/a.js',
        'data:text/javascript,1',
        'patching',
        null
    ]) expect(isGalleryUrl(url)).toBe(false);
});

test('only the featured part of the Mistium gallery counts as reviewed', () => {
    expect(isReviewedUrl('https://extensions.turbowarp.org/Lily/a.js')).toBe(true);
    expect(isReviewedUrl(`${FEATURED}/Async Skins.js`)).toBe(true);
    for (const url of [
        'https://extensions.mistium.com/files/penguinmod/XML.js',
        'https://extensions.mistium.com/unfeatured/a.js',
        `${FEATURED}/../files/a.js`,
        `${FEATURED}/..%2Ffiles%2Fa.js`,
        `${FEATURED}/..%5Cfiles%5Ca.js`,
        `${FEATURED}/a/b.js`,
        `${FEATURED}/`,
        'https://example.com/featured/a.js'
    ]) expect(isReviewedUrl(url)).toBe(false);
});

test('a store extension is judged by the version that loads', async () => {
    const address = (version: string) => `https://api.mistwarp.org/v1/extensions/python/${version}/python.js`;
    const get = (path: string) => {
        expect(path).toBe('/extensions/python');
        return Promise.resolve({
            extension: {name: 'Run code'},
            versions: [
                {version: '3', permissions: ['network']}, {version: '2', permissions: ['runs-code']}, {version: '1'}
            ]
        });
    };
    const check = async (version: string, ask = get) => {
        await checkStoreExtension(address(version), ask);
        return codeRunningExtension(address(version));
    };
    expect(codeRunningExtension(address('3'))).toBe('python');
    expect(await check('3', () => Promise.reject(new Error('offline')))).toBe('python');
    expect(await check('3')).toBe(null);
    expect(await check('3', () => Promise.reject(new Error('offline')))).toBe(null);
    for (const version of ['2', '1']) expect(await check(version)).toBe('Run code');
    expect(await check('9')).toBe('python');
});

test('only a published file in the store counts as the store', () => {
    const store = 'https://api.mistwarp.org/v1/extensions';
    expect(storeExtensionId(`${store}/clock/1.0/clock.js`)).toBe('clock');
    expect(storeExtensionVersion(`${store}/clock/1.0.12/clock.js`)).toBe('1.0.12');
    expect(storeExtensionVersion('https://example.com/clock/1.0/clock.js')).toBe(null);
    expect(isGalleryUrl(`${store}/clock/1.0/clock.js`)).toBe(true);
    for (const url of [
        `${store}/clock/1.0/other.js`,
        `${store}/clock/1.0/clock.js?x`,
        `${store}/clock/1.0/clock.js#x`,
        `${store}/clock/../../projects/1/clock.js`,
        `${store}/clock/1.0/%63lock.js`,
        'https://api.mistwarp.org/v1/projects/p1/extensions/abc/source',
        `https://evil.example/${store}/clock/1.0/clock.js`,
        'http://api.mistwarp.org/v1/extensions/clock/1.0/clock.js',
        null
    ]) {
        expect(storeExtensionId(url)).toBe(null);
        expect(isGalleryUrl(url)).toBe(false);
    }
});

test('a page is locked only when the browser gave it no origin on the web', () => {
    expect(isLockedPage()).toBe(false);
    expect(isLockedPage({origin: 'null', protocol: 'https:'})).toBe(true);
    expect(isLockedPage({origin: 'null', protocol: 'blob:'})).toBe(true);
    expect(isLockedPage({origin: 'https://mistwarp.org', protocol: 'blob:'})).toBe(false);
    expect(isLockedPage({origin: 'null', protocol: 'about:'})).toBe(false);
    expect(isLockedPage({origin: 'null', protocol: 'file:'})).toBe(false);
    expect(isLockedPage({origin: 'https://mistwarp.org', protocol: 'https:'})).toBe(false);
});

test('the player refuses to run on a page that holds an account', () => {
    const accounts = ['https://mistwarp.org', 'https://editor.mistwarp.org'];
    const enter = (origin: string, pathname: string, locked: boolean) => (
        playerEntry({origin, pathname, locked}, accounts)
    );
    expect(enter('https://mistwarp.org', '/embed', true)).toBe('run');
    expect(enter('https://mistwarp.org', '//embed', false)).toBe('move');
    expect(enter('https://editor.mistwarp.org', '/%65mbed', false)).toBe('move');
    expect(enter('https://mistwarp.org', '/embed', false)).toBe('stop');
    expect(enter('https://play.mistwarp.org', '/embed', false)).toBe('run');
});
