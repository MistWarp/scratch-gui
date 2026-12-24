import {entryHash} from './hash';
import {shapeExtension, shapeLayout, shapeTarget} from './shape';
import {listOf} from './values';
import {
    RECORD_KINDS, type JsonRecord, type ProjectSnapshot, type ProjectState, type RecordKind, type TargetSnapshot,
    type TargetState, type Touched, type TouchedTarget
} from './types';

const mix = (state: ProjectState, key: string, value: JsonRecord): void => {
    const [a, b] = entryHash(key, value);
    state.hash = [(state.hash[0] ^ a) >>> 0, (state.hash[1] ^ b) >>> 0];
};

export const recordKey = (target: string, kind: string, id: string): string => `${target}\n${kind}\n${id}`;

export const mixChange = (
    state: ProjectState, key: string, before: JsonRecord | undefined, after: JsonRecord | undefined
): void => {
    if (before) mix(state, key, before);
    if (after) mix(state, key, after);
};

export const mixTarget = (state: ProjectState, id: string, target: TargetState): void => {
    mix(state, recordKey(id, 'props', ''), target.props);
    for (const kind of RECORD_KINDS) {
        for (const [entry, value] of target[kind]) mix(state, recordKey(id, kind, entry), value);
    }
};

export const targetFromSnapshot = (snapshot: TargetSnapshot): TargetState => {
    const maps = Object.fromEntries(RECORD_KINDS.map(kind => [kind, new Map(Object.entries(snapshot[kind]))]));
    return {
        ...maps as Record<RecordKind, Map<string, JsonRecord>>,
        isStage: snapshot.isStage,
        props: snapshot.props
    };
};

export const targetToSnapshot = (target: TargetState): TargetSnapshot => {
    const records = Object.fromEntries(RECORD_KINDS.map(kind => [kind, Object.fromEntries(target[kind])]));
    return {
        ...records as Record<RecordKind, Record<string, JsonRecord>>,
        isStage: target.isStage,
        props: target.props
    };
};

export const createState = (snapshot?: ProjectSnapshot): ProjectState => {
    const state: ProjectState = {targets: new Map(), extensions: new Map(), layout: {}, hash: [0, 0]};
    if (snapshot) {
        for (const [id, target] of Object.entries(snapshot.targets)) {
            state.targets.set(id, targetFromSnapshot(shapeTarget(target)));
        }
        state.extensions = new Map(Object.entries(snapshot.extensions)
            .map(([id, record]) => [id, shapeExtension(record)]));
        state.layout = shapeLayout(snapshot.layout);
    }
    for (const [id, target] of state.targets) mixTarget(state, id, target);
    for (const [id, value] of state.extensions) mix(state, recordKey('', 'extension', id), value);
    mix(state, recordKey('', 'layout', ''), state.layout);
    return state;
};

export const toSnapshot = (state: ProjectState): ProjectSnapshot => ({
    targets: Object.fromEntries(Array.from(state.targets, ([id, target]) => [id, targetToSnapshot(target)])),
    extensions: Object.fromEntries(state.extensions),
    layout: state.layout
});

export const hashOf = (state: ProjectState): string => state.hash.map(part => part.toString(36)).join('.');

export const stageOf = (state: ProjectState): string | null => {
    for (const [id, target] of state.targets) if (target.isStage) return id;
    return null;
};

const arranged = (wanted: string[], present: Iterable<string>): string[] => {
    const remaining = new Set(present);
    const known = wanted.filter(id => remaining.delete(id));
    return [...known, ...Array.from(remaining).sort()];
};

export const targetOrder = (state: ProjectState): string[] => {
    const stage = stageOf(state);
    const order = arranged(listOf(state.layout.order), state.targets.keys());
    return stage === null ? order : [stage, ...order.filter(id => id !== stage)];
};

export const extensionOrder = (state: ProjectState): string[] =>
    arranged(listOf(state.layout.extensionOrder), state.extensions.keys());

export const assetOrder = (target: TargetState, kind: 'costumes' | 'sounds'): string[] =>
    arranged(listOf(target.props[kind === 'costumes' ? 'costumeOrder' : 'soundOrder']), target[kind].keys());

const createTouchedTarget = (): TouchedTarget => {
    const sets = Object.fromEntries(RECORD_KINDS.map(kind => [kind, new Set<string>()]));
    return {...sets as Record<RecordKind, Set<string>>, whole: false, props: new Set()};
};

export const createTouched = (): Touched => ({targets: new Map(), extensions: new Set(), layout: false});

export const touchTarget = (touched: Touched, id: string): TouchedTarget => {
    let entry = touched.targets.get(id);
    if (!entry) {
        entry = createTouchedTarget();
        touched.targets.set(id, entry);
    }
    return entry;
};

export const mergeTouched = (into: Touched, from: Touched): void => {
    for (const [id, source] of from.targets) {
        const entry = touchTarget(into, id);
        entry.whole ||= source.whole;
        for (const key of source.props) entry.props.add(key);
        for (const kind of RECORD_KINDS) for (const key of source[kind]) entry[kind].add(key);
    }
    for (const id of from.extensions) into.extensions.add(id);
    into.layout ||= from.layout;
};

export const touchEverything = (state: ProjectState, touched = createTouched()): Touched => {
    for (const id of state.targets.keys()) touchTarget(touched, id).whole = true;
    for (const id of state.extensions.keys()) touched.extensions.add(id);
    touched.layout = true;
    return touched;
};
