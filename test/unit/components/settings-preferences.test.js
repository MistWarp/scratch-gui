import {getAppearanceSetting} from '../../../src/lib/mw-appearance-settings';
import {getSetting} from '../../../src/lib/menu-bar/settings';

beforeEach(() => {
    localStorage.clear();
});

test.each([
    ['hide-backpack', 'tw-remove-backpack'],
    ['hide-extension-button', 'remove-extension-button'],
    ['hide-delete-button', 'hide-delete-button'],
    ['square-stage-corners', 'remove-curved-stage-border']
])('imports %s once without overwriting native choices', (key, addon) => {
    expect(getAppearanceSetting(key)).toBe(false);
    localStorage.setItem('tw:addons', JSON.stringify({[addon]: {enabled: true}}));
    expect(getAppearanceSetting(key)).toBe(true);
    expect(localStorage.getItem(`mw:${key}`)).toBe('true');
    localStorage.setItem(`mw:${key}`, 'false');
    expect(getAppearanceSetting(key)).toBe(false);
    localStorage.setItem(`mw:${key}`, 'true');
    localStorage.setItem('tw:addons', JSON.stringify({[addon]: {enabled: false}}));
    expect(getAppearanceSetting(key)).toBe(true);
});

test('ignores malformed legacy preferences and retains unrelated defaults', () => {
    localStorage.setItem('tw:addons', JSON.stringify({'tw-remove-backpack': {enabled: 'false'}}));
    expect(getAppearanceSetting('hide-backpack')).toBe(false);
    expect(localStorage.getItem('mw:hide-backpack')).toBeNull();
    expect(getAppearanceSetting('unclip-palette')).toBe(true);
});

test('cleared screenshot sounds and explicit cat eye preferences survive legacy migration', () => {
    localStorage.setItem('tw:addons', JSON.stringify({
        'canvas-screenshot': {enabled: true, sound_url: 'sound.wav'},
        'cat-blocks': {enabled: true, watch: true}
    }));
    localStorage.setItem('mw:stage-controls:screenshot_sound_url', '');
    localStorage.setItem('mw:cat-blocks-watch', 'false');
    jest.isolateModules(() => {
        const stage = require('../../../src/lib/mw-stage-controls/settings');
        const cat = require('../../../src/lib/mw-cat-blocks');
        expect(stage.getScreenshotSoundUrl()).toBe('');
        expect(cat.getCatBlocks()).toBe(true);
        expect(cat.getCatBlocksWatch()).toBe(false);
    });
});

test('hiding project analysis keeps individual metric choices', () => {
    localStorage.setItem('mw:menu-bar-hidden', '["block-count"]');
    localStorage.setItem('mw:menu-bar:show_block_count', 'false');
    localStorage.setItem('mw:menu-bar:show_sound_count', 'true');
    localStorage.setItem('tw:addons', JSON.stringify({'block-count': {enabled: true, show_sound_count: false}}));
    expect(getSetting('show_block_count')).toBe(false);
    expect(getSetting('show_sound_count')).toBe(true);
});
