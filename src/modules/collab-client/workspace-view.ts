import {sameValue, textOf, type JsonRecord} from '../collab-document';
import type {EditorVm, VmBlocks} from './vm-types';

const BUSY_RETRY_MS = 50;

export interface WorkspaceBlock {
    id: string;
    getRootBlock(): WorkspaceBlock;
    getDescendants(ordered: boolean): WorkspaceBlock[];
    getRelativeToSurfaceXY(): {x: number; y: number};
    moveBy(x: number, y: number): void;
    getField(name: string): {setValue(value: string): void} | null;
    dispose(healStack: boolean, animate: boolean): void;
    select?(): void;
}

interface UndoEvent {
    type: string;
    varId?: string;
}

export interface EditorWorkspace {
    id: string;
    RTL?: boolean;
    _mwEditingTargetId?: string | null;
    undoStack_?: UndoEvent[];
    redoStack_?: UndoEvent[];
    isDragging?(): boolean;
    getBlockById(id: string): WorkspaceBlock | null;
    getCommentById(id: string): {dispose(): void} | null;
}

interface FloatingEditor {
    isVisible(): boolean;
    owner_?: {sourceBlock_?: WorkspaceBlock | null} | null;
}

export interface BlocksEditor {
    selected?: {id: string} | null;
    WidgetDiv?: FloatingEditor;
    DropDownDiv?: FloatingEditor;
    Events: {disable(): void; enable(): void; fireNow_?(): void};
    Xml: {
        textToDom(text: string): Element;
        domToWorkspace(dom: Element, workspace: EditorWorkspace): string[];
        restoreFrameVisibility_?(workspace: EditorWorkspace, block: WorkspaceBlock): void;
    };
}

export interface WorkspaceSource {
    workspace: () => EditorWorkspace | null;
    blocks: () => BlocksEditor | null;
}

const rootOf = (blocks: VmBlocks, id: string): string | null => {
    const seen = new Set<string>();
    let current = id;
    for (;;) {
        const block = blocks.getBlock(current);
        if (!block || seen.has(current)) return null;
        seen.add(current);
        if (typeof block.parent !== 'string') return current;
        current = block.parent;
    }
};

const childrenOf = (block: Record<string, unknown>): string[] => {
    const inputs = Object.values(block.inputs as Record<string, {block?: string | null; shadow?: string | null}>);
    return [block.next, ...inputs.flatMap(({block: child, shadow}) => [child, shadow])]
        .filter((id): id is string => typeof id === 'string');
};

const fieldValues = (record: JsonRecord): Record<string, JsonRecord> =>
    (record.fields ?? {}) as Record<string, JsonRecord>;

const isSimpleChange = (before: JsonRecord, after: JsonRecord): boolean => {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (key === 'x' || key === 'y') continue;
        if (key !== 'fields') {
            if (!sameValue(before[key], after[key])) return false;
            continue;
        }
        const old = fieldValues(before);
        const next = fieldValues(after);
        if (Object.keys(old).length !== Object.keys(next).length) return false;
        for (const [name, field] of Object.entries(next)) {
            const previous = old[name];
            if (!previous || !sameValue({...previous, value: null}, {...field, value: null})) return false;
            if (!sameValue(previous.value, field.value) && (field.id || typeof field.value !== 'string')) return false;
        }
    }
    return true;
};

const isProcedure = (record: JsonRecord | undefined): boolean =>
    Boolean(textOf(record?.opcode)?.startsWith('procedures_') && record?.opcode !== 'procedures_call');

export class WorkspaceView {
    private readonly simple = new Set<string>();
    private readonly rebuilt = new Set<string>();
    private readonly comments = new Set<string>();
    private targetId: string | null = null;
    private everything = false;
    private holds = 0;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private closed = false;

    constructor (private readonly vm: EditorVm, private readonly source: WorkspaceSource) {}

    blockChanged (targetId: string, id: string, before?: JsonRecord, after?: JsonRecord): void {
        if (!this.isShowing(targetId)) return;
        if (isProcedure(before) || isProcedure(after)) this.everything = true;
        else if (before && after && isSimpleChange(before, after) && !this.rebuilt.has(id)) this.simple.add(id);
        else this.rebuild(id);
        this.schedule();
    }

    commentChanged (targetId: string, id: string, before?: JsonRecord, after?: JsonRecord): void {
        if (!this.isShowing(targetId)) return;
        for (const record of [before, after]) {
            const blockId = textOf(record?.blockId);
            if (blockId) this.rebuild(blockId);
            else if (record) this.comments.add(id);
        }
        this.schedule();
    }

    redraw (targetId: string, id: string): void {
        if (!this.isShowing(targetId)) return;
        this.rebuild(id);
        this.schedule();
    }

    redrawEverything (): void {
        this.everything = true;
        this.schedule();
    }

    variableRemoved (id: string): void {
        const workspace = this.source.workspace();
        for (const stack of [workspace?.undoStack_, workspace?.redoStack_]) {
            const kept = stack?.filter(({type, varId}) => type !== 'var_rename' || varId !== id);
            if (stack && kept) stack.splice(0, stack.length, ...kept);
        }
    }

    finishEvents (): void {
        this.source.blocks()?.Events.fireNow_?.();
    }

    hold (): void {
        this.holds++;
    }

    release (): void {
        this.holds--;
        this.schedule();
    }

    close (): void {
        this.closed = true;
        if (this.timer !== null) clearTimeout(this.timer);
        const waiting = [this.simple, this.rebuilt, this.comments].some(({size}) => size > 0);
        if (this.everything || waiting) this.vm.emitWorkspaceUpdate();
    }

    private rebuild (id: string): void {
        this.simple.delete(id);
        this.rebuilt.add(id);
    }

    private isShowing (targetId: string): boolean {
        if (this.vm.editingTarget?.id !== targetId) return false;
        if (this.targetId !== targetId) {
            this.targetId = targetId;
            this.clear();
        }
        return true;
    }

    private clear (): void {
        this.simple.clear();
        this.rebuilt.clear();
        this.comments.clear();
    }

    private schedule (delay = 0): void {
        if (this.timer !== null || this.closed || this.holds > 0) return;
        this.timer = setTimeout(() => {
            this.timer = null;
            this.draw();
        }, delay);
    }

    private draw (): void {
        if (this.closed || this.holds > 0) return;
        const workspace = this.source.workspace();
        const editor = this.source.blocks();
        editor?.Events.fireNow_?.();
        if (workspace?.isDragging?.() || (this.everything && this.isEditorOpen(editor))) {
            this.schedule(BUSY_RETRY_MS);
            return;
        }
        if (this.everything) {
            this.everything = false;
            this.clear();
            this.vm.emitWorkspaceUpdate();
            return;
        }
        const target = this.vm.editingTarget;
        if (!target || !editor || !workspace?._mwEditingTargetId || target.id !== this.targetId) {
            this.clear();
            return;
        }
        if (workspace._mwEditingTargetId !== target.id) {
            this.schedule(BUSY_RETRY_MS);
            return;
        }
        const {old, roots} = this.affected(workspace, target.blocks);
        if (this.isEditorOpenIn(editor, old)) {
            this.schedule(BUSY_RETRY_MS);
            return;
        }
        try {
            this.patch(editor, workspace, old, roots);
        } catch (error) {
            console.error('Drawing the workspace again after a live change could not be patched in', error);
            this.vm.emitWorkspaceUpdate();
        }
        this.clear();
    }

    private affected (workspace: EditorWorkspace, blocks: VmBlocks): {old: Set<string>; roots: Set<string>} {
        const old = new Set<string>();
        const roots = new Set<string>();
        const seen = new Set<string>();
        const queue = Array.from(this.rebuilt);
        for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
            if (seen.has(id)) continue;
            seen.add(id);
            const drawn = workspace.getBlockById(id)?.getRootBlock();
            if (drawn && !old.has(drawn.id)) {
                old.add(drawn.id);
                for (const block of drawn.getDescendants(false)) queue.push(block.id);
            }
            const root = rootOf(blocks, id);
            if (root !== null) roots.add(root);
            const block = blocks.getBlock(id);
            if (block) queue.push(...childrenOf(block));
            if (root !== null) queue.push(root);
        }
        return {old, roots};
    }

    private isEditorOpen (editor: BlocksEditor | null): boolean {
        return [editor?.WidgetDiv, editor?.DropDownDiv].some(floating => floating?.isVisible());
    }

    private isEditorOpenIn (editor: BlocksEditor, old: Set<string>): boolean {
        return [editor.WidgetDiv, editor.DropDownDiv].some(floating => {
            if (!floating?.isVisible()) return false;
            const block = floating.owner_?.sourceBlock_;
            return !block || old.has(block.getRootBlock().id) || this.simple.has(block.id);
        });
    }

    private patch (editor: BlocksEditor, workspace: EditorWorkspace, old: Set<string>, roots: Set<string>): void {
        const target = this.vm.editingTarget;
        if (!target) return;
        const selected = editor.selected?.id;
        editor.Events.disable();
        try {
            for (const id of old) workspace.getBlockById(id)?.dispose(false, false);
            const comments: string[] = [];
            for (const id of this.comments) {
                workspace.getCommentById(id)?.dispose();
                const comment = target.comments[id];
                if (comment && !comment.blockId) comments.push(comment.toXML());
            }
            const scripts = Array.from(roots).filter(id => target.blocks.getBlock(id)?.shadow !== true)
                .map(id => target.blocks.blockToXML(id, target.comments) ?? '');
            if (comments.length || scripts.length) {
                const xml = `<xml xmlns="http://www.w3.org/1999/xhtml">${comments.join('')}${scripts.join('')}</xml>`;
                for (const id of editor.Xml.domToWorkspace(editor.Xml.textToDom(xml), workspace)) {
                    const block = workspace.getBlockById(id);
                    if (block) editor.Xml.restoreFrameVisibility_?.(workspace, block);
                }
            }
            for (const id of this.simple) this.changeInPlace(workspace, id, target.blocks.getBlock(id));
        } finally {
            editor.Events.enable();
        }
        if (selected && !editor.selected) workspace.getBlockById(selected)?.select?.();
    }

    private changeInPlace (workspace: EditorWorkspace, id: string, live?: Record<string, unknown>): void {
        const block = workspace.getBlockById(id);
        if (!block || !live) return;
        const record = live as JsonRecord;
        for (const [name, {value, id: variable}] of Object.entries(fieldValues(record))) {
            if (typeof value === 'string' && !variable) block.getField(name)?.setValue(value);
        }
        if (record.topLevel !== true || typeof record.x !== 'number' || typeof record.y !== 'number') return;
        if (workspace.RTL) {
            this.redrawEverything();
            return;
        }
        const {x, y} = block.getRelativeToSurfaceXY();
        block.moveBy(record.x - x, record.y - y);
    }
}
