import {createState} from './state';
import {repair} from './repair';
import {Transaction} from './transaction';
import {recordOf} from './values';
import type {Change, Edit, Json, JsonRecord, PatchEdit, ProjectState} from './types';

const patchedNested = (current: Json | undefined, patch: JsonRecord): JsonRecord => {
    const merged = {...recordOf(current), ...patch};
    return Object.fromEntries(Object.entries(merged).filter(([key, value]) => value !== null || !(key in patch)));
};

const patched = (record: JsonRecord, edit: PatchEdit): JsonRecord => {
    const removed = new Set(edit.d);
    const next = Object.fromEntries(Object.entries({...record, ...edit.p}).filter(([key]) => !removed.has(key)));
    if (edit.inputs) next.inputs = patchedNested(next.inputs, edit.inputs);
    if (edit.fields) next.fields = patchedNested(next.fields, edit.fields);
    return next;
};

const applyEdit = (tx: Transaction, edit: Edit): void => {
    if (edit.k === 'target') {
        tx.setTarget(edit.t, edit.v);
    } else if (edit.k === 'props') {
        tx.setProps(edit.t, edit.p);
    } else if (edit.k === 'layout') {
        tx.setLayout(edit.p);
    } else if (edit.k === 'extension') {
        tx.setExtension(edit.i, edit.v);
    } else if ('v' in edit) {
        tx.setRecord(edit.t, edit.k, edit.i, edit.v);
    } else {
        const record = tx.state.targets.get(edit.t)?.[edit.k].get(edit.i);
        if (record) tx.setRecord(edit.t, edit.k, edit.i, patched(record, edit));
    }
};

export const applyEdits = (state: ProjectState, edits: Edit[]): Change => {
    const tx = new Transaction(state);
    for (const edit of edits) applyEdit(tx, edit);
    repair(tx);
    return {undo: tx.undo, touched: tx.touched};
};

export const revertChange = (change: Change): void => {
    for (let index = change.undo.length - 1; index >= 0; index--) change.undo[index]?.();
    change.undo.length = 0;
};

export const copyState = (state: ProjectState): ProjectState => {
    const copy = createState();
    for (const [id, target] of state.targets) {
        copy.targets.set(id, {
            ...target,
            blocks: new Map(target.blocks),
            variables: new Map(target.variables),
            comments: new Map(target.comments),
            frames: new Map(target.frames),
            costumes: new Map(target.costumes),
            sounds: new Map(target.sounds)
        });
    }
    copy.extensions = new Map(state.extensions);
    copy.layout = state.layout;
    copy.hash = [...state.hash];
    return copy;
};
