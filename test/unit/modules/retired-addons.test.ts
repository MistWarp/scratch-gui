import {beforeEach, describe, expect, jest, test} from '@jest/globals';
import {
    createRetiredAddonToggle,
    listMovesFor
} from '../../../src/modules/retired-addons';

const LEGACY_KEY = 'tw:addons';

const storeLegacy = (settings: Record<string, unknown>): void => {
    localStorage.setItem(LEGACY_KEY, JSON.stringify({_: 5, ...settings}));
};

beforeEach(() => {
    localStorage.clear();
});

describe('createRetiredAddonToggle', () => {
    const onByDefault = () => createRetiredAddonToggle({key: 'mw:test-on', addonId: 'test-on', enabledByDefault: true});
    const offByDefault = () => createRetiredAddonToggle({key: 'mw:test-off', addonId: 'test-off', enabledByDefault: false});

    test('keeps the choice for the session if storage is full', () => {
        const toggle = offByDefault();
        const write = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('Quota exceeded');
        });
        try {
            toggle.set(true);
            expect(toggle.get()).toBe(true);
        } finally {
            write.mockRestore();
        }
        toggle.set(false);
        expect(toggle.get()).toBe(false);
    });

    test('uses the addon default when nothing was stored, without writing', () => {
        expect(onByDefault().get()).toBe(true);
        expect(offByDefault().get()).toBe(false);
        expect(localStorage.getItem('mw:test-on')).toBeNull();
        expect(localStorage.getItem('mw:test-off')).toBeNull();
    });

    test('keeps a default-on addon off for people who turned it off', () => {
        storeLegacy({'test-on': {enabled: false}});
        expect(onByDefault().get()).toBe(false);
        expect(localStorage.getItem('mw:test-on')).toBe('false');
    });

    test('keeps a default-off addon on for people who turned it on', () => {
        storeLegacy({'test-off': {enabled: true}});
        expect(offByDefault().get()).toBe(true);
        expect(localStorage.getItem('mw:test-off')).toBe('true');
    });

    test('ignores other addons, settings without enabled and unreadable addon settings', () => {
        storeLegacy({'other': {enabled: false}, 'test-on': {someSetting: 3}});
        expect(onByDefault().get()).toBe(true);
        localStorage.setItem(LEGACY_KEY, '{broken');
        expect(onByDefault().get()).toBe(true);
    });

    test('prefers the native setting over the addon setting once stored', () => {
        storeLegacy({'test-on': {enabled: false}});
        const toggle = onByDefault();
        toggle.set(true);
        expect(toggle.get()).toBe(true);
        toggle.set(false);
        expect(toggle.get()).toBe(false);
    });

    test('ignores a stored value that is not a boolean', () => {
        localStorage.setItem('mw:test-off', 'maybe');
        storeLegacy({'test-off': {enabled: true}});
        expect(offByDefault().get()).toBe(true);
    });

    test('tells subscribers about changes until they unsubscribe', () => {
        const toggle = onByDefault();
        const listener = jest.fn();
        const unsubscribe = toggle.subscribe(listener);
        toggle.set(false);
        unsubscribe();
        toggle.set(true);
        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith(false);
    });
});

describe('listMovesFor', () => {
    test('offers only the moves that change the order', () => {
        expect(listMovesFor(0, 3)).toEqual({canMoveToTop: false, canMoveToBottom: true});
        expect(listMovesFor(1, 3)).toEqual({canMoveToTop: true, canMoveToBottom: true});
        expect(listMovesFor(2, 3)).toEqual({canMoveToTop: true, canMoveToBottom: false});
        expect(listMovesFor(0, 1)).toEqual({canMoveToTop: false, canMoveToBottom: false});
    });
});

test('an open locked editor follows changes from its host until unsubscribed', () => {
    const listener = jest.fn();
    const toggle = createRetiredAddonToggle({key: 'mw:test-on', addonId: 'test-on', enabledByDefault: true});
    const stop = toggle.subscribe(listener);
    localStorage.setItem(toggle.key, 'false');
    window.dispatchEvent(new Event('mw:test-on-changed'));
    stop();
    window.dispatchEvent(new Event('mw:test-on-changed'));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(false);
});
