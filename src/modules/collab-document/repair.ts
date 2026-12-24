import {nameOf, unusedName} from './names';
import {assetOrder} from './state';
import {createSeeds, slotsOf, type Seeds, type Slot, type Transaction} from './transaction';
import {fixVariable, fixVariableFields} from './repair-variables';
import {recordOf, textOf} from './values';
import type {JsonRecord} from './types';

const MAX_ROUNDS = 200;
const DETACHED_OFFSET = 48;
const NOTHING: ReadonlySet<string> = new Set();
const RESERVED_NAMES: ReadonlySet<string> = new Set(['_mouse_', '_stage_', '_edge_', '_myself_', '_random_']);

class TargetRepair {
    constructor (private readonly tx: Transaction, private readonly targetId: string) {}

    private block (id: string | null): JsonRecord | undefined {
        return id === null ? undefined : this.tx.state.targets.get(this.targetId)?.blocks.get(id);
    }

    private put (id: string, value: JsonRecord | null): void {
        this.tx.setRecord(this.targetId, 'blocks', id, value);
    }

    private holds (parentId: string | null, childId: string): boolean {
        const parent = this.block(parentId);
        return Boolean(parent && slotsOf(parent).some(({child}) => child === childId));
    }

    private clearSlot (id: string, slot: Slot): void {
        const block = this.block(id);
        if (!block) return;
        if (slot.input === null) {
            this.put(id, {...block, next: null});
            return;
        }
        const inputs = {...recordOf(block.inputs)};
        const input = {...recordOf(inputs[slot.input])};
        const shadow = textOf(input.shadow);
        if (slot.shadow) {
            input.shadow = null;
        } else if (shadow && shadow !== slot.child && this.block(shadow)) {
            input.block = shadow;
        } else {
            input.block = null;
            if (shadow === slot.child) input.shadow = null;
        }
        inputs[slot.input] = input;
        this.put(id, {...block, inputs});
    }

    private rootPosition (id: string | null): {x: number; y: number} {
        const seen = new Set<string>();
        let current = id;
        while (current !== null && !seen.has(current)) {
            seen.add(current);
            const block = this.block(current);
            if (!block) break;
            const parent = textOf(block.parent);
            if (parent === null) {
                return {
                    x: (typeof block.x === 'number' ? block.x : 0) + DETACHED_OFFSET,
                    y: (typeof block.y === 'number' ? block.y : 0) + DETACHED_OFFSET
                };
            }
            current = parent;
        }
        return {x: 0, y: 0};
    }

    private detach (id: string): void {
        const block = this.block(id);
        if (!block) return;
        const children = slotsOf(block);
        if (block.shadow === true) {
            this.put(id, null);
            for (const {child} of children) {
                if (this.block(child)?.parent === id) this.detach(child);
            }
            return;
        }
        const placed = typeof block.x === 'number' && typeof block.y === 'number' ?
            {x: block.x, y: block.y} : this.rootPosition(textOf(block.parent));
        this.put(id, {...block, ...placed, parent: null, topLevel: true});
    }

    fixSlots (id: string): void {
        const claimed = new Set<string>();
        const block = this.block(id);
        if (!block) return;
        for (const slot of slotsOf(block)) {
            const child = this.block(slot.child);
            const owner = child ? textOf(child.parent) : null;
            const taken = owner !== id && this.holds(owner, slot.child);
            if (!child || slot.child === id || claimed.has(slot.child) || taken) {
                this.clearSlot(id, slot);
                continue;
            }
            claimed.add(slot.child);
            if (owner !== id || child.topLevel === true) {
                this.put(slot.child, {...child, parent: id, topLevel: false});
            }
        }
    }

    fixParent (id: string): void {
        const block = this.block(id);
        if (!block) return;
        const parent = textOf(block.parent);
        if (parent !== null) {
            if (!this.holds(parent, id)) this.detach(id);
        } else if (block.topLevel !== true || block.shadow === true) {
            this.detach(id);
        }
    }

    fixCycle (id: string, safe: Set<string>): void {
        const path = new Set<string>();
        let current: string | null = id;
        while (current !== null && !safe.has(current)) {
            if (path.has(current)) {
                const order = Array.from(path);
                const [breakAt] = order.slice(order.indexOf(current)).sort();
                if (breakAt === undefined) return;
                const parent = textOf(this.block(breakAt)?.parent);
                const holder = this.block(parent);
                const slot = holder && slotsOf(holder).find(({child}) => child === breakAt);
                if (parent && slot) this.clearSlot(parent, slot);
                const block = this.block(breakAt);
                if (block) {
                    this.put(breakAt, {...block, parent: null, topLevel: true, x: block.x ?? 0, y: block.y ?? 0});
                }
                return;
            }
            path.add(current);
            current = textOf(this.block(current)?.parent);
        }
        for (const seen of path) safe.add(seen);
    }

    fixComment (id: string): void {
        const comment = this.tx.state.targets.get(this.targetId)?.comments.get(id);
        const attached = comment ? textOf(comment.blockId) : null;
        if (!comment || attached === null || this.block(attached)) return;
        this.tx.setRecord(this.targetId, 'comments', id, {
            ...comment, blockId: null, x: comment.x ?? 0, y: comment.y ?? 0
        });
    }
}

class NameList {
    private readonly counts = new Map<string, number>();
    private readonly tried = new Map<string, number>();

    constructor (names: Iterable<string>) {
        for (const name of names) this.count(name, 1);
    }

    rename (name: string, reserved: ReadonlySet<string> = NOTHING): string {
        this.count(name, -1);
        const next = unusedName(name, wanted => reserved.has(wanted) || Boolean(this.counts.get(wanted)), this.tried);
        this.count(next, 1);
        return next;
    }

    private count (name: string, by: number): void {
        this.counts.set(name, (this.counts.get(name) ?? 0) + by);
    }
}

const fixTargetNames = (tx: Transaction, ids: Set<string>): void => {
    if (!ids.size) return;
    const sprites = Array.from(tx.state.targets.values()).filter(({isStage}) => !isStage);
    const names = new NameList(sprites.map(({props}) => nameOf(props.name)));
    for (const id of Array.from(ids).sort()) {
        const target = tx.state.targets.get(id);
        if (!target || target.isStage) continue;
        const name = nameOf(target.props.name);
        const next = names.rename(name, RESERVED_NAMES);
        if (next !== name) tx.setProps(id, {name: next});
    }
};

const fixAssetNames = (tx: Transaction, seeds: Set<string>): void => {
    const lists = new Map<string, NameList>();
    for (const seed of Array.from(seeds).sort()) {
        const [targetId = '', kind, id = ''] = seed.split('\n');
        if (kind !== 'costumes' && kind !== 'sounds') continue;
        const records = tx.state.targets.get(targetId)?.[kind];
        const record = records?.get(id);
        if (!records || !record) continue;
        const key = `${targetId}\n${kind}`;
        const names = lists.get(key) ?? new NameList(Array.from(records.values(), ({name}) => nameOf(name)));
        lists.set(key, names);
        const next = names.rename(nameOf(record.name));
        if (next !== record.name) tx.setRecord(targetId, kind, id, {...record, name: next});
    }
};

const fixCurrentCostume = (tx: Transaction, id: string): void => {
    const target = tx.state.targets.get(id);
    if (!target || target.costumes.has(textOf(target.props.currentCostume) ?? '')) return;
    const [first] = assetOrder(target, 'costumes');
    if (first !== undefined) tx.setProps(id, {currentCostume: first});
};

const isDone = ({blocks, comments, names, assetNames, costumes, variables}: Seeds): boolean =>
    [blocks, comments, names, assetNames, costumes, variables].every(({size}) => size === 0);

export const repair = (tx: Transaction): void => {
    for (let round = 0; round < MAX_ROUNDS; round++) {
        const seeds = tx.seeds;
        if (isDone(seeds)) return;
        tx.seeds = createSeeds();
        for (const [targetId, ids] of Array.from(seeds.blocks).sort(([a], [b]) => (a < b ? -1 : 1))) {
            const target = new TargetRepair(tx, targetId);
            const sorted = Array.from(ids).sort();
            for (const id of sorted) target.fixSlots(id);
            for (const id of sorted) target.fixParent(id);
            const safe = new Set<string>();
            for (const id of sorted) target.fixCycle(id, safe);
            for (const id of sorted) fixVariableFields(tx, targetId, id);
        }
        for (const [targetId, ids] of seeds.comments) {
            const target = new TargetRepair(tx, targetId);
            for (const id of Array.from(ids).sort()) target.fixComment(id);
        }
        for (const [seed, isNew] of Array.from(seeds.variables).sort(([a], [b]) => (a < b ? -1 : 1))) {
            const [targetId = '', id = ''] = seed.split('\n');
            fixVariable(tx, targetId, id, isNew);
        }
        fixTargetNames(tx, seeds.names);
        fixAssetNames(tx, seeds.assetNames);
        for (const id of seeds.costumes) fixCurrentCostume(tx, id);
    }
};
