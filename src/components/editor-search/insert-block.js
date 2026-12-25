import {showBlock} from '../../lib/code-mode/mode-switch.js';
import {getScratchBlocks} from '../../modules/blocks-registry';
import {getBlockFinder} from './block-finder.js';

const contains = (rect, {x, y}) => x > rect.left && x < rect.right && y > rect.top && y < rect.bottom;

const visibleArea = workspace => {
    const metrics = workspace.getMetrics();
    const {left, top} = workspace.getParentSvg().getBoundingClientRect();
    return {
        left: left + metrics.absoluteLeft,
        top: top + metrics.absoluteTop,
        right: left + metrics.absoluteLeft + metrics.viewWidth,
        bottom: top + metrics.absoluteTop + metrics.viewHeight
    };
};

const centreOf = ({bottom, left, right, top}) => ({x: (left + right) / 2, y: (top + bottom) / 2});

const createAt = (ScratchBlocks, workspace, block, position) => {
    workspace.setResizesEnabled(false);
    ScratchBlocks.Events.disable();
    let created;
    try {
        created = block.createWorkspaceForm();
        ScratchBlocks.scratchBlocksUtils.changeObscuredShadowIds(created);
        const bounds = created.svgPath_.getBoundingClientRect();
        created.moveBy(
            Math.floor((position.x - ((bounds.left + bounds.right) / 2)) / workspace.scale),
            Math.floor((position.y - ((bounds.top + bounds.bottom) / 2)) / workspace.scale)
        );
    } finally {
        ScratchBlocks.Events.enable();
    }
    if (ScratchBlocks.Events.isEnabled()) {
        ScratchBlocks.Events.fire(new ScratchBlocks.Events.BlockCreate(created));
    }
    return created;
};

const startDragging = (workspace, created, position) => {
    const event = {
        clientX: position.x,
        clientY: position.y,
        type: 'mousedown',
        stopPropagation: () => {},
        preventDefault: () => {},
        target: created.getSvgRoot()
    };
    return Boolean(workspace.getGesture(event)) && workspace.startDragWithFakeEvent(event, created);
};

const insertBlock = async ({dispatch, intl, isBlocksVisible, pointer, row, vm}) => {
    if (!isBlocksVisible && !await showBlock({dispatch, vm})) return;
    const ScratchBlocks = getScratchBlocks();
    const workspace = ScratchBlocks && ScratchBlocks.getMainWorkspace();
    if (!workspace) return;
    let {block} = row;
    if (block.typeInfo.workspace !== workspace) {
        const [match] = getBlockFinder(vm).find(row.title, intl).blocks;
        if (!match) return;
        block = match.block;
    }
    const area = visibleArea(workspace);
    const isPointing = isBlocksVisible && pointer && contains(area, pointer);
    let isDragging = false;
    try {
        const created = createAt(ScratchBlocks, workspace, block, isPointing ? pointer : centreOf(area));
        isDragging = isPointing && startDragging(workspace, created, pointer);
        if (!isDragging) created.select();
    } finally {
        if (!isDragging) workspace.setResizesEnabled(true);
    }
};

export default insertBlock;
