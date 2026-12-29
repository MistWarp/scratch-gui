import type * as PaintHost from '../../../src/modules/paint-host';
import {expect, jest, test} from '@jest/globals';

const host = () => {
    jest.resetModules();
    localStorage.clear();
    return jest.requireActual<typeof PaintHost>('../../../src/modules/paint-host');
};

test('Paper follows the live mount, ignoring a stale cleanup even for the same scope', async () => {
    const {getPaper, attachPaper} = host();
    const first = {};
    const ready = getPaper();
    const release = attachPaper(first);
    expect(await ready).toBe(first);
    const cleanup = attachPaper(first);
    release();
    expect(await getPaper()).toBe(first);
    cleanup();
    const next = getPaper();
    const second = {};
    attachPaper(second);
    expect(await next).toBe(second);
});

test('addons wait for retry when the editor unmounts during the first import', async () => {
    const {getPaper, attachPaper} = host();
    const before = getPaper();
    const release = attachPaper({});
    const during = getPaper();
    release();
    await Promise.resolve();
    const recovered = {tools: [{}]};
    attachPaper(recovered);
    expect(await before).toBe(recovered);
    expect(await during).toBe(recovered);
});

test('new users start off and toggling does not persist activation', () => {
    const {getOnion, setOnion} = host();
    expect(getOnion().enabled).toBe(false);
    setOnion({enabled: true, previous: 3});
    expect(JSON.parse(localStorage.getItem('mw:onion-skinning') || '{}')).toMatchObject({default: false, previous: 3});
    expect(getOnion().enabled).toBe(true);
});

test('old disabled wins over enable by default and preserves subchoices', () => {
    const {getOnion, exportOnion, importOnion} = host();
    const legacy = {
        enabled: false,
        default: true,
        previous: 0,
        next: 4,
        opacityStep: 0,
        opacity: 40,
        layering: 'behind',
        mode: 'tint',
        beforeTint: '#ff2200',
        afterTint: '#449922'
    };
    localStorage.setItem('tw:addons', JSON.stringify({'onion-skinning': legacy}));
    expect(getOnion()).toEqual({...legacy, default: false});
    const backup = exportOnion();
    importOnion({enabled: true, settings: {default: true, next: 1200, beforeTint: 'invalid'}});
    expect(getOnion()).toMatchObject({enabled: true, next: 0, beforeTint: '#ff0000'});
    importOnion(backup);
    expect(getOnion()).toEqual({...legacy, default: false});
});

test('native values win over a previous default', () => {
    const {getOnion} = host();
    localStorage.setItem('tw:addons', JSON.stringify({'onion-skinning': {default: true}}));
    localStorage.setItem('mw:onion-skinning', JSON.stringify({default: false, opacity: 0}));
    expect(getOnion()).toMatchObject({enabled: false, opacity: 0});
});

test('a locked frame receives preferences between mounts without changing session activation', () => {
    const {getOnion, setOnion} = host();
    setOnion({enabled: true});
    localStorage.setItem('mw:onion-skinning', JSON.stringify({next: 3}));
    window.dispatchEvent(new Event('mw:onion-skinning-changed'));
    expect(getOnion()).toMatchObject({next: 3, enabled: true});
});
