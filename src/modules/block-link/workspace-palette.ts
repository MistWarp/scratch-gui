interface FoldableFlyout {
    setContainerVisible: (visible: boolean) => void;
}

interface FoldableToolbox {
    HtmlDiv: HTMLElement | null;
    twLayoutWidth_?: number;
    width: number;
}

interface FoldableWorkspace {
    getFlyout?: () => FoldableFlyout | null;
    getToolbox?: () => FoldableToolbox | null;
    resize: () => void;
}

interface OpenWidths {
    layout: number | undefined;
    width: number;
}

const openWidths = new WeakMap<FoldableToolbox, OpenWidths>();

const setPaletteFolded = (workspace: FoldableWorkspace, folded: boolean): void => {
    const toolbox = workspace.getToolbox?.();
    const flyout = workspace.getFlyout?.();
    if (!toolbox?.HtmlDiv || !flyout) return;
    const open = openWidths.get(toolbox);
    if (folded) {
        openWidths.set(toolbox, {
            layout: open ? open.layout : toolbox.twLayoutWidth_,
            width: toolbox.width || (open ? open.width : 0)
        });
        toolbox.width = 0;
        toolbox.twLayoutWidth_ = 0;
    } else if (open) {
        toolbox.width = open.width;
        toolbox.twLayoutWidth_ = open.layout;
        openWidths.delete(toolbox);
    } else {
        return;
    }
    toolbox.HtmlDiv.style.display = folded ? 'none' : '';
    flyout.setContainerVisible(!folded);
    workspace.resize();
};

export {setPaletteFolded, type FoldableWorkspace};
