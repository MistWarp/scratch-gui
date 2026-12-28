import {beforeEach, describe, expect, jest, test} from '@jest/globals';
import {
    createRetiredAddonToggle,
    installCommentAlignment,
    straightenComments,
    installVariableVisibility,
    hideNewVariables,
    installScriptSpacing,
    noScriptBumping,
    listMovesFor,
    moveToTopBottomToggle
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

describe('moveToTopBottomToggle', () => {
    test('is on by default and migrates the move-to-top-bottom addon', () => {
        expect(moveToTopBottomToggle.get()).toBe(true);
        storeLegacy({'move-to-top-bottom': {enabled: false}});
        expect(moveToTopBottomToggle.get()).toBe(false);
        expect(localStorage.getItem('mw:move-to-top-bottom')).toBe('false');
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
    const stop = moveToTopBottomToggle.subscribe(listener);
    localStorage.setItem(moveToTopBottomToggle.key, 'false');
    window.dispatchEvent(new Event('mw:move-to-top-bottom-changed'));
    stop();
    window.dispatchEvent(new Event('mw:move-to-top-bottom-changed'));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(false);
});

test('script spacing follows the legacy preference and changes live', () => {
    storeLegacy({'no-script-bumping': {enabled: true}});
    const bump = jest.fn();
    const block = {bumpNeighbours_: bump};
    installScriptSpacing(block);
    block.bumpNeighbours_();
    expect(bump).not.toHaveBeenCalled();
    noScriptBumping.set(false);
    block.bumpNeighbours_();
    expect(bump.mock.contexts).toEqual([block]);
    noScriptBumping.set(true);
    block.bumpNeighbours_();
    expect(bump).toHaveBeenCalledTimes(1);
});

test('comment alignment adjusts the final vertical drag only for attached comments', () => {
    const finish = jest.fn();
    const drag = {
        draggingBubble_: {comment: {iconXY_: {y: 85}}},
        startXY_: {y: 20},
        workspace_: {scale: 1},
        endBubbleDrag: finish
    };
    installCommentAlignment(drag, 32);
    drag.endBubbleDrag(null, {x: 12, y: 7});
    expect(finish).toHaveBeenLastCalledWith(null, {x: 12, y: 7});
    straightenComments.set(true);
    drag.endBubbleDrag(null, {x: 12, y: 7});
    expect(finish).toHaveBeenLastCalledWith(null, {x: 12, y: 49});
    drag.workspace_.scale = 0.675;
    drag.endBubbleDrag(null, {x: 12, y: 7});
    expect(finish).toHaveBeenLastCalledWith(null, {x: 12, y: 49 * 0.675});
    drag.endBubbleDrag.call({...drag, draggingBubble_: {}}, null, {x: 12, y: 7});
    expect(finish).toHaveBeenLastCalledWith(null, {x: 12, y: 7});
});

test('new variable visibility retains the list type, forwards cancellation and respects a native override', () => {
    storeLegacy({'hide-new-variables': {enabled: true}});
    const create = jest.fn<(workspace: unknown, callback?: (id: string | null) => void, type?: string) => void>();
    const variables = {createVariable: create};
    const setCheckboxState = jest.fn();
    const workspace = {getFlyout: () => ({setCheckboxState})};
    const callback = jest.fn();
    installVariableVisibility(variables);
    variables.createVariable(workspace, callback, 'list');
    expect(create).toHaveBeenCalledWith(workspace, expect.any(Function), 'list');
    const onCreate = create.mock.calls[0]?.[1];
    onCreate?.(null);
    expect(callback).toHaveBeenCalledWith(null);
    expect(setCheckboxState).not.toHaveBeenCalled();
    onCreate?.('items');
    expect(setCheckboxState).toHaveBeenCalledWith('items', false);
    expect(callback).toHaveBeenLastCalledWith('items');
    hideNewVariables.set(false);
    variables.createVariable(workspace, callback, '');
    expect(create).toHaveBeenLastCalledWith(workspace, callback, '');
});
