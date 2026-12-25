import Utils from '../../lib/find-bar/Utils';
import {showBlock} from '../../lib/code-mode/mode-switch.js';
import {whenWorkspaceReady} from '../../lib/code-mode/workspace-ready.js';
import {getScratchBlocks} from '../../modules/blocks-registry';
import {requestCostume, requestSound, revealInCode} from '../../reducers/editor-tab';

const CLEARANCE = 24;
const MIN_VISIBLE_WIDTH = 160;

const selectTarget = (vm, targetId) => {
    if (!vm.runtime.getTargetById(targetId)) return false;
    if (!vm.editingTarget || vm.editingTarget.id !== targetId) vm.setEditingTarget(targetId);
    return true;
};

const roomBeside = (workspace, panel) => {
    if (!panel) return null;
    const metrics = workspace.getMetrics();
    const workspaceLeft = workspace.getParentSvg().getBoundingClientRect().left + metrics.absoluteLeft;
    const offset = panel.getBoundingClientRect().right - workspaceLeft + CLEARANCE;
    return offset > CLEARANCE && metrics.viewWidth - offset > MIN_VISIBLE_WIDTH ? offset : null;
};

const scrollToPlace = ({panel, place, vm}) => {
    if (!selectTarget(vm, place.targetId)) return;
    whenWorkspaceReady(place.targetId).then(ready => {
        const ScratchBlocks = getScratchBlocks();
        const workspace = ready && ScratchBlocks && ScratchBlocks.getMainWorkspace();
        if (!workspace) return;
        const utils = new Utils(vm, ScratchBlocks);
        utils.offsetX = roomBeside(workspace, panel) || utils.offsetX;
        utils.scrollBlockIntoView(place.blockId);
    });
};

const openPlace = ({codeMode, dispatch, place, vm}) => {
    if (codeMode) {
        dispatch(revealInCode({kind: 'block', targetId: place.targetId, id: place.blockId}));
        return;
    }
    showBlock({dispatch, vm, targetId: place.targetId, blockId: place.blockId});
};

const openAsset = ({asset, dispatch, vm}) => {
    if (!selectTarget(vm, asset.targetId)) return;
    const request = asset.kind === 'costume' ? requestCostume : requestSound;
    dispatch(request(asset.targetId, asset.index));
};

const openSprite = ({codeMode, dispatch, targetId, vm}) => {
    if (selectTarget(vm, targetId) && codeMode) dispatch(revealInCode({kind: 'target', targetId}));
};

export {
    openAsset,
    openPlace,
    openSprite,
    scrollToPlace
};
