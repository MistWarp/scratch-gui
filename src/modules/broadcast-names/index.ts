interface Message {
    name: string;
    getId: () => string;
}
interface Field {
    name: string;
    getValue: () => string;
    setValue: (value: string) => void;
}
interface Workspace {
    options: {readOnly?: boolean};
    targetWorkspace?: Workspace;
    getVariableById: (id: string) => Message | null;
    getVariable: (name: string, type: string) => Message | null;
    renameVariableById: (id: string, name: string) => void;
    deleteVariableById: (id: string) => void;
    materializeAllScripts?: () => void;
    getAllBlocks: () => {inputList: {fieldRow: Field[]}[]}[];
}
interface Reference {
    id: string;
    value: string;
}
interface Runtime {
    targets: {blocks: {
        _blocks: Record<string, {fields: {BROADCAST_OPTION?: Reference}}>;
        revision: number;
        resetCache: () => void;
    }}[];
    getTargetForStage: () => {variables: Record<string, {name: string; value: string}>};
}
interface Change {
    type: string;
    varId?: string;
    workspaceId: string;
    run: (forward: boolean) => void;
}
interface VariableField {
    defaultType_: string;
    sourceBlock_: {workspace: Workspace};
    getValue: () => string;
}
interface Editor {
    Events: {FIRE_QUEUE_: Change[]; setGroup: (group: boolean) => void};
    Variables: {trimName_: (name: string) => string};
    FieldVariable: {
        dropdownCreate: (this: VariableField) => string[][];
        prototype: {
            onItemSelected: (this: VariableField, menu: unknown, item: {getValue: () => string}) => void;
        };
    };
    prompt: (text: string, initial: string, save: (value: string) => void, title: string, type: string) => void;
}
interface Context {
    runtime: Runtime;
    label: () => string;
    title: () => string;
    question: (name: string) => string;
}

const type = 'broadcast_msg';
const command = 'RENAME_BROADCAST_MESSAGE_ID';
const contexts = new WeakMap<Workspace, Context>();
const installed = new WeakSet<Editor>();

export const renameBroadcast = (
    workspace: Workspace, runtime: Runtime, events: Editor['Events'], id: string, name: string
): void => {
    const source = workspace.getVariableById(id);
    const stage = runtime.getTargetForStage();
    if (!source || !stage.variables[id] || workspace.options.readOnly || !name || name === source.name) return;
    const oldName = source.name;
    const destination = workspace.getVariable(name, type);
    const nextId = destination ? destination.getId() : id;
    if (destination && (nextId === id || !stage.variables[nextId])) return;

    const merged = new WeakMap<Runtime['targets'][number]['blocks'], Set<string>>();
    if (destination) {
        for (const {blocks} of runtime.targets) {
            const affected = new Set<string>();
            for (const [key, block] of Object.entries(blocks._blocks)) {
                if (block.fields.BROADCAST_OPTION?.id === id) affected.add(key);
            }
            merged.set(blocks, affected);
        }
    }
    const apply = (forward: boolean): void => {
        const value = forward ? (destination ? stage.variables[nextId]?.name : name) : oldName;
        if (!value) return;
        const variable = stage.variables[id];
        if (!destination && variable) variable.value = value;
        const expected = forward ? id : nextId;
        const replacement = forward ? nextId : id;
        for (const blocks of new Set(runtime.targets.map(target => target.blocks))) {
            let changed = false;
            for (const [key, block] of Object.entries(blocks._blocks)) {
                if (destination && !merged.get(blocks)?.has(key)) continue;
                const field = block.fields.BROADCAST_OPTION;
                if (field?.id !== expected || (expected === replacement && field.value === value)) continue;
                field.id = replacement;
                field.value = value;
                changed = true;
            }
            if (changed) {
                blocks.revision++;
                blocks.resetCache();
            }
        }
    };

    const start = events.FIRE_QUEUE_.length;
    if (destination) {
        workspace.materializeAllScripts?.();
        events.setGroup(true);
        try {
            for (const block of workspace.getAllBlocks()) {
                for (const input of block.inputList) {
                    for (const field of input.fieldRow) {
                        if (field.name === 'BROADCAST_OPTION' && field.getValue() === id) field.setValue(nextId);
                    }
                }
            }
            workspace.deleteVariableById(id);
        } finally {
            events.setGroup(false);
        }
    } else {
        workspace.renameVariableById(id, name);
    }
    const event = events.FIRE_QUEUE_.slice(start).find(change =>
        change.varId === id && change.type === (destination ? 'var_delete' : 'var_rename')
    );
    if (!event) return;
    const run = event.run.bind(event);
    event.run = forward => {
        run(forward);
        apply(forward);
    };
    apply(true);
};

export const installBroadcastNames = (editor: Editor, workspace: Workspace, context: Context): void => {
    contexts.set(workspace, context);
    if (installed.has(editor)) return;
    installed.add(editor);
    const fields = editor.FieldVariable;
    const dropdown = fields.dropdownCreate;
    const select = fields.prototype.onItemSelected;
    const owner = (field: VariableField) => {
        const current = field.sourceBlock_.workspace;
        return current.targetWorkspace ?? current;
    };
    fields.dropdownCreate = function () {
        const options = dropdown.call(this);
        if (this.defaultType_ === type) {
            const target = owner(this);
            const active = contexts.get(target);
            if (active && !target.options.readOnly && target.getVariableById(this.getValue())) {
                options.push([active.label(), command]);
            }
        }
        return options;
    };
    fields.prototype.onItemSelected = function (menu, item) {
        if (item.getValue() !== command) {
            select.call(this, menu, item);
            return;
        }
        const target = owner(this);
        const active = contexts.get(target);
        const id = this.getValue();
        const variable = target.getVariableById(id);
        if (!active || !variable || target.options.readOnly) return;
        const stage = active.runtime.getTargetForStage();
        editor.prompt(active.question(variable.name), variable.name, input => {
            if (stage === active.runtime.getTargetForStage() && target.getVariableById(id) === variable) {
                renameBroadcast(target, active.runtime, editor.Events, id, editor.Variables.trimName_(input));
            }
        }, active.title(), type);
    };
};
