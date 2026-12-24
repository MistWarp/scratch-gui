import {stageOf} from './state';
import {recordOf, textOf} from './values';
import type {JsonRecord, ProjectState, TargetState} from './types';

export const VARIABLE_FIELDS: Record<string, string> = {VARIABLE: '', LIST: 'list', BROADCAST_OPTION: 'broadcast_msg'};

const usedBy = (block: JsonRecord | undefined): string[] => {
    const fields = recordOf(block?.fields);
    return Object.keys(VARIABLE_FIELDS).map(name => textOf(recordOf(fields[name]).id))
        .filter(id => id !== null);
};

const nameKey = (type: unknown, name: unknown): string => `${String(type)}\n${String(name)}`;

const addTo = (sets: Map<string, Set<string>>, key: string, id: string): void => {
    const set = sets.get(key);
    if (set) set.add(id);
    else sets.set(key, new Set([id]));
};

export class VariableLookup {
    private readonly names = new Map<string, Map<string, Set<string>>>();
    private uses: Map<string, Map<string, Set<string>>> | null = null;
    private stageScope: string[] | null = null;
    private readonly tried = new Map<string, Map<string, number>>();

    constructor (private readonly state: ProjectState) {}

    scope (targetId: string): string[] {
        const stage = stageOf(this.state);
        if (targetId !== stage) return stage === null ? [targetId] : [targetId, stage];
        this.stageScope ??= [stage, ...Array.from(this.state.targets.keys()).filter(id => id !== stage)
            .sort()];
        return this.stageScope;
    }

    forget (): void {
        this.names.clear();
        this.tried.clear();
        this.uses = null;
        this.stageScope = null;
    }

    triedNames (targetId: string, type: string): Map<string, number> {
        const key = nameKey(type, targetId);
        const tried = this.tried.get(key) ?? new Map<string, number>();
        this.tried.set(key, tried);
        return tried;
    }

    named (targetId: string, type: string, name: string): ReadonlySet<string> | undefined {
        let names = this.names.get(targetId);
        if (!names) {
            names = new Map();
            this.names.set(targetId, names);
            for (const [id, record] of this.state.targets.get(targetId)?.variables ?? []) {
                addTo(names, nameKey(record.type, record.name), id);
            }
        }
        return names.get(nameKey(type, name));
    }

    blocksUsing (variableId: string, targetId: string): string[] {
        if (!this.uses) {
            this.uses = new Map();
            for (const [id, target] of this.state.targets) this.countTarget(id, target);
        }
        return Array.from(this.uses.get(variableId)?.get(targetId) ?? []);
    }

    variableChanged (targetId: string, id: string, from?: JsonRecord, to?: JsonRecord): void {
        const names = this.names.get(targetId);
        if (!names) return;
        if (from) names.get(nameKey(from.type, from.name))?.delete(id);
        if (to) addTo(names, nameKey(to.type, to.name), id);
    }

    blockChanged (targetId: string, id: string, from?: JsonRecord, to?: JsonRecord): void {
        if (!this.uses) return;
        for (const variable of usedBy(from)) {
            const blocks = this.uses.get(variable)?.get(targetId);
            blocks?.delete(id);
        }
        for (const variable of usedBy(to)) this.count(variable, targetId, id);
    }

    targetChanged (id: string, from?: TargetState, to?: TargetState): void {
        this.stageScope = null;
        this.names.delete(id);
        if (!this.uses) return;
        for (const [block, record] of from?.blocks ?? []) this.blockChanged(id, block, record);
        if (to) this.countTarget(id, to);
    }

    private countTarget (id: string, target: TargetState): void {
        for (const [block, record] of target.blocks) {
            for (const variable of usedBy(record)) this.count(variable, id, block);
        }
    }

    private count (variable: string, targetId: string, block: string): void {
        this.uses ??= new Map();
        const targets = this.uses.get(variable) ?? new Map<string, Set<string>>();
        this.uses.set(variable, targets);
        addTo(targets, targetId, block);
    }
}
