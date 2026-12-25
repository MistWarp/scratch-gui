import {describe, expect, jest, test} from '@jest/globals';
import editorTabReducer, {
    consumeCostumeRequest,
    consumeSoundRequest,
    COSTUMES_TAB_INDEX,
    requestCostume,
    requestSound,
    revealInCode,
    showBlocksTab,
    SOUNDS_TAB_INDEX
} from '../../../src/reducers/editor-tab.js';
import {openAsset} from '../../../src/components/editor-search/open-result.js';
import {SoundTab} from '../../../src/containers/sound-tab.jsx';

const soundTab = props => {
    const tab = Object.create(SoundTab.prototype);
    tab.props = {
        onConsumeSoundRequest: jest.fn(),
        vm: {editingTarget: {id: 'sprite', getSounds: () => [{}, {}, {}]}},
        ...props
    };
    tab.handleSelectSound = jest.fn();
    return tab;
};

const vmEditing = id => {
    const vm = {
        editingTarget: {id},
        runtime: {getTargetById: targetId => (targetId === 'gone' ? null : {id: targetId})},
        setEditingTarget: jest.fn(targetId => {
            vm.editingTarget = {id: targetId};
        })
    };
    return vm;
};

const opened = (asset, vm = vmEditing('sprite')) => {
    const dispatch = jest.fn();
    openAsset({asset, dispatch, vm});
    return {actions: dispatch.mock.calls.map(([action]) => action), vm};
};

describe('selecting a costume from search', () => {
    test('opens the costumes tab and is cleared only by its own nonce', () => {
        const {actions} = opened({kind: 'costume', targetId: 'sprite', index: 2});
        const requested = editorTabReducer(undefined, actions[0]);
        expect(requested.activeTabIndex).toBe(COSTUMES_TAB_INDEX);
        const {nonce} = requested.requestedCostume;
        expect(requested.requestedCostume).toEqual({targetId: 'sprite', index: 2, nonce});
        expect(editorTabReducer(requested, consumeCostumeRequest(nonce + 1))).toBe(requested);
        expect(editorTabReducer(requested, consumeCostumeRequest(nonce)).requestedCostume).toBeNull();
    });

    test('in code mode the request reveals that costume', () => {
        const codeMode = editorTabReducer(undefined, revealInCode());
        const requested = editorTabReducer(codeMode, requestCostume('sprite', 1));
        expect(requested.requestedCostume).toBeNull();
        expect(requested.reveal).toEqual(expect.objectContaining({kind: 'costume', targetId: 'sprite', index: 1}));
    });
});

describe('selecting a sound from search', () => {
    test('requests the sound for the editing target in one action', () => {
        const {actions, vm} = opened({kind: 'sound', targetId: 'sprite', index: 3});
        expect(actions).toEqual([expect.objectContaining({targetId: 'sprite', index: 3})]);
        expect(vm.setEditingTarget).not.toHaveBeenCalled();
    });

    test('a sound in another sprite switches to that sprite first', () => {
        const {actions, vm} = opened({kind: 'sound', targetId: 'other', index: 0});
        expect(vm.setEditingTarget).toHaveBeenCalledWith('other');
        expect(actions).toEqual([expect.objectContaining({targetId: 'other', index: 0})]);
    });

    test('in blocks mode the request opens the sounds tab', () => {
        const requested = editorTabReducer(undefined, requestSound('sprite', 2));
        expect(requested.activeTabIndex).toBe(SOUNDS_TAB_INDEX);
        expect(requested.reveal).toBeNull();
    });

    test('does nothing when the sprite was deleted', () => {
        expect(opened({kind: 'sound', targetId: 'gone', index: 3}).actions).toEqual([]);
    });

    test('the request is cleared only by its own nonce', () => {
        const requested = editorTabReducer(undefined, requestSound('sprite', 2));
        const {nonce} = requested.requestedSound;
        expect(requested.requestedSound).toEqual({targetId: 'sprite', index: 2, nonce});
        expect(editorTabReducer(requested, consumeSoundRequest(nonce + 1))).toBe(requested);
        expect(editorTabReducer(requested, consumeSoundRequest(nonce)).requestedSound).toBeNull();
    });

    test('the sound tab selects the requested sound and consumes the request', () => {
        const tab = soundTab({requestedSound: {targetId: 'sprite', index: 2, nonce: 7}});
        tab.applyRequestedSound();
        expect(tab.props.onConsumeSoundRequest).toHaveBeenCalledWith(7);
        expect(tab.handleSelectSound).toHaveBeenCalledWith(2);
    });

    test('the sound tab ignores a request for another target', () => {
        const tab = soundTab({requestedSound: {targetId: 'other', index: 2, nonce: 8}});
        tab.applyRequestedSound();
        expect(tab.props.onConsumeSoundRequest).toHaveBeenCalledWith(8);
        expect(tab.handleSelectSound).not.toHaveBeenCalled();
    });

    test('the sound tab ignores a request past the last sound', () => {
        const tab = soundTab({requestedSound: {targetId: 'sprite', index: 5, nonce: 9}});
        tab.applyRequestedSound();
        expect(tab.props.onConsumeSoundRequest).toHaveBeenCalledWith(9);
        expect(tab.handleSelectSound).not.toHaveBeenCalled();
    });

    test('in code mode the request reveals that sound instead of waiting for the sound tab', () => {
        const codeMode = editorTabReducer(undefined, revealInCode());
        const requested = editorTabReducer(codeMode, requestSound('sprite', 1));
        expect(requested.requestedSound).toBeNull();
        expect(requested.reveal).toEqual(expect.objectContaining({kind: 'sound', targetId: 'sprite', index: 1}));
    });

    test('switching editor mode drops a pending request', () => {
        const requested = editorTabReducer(undefined, requestSound('sprite', 1));
        expect(editorTabReducer(requested, revealInCode()).requestedSound).toBeNull();
        expect(editorTabReducer(requested, showBlocksTab(SOUNDS_TAB_INDEX)).requestedSound).toBeNull();
    });
});
