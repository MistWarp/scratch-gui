interface DragPoint {
    x: number;
    y: number;
}

interface BlockDragSource {
    on: (name: string, listener: (...args: never[]) => void) => unknown;
    off: (name: string, listener: (...args: never[]) => void) => unknown;
}

interface BlockDragHandlers {
    onDrop: (point: DragPoint, topBlockId: string) => void;
    onLeave: () => void;
    onMove: (point: DragPoint) => void;
}

const watchBlockDrag = (vm: BlockDragSource, {onDrop, onLeave, onMove}: BlockDragHandlers): (() => void) => {
    let outside = false;
    let point: DragPoint | null = null;
    const handlePointer = (event: PointerEvent) => {
        point = {x: event.clientX, y: event.clientY};
        if (outside) onMove(point);
    };
    const handleUpdate = (isOutside: boolean) => {
        outside = isOutside;
        if (outside && point) onMove(point);
        else onLeave();
    };
    const handleEnd = (blocks: unknown, topBlockId: string) => {
        outside = false;
        onLeave();
        if (point) onDrop(point, topBlockId);
    };
    vm.on('BLOCK_DRAG_UPDATE', handleUpdate);
    vm.on('BLOCK_DRAG_END', handleEnd);
    document.addEventListener('pointermove', handlePointer, true);
    return () => {
        vm.off('BLOCK_DRAG_UPDATE', handleUpdate);
        vm.off('BLOCK_DRAG_END', handleEnd);
        document.removeEventListener('pointermove', handlePointer, true);
    };
};

export {watchBlockDrag, type BlockDragHandlers, type BlockDragSource, type DragPoint};
