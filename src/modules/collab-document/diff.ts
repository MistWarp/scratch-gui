import {recordOf, sameValue} from './values';
import type {Edit, JsonRecord, PatchEdit, RecordKind} from './types';

const nestedDiff = (before: JsonRecord, after: JsonRecord): JsonRecord | null => {
    const changes: JsonRecord = {};
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (!sameValue(before[key], after[key])) changes[key] = after[key] ?? null;
    }
    return Object.keys(changes).length ? changes : null;
};

export const diffRecord = (
    targetId: string, kind: RecordKind, id: string, before: JsonRecord | undefined, after: JsonRecord | undefined
): Edit | null => {
    if (!before && !after) return null;
    if (!before || !after) return {k: kind, t: targetId, i: id, v: after ?? null};
    if (sameValue(before, after)) return null;
    const edit: PatchEdit = {k: kind, t: targetId, i: id};
    const changed: JsonRecord = {};
    const removed: string[] = [];
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const value = after[key];
        if (sameValue(before[key], value)) continue;
        if (kind === 'blocks' && (key === 'inputs' || key === 'fields')) {
            const nested = nestedDiff(recordOf(before[key]), recordOf(value));
            if (nested) edit[key] = nested;
        } else if (value === undefined) {
            removed.push(key);
        } else {
            changed[key] = value;
        }
    }
    if (Object.keys(changed).length) edit.p = changed;
    if (removed.length) edit.d = removed;
    return edit;
};
