import {createState} from './state';
import {repair} from './repair';
import {shapeExtension, shapeLayout, shapeProps, shapeRecord, shapeTarget} from './shape';
import {Transaction} from './transaction';
import {recordOf} from './values';
import type {Change, Edit, Json, JsonRecord, PatchEdit, ProjectSnapshot, ProjectState} from './types';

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
        tx.setTarget(edit.t, edit.v && shapeTarget(edit.v));
    } else if (edit.k === 'props') {
        tx.setProps(edit.t, shapeProps(edit.p));
    } else if (edit.k === 'layout') {
        tx.setLayout(shapeLayout(edit.p));
    } else if (edit.k === 'extension') {
        tx.setExtension(edit.i, edit.v && shapeExtension(edit.v));
    } else if ('v' in edit && edit.v === null) {
        tx.setRecord(edit.t, edit.k, edit.i, null);
    } else {
        const record = tx.state.targets.get(edit.t)?.[edit.k].get(edit.i);
        const next = 'v' in edit ? edit.v : record && patched(record, edit);
        const shaped = next && shapeRecord(edit.k, edit.i, next);
        if (shaped) tx.setRecord(edit.t, edit.k, edit.i, shaped);
    }
};

export const applyEdits = (state: ProjectState, edits: Edit[]): Change => {
    const tx = new Transaction(state);
    for (const edit of edits) applyEdit(tx, edit);
    repair(tx);
    tx.lookup.forget();
    return {undo: tx.undo, touched: tx.touched};
};

export const openProject = (snapshot: ProjectSnapshot): ProjectState => {
    const state = createState(snapshot);
    const tx = new Transaction(state);
    for (const [id, target] of state.targets) tx.seedCode(id, target);
    repair(tx);
    tx.lookup.forget();
    return state;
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
