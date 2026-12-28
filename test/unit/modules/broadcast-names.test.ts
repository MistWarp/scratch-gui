import {expect, jest, test} from '@jest/globals';
import {renameBroadcast} from '../../../src/modules/broadcast-names';

const fixture = () => {
    const first = {id: 'a', value: 'hello'};
    const other = {...first};
    const unrelated = {id: 'b', value: 'there'};
    const stage = {variables: {a: {name: 'hello', value: 'hello'}, b: {name: 'there', value: 'there'}}};
    const runtime = {
        getTargetForStage: () => stage,
        targets: [first, other, unrelated].map(field => ({
            blocks: {revision: 0, _blocks: {one: {fields: {BROADCAST_OPTION: field}}}, resetCache: jest.fn()}
        }))
    };
    const before = {type: 'var_rename', workspaceId: 'w', varId: 'a', run: jest.fn<(forward: boolean) => void>()};
    const events: Parameters<typeof renameBroadcast>[2] = {FIRE_QUEUE_: [before], setGroup: jest.fn()};
    const change = (type: string) => {
        events.FIRE_QUEUE_.push({...before, type, run: jest.fn()});
    };
    const workspace = {
        options: {readOnly: false},
        getVariableById: () => ({name: 'hello', getId: () => 'a'}),
        getVariable: (name: string) => (name === 'there' ? {name, getId: () => 'b'} : null),
        renameVariableById: () => {
            change('var_rename');
        },
        deleteVariableById: () => {
            change('var_delete');
        },
        getAllBlocks: () => []
    };
    const rename = (name: string) => {
        renameBroadcast(workspace, runtime, events, 'a', name);
    };
    return {runtime, rename, first, other, unrelated, stage, workspace, events, before};
};

test('rename and undo update all sprites without capturing earlier events', () => {
    const {rename, first, other, stage, events, before} = fixture();
    rename('next');
    before.run(false);
    expect(stage.variables.a.value).toBe('next');
    expect(other.value).toBe('next');
    events.FIRE_QUEUE_[1]?.run(false);
    expect(first.value).toBe('hello');
    expect(other.value).toBe('hello');
    events.FIRE_QUEUE_[1]?.run(true);
    expect(first.value).toBe('next');
});

test('undoing a merge leaves previous users of the destination alone', () => {
    const {rename, first, other, unrelated, events} = fixture();
    rename('there');
    expect(first).toEqual(unrelated);
    expect(other).toEqual(unrelated);
    events.FIRE_QUEUE_[1]?.run(false);
    expect(other).toEqual({id: 'a', value: 'hello'});
    expect(unrelated).toEqual({id: 'b', value: 'there'});
    events.FIRE_QUEUE_[1]?.run(true);
    expect(other).toEqual(unrelated);
});

test('blank, unchanged and read-only names leave the project alone', () => {
    const {rename, workspace, events} = fixture();
    rename('');
    rename('hello');
    workspace.options.readOnly = true;
    rename('next');
    expect(events.FIRE_QUEUE_).toHaveLength(1);
});

test('undo visits recreated and newly added receivers and updates revisions', () => {
    const {runtime, rename, events} = fixture();
    rename('next');
    const recreated = {id: 'a', value: 'next'};
    const added = {...recreated};
    const blocks = runtime.targets[0]?.blocks;
    if (!blocks) throw new Error('Missing blocks');
    blocks._blocks.one = {fields: {BROADCAST_OPTION: recreated}};
    runtime.targets.push({blocks: {
        revision: 0, _blocks: {one: {fields: {BROADCAST_OPTION: added}}}, resetCache: jest.fn()
    }});
    events.FIRE_QUEUE_[1]?.run(false);
    expect(recreated.value).toBe('hello');
    expect(added.value).toBe('hello');
    expect(blocks.revision).toBe(2);
    expect(runtime.targets[2]?.blocks.revision).toBe(0);
});

test.each(['there', 'next'])('undo after changing another sprite preserves its new message (%s)', name => {
    const {other, rename, events} = fixture();
    rename(name);
    Object.assign(other, {id: 'c', value: 'third'});
    events.FIRE_QUEUE_[1]?.run(false);
    events.FIRE_QUEUE_[1]?.run(true);
    expect(other).toEqual({id: 'c', value: 'third'});
});

test('merge follows a recreated reference and the current destination name on redo', () => {
    const {runtime, stage, rename, events} = fixture();
    rename('there');
    const recreated = {id: 'b', value: 'there'};
    const blocks = runtime.targets[0]?.blocks;
    if (!blocks) throw new Error('Missing blocks');
    blocks._blocks.one = {fields: {BROADCAST_OPTION: recreated}};
    events.FIRE_QUEUE_[1]?.run(false);
    expect(recreated).toEqual({id: 'a', value: 'hello'});
    stage.variables.b.name = 'changed';
    events.FIRE_QUEUE_[1]?.run(true);
    expect(recreated).toEqual({id: 'b', value: 'changed'});
});
