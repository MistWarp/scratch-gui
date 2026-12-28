const mockStarted = [];
const mockReads = {first: [], second: [], extra: [], late: []};
const mockRead = name => new Promise((resolve, reject) => {
    mockReads[name].push({
        finish: () => resolve({resources: {'userscript.js': () => mockStarted.push(name)}}),
        fail: () => reject(new Error('missing file'))
    });
});
jest.mock('../../../src/addons/generated/addon-manifests', () => {
    const manifest = enabledByDefault => ({
        noTranslations: true,
        dynamicEnable: true,
        dynamicDisable: true,
        enabledByDefault,
        userscripts: [{url: 'userscript.js'}]
    });
    return {
        __esModule: true,
        default: {
            first: manifest(true),
            second: manifest(true),
            extra: manifest(false),
            late: manifest(false)
        }
    };
});
jest.mock('../../../src/addons/generated/addon-entries', () => ({
    __esModule: true,
    default: {
        first: () => mockRead('first'),
        second: () => mockRead('second'),
        extra: () => mockRead('extra'),
        late: () => mockRead('late')
    }
}));

import runAddons, {readEnabledAddons} from '../../../src/addons/entry';
import AddonHooks from '../../../src/addons/hooks';
import SettingsStore from '../../../src/addons/settings-store-singleton';

const turn = (id, enabled) => SettingsStore.setStore({[id]: {enabled}});
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

test('only addons that are on are read before the editor opens', async () => {
    const reading = readEnabledAddons();
    expect(mockReads.extra).toHaveLength(0);
    mockReads.first.pop().finish();
    mockReads.second.pop().fail();
    await reading;
});

test('addons start in their own order, whichever file arrives first', async () => {
    const state = {locales: {locale: 'en'}, scratchGui: {stageSize: {}, mode: {}}};
    AddonHooks.appStateStore = {getState: () => state, subscribe: () => {}, dispatch: () => {}};
    runAddons();
    await settle();
    mockReads.second.pop().finish();
    await settle();
    expect(mockStarted).toEqual([]);
    mockReads.first.pop().finish();
    await settle();
    expect(mockStarted).toEqual(['first', 'second']);
});

test('an addon that could not be read can be turned on again', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    turn('extra', true);
    mockReads.extra.pop().fail();
    await settle();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    turn('extra', false);

    turn('extra', true);
    mockReads.extra.pop().finish();
    await settle();
    expect(mockStarted).toEqual(['first', 'second', 'extra']);
});

test('an addon turned off before its file arrives does not start', async () => {
    turn('late', true);
    turn('late', false);
    mockReads.late.pop().finish();
    await settle();
    expect(mockStarted).not.toContain('late');

    turn('late', true);
    mockReads.late.pop().finish();
    await settle();
    expect(mockStarted).toContain('late');
});
