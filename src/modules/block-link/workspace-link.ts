interface LinkableBlock {
    getRelativeToSurfaceXY: () => {x: number; y: number};
    getSvgRoot: () => Element | null;
}

interface SelectionEvent {
    element?: string;
    newValue?: string | null;
    type: string;
}

type SelectionListener = (event: SelectionEvent) => void;

interface LinkableWorkspace {
    RTL?: boolean;
    addChangeListener: (listener: SelectionListener) => unknown;
    getBlockById: (id: string) => LinkableBlock | null;
    getMetrics: () => {contentLeft: number; contentTop: number; viewWidth: number};
    getParentSvg: () => Element | null;
    glowBlock: (id: string, glowing: boolean) => void;
    removeChangeListener: (listener: SelectionListener) => void;
    scale: number;
    scrollbar: {set: (x: number, y: number) => void} | null;
}

interface WorkspaceLink {
    dispose: () => void;
    highlight: (id: string | null) => void;
}

const EDGE = 24;

const MARGIN = 48;

const isInView = (block: Element, workspace: Element): boolean => {
    const inner = block.getBoundingClientRect();
    const outer = workspace.getBoundingClientRect();
    return inner.top >= outer.top && inner.top <= outer.bottom - EDGE &&
        inner.left >= outer.left && inner.left <= outer.right - EDGE;
};

const reveal = (workspace: LinkableWorkspace, block: LinkableBlock): void => {
    const {contentLeft, contentTop, viewWidth} = workspace.getMetrics();
    const left = workspace.RTL ? viewWidth - MARGIN : MARGIN;
    const {x, y} = block.getRelativeToSurfaceXY();
    workspace.scrollbar?.set((x * workspace.scale) - contentLeft - left, (y * workspace.scale) - contentTop - MARGIN);
};

const createWorkspaceLink = (
    workspace: LinkableWorkspace,
    onSelect: (id: string | null) => void
): WorkspaceLink => {
    let glowing: {block: LinkableBlock; id: string} | null = null;

    const stopGlow = () => {
        if (glowing && workspace.getBlockById(glowing.id)) workspace.glowBlock(glowing.id, false);
        glowing = null;
    };

    const listener: SelectionListener = event => {
        if (event.type !== 'ui' || event.element !== 'selected') return;
        if (event.newValue) stopGlow();
        onSelect(event.newValue ?? null);
    };
    workspace.addChangeListener(listener);

    return {
        dispose: () => {
            stopGlow();
            workspace.removeChangeListener(listener);
        },
        highlight: id => {
            const block = id === null ? null : workspace.getBlockById(id);
            if (block !== null && glowing?.block === block) return;
            stopGlow();
            if (id === null || !block) return;
            workspace.glowBlock(id, true);
            glowing = {block, id};
            const root = block.getSvgRoot();
            const canvas = workspace.getParentSvg();
            if (root && canvas && !isInView(root, canvas)) reveal(workspace, block);
        }
    };
};

export {createWorkspaceLink, type LinkableWorkspace, type WorkspaceLink};
