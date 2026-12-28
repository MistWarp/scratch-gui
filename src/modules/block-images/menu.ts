import {drawOffscreenBlocks, type DrawnScript} from '../block-drawing';

interface Block {
    workspace: Workspace;
    childBlocks_: DrawnScript[];
    getSvgRoot: () => SVGGElement;
}

interface Workspace {
    intersectionObserver?: {uncull: (script: DrawnScript) => void};
    getTopFrames: () => {isCollapsed: () => boolean; getBlockIds: () => string[]}[];
    getTopBlocks: (ordered: boolean) => DrawnScript[];
    getCanvas: () => SVGGElement;
    getTotalBlockCount: () => number;
    materializeAllScripts?: (() => void) | null;
    currentGesture_?: {
        targetBlock_?: Block;
        startWorkspace_?: Workspace;
        flyout_?: unknown;
        startBubble_?: unknown;
    };
}

interface Item {
    enabled: boolean;
    text: string;
    icon: string;
    separator: boolean;
    callback: () => void;
}

interface Editor {
    getMainWorkspace: () => Workspace | null;
    ContextMenu: {
        show: (event: Event, items: Item[], rtl: boolean) => void;
    };
}

interface Actions {
    label: (selection: boolean, format: 'svg' | 'png') => string;
    save: (prepare: () => {root: SVGGElement; hidden?: Set<string>}, format: 'svg' | 'png') => void;
}

const contexts = new WeakMap<Workspace, Actions>();
const installed = new WeakSet<Editor>();

export const installImageMenu = (editor: Editor, workspace: Workspace, actions: Actions): void => {
    contexts.set(workspace, actions);
    if (installed.has(editor)) return;
    installed.add(editor);
    const show = editor.ContextMenu.show;
    editor.ContextMenu.show = function (event, items, rtl) {
        const current = editor.getMainWorkspace();
        const gesture = current?.currentGesture_;
        const active = current && contexts.get(current);
        const block = gesture?.targetBlock_;
        if (current && active && gesture && !gesture.flyout_ && !gesture.startBubble_ &&
            (block ? block.workspace : gesture.startWorkspace_) === current) {
            const enabled = Boolean(block) || current.getTotalBlockCount() > 0;
            const additions = (['svg', 'png'] as const).map(format => ({
                enabled,
                text: active.label(Boolean(block), format),
                icon: 'exportImage',
                separator: format === 'svg',
                callback: () => {
                    active.save(() => {
                        if (block) {
                            drawOffscreenBlocks(block);
                            return {root: block.getSvgRoot()};
                        }
                        current.materializeAllScripts?.();
                        current.getTopBlocks(false).forEach(drawOffscreenBlocks);
                        const hidden = new Set(current.getTopFrames()
                            .filter(frame => frame.isCollapsed())
                            .flatMap(frame => frame.getBlockIds()));
                        return {root: current.getCanvas(), hidden};
                    }, format);
                }
            }));
            items = items.concat(additions);
        }
        show.call(this, event, items, rtl);
    };
};
