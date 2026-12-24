import {describe, expect, test} from '@jest/globals';
import {
    applyEdits, createState, diffRecord, hashOf, isEditList, isProjectSnapshot, openProject, recordOf,
    revertChange, stageOf, targetOrder, textOf, toSnapshot, type Edit, type JsonRecord, type ProjectSnapshot,
    type ProjectState, type TargetSnapshot, type TargetState
} from '../../../src/modules/collab-document';
import {Replica, type Commit} from '../../../src/modules/collab-client/replica';

const block = (id: string, extra: JsonRecord = {}): JsonRecord => ({
    id,
    opcode: 'motion_movesteps',
    inputs: {},
    fields: {},
    next: null,
    parent: null,
    topLevel: true,
    shadow: false,
    x: 0,
    y: 0,
    ...extra
});

const sprite = (name: string, extra: Partial<TargetSnapshot> = {}): TargetSnapshot => ({
    isStage: false,
    props: {name},
    blocks: {},
    variables: {},
    comments: {},
    frames: {},
    costumes: {},
    sounds: {},
    ...extra
});

const project = (targets: Record<string, TargetSnapshot> = {}): ProjectSnapshot => ({
    targets: {stage: sprite('Stage', {isStage: true}), ...targets},
    extensions: {},
    layout: {order: ['stage', ...Object.keys(targets)]}
});

const targetOf = (state: ProjectState, id = 'a'): TargetState => {
    const target = state.targets.get(id);
    if (!target) throw new Error(`Missing ${id}`);
    return target;
};

const childrenOf = (record: JsonRecord): string[] => [
    textOf(record.next),
    ...Object.values(recordOf(record.inputs)).flatMap(input => [
        textOf(recordOf(input).block), textOf(recordOf(input).shadow)
    ])
].filter((id): id is string => id !== null);

const expectSoundTree = (state: ProjectState): void => {
    for (const [targetId, {blocks, comments}] of state.targets) {
        const owners = new Map<string, string>();
        for (const [id, record] of blocks) {
            for (const child of new Set(childrenOf(record))) {
                expect({targetId, id, child, exists: blocks.has(child)}).toMatchObject({exists: true});
                expect(owners.has(child)).toBe(false);
                owners.set(child, id);
            }
        }
        for (const [id, record] of blocks) {
            expect({id, parent: record.parent}).toEqual({id, parent: owners.get(id) ?? null});
            expect({id, topLevel: record.topLevel}).toEqual({id, topLevel: !owners.has(id)});
            const seen = new Set([id]);
            let parent = textOf(record.parent);
            while (parent) {
                expect(seen.has(parent)).toBe(false);
                seen.add(parent);
                parent = textOf(blocks.get(parent)?.parent);
            }
        }
        for (const comment of comments.values()) {
            const attached = textOf(comment.blockId);
            if (attached) expect(blocks.has(attached)).toBe(true);
        }
    }
};

const chain = (): TargetSnapshot => sprite('A', {
    blocks: {
        x: block('x', {next: 'y'}),
        y: block('y', {parent: 'x', topLevel: false, next: 'z'}),
        z: block('z', {parent: 'y', topLevel: false})
    }
});

describe('collab document', () => {
    test('keeps a block added to a script that someone else deleted', () => {
        const state = createState(project({a: chain()}));
        applyEdits(state, ['x', 'y', 'z'].map(i => ({k: 'blocks', t: 'a', i, v: null})));
        applyEdits(state, [
            {k: 'blocks', t: 'a', i: 'w', v: block('w', {parent: 'y', topLevel: false, next: 'z'})},
            {k: 'blocks', t: 'a', i: 'y', p: {next: 'w'}},
            {k: 'blocks', t: 'a', i: 'z', p: {parent: 'w'}}
        ]);
        expect(targetOf(state).blocks.get('w')).toMatchObject({parent: null, next: null, topLevel: true});
        expectSoundTree(state);
    });

    test('keeps both scripts when two people insert at the same place', () => {
        const state = createState(project({a: chain()}));
        for (const id of ['p', 'q']) {
            applyEdits(state, [
                {k: 'blocks', t: 'a', i: id, v: block(id, {parent: 'x', topLevel: false, next: 'y'})},
                {k: 'blocks', t: 'a', i: 'x', p: {next: id}},
                {k: 'blocks', t: 'a', i: 'y', p: {parent: id}}
            ]);
        }
        expect(targetOf(state).blocks.size).toBe(5);
        expect(targetOf(state).blocks.get('x')).toMatchObject({next: 'q'});
        expect(targetOf(state).blocks.get('p')).toMatchObject({topLevel: true});
        expectSoundTree(state);
    });

    test('breaks a loop made by two people moving scripts into each other', () => {
        const state = createState(project({a: sprite('A', {blocks: {p: block('p'), q: block('q')}})}));
        applyEdits(state, [
            {k: 'blocks', t: 'a', i: 'p', p: {next: 'q'}},
            {k: 'blocks', t: 'a', i: 'q', p: {parent: 'p', topLevel: false}}
        ]);
        applyEdits(state, [
            {k: 'blocks', t: 'a', i: 'q', p: {next: 'p'}},
            {k: 'blocks', t: 'a', i: 'p', p: {parent: 'q', topLevel: false}}
        ]);
        expectSoundTree(state);
    });

    test('shows the default value again when a reporter lost its place', () => {
        const input = {name: 'STEPS', block: 's', shadow: 's'};
        const state = createState(project({a: sprite('A', {blocks: {
            p: block('p', {inputs: {STEPS: input}}),
            s: block('s', {shadow: true, parent: 'p', topLevel: false}),
            r: block('r')
        }})}));
        applyEdits(state, [
            {k: 'blocks', t: 'a', i: 'r', v: null}
        ]);
        applyEdits(state, [
            {k: 'blocks', t: 'a', i: 'p', inputs: {STEPS: {name: 'STEPS', block: 'r', shadow: 's'}}},
            {k: 'blocks', t: 'a', i: 'r', p: {parent: 'p', topLevel: false}}
        ]);
        expect(targetOf(state).blocks.get('p')?.inputs).toEqual({STEPS: input});
        expectSoundTree(state);
    });

    test('merges edits to different fields of one block', () => {
        const state = createState(project({a: chain()}));
        applyEdits(state, [{k: 'blocks', t: 'a', i: 'x', fields: {A: {name: 'A', value: '1'}}}]);
        applyEdits(state, [{k: 'blocks', t: 'a', i: 'x', fields: {B: {name: 'B', value: '2'}}}]);
        expect(targetOf(state).blocks.get('x')?.fields).toEqual({
            A: {name: 'A', value: '1'}, B: {name: 'B', value: '2'}
        });
    });

    test('keeps a broadcast that another script still uses', () => {
        const message = {id: 'm', name: 'go', type: 'broadcast_msg', isCloud: false, value: 'go'};
        const snapshot = project({a: chain()});
        const state = createState(snapshot);
        applyEdits(state, [{k: 'variables', t: 'stage', i: 'm', v: message}]);
        applyEdits(state, [{k: 'blocks',
            t: 'a',
            i: 'x',
            fields: {BROADCAST_OPTION: {name: 'BROADCAST_OPTION', id: 'm', value: 'go'}}}]);
        applyEdits(state, [{k: 'variables', t: 'stage', i: 'm', v: null}]);
        expect(targetOf(state, 'stage').variables.get('m')).toEqual(message);
    });

    test('gives two new sprites with one name different names, and keeps the stage', () => {
        const state = createState(project());
        applyEdits(state, [{k: 'target', t: 'a', v: sprite('Cat')}]);
        applyEdits(state, [{k: 'target', t: 'b', v: sprite('Cat')}, {k: 'target', t: 'stage', v: null}]);
        expect(targetOf(state, 'b').props.name).toBe('Cat2');
        expect(stageOf(state)).toBe('stage');
        expect(targetOrder(state)).toEqual(['stage', 'a', 'b']);
    });

    test('keeps a costume selected when the current one is deleted', () => {
        const costumes = {c1: {name: 'one'}, c2: {name: 'two'}};
        const state = createState(project({a: sprite('Cat', {
            costumes, props: {name: 'Cat', currentCostume: 'c2', costumeOrder: ['c1', 'c2']}
        })}));
        applyEdits(state, [{k: 'costumes', t: 'a', i: 'c2', v: null}]);
        expect(targetOf(state).props.currentCostume).toBe('c1');
    });

    test('merges a variable two people made with one name, and moves the blocks that use it', () => {
        const variable = (id: string): JsonRecord => ({id, name: 'score', type: '', isCloud: false, value: 0});
        const state = createState(project({a: sprite('Cat')}));
        applyEdits(state, [{k: 'variables', t: 'stage', i: 'v1', v: variable('v1')}]);
        applyEdits(state, [
            {k: 'variables', t: 'stage', i: 'v2', v: variable('v2')},
            {
                k: 'blocks',
                t: 'a',
                i: 'x',
                v: block('x', {fields: {VARIABLE: {name: 'VARIABLE', id: 'v2', value: 'score'}}})
            }
        ]);
        expect(Array.from(targetOf(state, 'stage').variables.keys())).toEqual(['v1']);
        expect(targetOf(state).blocks.get('x')?.fields).toMatchObject({VARIABLE: {id: 'v1'}});
    });

    test('brings back a deleted variable that a new block still uses', () => {
        const state = createState(project({a: sprite('Cat')}));
        applyEdits(state, [{
            k: 'blocks',
            t: 'a',
            i: 'x',
            v: block('x', {fields: {VARIABLE: {name: 'VARIABLE', id: 'gone', value: 'score'}}})
        }]);
        expect(targetOf(state, 'stage').variables.get('gone')).toMatchObject({name: 'score', type: ''});
    });

    test('undoes a change exactly, including repairs', () => {
        const state = createState(project({a: chain()}));
        const before = toSnapshot(state);
        const hash = hashOf(state);
        const change = applyEdits(state, [
            {k: 'blocks', t: 'a', i: 'y', v: null}, {k: 'target', t: 'b', v: sprite('A')},
            {k: 'layout', p: {order: ['b', 'a']}}
        ]);
        expect(hashOf(state)).not.toBe(hash);
        revertChange(change);
        expect(toSnapshot(state)).toEqual(before);
        expect(hashOf(state)).toBe(hash);
    });

    test('refuses malformed and unsafe edits', () => {
        expect(isEditList([{k: 'blocks', t: 'a', i: 'x', v: null}])).toBe(true);
        expect(isEditList([{k: 'blocks', t: 'a', i: '__proto__', v: {}}])).toBe(false);
        expect(isEditList([{k: 'blocks', t: 'a', i: 'x', p: 3}])).toBe(false);
        expect(isEditList([{k: 'nonsense', t: 'a', i: 'x', v: null}])).toBe(false);
        expect(isEditList(JSON.parse('[{"k":"props","t":"a","p":{"x":{"__proto__":1}}}]'))).toBe(false);
        expect(isProjectSnapshot(project())).toBe(true);
        expect(isProjectSnapshot({targets: {}, extensions: {}, layout: {}})).toBe(false);
    });
});

const randomSource = (seed: number): (() => number) => {
    let value = seed;
    return () => {
        value = (value + 0x6d2b79f5) | 0;
        let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
};

class Editor {
    readonly replica: Replica;
    readonly outbox: {n: number; edits: Edit[]}[] = [];
    readonly inbox: Commit[] = [];
    private made = 0;

    constructor (readonly name: string, snapshot: ProjectSnapshot, private readonly random: () => number) {
        this.replica = new Replica(snapshot);
    }

    private pick<T> (items: T[]): T | undefined {
        return items[Math.floor(this.random() * items.length)];
    }

    edit (): void {
        const targetId = this.pick(Array.from(this.replica.state.targets.keys()).filter(id => id !== 'stage'));
        const roll = this.random();
        const id = `${this.name}${String(++this.made)}`;
        if (!targetId || roll < 0.03) {
            this.send([{k: 'target', t: id, v: sprite('Sprite')}]);
            return;
        }
        if (roll < 0.12) {
            this.editVariables(targetId, id);
            return;
        }
        if (roll < 0.14) {
            this.send([{k: 'target', t: targetId, v: null}]);
            return;
        }
        const {blocks} = targetOf(this.replica.state, targetId);
        const draft = new Map<string, JsonRecord>(Array.from(blocks, ([key, value]) => [key, {...value}]));
        const chosen = this.pick(Array.from(draft.keys()));
        const detach = (child: JsonRecord): void => {
            const parent = draft.get(textOf(child.parent) ?? '');
            if (parent) {
                if (parent.next === child.id) parent.next = null;
                parent.inputs = Object.fromEntries(Object.entries(recordOf(parent.inputs)).map(([key, value]) => {
                    const input = recordOf(value);
                    return [key, input.block === child.id ? {...input, block: input.shadow ?? null} : input];
                }));
            }
            Object.assign(child, {parent: null, topLevel: true, x: 1, y: 1});
        };
        const remove = (key: string): void => {
            const record = draft.get(key);
            draft.delete(key);
            if (record) childrenOf(record).forEach(remove);
        };
        const isInside = (key: string, root: string): boolean => {
            for (let at: string | null = key; at; at = textOf(draft.get(at)?.parent)) if (at === root) return true;
            return false;
        };
        const record = chosen ? draft.get(chosen) : undefined;
        if (!chosen || !record || roll < 0.35) {
            draft.set(id, block(id, {inputs: {N: {name: 'N', block: `${id}s`, shadow: `${id}s`}}}));
            draft.set(`${id}s`, block(`${id}s`, {shadow: true, parent: id, topLevel: false}));
        } else if (record.shadow === true) {
            record.fields = {NUM: {name: 'NUM', value: String(this.made)}};
        } else if (roll < 0.45) {
            detach(record);
            remove(chosen);
        } else if (roll < 0.55) {
            detach(record);
        } else {
            const place = this.pick(Array.from(draft.keys()));
            const parent = place ? draft.get(place) : undefined;
            if (place && parent && parent.shadow !== true && !isInside(place, chosen)) {
                detach(record);
                if (roll < 0.75) {
                    const input = recordOf(recordOf(parent.inputs).N);
                    const old = draft.get(textOf(input.block) ?? '');
                    if (old && old.shadow !== true) detach(old);
                    parent.inputs = {N: {...input, block: chosen}};
                } else {
                    const old = draft.get(textOf(parent.next) ?? '');
                    if (old) detach(old);
                    parent.next = chosen;
                }
                Object.assign(record, {parent: place, topLevel: false});
            }
        }
        const edits = Array.from(new Set([...blocks.keys(), ...draft.keys()]))
            .map(key => diffRecord(targetId, 'blocks', key, blocks.get(key), draft.get(key)))
            .filter((edit): edit is Edit => edit !== null);
        if (edits.length) this.send(edits);
    }

    private editVariables (targetId: string, id: string): void {
        const {state} = this.replica;
        const owner = this.random() < 0.6 ? 'stage' : targetId;
        const known = Array.from(targetOf(state, owner).variables.keys());
        const chosen = this.pick(known);
        const type = this.pick(['', 'list', 'broadcast_msg']) ?? '';
        const name = `v${String(Math.floor(this.random() * 4))}`;
        const value = type === 'list' ? [] : name;
        const roll = this.random();
        if (!chosen || roll < 0.4) {
            this.send([{k: 'variables', t: owner, i: id, v: {id, name, type, isCloud: false, value}}]);
        } else if (roll < 0.55) {
            this.send([{k: 'variables', t: owner, i: chosen, v: null}]);
        } else if (roll < 0.7) {
            this.send([{k: 'variables', t: owner, i: chosen, p: {name}}]);
        } else {
            const record = targetOf(state, owner).variables.get(chosen);
            const fieldNames: Record<string, string> = {list: 'LIST', broadcast_msg: 'BROADCAST_OPTION'};
            const field = fieldNames[textOf(record?.type) ?? ''] ?? 'VARIABLE';
            const fields = {[field]: {name: field, id: chosen, value: record?.name ?? null}};
            this.send([{k: 'blocks', t: targetId, i: id, v: block(id, {fields})}]);
        }
    }

    private send (edits: Edit[]): void {
        this.replica.submit(edits);
        const sent = this.replica.waiting.at(-1);
        if (sent) this.outbox.push(sent);
    }

    receive (): void {
        const commit = this.inbox.shift();
        if (!commit) return;
        if (commit.by === this.name) {
            expect(this.replica.acknowledge(commit.n, commit.seq, commit.hash)).toBe(true);
        } else {
            expect(this.replica.receive(commit).matches).toBe(true);
        }
    }
}

const expectDistinctVariables = (state: ProjectState): void => {
    const names = (id: string): string[] => Array.from(targetOf(state, id).variables.values())
        .map(({type, name}) => JSON.stringify([type, name]));
    const shared = names('stage');
    expect(new Set(shared).size).toBe(shared.length);
    for (const id of state.targets.keys()) {
        if (id === 'stage') continue;
        const visible = [...shared, ...names(id)];
        expect(new Set(visible).size).toBe(visible.length);
    }
};

describe('concurrent editing', () => {
    test.each(Array.from({length: 60}, (_, index) => index))('everyone ends with the same project (seed %i)', seed => {
        const random = randomSource((seed * 7919) + 1);
        const start = project({a: chain(), b: sprite('B')});
        const server = createState(start);
        const editors = ['p', 'q', 'r', 's'].map(name => new Editor(name, start, random));
        let seq = 0;
        const deliver = (editor: Editor): void => {
            const message = editor.outbox.shift();
            if (!message) return;
            applyEdits(server, message.edits);
            seq++;
            for (const other of editors) {
                other.inbox.push({seq, by: editor.name, n: message.n, edits: message.edits, hash: hashOf(server)});
            }
        };
        for (let step = 0; step < 600; step++) {
            const editor = editors[Math.floor(random() * editors.length)];
            if (!editor) continue;
            const roll = random();
            if (roll < 0.3) editor.edit();
            else if (roll < 0.55) deliver(editor);
            else editor.receive();
        }
        while (editors.some(({outbox, inbox}) => outbox.length || inbox.length)) {
            for (const editor of editors) {
                deliver(editor);
                editor.receive();
            }
        }
        for (const {replica} of editors) {
            expect(replica.waiting).toHaveLength(0);
            expect(toSnapshot(replica.state)).toEqual(toSnapshot(server));
        }
        expectSoundTree(server);
        expectDistinctVariables(server);
        expect(hashOf(createState(toSnapshot(server)))).toBe(hashOf(server));
    });
});

describe('records of the wrong shape', () => {
    const start = (): ReturnType<typeof createState> => createState(project({a: sprite('Cat')}));

    test('are put right the same way everywhere, or left out', () => {
        const state = start();
        applyEdits(state, [
            {k: 'blocks', t: 'a', i: 'bare', v: {opcode: 'event_broadcast'}},
            {k: 'blocks', t: 'a', i: 'nothing', v: {}},
            {k: 'blocks',
                t: 'a',
                i: 'odd',
                v: {
                    ...block('other'),
                    inputs: {A: 3, B: {block: 5}},
                    fields: {F: {value: {}}},
                    x: '12',
                    y: {},
                    mutation: {'tagName': 'a b', 'x="': '1', 'list': ['"><b>'], 'children': [1, {}]}
                }},
            {k: 'variables', t: 'a', i: 'vv', v: {}},
            {k: 'variables', t: 'a', i: 'list', v: {id: 'list', name: 'l', type: 'list', value: 'text'}},
            {k: 'comments', t: 'a', i: 'c', v: {}},
            {k: 'comments', t: 'a', i: '"><x', v: {}},
            {k: 'props', t: 'a', p: {x: {}, size: 'a', direction: '45', name: 'Cat', costumeOrder: 'no'}}
        ]);
        const target = toSnapshot(state).targets.a;
        expect(target?.blocks).toEqual({
            bare: {
                id: 'bare',
                opcode: 'event_broadcast',
                inputs: {},
                fields: {},
                next: null,
                parent: null,
                topLevel: true,
                shadow: false,
                x: 0,
                y: 0
            },
            odd: {
                ...block('odd'),
                inputs: {B: {name: 'B', block: null, shadow: null}},
                fields: {F: {name: 'F', value: ''}},
                x: 12,
                y: 0,
                mutation: {tagName: 'mutation', children: [{tagName: 'mutation', children: []}]}
            }
        });
        expect(target?.variables).toEqual({
            vv: {id: 'vv', name: 'vv', type: '', isCloud: false, value: 0},
            list: {id: 'list', name: 'l', type: 'list', isCloud: false, value: []}
        });
        expect(target?.comments).toEqual({
            c: {id: 'c', x: 0, y: 0, width: 200, height: 200, text: '', blockId: null, minimized: false}
        });
        expect(target?.props).toEqual({name: 'Cat', direction: 45});
        expect(hashOf(createState(toSnapshot(state)))).toBe(hashOf(state));
    });

    test('patches cannot take away what a record needs', () => {
        const state = start();
        applyEdits(state, [
            {k: 'blocks', t: 'a', i: 'b', v: block('b')},
            {k: 'blocks', t: 'a', i: 'b', d: ['inputs', 'fields', 'next', 'parent'], p: {topLevel: 'yes'}},
            {k: 'blocks', t: 'a', i: 'b', d: ['opcode']}
        ]);
        expect(state.targets.get('a')?.blocks.get('b')).toEqual({...block('b'), x: 0, y: 0});
    });

    test('no edit makes a second stage', () => {
        const state = start();
        const before = hashOf(state);
        applyEdits(state, [{k: 'target', t: 'a', v: sprite('Stage 2', {isStage: true})}]);
        applyEdits(state, [{k: 'target', t: 'b', v: sprite('Stage 3', {isStage: true})}]);
        expect(hashOf(state)).toBe(before);
    });
});

test('a very long script is checked quickly', () => {
    const count = 8000;
    const state = createState(project({a: sprite('Cat')}));
    const started = performance.now();
    applyEdits(state, Array.from({length: count}, (_, index) => ({
        k: 'blocks' as const,
        t: 'a',
        i: `b${String(index)}`,
        v: block(`b${String(index)}`, {
            next: index + 1 < count ? `b${String(index + 1)}` : null,
            parent: index ? `b${String(index - 1)}` : null,
            topLevel: index === 0
        })
    })));
    expect(performance.now() - started).toBeLessThan(3000);
    expect(state.targets.get('a')?.blocks.size).toBe(count);
});

test('a looping script inside a new sprite or an opened project is taken apart', () => {
    const blocks = {
        h: block('h', {next: 'p'}),
        p: block('p', {parent: 'h', topLevel: false, next: 'q'}),
        q: block('q', {parent: 'p', topLevel: false, next: 'p'})
    };
    const state = createState(project({}));
    applyEdits(state, [{k: 'target', t: 'evil', v: sprite('Evil', {blocks})}]);
    expectSoundTree(state);
    const opened = openProject(project({a: sprite('Evil', {blocks})}));
    expectSoundTree(opened);
    expect(hashOf(openProject(toSnapshot(opened)))).toBe(hashOf(opened));
});

test('sprites cannot take a reserved name', () => {
    const state = createState(project({a: sprite('Cat')}));
    applyEdits(state, [{k: 'props', t: 'a', p: {name: '_stage_'}}]);
    expect(targetOf(state).props.name).toBe('_stage_2');
});

test.each(['costumes', 'variables', 'target'] as const)('thousands of %s with one name are renamed quickly', kind => {
    const state = createState(project({a: sprite('Cat')}));
    const ids = Array.from({length: 8000}, (_, index) => `i${String(index)}`);
    const started = performance.now();
    if (kind === 'target') applyEdits(state, ids.map(t => ({k: kind, t, v: sprite('Same')})));
    else applyEdits(state, ids.map(i => ({k: kind, t: 'a', i, v: {name: 'same', type: '', value: 0}})));
    expect(performance.now() - started).toBeLessThan(3000);
    const target = targetOf(state);
    const names = kind === 'target' ? Array.from(state.targets.values(), ({props}) => props.name) :
        Array.from(target[kind].values(), ({name}) => name);
    expect(new Set(names).size).toBe(names.length);
});
