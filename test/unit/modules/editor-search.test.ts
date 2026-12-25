import {beforeEach, describe, expect, jest, test} from '@jest/globals';
import {
    calculate,
    createBlockTextReader,
    createMatcher,
    createProjectIndex,
    createShapeReader,
    deleteBlocksDroppedOn,
    onFindBlockClick,
    onWorkspacePickClick,
    readRecents,
    recentBoost,
    rememberRecent,
    scoreText,
    searchable,
    type BlockDefinitions,
    type ClickedBlock,
    type DropWorkspace,
    type ProjectBlock,
    type SearchGestureLibrary,
    type SearchTarget
} from '../../../src/modules/editor-search';

interface FakeBlock {
    jsonInit: (definition: unknown) => void;
    setColour: (colour: string) => void;
    appendDummyInput: () => {appendField: (field: unknown, name?: string) => {appendField: FakeAppend}};
}
type FakeAppend = (field: unknown, name?: string) => unknown;

const define = (definition: Record<string, unknown>) => ({
    init (this: unknown) {
        (this as FakeBlock).jsonInit(definition);
    }
});

const definitions: BlockDefinitions = {
    Colours: {
        data: {primary: '#orange'},
        motion: {primary: '#blue'},
        event: {primary: '#yellow'},
        more: {primary: '#pink'},
        control: {primary: '#gold'}
    },
    Blocks: {
        event_whenflagclicked: define({
            message0: 'when %1 clicked',
            args0: [{type: 'field_image', src: '/media/green-flag.svg'}],
            extensions: ['colours_event', 'shape_hat']
        }),
        event_whenbroadcastreceived: define({
            message0: 'when I receive %1',
            args0: [{type: 'field_variable', name: 'BROADCAST_OPTION'}],
            extensions: ['colours_event']
        }),
        event_broadcast: define({
            message0: 'broadcast %1',
            args0: [{type: 'input_value', name: 'BROADCAST_INPUT'}],
            extensions: ['colours_event']
        }),
        event_broadcast_menu: define({
            message0: '%1', args0: [{type: 'field_variable', name: 'BROADCAST_OPTION'}]
        }),
        data_setvariableto: define({
            message0: 'set %1 to %2',
            args0: [{type: 'field_variable', name: 'VARIABLE'}, {type: 'input_value', name: 'VALUE'}],
            extensions: ['colours_data', 'shape_statement']
        }),
        data_variable: define({message0: '%1', args0: [{type: 'field_variable_getter', name: 'VARIABLE'}]}),
        operator_add: {inputPrefix_: 'NUM', separatorLabel_: '+'},
        operator_max: {inputPrefix_: 'NUM', prefixLabel_: 'max'},
        control_if_else: define({
            message0: 'if %1 then',
            args0: [{type: 'input_value', name: 'CONDITION'}],
            message1: '%1',
            args1: [{type: 'input_statement', name: 'SUBSTACK'}],
            message2: 'else',
            message3: '%1',
            args3: [{type: 'input_statement', name: 'SUBSTACK2'}],
            extensions: ['colours_control']
        }),
        motion_goto: define({
            message0: 'go to %1', args0: [{type: 'input_value', name: 'TO'}], extensions: ['colours_motion']
        }),
        motion_goto_menu: define({
            message0: '%1',
            args0: [{type: 'field_dropdown', name: 'TO', options: () => [['mouse-pointer', '_mouse_']]}]
        }),
        control_stop: {
            init (this: unknown) {
                const menu = {menuGenerator_: () => [['this script', 'this script'], ['all', 'all']]};
                const block = this as FakeBlock;
                block.appendDummyInput().appendField('stop')
                    .appendField(menu, 'STOP_OPTION');
                block.setColour('#gold');
            }
        },
        broken_block: {
            init () {
                throw new Error('broken');
            }
        }
    }
};

const byId = (blocks: ProjectBlock[]) => Object.fromEntries(blocks.map(block => [block.id, block]));
const field = (value: string, id: string | null = null) => ({value, id});
const input = (block: string) => ({block, shadow: null});

const catBlocks = byId([
    {id: 'flag', opcode: 'event_whenflagclicked', topLevel: true, next: 'set', y: 50},
    {
        id: 'set',
        opcode: 'data_setvariableto',
        parent: 'flag',
        next: 'choice',
        fields: {VARIABLE: field('score', 'var-score')},
        inputs: {VALUE: input('sum')}
    },
    {id: 'sum', opcode: 'operator_add', parent: 'set', inputs: {NUM1: input('speed'), NUM2: input('one')}},
    {id: 'speed', opcode: 'data_variable', parent: 'sum', fields: {VARIABLE: field('speed', 'var-speed')}},
    {id: 'one', opcode: 'math_number', shadow: true, parent: 'sum', fields: {NUM: field('1')}},
    {
        id: 'choice',
        opcode: 'control_if_else',
        parent: 'set',
        inputs: {SUBSTACK: input('goto'), SUBSTACK2: input('shout')}
    },
    {id: 'goto', opcode: 'motion_goto', parent: 'choice', inputs: {TO: input('goto-menu')}},
    {id: 'goto-menu', opcode: 'motion_goto_menu', shadow: true, parent: 'goto', fields: {TO: field('_mouse_')}},
    {id: 'shout', opcode: 'event_broadcast', parent: 'choice', next: 'jump', inputs: {BROADCAST_INPUT: input('msg')}},
    {
        id: 'msg',
        opcode: 'event_broadcast_menu',
        shadow: true,
        parent: 'shout',
        fields: {BROADCAST_OPTION: field('game over', 'b1')}
    },
    {
        id: 'jump',
        opcode: 'procedures_call',
        parent: 'shout',
        mutation: {proccode: 'jump %s times', argumentids: '["n"]'},
        inputs: {n: input('three')}
    },
    {id: 'three', opcode: 'text', shadow: true, parent: 'jump', fields: {TEXT: field('3')}},
    {id: 'define', opcode: 'procedures_definition', topLevel: true, y: 10, inputs: {custom_block: input('proto')}},
    {
        id: 'proto',
        opcode: 'procedures_prototype',
        shadow: true,
        parent: 'define',
        mutation: {proccode: 'jump %s times', argumentnames: '["height"]'}
    }
]);

const dogBlocks = byId([
    {
        id: 'hear',
        opcode: 'event_whenbroadcastreceived',
        topLevel: true,
        next: 'dog-set',
        fields: {BROADCAST_OPTION: field('game over', 'b1')}
    },
    {
        id: 'dog-set',
        opcode: 'data_setvariableto',
        parent: 'hear',
        next: 'dog-set-2',
        fields: {VARIABLE: field('score', 'var-score')},
        inputs: {VALUE: input('zero')}
    },
    {id: 'zero', opcode: 'text', shadow: true, parent: 'dog-set', fields: {TEXT: field('0')}},
    {
        id: 'dog-set-2',
        opcode: 'data_setvariableto',
        parent: 'dog-set',
        fields: {VARIABLE: field('score', 'var-score')},
        inputs: {VALUE: input('zero-2')}
    },
    {id: 'zero-2', opcode: 'text', shadow: true, parent: 'dog-set-2', fields: {TEXT: field('0')}}
]);

const makeProject = () => {
    const targets: SearchTarget[] = [
        {
            id: 'stage',
            name: 'Stage',
            isStage: true,
            blocks: {},
            variables: {
                'var-score': {name: 'score', type: ''},
                'b1': {name: 'game over', type: 'broadcast_msg'},
                'b2': {name: 'unused message', type: 'broadcast_msg'}
            }
        },
        {id: 'cat', name: 'Cat', isStage: false, blocks: catBlocks, variables: {'var-speed': {name: 'speed', type: ''}}},
        {id: 'dog', name: 'Dog', isStage: false, blocks: dogBlocks, variables: {'var-bark': {name: 'bark', type: ''}}}
    ];
    const reader = createBlockTextReader(createShapeReader(definitions, {greenFlag: 'flag'}));
    const index = createProjectIndex(() => targets, reader, {isHat: opcode => opcode.startsWith('event_when')});
    const indexEverything = () => {
        while (index.indexNext('cat'));
    };
    return {targets, reader, index, indexEverything};
};

describe('matching text', () => {
    test('ranks exact, prefix, word, inside, scattered and fuzzy matches in that order', () => {
        const scores = ['score', 'score board', 'high score', 'highscore', 'sco of re', 'saucer of eggs']
            .map(text => scoreText(text, 'score'));
        expect(scores[0]).toBeGreaterThan(scores[1] ?? 0);
        expect(scores[1]).toBeGreaterThan(scores[2] ?? 0);
        expect(scores[2]).toBeGreaterThan(scores[3] ?? 0);
        expect(scoreText('set high score', 'score set')).toBeGreaterThan(scoreText('Sprite', 'sprt'));
        expect(scoreText('Sprite', 'sprt')).toBeGreaterThan(0);
        expect(scoreText('Costume', 'sprite')).toBe(0);
    });

    test('only guesses when fuzzy matching is on', () => {
        expect(createMatcher('sprt').score(searchable('Sprite'))).toBe(0);
        expect(createMatcher('ohm', {fuzzy: true}).score(searchable('open help menu'))).toBeGreaterThan(0);
    });

    test('ignores case and accents and still highlights the original letters', () => {
        const matcher = createMatcher('cafe');
        expect(matcher.score(searchable('Le Caf\u00e9'))).toBeGreaterThan(0);
        expect(matcher.ranges('Le Caf\u00e9')).toEqual([{start: 3, end: 7}]);
        expect(createMatcher('fi').ranges('a \ufb01sh')).toEqual([{start: 2, end: 3}]);
    });

    test('highlights each word when the words are apart', () => {
        expect(createMatcher('set score').ranges('set high score')).toEqual([{start: 0, end: 3}, {start: 9, end: 14}]);
    });

    test('respects match case', () => {
        const matcher = createMatcher('Score', {caseSensitive: true});
        expect(matcher.score(searchable('Score'))).toBeGreaterThan(0);
        expect(matcher.score(searchable('score'))).toBe(0);
    });

    test('supports regular expressions and reports broken ones', () => {
        const matcher = createMatcher('level \\d+', {regex: true});
        expect(matcher.score(searchable('Level 12'))).toBeGreaterThan(0);
        expect(matcher.ranges('Level 12')).toEqual([{start: 0, end: 8}]);
        expect(createMatcher('(', {regex: true}).isInvalid).toBe(true);
        expect(createMatcher('x*', {regex: true}).ranges('abc')).toEqual([]);
    });

    test('an empty search matches nothing', () => {
        expect(createMatcher('  ').isEmpty).toBe(true);
    });
});

describe('reading blocks as text', () => {
    const {reader} = makeProject();
    const read = (id: string) => {
        const block = catBlocks[id];
        return block ? reader.textOf(block, catBlocks) : null;
    };

    test('fills in fields, inputs, nested reporters and icons', () => {
        expect(read('flag')).toBe('when flag clicked');
        expect(read('set')).toBe('set score to (speed + 1)');
    });

    test('uses menu labels instead of internal values', () => {
        expect(read('goto')).toBe('go to mouse-pointer');
    });

    test('leaves the blocks inside a C block out', () => {
        expect(read('choice')).toBe('if then else');
    });

    test('reads custom blocks and their definitions', () => {
        expect(read('jump')).toBe('jump 3 times');
        expect(read('define')).toBe('jump (height) times');
    });

    test('reads blocks that are built without a definition object', () => {
        const stop: ProjectBlock = {id: 'x', opcode: 'control_stop', fields: {STOP_OPTION: field('all')}};
        expect(reader.textOf(stop, {})).toBe('stop all');
    });

    test('operators with any number of inputs read in order', () => {
        const numbers = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(String);
        const inputs = Object.fromEntries(numbers.map(number => [`NUM${number}`, input(number)] as const));
        const blocks = byId(numbers.map(number => ({
            id: number, opcode: 'math_number', shadow: true, fields: {NUM: field(number)}
        })));
        const readOperator = (opcode: string) => reader.textOf({id: 'x', opcode, inputs}, blocks);
        expect(readOperator('operator_add')).toBe('1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11');
        expect(readOperator('operator_max')).toBe('max 1 2 3 4 5 6 7 8 9 10 11');
    });

    test('falls back to the opcode for unknown, broken and inherited names', () => {
        for (const opcode of ['missing_block', 'broken_block', 'constructor']) {
            expect(reader.textOf({id: 'x', opcode}, {})).toBe(opcode.replace('_', ' '));
        }
    });

    test('text deep inside other blocks is kept, and loops of blocks end', () => {
        const nested = byId(Array.from({length: 30}, (unused, level) => ({
            id: `j${String(level)}`,
            opcode: level === 29 ? 'math_number' : 'operator_add',
            shadow: level === 29,
            fields: level === 29 ? {NUM: field('needle')} : {},
            inputs: level === 29 ? {} : {NUM1: input(`j${String(level + 1)}`)}
        })));
        const top = nested.j0;
        if (!top) throw new Error('missing block');
        expect(reader.textOf(top, nested)).toContain('needle');
        const loop: ProjectBlock = {
            id: 'loop', opcode: 'operator_add', inputs: {NUM1: input('loop'), NUM2: input('loop')}
        };
        expect(reader.textOf(loop, {loop})).toContain('+');
    });

    test('ids named after object members are not blocks', () => {
        const odd: ProjectBlock = {
            id: 'odd', opcode: 'data_setvariableto', next: 'constructor', inputs: {VALUE: input('constructor')}
        };
        expect(reader.textOf(odd, {odd})).toBe('set to');
    });

    test('takes colours from the category', () => {
        expect(reader.shapeOf('data_setvariableto').colour).toBe('#orange');
    });
});

describe('the project index', () => {
    test('outlines a sprite in a useful order', () => {
        const {index} = makeProject();
        expect(index.outline('cat').map(({kind, text, detail}) => [kind, text, detail])).toEqual([
            ['script', 'when flag clicked', 'set score to (speed + 1)'],
            ['procedure', 'jump (height) times', ''],
            ['broadcast', 'game over', ''],
            ['variable', 'speed', ''],
            ['variable', 'score', '']
        ]);
    });

    test('outlines the stage without repeating it', () => {
        const {index} = makeProject();
        expect(index.outline('stage').map(entry => entry.text)).toEqual(['score']);
    });

    test('finds results in this sprite first and in other sprites once they are indexed', () => {
        const {index, indexEverything} = makeProject();
        const search = () => {
            const {here, elsewhere} = index.search(createMatcher('score'), 'cat');
            return [here, elsewhere].map(hits => hits.map(({entry}) => entry.text));
        };
        expect(search()[1]).toEqual([]);
        indexEverything();
        expect(search()).toEqual([['score', 'set score to (speed + 1)'], ['set score to 0']]);
        expect(index.indexNext('cat')).toBe(false);
    });

    test('groups identical blocks and lists every place', () => {
        const {index, indexEverything} = makeProject();
        indexEverything();
        const [hit] = index.search(createMatcher('set score to 0'), 'cat').elsewhere;
        expect(hit && index.placesOf(hit.entry, 'cat')).toEqual([
            {targetId: 'dog', blockId: 'dog-set'},
            {targetId: 'dog', blockId: 'dog-set-2'}
        ]);
    });

    test('finds uses of shared variables and messages in every sprite, starting here', () => {
        const {index, indexEverything} = makeProject();
        const score = index.outline('dog').find(({text}) => text === 'score');
        expect(score && index.countPlaces(score)).toBe(2);
        indexEverything();
        expect(score && index.countPlaces(score)).toBe(3);
        const places = (query: string) => {
            const [hit] = index.search(createMatcher(query), 'dog').here;
            return hit ? index.placesOf(hit.entry, 'dog').map(place => place.blockId) : [];
        };
        expect(places('score')).toEqual(['dog-set', 'dog-set-2', 'set']);
        expect(places('game over')).toEqual(['hear', 'shout']);
    });

    test('finds the calls of a custom block after its definition', () => {
        const {index} = makeProject();
        const entry = index.outline('cat').find(({kind}) => kind === 'procedure');
        expect(entry && index.placesOf(entry, 'cat').map(place => place.blockId)).toEqual(['define', 'jump']);
    });

    test('finds blocks by opcode', () => {
        const {index} = makeProject();
        expect(index.search(createMatcher('data_setvariableto'), 'cat').here).toHaveLength(1);
    });

    test('finds what a clicked block refers to', () => {
        const {index} = makeProject();
        const kindAndText = (id: string) => {
            const entry = index.entryForBlock('cat', id);
            return entry && [entry.kind, entry.text];
        };
        expect(kindAndText('set')).toEqual(['variable', 'score']);
        expect(kindAndText('speed')).toEqual(['variable', 'speed']);
        expect(kindAndText('shout')).toEqual(['broadcast', 'game over']);
        expect(kindAndText('jump')).toEqual(['procedure', 'jump (height) times']);
        expect(kindAndText('var-speed')).toEqual(['variable', 'speed']);
        expect(kindAndText('goto')).toBeNull();
    });

    test('reads the project again after it changes', () => {
        const {index, targets} = makeProject();
        index.outline('cat');
        targets[1] = {id: 'cat', name: 'Cat', isStage: false, blocks: {}, variables: {}};
        expect(index.outline('cat')).toHaveLength(5);
        index.invalidate();
        expect(index.outline('cat').map(entry => entry.text)).toEqual(['score']);
    });
});

describe('the calculator', () => {
    test.each([
        ['1 + 2 * 3', '7'],
        ['(1 + 2) * 3', '9'],
        ['0.1 + 0.2', '0.3'],
        ['-4 / 2', '-2'],
        ['7 % 4', '3'],
        ['what is 2 * 8', '16'],
        ['5 km in m', '5000 m'],
        ['32 f to c', '0 \u00b0C'],
        ['90 deg rad', '1.5708 rad']
    ])('answers %s', (query, answer) => {
        expect(calculate(query)).toBe(answer);
    });

    test.each(['', '5', 'say 1 + 1', '1 +', '1 / 0', '(1 + 2', '2 // 1', '5 km in kg'])('ignores %p', query => {
        expect(calculate(query)).toBeNull();
    });
});

describe('recent choices', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('keeps the latest choice first without repeating it', () => {
        rememberRecent({kind: 'action', key: 'a'});
        rememberRecent({kind: 'action', key: 'b'});
        rememberRecent({kind: 'action', key: 'a'});
        expect(readRecents().map(({key}) => key)).toEqual(['a', 'b']);
        expect(recentBoost(readRecents(), {kind: 'action', key: 'a'}))
            .toBeGreaterThan(recentBoost(readRecents(), {kind: 'action', key: 'b'}));
        expect(recentBoost(readRecents(), {kind: 'action', key: 'c'})).toBe(0);
    });

    test('ignores damaged data', () => {
        localStorage.setItem('mw:spotlight-recents', JSON.stringify([null, {kind: 'action'}, {kind: 'x', key: 'y'}]));
        expect(readRecents()).toEqual([{kind: 'x', key: 'y'}]);
        localStorage.setItem('mw:spotlight-recents', '"text"');
        expect(readRecents()).toEqual([]);
    });
});

describe('workspace gestures', () => {
    const makeLibrary = () => {
        const calls: string[] = [];
        const library: SearchGestureLibrary = {
            DELETE_AREA_TOOLBOX: 'toolbox',
            Gesture: {
                prototype: {
                    doBlockClick_: () => calls.push('block'),
                    doWorkspaceClick_: () => calls.push('workspace')
                }
            }
        };
        return {calls, library};
    };
    const event = {button: 1, clientX: 5, clientY: 6};
    const clicked = (type: string, parent: ClickedBlock | null = null): ClickedBlock => ({
        id: type, type, getSurroundParent: () => parent
    });

    test('middle clicking inside a variable block finds it', () => {
        const {calls, library} = makeLibrary();
        const found = jest.fn();
        const remove = onFindBlockClick(library, found);
        const {prototype} = library.Gesture;
        const parent = clicked('data_setvariableto');
        prototype.doBlockClick_.call({mostRecentEvent_: event, startBlock_: clicked('operator_add', parent)});
        expect(found).toHaveBeenCalledWith(parent);
        expect(calls).toEqual([]);
        prototype.doBlockClick_.call({mostRecentEvent_: {...event, button: 0}, startBlock_: parent});
        expect(calls).toEqual(['block']);
        remove();
        prototype.doBlockClick_.call({mostRecentEvent_: event, startBlock_: parent});
        expect(calls).toEqual(['block', 'block']);
    });

    test('middle clicking the workspace opens the picker there', () => {
        const {calls, library} = makeLibrary();
        const open = jest.fn();
        onWorkspacePickClick(library, open);
        library.Gesture.prototype.doWorkspaceClick_.call({mostRecentEvent_: event});
        library.Gesture.prototype.doWorkspaceClick_.call({mostRecentEvent_: {...event, button: 0}});
        expect(open.mock.calls).toEqual([[{x: 5, y: 6}]]);
        expect(calls).toEqual(['workspace', 'workspace']);
    });

    test('blocks dropped on the open picker are deleted', () => {
        const {library} = makeLibrary();
        let area: {left: number; right: number; top: number; bottom: number} | null = null;
        const workspace: DropWorkspace = {isDeleteArea: () => null};
        const remove = deleteBlocksDroppedOn(library, workspace, () => area);
        expect(workspace.isDeleteArea(event)).toBeNull();
        area = {left: 0, right: 10, top: 0, bottom: 10};
        expect(workspace.isDeleteArea(event)).toBe('toolbox');
        remove();
        expect(workspace.isDeleteArea(event)).toBeNull();
    });
});
