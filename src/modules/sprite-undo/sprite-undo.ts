export interface UndoEvent {
    readonly type?: string;
    readonly group?: string;
    readonly blockId?: string | null;
    readonly oldParentId?: string | null;
    readonly newParentId?: string | null;
    readonly ids?: readonly string[];
    readonly commentId?: string;
    readonly frameId?: string;
    readonly varId?: string;
    workspaceId?: string;
}

export interface UndoWorkspace {
    readonly id: string;
    readonly undoStack_: UndoEvent[];
    readonly redoStack_: UndoEvent[];
    clearUndo: () => void;
}

interface BlockInput {
    readonly name: string;
    readonly block: string | null;
}

interface BlockField {
    readonly name: string;
    readonly id?: string | null;
    readonly value?: unknown;
}

interface UndoBlock {
    readonly opcode: string;
    readonly parent: string | null;
    readonly next: string | null;
    readonly shadow?: boolean;
    readonly inputs: Readonly<Record<string, BlockInput>>;
    readonly fields: Readonly<Record<string, BlockField>>;
    readonly mutation?: unknown;
}

interface UndoVariable {
    readonly name: string;
    readonly type: string;
    readonly isCloud?: boolean;
}

interface VariableUser {
    readonly isOriginal?: boolean;
    readonly blocks: {
        getAllVariableAndListReferences: (blocks: null, broadcasts: boolean) => Readonly<Record<string, unknown>>;
    };
}

export interface UndoTarget {
    readonly blocks: {getBlock: (id: string) => UndoBlock | undefined};
    readonly comments?: Readonly<Record<string, {readonly text?: string}>>;
    readonly frames?: Readonly<Record<string, {readonly title?: string}>>;
    readonly variables?: Readonly<Record<string, UndoVariable>>;
    readonly runtime?: {readonly targets: readonly unknown[]};
    lookupVariableById?: (id: string) => UndoVariable | null | undefined;
}

interface History {
    undo: UndoEvent[];
    redo: UndoEvent[];
    deletions: number;
    readonly seen: Map<string, string>;
}

export interface SpriteUndo {
    edited: (target: UndoTarget, event: UndoEvent) => void;
    keep: (target: UndoTarget, workspace: UndoWorkspace) => void;
    restore: (target: UndoTarget, workspace: UndoWorkspace) => boolean;
    deletionRecorded: () => void;
    forget: (workspace: UndoWorkspace | null) => void;
    onRestored: (listener: () => void) => () => void;
}

const partsOf = (event: UndoEvent): string[] => {
    const parts = [event.blockId, event.oldParentId, event.newParentId, ...(event.ids ?? [])]
        .filter((id): id is string => Boolean(id))
        .map(id => `block:${id}`);
    if (event.commentId) parts.push(`comment:${event.commentId}`);
    if (event.frameId) parts.push(`frame:${event.frameId}`);
    if (event.varId) parts.push(`variable:${event.varId}`);
    return parts;
};

const describeBlock = (block: UndoBlock | undefined): string => {
    if (!block) return '';
    return JSON.stringify([
        block.opcode,
        block.shadow ? null : block.parent,
        block.next,
        Object.values(block.inputs).filter(input => input.block)
            .map(input => [input.name, input.block])
            .sort(),
        Object.values(block.fields).map(field => [field.name, field.id ?? field.value])
            .sort(),
        block.mutation ?? null
    ]);
};

const describeVariable = (target: UndoTarget, id: string): string => {
    const variable = target.lookupVariableById?.(id);
    if (!variable) return '';
    return JSON.stringify([variable.name, variable.type, Boolean(variable.isCloud), Boolean(target.variables?.[id])]);
};

const describe = (target: UndoTarget, part: string): string => {
    const split = part.indexOf(':');
    const id = part.slice(split + 1);
    switch (part.slice(0, split)) {
    case 'block':
        return describeBlock(target.blocks.getBlock(id));
    case 'comment':
        return target.comments?.[id] ? JSON.stringify([target.comments[id].text]) : '';
    case 'frame':
        return target.frames?.[id] ? JSON.stringify([target.frames[id].title]) : '';
    default:
        return describeVariable(target, id);
    }
};

const withoutSharedRemovals = (target: UndoTarget, events: UndoEvent[], removal: string): UndoEvent[] => {
    const removed = events.filter(event => event.type === removal && event.varId);
    if (!removed.length) return events;
    const others = (target.runtime?.targets ?? []) as readonly VariableUser[];
    const references = others
        .filter(other => other.isOriginal && (other as unknown) !== target)
        .map(other => other.blocks.getAllVariableAndListReferences(null, true));
    const shared = removed.filter(event => references.some(used => event.varId && used[event.varId]));
    const last = shared.at(-1);
    if (!last) return events;
    let start = events.lastIndexOf(last) + 1;
    while (last.group && events[start]?.group === last.group) start++;
    return events.slice(start);
};

export const createSpriteUndo = (): SpriteUndo => {
    let histories = new WeakMap<UndoTarget, History>();
    const listeners = new Set<() => void>();
    let deletions = 0;

    const historyOf = (target: UndoTarget): History => {
        let history = histories.get(target);
        if (!history) {
            history = {undo: [], redo: [], deletions, seen: new Map()};
            histories.set(target, history);
        }
        return history;
    };

    return {
        edited: (target, event) => {
            if (event.type === 'ui') return;
            const {seen} = historyOf(target);
            for (const part of partsOf(event)) seen.set(part, describe(target, part));
        },
        keep: (target, workspace) => {
            const history = historyOf(target);
            history.undo = [...workspace.undoStack_];
            history.redo = [...workspace.redoStack_];
            history.deletions = deletions;
            const needed = new Set([...history.undo, ...history.redo].flatMap(partsOf));
            for (const part of [...history.seen.keys()]) {
                if (!needed.has(part)) history.seen.delete(part);
            }
        },
        restore: (target, workspace) => {
            workspace.clearUndo();
            const history = histories.get(target);
            if (!history) return false;
            const unchanged = [...history.seen].every(([part, before]) => describe(target, part) === before);
            if (!unchanged) {
                histories.delete(target);
                return false;
            }
            const undo = withoutSharedRemovals(target, history.undo, 'var_create');
            const redo = history.deletions === deletions ?
                withoutSharedRemovals(target, history.redo, 'var_delete') :
                [];
            for (const event of [...undo, ...redo]) event.workspaceId = workspace.id;
            workspace.undoStack_.push(...undo);
            workspace.redoStack_.push(...redo);
            for (const listener of [...listeners]) listener();
            return undo.length + redo.length > 0;
        },
        deletionRecorded: () => {
            deletions++;
        },
        forget: workspace => {
            histories = new WeakMap();
            workspace?.clearUndo();
        },
        onRestored: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        }
    };
};

export const spriteUndo = createSpriteUndo();
