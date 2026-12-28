import {afterEach, expect, jest, test} from '@jest/globals';
import {markOpened} from '../../src/lib/after-opening.js';
import loadOnce from '../../src/lib/engine-parts/load-once.js';
import {compile, internals} from '../../src/lib/engine-parts/compiler.js';
import {extensions, sb1, sb2, validateProject} from '../../src/lib/engine-parts/index.js';
import {prepareToOpenProject} from '../../src/lib/engine-parts/prepare.js';
import engineParts from 'scratch-vm/src/parts';
import compilerParts from 'scratch-vm/src/compiler/parts';

afterEach(() => {
    jest.useRealTimers();
});

test('a part is a promise until it has loaded, then the part itself', async () => {
    const load = jest.fn(() => Promise.resolve({default: 'part'}));
    const part = loadOnce(load);
    expect(await part()).toBe('part');
    expect(part()).toBe('part');
    expect(load).toHaveBeenCalledTimes(1);
});

test('a part that failed to load can be asked for again', async () => {
    const load = jest.fn(() => Promise.resolve({default: 'part'}));
    load.mockImplementationOnce(() => Promise.reject(new Error('broken')));
    const part = loadOnce(load);
    await expect(part()).rejects.toThrow('broken');
    expect(await part()).toBe('part');
});

test('the editor offers every built in extension of the engine', async () => {
    expect(Object.keys(extensions).sort()).toEqual(Object.keys(engineParts.extensions).sort());
    for (const [id, load] of Object.entries(extensions)) {
        expect([id, await load() === engineParts.extensions[id]()]).toEqual([id, true]);
    }
});

test('the project checker, old importers and compiler are the ones of the engine', async () => {
    expect(await validateProject()).toBe(engineParts.validateProject());
    expect((await sb1()).SB1File).toBe(engineParts.sb1().SB1File);
    expect((await sb1()).ValidationError).toBe(engineParts.sb1().ValidationError);
    expect(await sb2()).toBe(engineParts.sb2());
    expect(await compile()).toBe(compilerParts.compile());
    expect((await internals()).JSGenerator).toBe(compilerParts.internals().JSGenerator);
});

test('opening a project gets the checker and the compiler ready', async () => {
    await prepareToOpenProject();
    markOpened();
    expect(validateProject()).toBe(engineParts.validateProject());
    expect(compile()).toBe(compilerParts.compile());
});
