import {VARIABLE_FIELDS} from './lookup';
import {nameOf, unusedName} from './names';
import {stageOf} from './state';
import type {Transaction} from './transaction';
import type {JsonRecord} from './types';
import {recordOf, textOf} from './values';

interface Found {
    targetId: string;
    id: string;
}

const variablesOf = (tx: Transaction, targetId: string): Map<string, JsonRecord> =>
    tx.state.targets.get(targetId)?.variables ?? new Map<string, JsonRecord>();

const findNamed = (
    tx: Transaction, scope: string[], type: string, name: string, except: Found | null = null
): Found | null => {
    for (const targetId of scope) {
        let first: string | null = null;
        for (const id of tx.lookup.named(targetId, type, name) ?? []) {
            const isExcluded = except?.targetId === targetId && except.id === id;
            if (!isExcluded && (first === null || id < first)) first = id;
        }
        if (first !== null) return {targetId, id: first};
    }
    return null;
};

const rewriteFields = (tx: Transaction, scope: string[], variableId: string, change: JsonRecord): void => {
    for (const targetId of scope) {
        const blocks = tx.state.targets.get(targetId)?.blocks;
        for (const id of tx.lookup.blocksUsing(variableId, targetId)) {
            const block = blocks?.get(id);
            if (!block) continue;
            const fields = recordOf(block.fields);
            const uses = Object.keys(VARIABLE_FIELDS).filter(name => recordOf(fields[name]).id === variableId);
            const next = {...fields};
            for (const name of uses) next[name] = {...recordOf(fields[name]), ...change};
            tx.setRecord(targetId, 'blocks', id, {...block, fields: next});
        }
    }
};

export const fixVariable = (tx: Transaction, targetId: string, id: string, isNew: boolean): void => {
    const record = variablesOf(tx, targetId).get(id);
    if (!record) return;
    const scope = tx.lookup.scope(targetId);
    const name = nameOf(record.name);
    const type = nameOf(record.type);
    const other = findNamed(tx, scope, type, name, {targetId, id});
    if (!other) return;
    if (isNew && other.targetId === targetId) {
        rewriteFields(tx, scope, id, {id: other.id});
        tx.setRecord(targetId, 'variables', id, null);
        return;
    }
    const isUsed = (wanted: string): boolean =>
        scope.some(target => (tx.lookup.named(target, type, wanted)?.size ?? 0) > 0);
    const next = unusedName(name, isUsed, tx.lookup.triedNames(targetId, type));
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
    for (const [name, type] of Object.entries(VARIABLE_FIELDS)) {
        const field = recordOf(fields[name]);
        const id = textOf(field.id);
        if (id === null || variablesOf(tx, targetId).has(id) || variablesOf(tx, stage).has(id)) continue;
        const label = textOf(field.value) ?? id;
        const existing = findNamed(tx, tx.lookup.scope(targetId), type, label);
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
