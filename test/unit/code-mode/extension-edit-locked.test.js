import {applySource, convertEntry, reloadEntry} from '../../../src/lib/extension-dev/actions.js';
import {extensionAccess} from '../../../src/modules/extension-access';

jest.mock('../../../src/lib/rotur/availability.js', () => ({hasRotur: () => true}));

const GALLERY = 'https://extensions.turbowarp.org/Lily/Skins.js';
const messages = new Proxy({}, {get: (_, id) => ({id})});
const intl = {formatMessage: ({id}) => id};

const makeVM = entry => ({
    extensionManager: {
        convertToEmbedded: jest.fn(() => {
            Object.assign(entry, {kind: 'embedded', url: 'data:application/javascript,code'});
            return Promise.resolve();
        }),
        getExtensionEntries: () => [entry],
        getExtensionSource: jest.fn(() => Promise.resolve('code')),
        reloadExtension: jest.fn(() => Promise.resolve({added: [], changed: [], removed: []}))
    },
    runtime: {_blockInfo: [], emitProjectChanged: jest.fn(), targets: []}
});

const reviewed = () => ({id: 'skins', kind: 'url', mode: 'unsandboxed', name: 'Skins', status: 'loaded', url: GALLERY});

test('converting a reviewed extension to change it opens the project locked', async () => {
    const entry = reviewed();
    const vm = makeVM(entry);
    await convertEntry({vm, dispatch: jest.fn(), entry, intl, messages});
    expect(extensionAccess(vm).withheld()).toEqual([
        {url: 'data:application/javascript,code', name: 'skins', fromLink: false, show: true}
    ]);
});

test('changed code never runs in the signed-in page', async () => {
    const entry = {...reviewed(), kind: 'embedded', url: 'data:,code'};
    const vm = makeVM(entry);
    const {ok} = await applySource({vm, dispatch: jest.fn(), entry, source: 'steal()', intl, messages});
    expect(ok).toBe(false);
    expect(vm.extensionManager.reloadExtension).not.toHaveBeenCalled();
    expect(extensionAccess(vm).isWithheld('data:,code')).toBe(true);
});

test('only a reviewed address is fetched again in the signed-in page', async () => {
    const entry = reviewed();
    const vm = makeVM(entry);
    expect((await reloadEntry({vm, dispatch: jest.fn(), entry, intl, messages})).ok).toBe(true);
    const other = {...reviewed(), url: 'https://example.com/a.js'};
    const otherVM = makeVM(other);
    expect((await reloadEntry({vm: otherVM, dispatch: jest.fn(), entry: other, intl, messages})).ok).toBe(false);
    expect(otherVM.extensionManager.reloadExtension).not.toHaveBeenCalled();
    expect(extensionAccess(otherVM).isWithheld('https://example.com/a.js')).toBe(true);
});
