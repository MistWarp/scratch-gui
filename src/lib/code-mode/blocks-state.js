import LazyScratchBlocks from '../tw-lazy-scratch-blocks.js';

export const isCollaborating = vm => Boolean(vm && vm.editingCommands && vm.editingCommands.handler);

export const mainWorkspace = () => {
    if (!LazyScratchBlocks.isLoaded()) return null;
    const ScratchBlocks = LazyScratchBlocks.get();
    return ScratchBlocks && ScratchBlocks.getMainWorkspace ? ScratchBlocks.getMainWorkspace() : null;
};

export const blocksAttached = vm => {
    const workspace = mainWorkspace();
    return Boolean(workspace && Array.isArray(workspace.listeners_) &&
        workspace.listeners_.includes(vm.blockListener));
};

export const flushBlockly = vm => {
    if (!blocksAttached(vm)) return;
    const ScratchBlocks = LazyScratchBlocks.get();
    if (ScratchBlocks.Events && ScratchBlocks.Events.fireNow_) ScratchBlocks.Events.fireNow_();
};
