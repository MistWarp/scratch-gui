import {idOfExtension, loadExtensions} from '../../src/lib/locked-extensions.js';
import {isAuthored, resetSession} from '../../src/lib/extension-dev/session.js';
import {toDataURL} from '../../src/lib/extension-dev/syntax.js';
import {PROJECT_CODE} from '../../src/modules/extension-access';

const makeVM = (loaded = {}) => {
    const urls = {...loaded};
    return {
        extensionManager: {
            createExtension: jest.fn(source => {
                urls.made = toDataURL(source);
                return Promise.resolve(['made']);
            }),
            getExtensionURLs: () => urls,
            isExtensionLoaded: () => false,
            isExtensionUnloaded: id => id === 'failed',
            isExtensionURLLoaded: url => Object.values(urls).includes(url),
            loadExtensionIdSync: jest.fn(),
            loadExtensionURL: jest.fn(url => {
                urls.fetched = url;
                return url.includes('broken') ? Promise.reject(new Error('offline')) : Promise.resolve();
            })
        }
    };
};

beforeEach(() => {
    resetSession();
    global.fetch = jest.fn(url => Promise.resolve({
        text: () => Promise.resolve(decodeURIComponent(url.split('#')[0].split(',')[1]))
    }));
});

afterEach(() => {
    delete global.fetch;
});

test('new code becomes part of the project, so it is saved with it', async () => {
    const vm = makeVM();
    const url = 'data:text/javascript,go()#a.js';
    expect(await loadExtensions(vm, [url], {isNew: true})).toEqual({added: ['made'], failed: []});
    expect(vm.extensionManager.createExtension).toHaveBeenCalledWith('go()', {unsandboxed: true});
    expect(isAuthored('made')).toBe(true);
    expect(await loadExtensions(vm, [url], {isNew: true})).toEqual({added: [], failed: []});
    expect(vm.extensionManager.createExtension).toHaveBeenCalledTimes(1);
});

test('extensions from an address load from there, and ones the project tried are left alone', async () => {
    const vm = makeVM({failed: 'https://example.com/failed.js', there: 'https://example.com/there.js'});
    const result = await loadExtensions(vm, [
        PROJECT_CODE, 'https://example.com/there.js', 'https://example.com/failed.js', 'https://example.com/new.js'
    ], {isNew: true});
    expect(result).toEqual({added: ['fetched'], failed: []});
    expect(vm.extensionManager.loadExtensionURL.mock.calls).toEqual([['https://example.com/new.js']]);
    expect(vm.extensionManager.loadExtensionIdSync).toHaveBeenCalledWith('patching');
    expect(idOfExtension(vm, 'https://example.com/there.js')).toBe('there');
});

test('one that fails is reported and does not stop the others', async () => {
    const vm = makeVM();
    expect(await loadExtensions(vm, ['https://example.com/broken.js', 'data:,go()'], {isNew: true}))
        .toEqual({added: ['made'], failed: ['https://example.com/broken.js']});
});

test('a live session loads what the others have, without adding it to the project again', async () => {
    const vm = makeVM();
    await loadExtensions(vm, ['data:,go()']);
    expect(vm.extensionManager.createExtension).not.toHaveBeenCalled();
    expect(vm.extensionManager.loadExtensionURL).toHaveBeenCalledWith('data:,go()');
});
