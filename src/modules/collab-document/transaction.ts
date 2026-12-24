import {
    createTouched, mixChange, mixTarget, recordKey, stageOf, targetFromSnapshot, touchTarget
} from './state';
import {VariableLookup} from './lookup';
import {recordOf, sameValue, textOf} from './values';
import type {Change, JsonRecord, ProjectState, RecordKind, TargetSnapshot, TargetState} from './types';

export interface Slot {
    child: string;
    input: string | null;
    shadow: boolean;
}

export const slotsOf = (block: JsonRecord): Slot[] => {
    const inputs = recordOf(block.inputs);
    const slots: Slot[] = [];
    for (const input of Object.keys(inputs).sort()) {
        const value = recordOf(inputs[input]);
        const child = textOf(value.block);
        const shadow = textOf(value.shadow);
        if (child) slots.push({child, input, shadow: false});
        if (shadow && shadow !== child) slots.push({child: shadow, input, shadow: true});
    }
    const next = textOf(block.next);
    if (next) slots.push({child: next, input: null, shadow: false});
    return slots;
};

export interface Seeds {
    blocks: Map<string, Set<string>>;
    comments: Map<string, Set<string>>;
    names: Set<string>;
    assetNames: Set<string>;
    costumes: Set<string>;
    variables: Map<string, boolean>;
}

const seedSet = (seeds: Map<string, Set<string>>, target: string): Set<string> => {
    let set = seeds.get(target);
    if (!set) {
        set = new Set();
        seeds.set(target, set);
    }
    return set;
};

export const createSeeds = (): Seeds => ({
    blocks: new Map(),
    comments: new Map(),
    names: new Set(),
    assetNames: new Set(),
    costumes: new Set(),
    variables: new Map()
});

export class Transaction implements Change {
    readonly undo: (() => void)[] = [];
    readonly touched = createTouched();
    seeds = createSeeds();
    readonly lookup: VariableLookup;

    constructor (readonly state: ProjectState) {
        this.lookup = new VariableLookup(state);
    }

    setRecord (targetId: string, kind: RecordKind, id: string, value: JsonRecord | null): void {
        const target = this.state.targets.get(targetId);
        if (!target) return;
        const before = target[kind].get(id);
        const after = value ?? undefined;
        if (before === after || (before && after && sameValue(before, after))) return;
        this.write(target, targetId, kind, id, before, after);
        this.undo.push(() => {
            this.write(target, targetId, kind, id, after, before);
        });
        this.noteSeeds(targetId, kind, id, before, after);
    }

    setProps (targetId: string, props: JsonRecord): void {
        const target = this.state.targets.get(targetId);
        if (!target) return;
        const before = target.props;
        const after = {...before, ...props};
        if (sameValue(before, after)) return;
        const apply = (from: JsonRecord, to: JsonRecord): void => {
            target.props = to;
            mixChange(this.state, recordKey(targetId, 'props', ''), from, to);
        };
        apply(before, after);
        this.undo.push(() => {
            apply(after, before);
        });
        const entry = touchTarget(this.touched, targetId);
        for (const key of Object.keys(props)) entry.props.add(key);
        if ('name' in props) this.seeds.names.add(targetId);
        if ('currentCostume' in props) this.seeds.costumes.add(targetId);
    }

    setLayout (layout: JsonRecord): void {
        const before = this.state.layout;
        const after = {...before, ...layout};
        const apply = (from: JsonRecord, to: JsonRecord): void => {
            this.state.layout = to;
            mixChange(this.state, recordKey('', 'layout', ''), from, to);
        };
        apply(before, after);
        this.undo.push(() => {
            apply(after, before);
        });
        this.touched.layout = true;
    }

    setExtension (id: string, value: JsonRecord | null): void {
        const {extensions} = this.state;
        const before = extensions.get(id);
        const after = value ?? undefined;
        const apply = (from: JsonRecord | undefined, to: JsonRecord | undefined): void => {
            if (to) extensions.set(id, to);
            else extensions.delete(id);
            mixChange(this.state, recordKey('', 'extension', id), from, to);
        };
        apply(before, after);
        this.undo.push(() => {
            apply(after, before);
        });
        this.touched.extensions.add(id);
    }

    setTarget (id: string, snapshot: TargetSnapshot | null): void {
        const {targets} = this.state;
        const before = targets.get(id);
        const after = snapshot ? targetFromSnapshot(snapshot) : undefined;
        if (before?.isStage || (after?.isStage && (before || stageOf(this.state) !== null))) return;
        const apply = (from: TargetState | undefined, to: TargetState | undefined): void => {
            if (from) mixTarget(this.state, id, from);
            if (to) {
                targets.set(id, to);
                mixTarget(this.state, id, to);
            } else {
                targets.delete(id);
            }
            this.lookup.targetChanged(id, from, to);
        };
        apply(before, after);
        this.undo.push(() => {
            apply(after, before);
        });
        touchTarget(this.touched, id).whole = true;
        this.touched.layout = true;
        if (after) {
            this.seeds.names.add(id);
            this.seeds.costumes.add(id);
            this.seedCode(id, after);
        }
    }

    seedCode (id: string, {blocks, comments}: TargetState): void {
        for (const block of blocks.keys()) seedSet(this.seeds.blocks, id).add(block);
        for (const comment of comments.keys()) seedSet(this.seeds.comments, id).add(comment);
    }

    private write (
        target: TargetState, targetId: string, kind: RecordKind, id: string,
        from: JsonRecord | undefined, to: JsonRecord | undefined
    ): void {
        if (to) target[kind].set(id, to);
        else target[kind].delete(id);
        mixChange(this.state, recordKey(targetId, kind, id), from, to);
        if (kind === 'blocks') this.lookup.blockChanged(targetId, id, from, to);
        else if (kind === 'variables') this.lookup.variableChanged(targetId, id, from, to);
    }

    private noteSeeds (
        targetId: string, kind: RecordKind, id: string,
        before: JsonRecord | undefined, after: JsonRecord | undefined
    ): void {
        touchTarget(this.touched, targetId)[kind].add(id);
        if (kind === 'blocks') {
            const blocks = seedSet(this.seeds.blocks, targetId);
            blocks.add(id);
            for (const block of [before, after]) {
                if (!block) continue;
                for (const {child} of slotsOf(block)) blocks.add(child);
                const parent = textOf(block.parent);
                if (parent) blocks.add(parent);
            }
            const comment = before && !after ? textOf(before.comment) : null;
            if (comment) seedSet(this.seeds.comments, targetId).add(comment);
        } else if (kind === 'comments') {
            const comments = seedSet(this.seeds.comments, targetId);
            comments.add(id);
            const attached = before && !after ? textOf(before.blockId) : null;
            const block = attached ? this.state.targets.get(targetId)?.blocks.get(attached) : null;
            if (attached && block?.comment === id) {
                const rest = {...block};
                delete rest.comment;
                this.setRecord(targetId, 'blocks', attached, rest);
            }
        } else if (kind === 'costumes' || kind === 'sounds') {
            if (kind === 'costumes') this.seeds.costumes.add(targetId);
            if (after) this.seeds.assetNames.add(`${targetId}\n${kind}\n${id}`);
            else if (kind === 'costumes' && before) this.keepLastCostume(targetId, id, before);
        } else if (kind === 'variables') {
            if (after && (before?.name !== after.name || before?.type !== after.type)) {
                const seed = `${targetId}\n${id}`;
                this.seeds.variables.set(seed, !before || this.seeds.variables.get(seed) === true);
            } else if (before && !after && before.type === 'broadcast_msg') {
                this.restoreUsedBroadcast(targetId, id, before);
            }
        }
    }

    private keepLastCostume (targetId: string, id: string, costume: JsonRecord): void {
        if (this.state.targets.get(targetId)?.costumes.size === 0) this.setRecord(targetId, 'costumes', id, costume);
    }

    private restoreUsedBroadcast (targetId: string, id: string, variable: JsonRecord): void {
        for (const [user, {blocks}] of this.state.targets) {
            for (const block of this.lookup.blocksUsing(id, user)) {
                if (recordOf(recordOf(blocks.get(block)?.fields).BROADCAST_OPTION).id !== id) continue;
                this.setRecord(targetId, 'variables', id, variable);
                return;
            }
        }
    }
}
