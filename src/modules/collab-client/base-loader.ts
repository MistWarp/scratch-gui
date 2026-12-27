import {assetOrder, createState, textOf, type JsonRecord} from '../collab-document';
import type {ProjectBase} from '../collab-protocol';
import {ASSET_KINDS, originalTargets} from './vm-state';
import type {EditorVm, VmTarget} from './vm-types';

interface MonitorRecord {
    id: string;
    targetId?: string;
    merge(changes: {id: string; targetId: string}): void;
}

interface MonitorState {
    values(): Iterable<MonitorRecord>;
    set(id: string, record: MonitorRecord | {targetId: string}): void;
    delete(id: string): void;
}

interface MonitorBlocks {
    _blocks: Record<string, {id: string; targetId?: string}>;
    _scripts: string[];
    resetCache(): void;
}

const renameMonitors = (vm: EditorVm, oldId: string, id: string): void => {
    const {_monitorState: monitors, monitorBlocks} = vm.runtime as unknown as {
        _monitorState?: MonitorState; monitorBlocks: MonitorBlocks;
    };
    const prefix = `${oldId}_`;
    const renamed = (name: string): string => (name.startsWith(prefix) ? `${id}_${name.slice(prefix.length)}` : name);
    for (const record of Array.from(monitors?.values() ?? [])) {
        if (!monitors || record.targetId !== oldId) continue;
        const name = renamed(record.id);
        if (name === record.id) {
            monitors.set(record.id, {targetId: id});
        } else {
            monitors.delete(record.id);
            record.merge({id: name, targetId: id});
            monitors.set(name, record);
        }
    }
    for (const block of Object.values(monitorBlocks._blocks)) {
        if (block.targetId !== oldId) continue;
        block.targetId = id;
        const name = renamed(block.id);
        if (name === block.id) continue;
        monitorBlocks._blocks = Object.fromEntries(Object.entries(monitorBlocks._blocks)
            .filter(([key]) => key !== block.id));
        const script = monitorBlocks._scripts.indexOf(block.id);
        if (script !== -1) monitorBlocks._scripts[script] = name;
        block.id = name;
        monitorBlocks._blocks[name] = block;
    }
    monitorBlocks.resetCache();
};

const adoptTargetIds = (vm: EditorVm, base: Pick<ProjectBase, 'targets'>): void => {
    const remaining = new Set(originalTargets(vm));
    const pairs: [VmTarget, string][] = [];
    for (const wanted of base.targets) {
        const target = Array.from(remaining).find(item =>
            item.isStage === wanted.isStage && (wanted.isStage || item.getName() === wanted.name));
        if (!target) continue;
        remaining.delete(target);
        pairs.push([target, wanted.id]);
    }
    for (const [target, id] of pairs) {
        if (target.id === id) continue;
        const previous = target.id;
        target.id = id;
        renameMonitors(vm, previous, id);
    }
};

const adoptEditIds = (vm: EditorVm, base: Pick<ProjectBase, 'snapshot'>): void => {
    const state = createState(base.snapshot);
    for (const target of originalTargets(vm)) {
        const wanted = state.targets.get(target.id);
        if (!wanted) continue;
        for (const kind of ASSET_KINDS) {
            const free = assetOrder(wanted, kind).map(id => [id, wanted[kind].get(id)] as [string, JsonRecord]);
            for (const item of target.sprite[kind]) {
                const match = free.findIndex(([, record]) => textOf(record.md5) === item.md5);
                const [found] = match === -1 ? [] : free.splice(match, 1);
                if (found) item.mwEditId = found[0];
                else delete item.mwEditId;
            }
        }
    }
};

export const adoptBase = (
    vm: EditorVm, base: Pick<ProjectBase, 'snapshot' | 'targets'>, editingTargetId: string | null
): void => {
    adoptTargetIds(vm, base);
    vm.runtime.invalidateTargetCaches();
    adoptEditIds(vm, base);
    const editing = originalTargets(vm).find(({id}) => id === editingTargetId);
    if (editing) {
        vm.editingTarget = editing;
        vm.runtime.setEditingTarget(editing);
    }
};
