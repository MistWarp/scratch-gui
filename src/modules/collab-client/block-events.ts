import type {BlockEvent, VmBlocks} from './vm-types';

const SYNCED = new Set([
    'create', 'delete', 'change', 'move', 'var_create', 'var_delete', 'var_rename',
    'comment_create', 'comment_delete', 'comment_change', 'comment_move',
    'frame_create', 'frame_delete', 'frame_change', 'frame_move'
]);

export const isEdit = (event: BlockEvent): boolean =>
    SYNCED.has(event.type) && !(event.type === 'change' && ['select', 'click'].includes(event.element ?? ''));

interface Place {
    parent?: string;
    input?: string;
}

const inputsOf = (block: Record<string, unknown>): Record<string, {block?: string | null; shadow?: string | null}> =>
    (block.inputs ?? {}) as Record<string, {block?: string | null; shadow?: string | null}>;

const placeOf = (blocks: VmBlocks, id: string): Place => {
    const parentId = blocks.getBlock(id)?.parent;
    if (typeof parentId !== 'string') return {};
    const parent = blocks.getBlock(parentId);
    if (!parent) return {};
    const input = Object.entries(inputsOf(parent)).find(([, value]) => value.block === id);
    if (input) return {parent: parentId, input: input[0]};
    return parent.next === id ? {parent: parentId} : {};
};

const detach = (blocks: VmBlocks, id: string, position: {x: number; y: number}): void => {
    const {parent, input} = placeOf(blocks, id);
    blocks.moveBlock({
        id,
        ...(parent ? {oldParent: parent} : {}),
        ...(input ? {oldInput: input} : {}),
        newCoordinate: position
    });
};

const descendants = (blocks: VmBlocks, id: string, found = new Set<string>()): Set<string> => {
    const block = blocks.getBlock(id);
    if (!block || found.has(id)) return found;
    found.add(id);
    if (typeof block.next === 'string') descendants(blocks, block.next, found);
    for (const {block: child, shadow} of Object.values(inputsOf(block))) {
        if (child) descendants(blocks, child, found);
        if (shadow) descendants(blocks, shadow, found);
    }
    return found;
};

const isInside = (blocks: VmBlocks, id: string, root: string): boolean => descendants(blocks, root).has(id);

export type EventOutcome = 'handled' | 'native' | 'stale';

const listenToMove = (blocks: VmBlocks, event: BlockEvent, id: string): EventOutcome => {
    const place = placeOf(blocks, id);
    const {newParentId, newInputName} = event;
    const missingParent = newParentId !== undefined && !blocks.getBlock(newParentId);
    const loops = newParentId !== undefined && isInside(blocks, newParentId, id);
    if (!missingParent && !loops && place.parent === event.oldParentId && place.input === event.oldInputName) {
        return 'native';
    }
    if (missingParent || loops) {
        detach(blocks, id, event.newCoordinate ?? {x: 0, y: 0});
        return 'stale';
    }
    blocks.moveBlock({
        id,
        ...(place.parent ? {oldParent: place.parent} : {}),
        ...(place.input ? {oldInput: place.input} : {}),
        ...(newParentId ? {newParent: newParentId} : {}),
        ...(newInputName ? {newInput: newInputName} : {}),
        ...(event.newCoordinate ? {newCoordinate: event.newCoordinate} : {})
    });
    return 'handled';
};

const keepUnseenBlocks = (blocks: VmBlocks, event: BlockEvent, id: string): EventOutcome => {
    if (!event.ids) return 'native';
    const seen = new Set(event.ids);
    let kept = false;
    for (const child of descendants(blocks, id)) {
        const block = blocks.getBlock(child);
        if (!block || block.shadow === true || seen.has(child)) continue;
        if (typeof block.parent === 'string' && seen.has(block.parent)) {
            detach(blocks, child, {x: 0, y: 0});
            kept = true;
        }
    }
    if (!kept) return 'native';
    blocks.blocklyListen(event);
    return 'stale';
};

export const reconcileEvent = (blocks: VmBlocks, event: BlockEvent): EventOutcome => {
    const {type, blockId} = event;
    if (!blockId || !['change', 'delete', 'move'].includes(type)) return 'native';
    if (!blocks.getBlock(blockId)) return 'stale';
    if (type === 'move') return listenToMove(blocks, event, blockId);
    return type === 'delete' ? keepUnseenBlocks(blocks, event, blockId) : 'native';
};
