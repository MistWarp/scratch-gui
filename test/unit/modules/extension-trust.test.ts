import {expect, test} from '@jest/globals';
import {codeRunningExtension, isGalleryUrl, isLockedPage, isReviewedUrl, playerEntry} from '../../../src/modules/extension-trust';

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

test('a page is locked only when the browser gave it no origin on the web', () => {
    expect(isLockedPage()).toBe(false);
    expect(isLockedPage({origin: 'null', protocol: 'https:'})).toBe(true);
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
