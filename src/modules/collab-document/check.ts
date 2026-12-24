import {isRecord, listOf} from './values';
import {RECORD_KINDS, type Edit, type Json, type RecordKind} from './types';

const MAX_ID = 1024;
const MAX_EDITS = 200000;
const MAX_DEPTH = 40;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const isId = (value: unknown): value is string =>
    typeof value === 'string' && value.length > 0 && value.length <= MAX_ID && !FORBIDDEN_KEYS.has(value) &&
    !value.includes('\n');

const isKind = (value: unknown): value is RecordKind => RECORD_KINDS.some(kind => kind === value);

const isSafe = (value: Json, depth = 0): boolean => {
    if (typeof value !== 'object' || value === null) return true;
    if (depth > MAX_DEPTH) return false;
    if (Array.isArray(value)) return value.every(item => isSafe(item, depth + 1));
    return Object.keys(value).every(key => !FORBIDDEN_KEYS.has(key) && isSafe(value[key] ?? null, depth + 1));
};

const isRecordMap = (value: unknown): boolean =>
    isRecord(value) && Object.entries(value).every(([id, record]) => isId(id) && isRecord(record));

export const isTargetSnapshot = (value: unknown): boolean =>
    isRecord(value) && typeof value.isStage === 'boolean' && isRecord(value.props) &&
    typeof value.props.name === 'string' && RECORD_KINDS.every(kind => isRecordMap(value[kind]));

const isPatch = (value: Record<string, Json>): boolean =>
    (value.p === undefined || isRecord(value.p)) &&
    (value.d === undefined || (Array.isArray(value.d) && listOf(value.d).length === value.d.length)) &&
    (value.inputs === undefined || isRecord(value.inputs)) &&
    (value.fields === undefined || isRecord(value.fields));

const isEdit = (value: unknown): value is Edit => {
    if (!isRecord(value) || !isSafe(value)) return false;
    if (value.k === 'layout') return isRecord(value.p);
    if (value.k === 'extension') return isId(value.i) && (value.v === null || isRecord(value.v));
    if (!isId(value.t)) return false;
    if (value.k === 'target') return value.v === null || isTargetSnapshot(value.v);
    if (value.k === 'props') return isRecord(value.p);
    if (!isKind(value.k) || !isId(value.i)) return false;
    return 'v' in value ? value.v === null || isRecord(value.v) : isPatch(value);
};

export const isEditList = (value: unknown): value is Edit[] =>
    Array.isArray(value) && value.length <= MAX_EDITS && value.every(isEdit);

export const isProjectSnapshot = (value: unknown): boolean =>
    isRecord(value) && isSafe(value) && isRecord(value.targets) && isRecordMap(value.extensions) &&
    isRecord(value.layout) &&
    Object.entries(value.targets).every(([id, target]) => isId(id) && isTargetSnapshot(target)) &&
    Object.values(value.targets).filter(target => isRecord(target) && target.isStage === true).length === 1;
