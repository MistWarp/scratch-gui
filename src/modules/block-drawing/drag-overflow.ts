const ATTRIBUTE = 'data-holds-block-drag';

export interface DragSurface {
    getGroup: () => SVGElement;
    setBlocksAndShow: (blocks: SVGElement) => void;
    clearAndHide: (newSurface?: Element) => void;
}

export interface DragWorkspace {
    getBlockDragSurface?: () => DragSurface | null;
}

export const installBlockDragOverflow = (workspace: DragWorkspace): void => {
    const surface = workspace.getBlockDragSurface?.();
    if (!surface) return;

    let marked: Element[] = [];
    const show = surface.setBlocksAndShow.bind(surface);
    const hide = surface.clearAndHide.bind(surface);

    surface.setBlocksAndShow = blocks => {
        show(blocks);
        let element: Element | null = surface.getGroup().ownerSVGElement;
        while (element) {
            element.setAttribute(ATTRIBUTE, '');
            marked.push(element);
            element = element.parentElement;
        }
    };
    surface.clearAndHide = newSurface => {
        for (const element of marked) element.removeAttribute(ATTRIBUTE);
        marked = [];
        hide(newSurface);
    };
};
