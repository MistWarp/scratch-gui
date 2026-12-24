import {nameOf, unusedName} from './names';
import {stageOf} from './state';
import type {Transaction} from './transaction';
import type {JsonRecord} from './types';
import {recordOf, textOf} from './values';

const FIELD_TYPES: Record<string, string> = {VARIABLE: '', LIST: 'list', BROADCAST_OPTION: 'broadcast_msg'};

interface Found {
    targetId: string;
    id: string;
}

const scopeOf = (tx: Transaction, targetId: string): string[] => {
    const stage = stageOf(tx.state);
    if (targetId === stage) {
        const sprites = Array.from(tx.state.targets.keys()).filter(id => id !== stage);
        return [stage, ...sprites.sort()];
    }
    return stage === null ? [targetId] : [targetId, stage];
};

const variablesOf = (tx: Transaction, targetId: string): Map<string, JsonRecord> =>
    tx.state.targets.get(targetId)?.variables ?? new Map<string, JsonRecord>();

const findNamed = (
    tx: Transaction, scope: string[], type: string, name: string, except: Found | null = null
): Found | null => {
    for (const targetId of scope) {
        const matches: string[] = [];
        for (const [id, record] of variablesOf(tx, targetId)) {
            const isExcluded = except?.targetId === targetId && except.id === id;
            if (!isExcluded && record.type === type && record.name === name) matches.push(id);
        }
        const [id] = matches.sort();
        if (id !== undefined) return {targetId, id};
    }
    return null;
};

const rewriteFields = (tx: Transaction, scope: string[], variableId: string, change: JsonRecord): void => {
    for (const targetId of scope) {
        for (const [id, block] of Array.from(tx.state.targets.get(targetId)?.blocks ?? [])) {
            const fields = recordOf(block.fields);
            const uses = Object.keys(FIELD_TYPES).filter(name => recordOf(fields[name]).id === variableId);
            if (!uses.length) continue;
            const next = {...fields};
            for (const name of uses) next[name] = {...recordOf(fields[name]), ...change};
            tx.setRecord(targetId, 'blocks', id, {...block, fields: next});
        }
    }
};

export const fixVariable = (tx: Transaction, targetId: string, id: string, isNew: boolean): void => {
    const record = variablesOf(tx, targetId).get(id);
    if (!record) return;
    const scope = scopeOf(tx, targetId);
    const name = nameOf(record.name);
    const type = nameOf(record.type);
    const other = findNamed(tx, scope, type, name, {targetId, id});
    if (!other) return;
    if (isNew && other.targetId === targetId) {
        rewriteFields(tx, scope, id, {id: other.id});
        tx.setRecord(targetId, 'variables', id, null);
        return;
    }
    const used = new Set<string>();
    for (const target of scope) {
        for (const variable of variablesOf(tx, target).values()) {
            if (variable.type === type) used.add(nameOf(variable.name));
        }
    }
    const next = unusedName(name, used);
    tx.setRecord(targetId, 'variables', id, {
        ...record, name: next, ...(type === 'broadcast_msg' ? {value: next} : {})
    });
    rewriteFields(tx, scope, id, {value: next});
};

export const fixVariableFields = (tx: Transaction, targetId: string, blockId: string): void => {
    const block = tx.state.targets.get(targetId)?.blocks.get(blockId);
    const stage = stageOf(tx.state);
    if (!block || stage === null) return;
    const fields = recordOf(block.fields);
    for (const [name, type] of Object.entries(FIELD_TYPES)) {
        const field = recordOf(fields[name]);
        const id = textOf(field.id);
        if (id === null || variablesOf(tx, targetId).has(id) || variablesOf(tx, stage).has(id)) continue;
        const label = textOf(field.value) ?? id;
        const existing = findNamed(tx, scopeOf(tx, targetId), type, label);
        if (existing) {
            tx.setRecord(targetId, 'blocks', blockId, {
                ...block, fields: {...fields, [name]: {...field, id: existing.id}}
            });
            return;
        }
        const value = {'': 0, 'list': [], 'broadcast_msg': label}[type] ?? 0;
        tx.setRecord(stage, 'variables', id, {id, name: label, type, isCloud: false, value});
    }
};
