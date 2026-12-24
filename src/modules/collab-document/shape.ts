import {isRecord, listOf, sameValue, textOf} from './values';
import {RECORD_KINDS, type Json, type JsonRecord, type RecordKind, type TargetSnapshot} from './types';

type Fix = (value: Json | undefined) => Json | undefined;
type Fixes = Record<string, Fix>;

const MAX_DEPTH = 40;
const XML_NAME = /^[A-Za-z_][\w:.-]*$/;
const XML_ID = /^[^<>&"]+$/;
const VARIABLE_TYPES = new Set<Json | undefined>(['', 'list', 'broadcast_msg']);
const ROTATION_STYLES = new Set<Json | undefined>(['all around', 'left-right', "don't rotate"]);

const isPrimitive = (value: Json | undefined): boolean => typeof value !== 'object' || value === null;
const isNumber = (value: Json | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

const text = (fallback: string): Fix => value => {
    if (typeof value === 'string') return value;
    return isNumber(value) ? String(value) : fallback;
};
const idOrNull: Fix = textOf;
const flag: Fix = value => value === true;
const number = (fallback: number | undefined): Fix => value => {
    if (isNumber(value)) return value;
    const parsed = typeof value === 'string' && value.trim() ? Number(value) : NaN;
    return Number.isFinite(parsed) ? parsed : fallback;
};
const optional = (fix: Fix): Fix => value => (value === undefined ? undefined : fix(value));
const nullable = (fix: Fix): Fix => value => (value === null ? null : fix(value));
const onlyText: Fix = value => (typeof value === 'string' ? value : undefined);
const texts: Fix = value => (Array.isArray(value) ? listOf(value) : undefined);

const reshape = (record: JsonRecord, fixes: Fixes): JsonRecord => {
    let next = record;
    for (const [key, fix] of Object.entries(fixes)) {
        const before = record[key];
        const after = fix(before);
        if (after === before || (after !== undefined && sameValue(before, after))) continue;
        if (next === record) next = {...record};
        if (after === undefined) next = Object.fromEntries(Object.entries(next).filter(([name]) => name !== key));
        else next[key] = after;
    }
    return next;
};

const mapRecords = (change: (item: JsonRecord, key: string) => JsonRecord): Fix => value => {
    if (!isRecord(value)) return {};
    const entries = Object.entries(value).map(([key, item]): [string, Json] => (
        [key, isRecord(item) ? change(item, key) : null]
    ));
    if (entries.every(([key, item]) => item === value[key])) return value;
    return Object.fromEntries(entries.filter(([, item]) => item !== null));
};

const slot = (item: JsonRecord, key: string): JsonRecord =>
    reshape(item, {name: text(key), block: idOrNull, shadow: idOrNull});

const field = (item: JsonRecord, key: string): JsonRecord => reshape(item, {
    name: text(key),
    value: value => (isPrimitive(value) ? value : ''),
    id: optional(nullable(onlyText)),
    variableType: optional(nullable(onlyText))
});

const mutation = (value: JsonRecord, depth = 0): JsonRecord => {
    const kept = Object.entries(value).filter(([key, item]) => (
        key === 'children' || key === 'blockInfo' || (XML_NAME.test(key) && isPrimitive(item))
    ));
    const tagName = typeof value.tagName === 'string' && XML_NAME.test(value.tagName) ? value.tagName : 'mutation';
    const children = Array.isArray(value.children) && depth < MAX_DEPTH ?
        value.children.filter(isRecord).map(child => mutation(child, depth + 1)) : [];
    const next = {...Object.fromEntries(kept), tagName, children};
    return sameValue(value, next) ? value : next;
};

const variableValue = ({type, value, name}: JsonRecord): Json => {
    if (type === 'list') return Array.isArray(value) ? value : [];
    if (type === 'broadcast_msg') return typeof value === 'string' ? value : name ?? '';
    return value ?? 0;
};

const ASSET: Fixes = {
    name: text(''),
    md5: optional(onlyText),
    assetId: optional(nullable(onlyText)),
    dataFormat: optional(nullable(onlyText)),
    rotationCenterX: optional(nullable(number(undefined))),
    rotationCenterY: optional(nullable(number(undefined))),
    bitmapResolution: optional(nullable(number(undefined))),
    rate: optional(nullable(number(undefined))),
    sampleCount: optional(nullable(number(undefined))),
    format: optional(nullable(onlyText))
};

const BLOCK: Fixes = {
    inputs: mapRecords(slot),
    fields: mapRecords(field),
    next: idOrNull,
    parent: idOrNull,
    topLevel: flag,
    shadow: flag,
    x: optional(nullable(number(0))),
    y: optional(nullable(number(0))),
    comment: optional(nullable(onlyText)),
    mutation: optional(value => (isRecord(value) ? mutation(value) : undefined))
};

const BOX: Fixes = {
    x: nullable(number(0)),
    y: nullable(number(0)),
    width: number(200),
    height: number(200)
};

const PROPS: Fixes = {
    name: text(''),
    x: optional(number(undefined)),
    y: optional(number(undefined)),
    direction: optional(number(undefined)),
    size: optional(number(undefined)),
    volume: optional(number(undefined)),
    visible: optional(value => value !== false),
    draggable: optional(flag),
    rotationStyle: optional(value => (ROTATION_STYLES.has(value) ? value : undefined)),
    currentCostume: optional(idOrNull),
    costumeOrder: texts,
    soundOrder: texts
};

const LAYOUT: Fixes = {order: texts, extensionOrder: texts};

const only = (fixes: Fixes, present: JsonRecord): Fixes =>
    Object.fromEntries(Object.entries(fixes).filter(([key]) => key in present));

export const shapeProps = (props: JsonRecord): JsonRecord => reshape(props, only(PROPS, props));
export const shapeLayout = (layout: JsonRecord): JsonRecord => reshape(layout, only(LAYOUT, layout));
export const shapeExtension = (record: JsonRecord): JsonRecord => reshape(record, {url: optional(onlyText)});

export const shapeRecord = (kind: RecordKind, id: string, record: JsonRecord): JsonRecord | null => {
    const own: Fixes = {id: () => id};
    switch (kind) {
    case 'blocks':
        return textOf(record.opcode) === null ? null : reshape(record, {...own, ...BLOCK});
    case 'variables': {
        const shaped = reshape(record, {
            ...own, name: text(id), type: value => (VARIABLE_TYPES.has(value) ? value : ''), isCloud: flag
        });
        return reshape(shaped, {value: () => variableValue(shaped)});
    }
    case 'comments':
        return XML_ID.test(id) ?
            reshape(record, {...own, ...BOX, text: text(''), blockId: idOrNull, minimized: flag}) : null;
    case 'frames':
        return XML_ID.test(id) ?
            reshape(record, {...own, ...BOX, title: text(''), collapsed: flag, blocks: value => listOf(value)}) : null;
    case 'costumes':
    case 'sounds':
        return reshape(record, ASSET);
    }
};

export const shapeTarget = (target: TargetSnapshot): TargetSnapshot => {
    const records = RECORD_KINDS.map(kind => [kind, Object.fromEntries(
        Object.entries(target[kind]).flatMap(([id, record]) => {
            const shaped = shapeRecord(kind, id, record);
            return shaped ? [[id, shaped]] : [];
        })
    )]);
    return {
        ...Object.fromEntries(records) as Record<RecordKind, Record<string, JsonRecord>>,
        isStage: target.isStage,
        props: shapeProps(target.props)
    };
};
