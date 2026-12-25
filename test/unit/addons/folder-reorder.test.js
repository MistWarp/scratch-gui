import VM from 'scratch-vm';
import {replaceReorder} from '../../../src/addons/addons/folders/reorder';
import spritePosition from '../../../src/addons/addons/initialise-sprite-position/userscript';

test('the folder list replaces the reordering the VM runs', () => {
    const vm = new VM();
    const reorder = jest.fn(() => true);
    replaceReorder(vm, 'reorderTarget', reorder);
    expect(vm.reorderTarget(5, 2)).toBe(true);
    expect(reorder).toHaveBeenCalledWith(5, 2);
    vm.quit();
});

test('a refused reorder in a shared session is reported', async () => {
    const vm = new VM();
    const errors = [];
    vm.on('EDIT_COMMAND_ERROR', error => errors.push(error.message));
    replaceReorder(vm, 'reorderTarget', () => true);
    vm.editingCommands.handler = () => {
        throw new Error('Watching');
    };
    vm.reorderTarget(1, 2);
    await Promise.resolve();
    await Promise.resolve();
    expect(errors).toEqual(['Watching']);
    vm.quit();
});

test('new sprites start at the chosen position', async () => {
    const vm = new VM();
    vm.editingCommands.originals.addSprite = () => Promise.resolve();
    vm.runtime.getTargetForStage = () => ({constructor: {prototype: {}}});
    vm.editingTarget = {postSpriteInfo: jest.fn()};
    const settings = {x: 12, y: -8, library: false};
    await spritePosition({addon: {
        self: {disabled: false}, settings: {get: key => settings[key]}, tab: {traps: {vm}}
    }});
    await vm.addSprite('{}');
    expect(vm.editingTarget.postSpriteInfo).toHaveBeenCalledWith({x: 12, y: -8});
});
