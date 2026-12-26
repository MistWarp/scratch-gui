import {describe, expect, jest, test} from '@jest/globals';

import {createSpriteUndo, type UndoEvent, type UndoTarget, type UndoWorkspace} from '../../../src/modules/sprite-undo';

const block = (parent: string | null = null, next: string | null = null, value = '10') => ({
    opcode: 'motion_movesteps', parent, next, inputs: {}, fields: {STEPS: {name: 'STEPS', value}}
});

const makeTarget = () => {
    const stored: Record<string, ReturnType<typeof block>> = {a: block(), b: block()};
    const variables: Record<string, {name: string; type: string}> = {};
    const targets: unknown[] = [];
    const target: UndoTarget = {
        blocks: {getBlock: id => stored[id]},
        lookupVariableById: id => variables[id],
        runtime: {targets}
    };
    return {stored, target, targets, variables};
};

const makeWorkspace = (id = 'main') => {
    const workspace: UndoWorkspace = {
        id,
        undoStack_: [],
        redoStack_: [],
        clearUndo: () => {
            workspace.undoStack_.length = 0;
            workspace.redoStack_.length = 0;
        }
    };
    return workspace;
};

const setup = () => {
    const undo = createSpriteUndo();
    const workspace = makeWorkspace();
    const first = makeTarget();
    const second = makeTarget();
    const edit = (sprite: ReturnType<typeof makeTarget>, event: UndoEvent) => {
        workspace.undoStack_.push(event);
        undo.edited(sprite.target, event);
        return event;
    };
    const show = (from: ReturnType<typeof makeTarget>, to: ReturnType<typeof makeTarget>) => {
        undo.keep(from.target, workspace);
        return undo.restore(to.target, workspace);
    };
    return {undo, workspace, first, second, edit, show};
};

describe('sprite undo', () => {
    test('each sprite gets its own steps back', () => {
        const {workspace, first, second, edit, show} = setup();
        const moved = edit(first, {blockId: 'a'});
        expect(show(first, second)).toBe(false);
        expect(workspace.undoStack_).toEqual([]);
        const other = edit(second, {blockId: 'b'});
        workspace.redoStack_.push(other);
        expect(show(second, first)).toBe(true);
        expect(workspace.undoStack_).toEqual([moved]);
        expect(workspace.redoStack_).toEqual([]);
        show(first, second);
        expect(workspace.undoStack_).toEqual([other]);
        expect(workspace.redoStack_).toEqual([other]);
    });

    test('a reload of the same sprite keeps its steps', () => {
        const {workspace, first, edit, show} = setup();
        const event = edit(first, {blockId: 'a'});
        first.stored.pasted = block();
        expect(show(first, first)).toBe(true);
        expect(workspace.undoStack_).toEqual([event]);
    });

    test.each([
        ['edited', (stored: Record<string, unknown>) => (stored.a = block(null, null, '20'))],
        ['given a new neighbour', (stored: Record<string, unknown>) => (stored.a = block(null, 'b'))],
        ['deleted', (stored: Record<string, unknown>) => delete stored.a]
    ])('steps are dropped when one of their blocks was %s elsewhere', (_change, apply) => {
        const {workspace, first, second, edit, show} = setup();
        edit(first, {blockId: 'a'});
        show(first, second);
        apply(first.stored);
        expect(show(second, first)).toBe(false);
        expect(workspace.undoStack_).toEqual([]);
    });

    test('changes to blocks that no step mentions do not matter', () => {
        const {first, second, edit, show} = setup();
        edit(first, {blockId: 'a'});
        show(first, second);
        first.stored.b = block(null, null, '99');
        expect(show(second, first)).toBe(true);
    });

    test('steps are dropped when their variable is gone', () => {
        const {first, second, edit, show} = setup();
        first.variables.score = {name: 'score', type: ''};
        edit(first, {varId: 'score'});
        show(first, second);
        delete first.variables.score;
        expect(show(second, first)).toBe(false);
    });

    test('steps for blocks that were already deleted by an edit are kept', () => {
        const {first, second, edit, show} = setup();
        delete first.stored.a;
        edit(first, {blockId: 'a', ids: ['a']});
        show(first, second);
        expect(show(second, first)).toBe(true);
    });

    test('deleting a sprite, costume or sound discards kept redo steps', () => {
        const {undo, workspace, first, second, edit, show} = setup();
        workspace.redoStack_.push(edit(first, {blockId: 'a'}));
        show(first, second);
        undo.deletionRecorded();
        show(second, first);
        expect(workspace.undoStack_).toHaveLength(1);
        expect(workspace.redoStack_).toEqual([]);
    });

    test('steps follow the sprite into a new workspace', () => {
        const {undo, workspace, first, edit} = setup();
        edit(first, {blockId: 'a'});
        undo.keep(first.target, workspace);
        const remounted = makeWorkspace('remounted');
        const listener = jest.fn();
        undo.onRestored(listener);
        undo.restore(first.target, remounted);
        expect(remounted.undoStack_[0]?.workspaceId).toBe('remounted');
        expect(listener).toHaveBeenCalledTimes(1);
    });

    test('steps are dropped when another sprite renamed their variable', () => {
        const {first, second, edit, show} = setup();
        first.variables.score = {name: 'points', type: ''};
        edit(first, {type: 'var_rename', varId: 'score'});
        show(first, second);
        first.variables.score = {name: 'lives', type: ''};
        expect(show(second, first)).toBe(false);
    });

    test.each<['undo' | 'redo', 'undoStack_' | 'redoStack_', string]>([
        ['undo', 'undoStack_', 'var_create'],
        ['redo', 'redoStack_', 'var_delete']
    ])('%s cannot remove a variable another sprite started using', (_name, stack, type) => {
        const {undo, workspace, first, second, show} = setup();
        first.variables.score = {name: 'score', type: ''};
        const older: UndoEvent = {blockId: 'a', group: 'older'};
        const removal: UndoEvent = {type, varId: 'score', group: 'variable'};
        const sameAction: UndoEvent = {blockId: 'a', group: 'variable'};
        const newer: UndoEvent = {blockId: 'b', group: 'newer'};
        workspace[stack].push(older, removal, sameAction, newer);
        for (const event of workspace[stack]) undo.edited(first.target, event);
        const used: Record<string, unknown> = {};
        first.targets.push({isOriginal: true, blocks: {getAllVariableAndListReferences: () => used}});
        show(first, second);
        show(second, first);
        expect(workspace[stack]).toEqual([older, removal, sameAction, newer]);
        show(first, second);
        used.score = [{}];
        show(second, first);
        expect(workspace[stack]).toEqual([newer]);
    });

    test('forgetting clears every sprite', () => {
        const {undo, workspace, first, second, edit, show} = setup();
        edit(first, {blockId: 'a'});
        show(first, second);
        edit(second, {blockId: 'b'});
        undo.forget(workspace);
        expect(workspace.undoStack_).toEqual([]);
        expect(show(second, first)).toBe(false);
    });
});
