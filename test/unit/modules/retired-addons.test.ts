import {beforeEach, describe, expect, jest, test} from '@jest/globals';
import {
    createRetiredAddonToggle,
    autoExtensions,
    extensionChoices,
    loadPreferredExtensions,
    followPastePosition,
    pasteInPlace,
    attachScriptGrid,
    getGridSpacing,
    setGridSpacing,
    scriptSnap,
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

describe('script grid', () => {
    test('migrates custom spacing independently of the switch and prioritizes native choices', () => {
        storeLegacy({'script-snap': {enabled: true, grid: 37}});
        expect(getGridSpacing()).toBe(37);
        expect(localStorage.getItem('mw:script-snap:grid')).toBe('37');
        setGridSpacing(24);
        scriptSnap.set(false);
        expect(getGridSpacing()).toBe(24);
        expect(scriptSnap.get()).toBe(false);
    });

    test('ignores invalid values', () => {
        storeLegacy({'script-snap': {grid: -1}});
        expect(scriptSnap.get()).toBe(false);
        expect(getGridSpacing()).toBe(40);
        setGridSpacing(48);
        for (const spacing of [0, -2, 1.25, Infinity, NaN]) setGridSpacing(spacing);
        expect(getGridSpacing()).toBe(48);
    });

    test('updates a mounted grid, follows locked settings and disconnects on unmount', () => {
        const grid = {spacing_: 40, snapToGrid_: false, update: jest.fn()};
        const workspace = {grid_: grid, scale: 0.675};
        storeLegacy({'script-snap': {enabled: true, grid: 24}});
        const stop = attachScriptGrid(workspace);
        expect(grid.snapToGrid_).toBe(true);
        expect(grid.spacing_).toBe(24);
        expect(grid.update).toHaveBeenCalledWith(0.675);
        workspace.scale = 1;
        localStorage.setItem('mw:script-snap:grid', '51');
        window.dispatchEvent(new Event('mw:script-snap:grid-changed'));
        expect(grid.spacing_).toBe(51);
        expect(grid.update).toHaveBeenLastCalledWith(1);
        scriptSnap.set(false);
        expect(grid.snapToGrid_).toBe(false);
        expect(grid.spacing_).toBe(40);
        stop();
        scriptSnap.set(true);
        setGridSpacing(12);
        expect(grid.spacing_).toBe(40);
        expect(grid.snapToGrid_).toBe(false);
    });
});

describe('paste position', () => {
    test('keeps the preference active between tabs and while paint loads lazily', () => {
        const state: {scratchPaint?: {clipboard: {pasteOffset: number}}} = {};
        const listeners = new Set<() => void>();
        const emit = (): void => {
            for (const fn of listeners) fn();
        };
        storeLegacy({'disable-paste-offset': {enabled: true}});
        const stop = followPastePosition({
            getState: () => state,
            subscribe: fn => {
                listeners.add(fn);
                return () => listeners.delete(fn);
            },
            dispatch: ({type}) => {
                const clipboard = state.scratchPaint?.clipboard;
                if (!clipboard) throw new Error('Paint is not loaded');
                if (type === 'scratch-paint/clipboard/CLEAR_PASTE_OFFSET') clipboard.pasteOffset = 0;
                if (type === 'scratch-paint/clipboard/INCREMENT_PASTE_OFFSET') clipboard.pasteOffset++;
                emit();
            }
        });
        const clipboard = {pasteOffset: 1};
        state.scratchPaint = {clipboard};
        emit();
        expect(clipboard.pasteOffset).toBe(0);
        clipboard.pasteOffset++;
        emit();
        expect(clipboard.pasteOffset).toBe(0);
        pasteInPlace.set(false);
        expect(clipboard.pasteOffset).toBe(1);
        expect(listeners.size).toBe(0);
        pasteInPlace.set(true);
        expect(clipboard.pasteOffset).toBe(0);
        stop();
        expect(listeners.size).toBe(0);
        pasteInPlace.set(false);
        expect(clipboard.pasteOffset).toBe(0);
    });
});

describe('automatic editor extensions', () => {
    test('is opt-in and defaults to Music and Pen without loading duplicates', () => {
        const manager = {isExtensionLoaded: (id: string) => id === 'music', loadExtensionIdSync: jest.fn()};
        loadPreferredExtensions(manager);
        expect(manager.loadExtensionIdSync).not.toHaveBeenCalled();
        autoExtensions.set(true);
        loadPreferredExtensions(manager);
        expect(manager.loadExtensionIdSync).not.toHaveBeenCalled();
        const opened = {...manager};
        loadPreferredExtensions(opened);
        expect(manager.loadExtensionIdSync.mock.calls).toEqual([['pen']]);
        loadPreferredExtensions(opened);
        expect(manager.loadExtensionIdSync).toHaveBeenCalledTimes(1);
    });

    test('imports only boolean choices for the four supported extensions and keeps native overrides', () => {
        storeLegacy({'load-extensions': {
            enabled: true,
            music: false,
            pen: 'invalid',
            text2speech: true,
            translate: true,
            other: true
        }});
        extensionChoices.translate.set(false);
        const manager = {isExtensionLoaded: () => false, loadExtensionIdSync: jest.fn()};
        loadPreferredExtensions(manager);
        expect(manager.loadExtensionIdSync.mock.calls).toEqual([['pen'], ['text2speech']]);
        expect(localStorage.getItem('mw:load-extensions:music')).toBe('false');
        expect(localStorage.getItem('mw:load-extensions:text2speech')).toBe('true');
        autoExtensions.set(false);
        expect(extensionChoices.text2speech.get()).toBe(true);
    });
});
