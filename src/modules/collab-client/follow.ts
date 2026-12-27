import {
    applyEdits, copyState, diffRecord, hashOf, RECORD_KINDS, sameValue, targetToSnapshot, type Edit, type JsonRecord,
    type ProjectState, type TargetState, type Touched, type TouchedTarget
} from '../collab-document';

const changedProps = (before: JsonRecord, after: JsonRecord): JsonRecord => Object.fromEntries(
    Object.entries(after).filter(([key, value]) => !sameValue(before[key], value))
);

const targetChanges = (id: string, before: TargetState, after: TargetState, touched: TouchedTarget): Edit[] => {
    const edits: Edit[] = [];
    const props = changedProps(before.props, after.props);
    if (Object.keys(props).length) edits.push({k: 'props', t: id, p: props});
    for (const kind of RECORD_KINDS) {
        const ids = touched.whole ? new Set([...before[kind].keys(), ...after[kind].keys()]) : touched[kind];
        for (const record of ids) {
            const edit = diffRecord(id, kind, record, before[kind].get(record), after[kind].get(record));
            if (edit) edits.push(edit);
        }
    }
    return edits;
};

const changesBetween = (before: ProjectState, after: ProjectState, touched: Touched): Edit[] => {
    const edits: Edit[] = [];
    for (const [id, entry] of touched.targets) {
        const known = before.targets.get(id);
        const target = after.targets.get(id);
        if (known && target && known.isStage === target.isStage) edits.push(...targetChanges(id, known, target, entry));
        else if (target) edits.push({k: 'target', t: id, v: targetToSnapshot(target)});
        else if (known) edits.push({k: 'target', t: id, v: null});
    }
    for (const id of touched.extensions) {
        const record = after.extensions.get(id) ?? null;
        const known = before.extensions.get(id) ?? null;
        if (!sameValue(known, record)) edits.push({k: 'extension', i: id, v: record});
    }
    const layout = changedProps(before.layout, after.layout);
    if (Object.keys(layout).length) edits.push({k: 'layout', p: layout});
    return edits;
};

export class StateFollower {
    private known: ProjectState;

    constructor (private readonly state: () => ProjectState) {
        this.known = copyState(state());
    }

    catchUp (touched: Touched): Edit[] | null {
        const state = this.state();
        const edits = changesBetween(this.known, state, touched);
        applyEdits(this.known, edits);
        if (hashOf(this.known) === hashOf(state)) return edits;
        this.startOver();
        return null;
    }

    startOver (): void {
        this.known = copyState(this.state());
    }
}
