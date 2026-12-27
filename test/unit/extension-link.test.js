import {canOfferFullAccessFor, loadLinkedExtensions, offersFullAccess} from '../../src/lib/extension-link.js';
import isTrustedExtensionUrl, {isRoturScratchExtensionUrl} from '../../src/lib/trusted-extension.js';

const makeManager = ({mode = 'iframe', loaded = false, failures = 1, message = 'Script error.'} = {}) => {
    let left = failures;
    return {
        loadExtensionURL: jest.fn(() => (left-- > 0 ? Promise.reject(new Error(message)) : Promise.resolve())),
        isExtensionURLLoaded: jest.fn(() => loaded),
        securityManager: {
            getSandboxMode: jest.fn(() => Promise.resolve(mode)),
            canLoadExtensionFromProject: jest.fn(() => Promise.resolve(true))
        }
    };
};
const url = 'https://example.org/needs-the-page.js';

test('only rotur.dev/scratch scripts themselves are trusted', () => {
    expect(isRoturScratchExtensionUrl('https://rotur.dev/scratch/beam.js')).toBe(true);
    expect(isTrustedExtensionUrl('https://rotur.dev/scratch/all.js')).toBe(true);
    for (const other of [
        'https://rotur.dev/scratch/../x.js',
        'https://rotur.dev/scratch/%2e%2e/x.js',
        'https://rotur.dev/scratch/..\\x.js',
        'https://rotur.dev/scratchy/beam.js',
        'http://rotur.dev/scratch/beam.js',
        'https://user@rotur.dev/scratch/beam.js',
        'https://rotur.dev/scratch/beam.js?x=1',
        'https://rotur.dev/scratch/sub/beam.js',
        'https://rotur.dev.evil.example/scratch/beam.js'
    ]) {
        expect(isTrustedExtensionUrl(other)).toBe(false);
    }
});

test('full access is only offered for https links written as the browser loads them', () => {
    expect(canOfferFullAccessFor(url)).toBe(true);
    expect(canOfferFullAccessFor('http://localhost:8001/x.js')).toBe(true);
    expect(canOfferFullAccessFor('http://example.org/x.js')).toBe(false);
    expect(canOfferFullAccessFor('https://extensions.turbowarp.org@evil.example/x.js')).toBe(false);
    expect(canOfferFullAccessFor('https://example.org/a/../x.js')).toBe(false);
    expect(canOfferFullAccessFor('data:text/javascript,1')).toBe(false);
    expect(canOfferFullAccessFor('patching')).toBe(false);
});

test('a link can not load an extension that runs project code', async () => {
    const linked = 'https://extensions.mistium.com/featured/EvalPlus.js?1';
    const manager = makeManager({mode: 'unsandboxed', failures: 0});
    manager.securityManager.canLoadExtensionFromProject.mockImplementation(checked => Promise.resolve(checked === url));
    const onNeedsFullAccess = jest.fn();
    await loadLinkedExtensions([linked, 'patching', url], {manager, onNeedsFullAccess, onError: jest.fn()});
    expect(manager.securityManager.canLoadExtensionFromProject.mock.calls)
        .toEqual([[linked, {fromLink: true}], ['builtin:patching', {fromLink: true}], [url, {fromLink: true}]]);
    expect(manager.loadExtensionURL.mock.calls).toEqual([[url]]);
    expect(onNeedsFullAccess.mock.calls).toEqual([[linked], ['builtin:patching']]);
});

test('an extension that fails in the sandbox is left off and offered, not reported', async () => {
    const manager = makeManager();
    const onError = jest.fn();
    const onNeedsFullAccess = jest.fn();
    await loadLinkedExtensions([url, url], {manager, onNeedsFullAccess, onError});
    expect(onNeedsFullAccess.mock.calls).toEqual([[url]]);
    expect(manager.loadExtensionURL).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
});

test('nothing is offered where full access would not help', async () => {
    for (const state of [
        {message: 'Error in sandboxed script: x. Check the console for more information.'},
        {message: 'Extension did not finish registering within 30 seconds: x'},
        {mode: 'unsandboxed'},
        {loaded: true}
    ]) {
        const manager = makeManager(state);
        const onError = jest.fn();
        const onNeedsFullAccess = jest.fn();
        await loadLinkedExtensions([url], {manager, onNeedsFullAccess, onError});
        expect(onNeedsFullAccess).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledTimes(1);
    }
});

test('a project extension that fails is offered full access only when that may help', () => {
    const error = new Error('This extension must run unsandboxed.');
    expect(offersFullAccess(url, error)).toBe(true);
    expect(offersFullAccess('data:text/javascript,1', error)).toBe(true);
    expect(offersFullAccess('http://example.org/x.js', error)).toBe(false);
    expect(offersFullAccess('https://extensions.turbowarp.org/x.js', error)).toBe(false);
    expect(offersFullAccess(url, new Error('Failed to load extension script from x'))).toBe(false);
});
