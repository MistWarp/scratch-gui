import VM from 'scratch-vm';
import {moveTargets, passListIndexes} from '../../../src/addons/addons/folders/reorder';
import {reorderSpriteTile, setSpriteTileReorder} from '../../../src/lib/sprite-tile-order';
import spritePosition from '../../../src/addons/addons/initialise-sprite-position/userscript';

const withTargets = names => {
    const vm = new VM();
    vm.emitTargetsUpdate = () => {};
    vm.runtime.targets = Array.from(names, name => ({id: name}));
    const order = () => vm.runtime.targets.map(({id}) => id).join('');
    const pick = text => Array.from(text, name => vm.runtime.targets.find(({id}) => id === name));
    return {vm, order, pick};
};

test('a whole folder moves up, down and back together when it was split', () => {
    for (const [start, wanted, moved] of [
        ['SabcXYZ', 'SXYabcZ', 'abc'],
        ['SXYabc', 'SabcXY', 'abc'],
        ['SabX', 'SXab', 'ab'],
        ['SaXbYc', 'SXabcY', 'abc'],
        ['SaX', 'SaX', 'a']
    ]) {
        const {vm, order, pick} = withTargets(start);
        expect(moveTargets(vm, pick(wanted), pick(moved))).toBe(true);
        expect(order()).toBe(wanted);
        vm.quit();
    }
});

test('a refused move stops there', () => {
    const {vm, order, pick} = withTargets('SabX');
    vm.reorderTarget = jest.fn(() => true);
    expect(moveTargets(vm, pick('SXab'), pick('ab'))).toBe(false);
    expect(vm.reorderTarget).toHaveBeenCalledTimes(1);
    expect(order()).toBe('SabX');
    vm.quit();
});

test('only the sprite pane counts folders, the engine keeps real indexes', () => {
    const {vm, order} = withTargets('SabX');
    const reorder = jest.fn(() => true);
    reorderSpriteTile(vm, 1, 2);
    expect(order()).toBe('SbaX');
    setSpriteTileReorder(reorder);
    reorderSpriteTile(vm, 5, 2);
    expect(reorder).toHaveBeenCalledWith(5, 2);
    vm.reorderTarget(1, 2);
    expect(order()).toBe('SabX');
    setSpriteTileReorder(null);
    vm.quit();
});

test('a refused reorder in a shared session is reported', async () => {
    const vm = new VM();
    const errors = [];
    vm.on('EDIT_COMMAND_ERROR', error => errors.push(error.message));
    passListIndexes(vm, 'reorderCostume');
    vm.editingCommands.handler = () => {
        throw new Error('Watching');
    };
    vm.reorderCostume('a', 1, 2);
    await Promise.resolve();
    await Promise.resolve();
    expect(errors).toEqual(['Watching']);
    vm.quit();
});

test('new sprites start at the chosen position, restored ones stay where they were', async () => {
    const vm = new VM();
    vm.editingCommands.originals.addSprite = () => Promise.resolve();
    vm.runtime.getTargetForStage = () => ({constructor: {prototype: {}}});
    vm.deleteSprite = () => () => Promise.resolve().then(() => vm.addSprite(new Uint8Array(1)));
    vm.editingTarget = {postSpriteInfo: jest.fn()};
    const settings = {x: 12, y: -8, library: false};
    await spritePosition({addon: {
        self: {disabled: false}, settings: {get: key => settings[key]}, tab: {traps: {vm}}
    }});
    await vm.addSprite('{}');
    expect(vm.editingTarget.postSpriteInfo).toHaveBeenCalledWith({x: 12, y: -8});
    vm.editingTarget.postSpriteInfo.mockClear();
    await vm.deleteSprite('a')();
    expect(vm.editingTarget.postSpriteInfo).not.toHaveBeenCalled();
    await vm.addSprite('{}');
    expect(vm.editingTarget.postSpriteInfo).toHaveBeenCalledTimes(1);
    vm.quit();
});
