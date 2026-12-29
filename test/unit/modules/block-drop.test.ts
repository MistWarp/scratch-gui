import {afterEach, describe, expect, jest, test} from '@jest/globals';
import {EditorState} from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import {
    dropMarkerExtension,
    droppedCode,
    insertionFor,
    scriptPrefix,
    setDropMarker,
    shapeOf,
    watchBlockDrag,
    type BlockShape
} from '../../../src/modules/block-drop';

const place = (marked: string, code: string, shape: BlockShape) => {
    const at = marked.indexOf('|');
    const text = marked.replace('|', '');
    const {cursor, from, insert, to} = insertionFor({text, at, code, shape});
    const next = text.slice(0, from) + insert + text.slice(to);
    return `${next.slice(0, cursor)}|${next.slice(cursor)}`;
};

describe('scriptPrefix', () => {
    test('a script can start at the top level and inside a region', () => {
        expect(scriptPrefix('when flag { say "{"; }\n  ')).toBe('');
        expect(scriptPrefix('region "demo" {\n  // }\n  when ')).toBe('when');
    });

    test('a script cannot start inside another script or expression', () => {
        expect(scriptPrefix('region "demo" {\n  when flag {\n    ')).toBeNull();
        expect(scriptPrefix('var a = value(\n  ')).toBeNull();
        expect(scriptPrefix('say ')).toBeNull();
    });
});

describe('insertionFor', () => {
    test('a value goes where it is dropped when the line has nothing to replace', () => {
        expect(place('when flag {\n  say |;\n}\n', 'timer()', 'reporter')).toBe('when flag {\n  say timer()|;\n}\n');
    });

    test('a value replaces the nearest number, text or empty slot on its line', () => {
        expect(place('goto 1, 2|2;', 'timer()', 'reporter')).toBe('goto 1, timer()|;');
        expect(place('g|oto -1, 22;', 'timer()', 'reporter')).toBe('goto timer()|, 22;');
        expect(place('say "a \\" 5"|;', 'timer()', 'reporter')).toBe('say timer()|;');
        expect(place('i|f null {', 'mouseDown()', 'reporter')).toBe('if mouseDown()| {');
        expect(place('move x1 // 5|', 'y', 'reporter')).toBe('move x1 // 5y|');
    });

    test('a value with an operator gets brackets', () => {
        expect(place('move |10;', '1 + 2', 'reporter')).toBe('move (1 + 2)|;');
        expect(place('move |10;', 'random(1, 10)', 'reporter')).toBe('move random(1, 10)|;');
        expect(place('move |10;', 'vars["my score"]', 'reporter')).toBe('move vars["my score"]|;');
    });

    test('the position of a script and declared values are never replaced', () => {
        expect(insertionFor({text: 'when timer > 10 at 5,6 {', at: 22, code: 'x', shape: 'reporter'}))
            .toMatchObject({from: 13, to: 15});
        expect(insertionFor({text: 'var score = 5;', at: 4, code: 'x', shape: 'reporter'}))
            .toMatchObject({from: 4, to: 4});
    });

    test('a statement goes on its own line below the current one', () => {
        expect(place('when flag {\n  sh|ow;\n  hide;\n}\n', 'move 10;', 'statement'))
            .toBe('when flag {\n  show;\n  move 10;|\n  hide;\n}\n');
    });

    test('anywhere on the first or last line of a script counts as that script', () => {
        expect(place('wh|en flag {\n  show;\n}\n', 'hide;', 'statement'))
            .toBe('when flag {\n  hide;|\n  show;\n}\n');
        expect(place('when flag {\n  show;\n}|\n', 'hide;', 'statement'))
            .toBe('when flag {\n  show;\n  hide;|\n}\n');
        expect(place('wh|en flag {\n  show;\n}\n', 'when clicked {\n}', 'hat'))
            .toBe('when flag {\n  show;\n}\n\nwhen clicked {\n  |\n}\n');
        expect(place('when flag { show;| }\n', 'hide;', 'statement'))
            .toBe('when flag { show; }\n\nwhen flag {\n  hide;|\n}\n');
    });

    test('a statement fills an empty line', () => {
        expect(place('when flag {\n  |\n}\n', 'move 10;', 'statement')).toBe('when flag {\n  move 10;|\n}\n');
    });

    test('a statement after an opening line goes inside it', () => {
        expect(place('when flag {|\n}\n', 'move 10;', 'statement')).toBe('when flag {\n  move 10;|\n}\n');
    });

    test('a statement dropped on an opening line fills the empty line under it', () => {
        expect(place('when flag {\n  forev|er {\n    \n  }\n}\n', 'wait 1;', 'statement'))
            .toBe('when flag {\n  forever {\n    wait 1;|\n  }\n}\n');
    });

    test('a block with a body puts the cursor inside it', () => {
        for (const code of ['repeat 10 {\n}', 'repeat 10 {\n\n}']) {
            expect(place('when flag {\n  show;|\n}\n', code, 'statement'))
                .toBe('when flag {\n  show;\n  repeat 10 {\n    |\n  }\n}\n');
        }
        expect(place('when flag {|\n}\n', 'forever {\n  if null {\n\n  }\n}', 'statement'))
            .toBe('when flag {\n  forever {\n    if null {\n      |\n    }\n  }\n}\n');
    });

    test('a statement outside every script gets a green flag script', () => {
        expect(place('|', 'move 10;', 'statement')).toBe('when flag {\n  move 10;|\n}\n');
        expect(place('var x = 0;|\n', 'move 10;', 'statement'))
            .toBe('var x = 0;\n\nwhen flag {\n  move 10;|\n}\n');
    });

    test('a hat starts a new script after the one the cursor is in', () => {
        expect(place('when flag {\n  sh|ow;\n}\n\nwhen clone {\n}\n', 'when clicked {\n}', 'hat'))
            .toBe('when flag {\n  show;\n}\n\nwhen clicked {\n  |\n}\n\nwhen clone {\n}\n');
    });

    test('a second custom block gets a free name', () => {
        expect(place('def @myBlock(value) {\n}\n|', 'def @myBlock(value) {\n}', 'hat'))
            .toBe('def @myBlock(value) {\n}\n\ndef @myBlock2(value) {\n  |\n}\n');
    });

    test('braces in text and comments do not count', () => {
        expect(place('// {\nvar x = "{";\n|', 'hide;', 'statement'))
            .toBe('// {\nvar x = "{";\n\nwhen flag {\n  hide;|\n}\n');
    });

    test('a script inside a region still counts as a script', () => {
        expect(place('region "a" {\n  when flag {\n    show;|\n  }\n}\n', 'hide;', 'statement'))
            .toBe('region "a" {\n  when flag {\n    show;\n    hide;|\n  }\n}\n');
    });
});

describe('droppedCode', () => {
    test('a hat keeps its script but not its position', () => {
        expect(droppedCode('when key space at 5,-10 {\n  move 10;\n}', 'hat')).toBe('when key space {\n  move 10;\n}');
    });

    test('text over several lines keeps its own spacing', () => {
        const text = '"""line one\nline {\n}\n  three"""';
        const code = droppedCode(`script at 5,7 {\n  say ${text};\n  show;\n}`, 'statement');
        expect(code).toBe(`say ${text};\nshow;`);
        expect(place('when flag {\n  hide;|\n}\n', code, 'statement'))
            .toBe(`when flag {\n  hide;\n  say ${text};\n  show;|\n}\n`);
    });

    test('loose blocks lose the script around them', () => {
        expect(droppedCode('script at 5,700 {\n  if null {\n    show;\n  }\n}', 'statement'))
            .toBe('if null {\n  show;\n}');
        expect(droppedCode('script at 5,700 {\n  xPosition();\n}', 'reporter')).toBe('xPosition()');
    });
});

test('a loose variable or list is written the short way', () => {
    const code = (body: string) => droppedCode(`script at 1,1 {\n  ${body};\n}`, 'reporter');
    expect(code('data.variable(VARIABLE: var("lives"))')).toBe('lives');
    expect(code('data.variable(VARIABLE: var("my score"))')).toBe('vars["my score"]');
    expect(code('data.variable(VARIABLE: var("null"))')).toBe('vars["null"]');
    expect(code('data.listcontents(LIST: list("bag"))')).toBe('lists["bag"]');
});

test('shapeOf reads the connections of a block', () => {
    expect(shapeOf({outputConnection: {}, previousConnection: null})).toBe('reporter');
    expect(shapeOf({outputConnection: null, previousConnection: {}})).toBe('statement');
    expect(shapeOf({outputConnection: null, previousConnection: null})).toBe('hat');
});

describe('drop marker', () => {
    const show = (doc: string, at: number, shape: BlockShape) => {
        const extensions = [dropMarkerExtension({above: 'above', below: 'below', caret: 'caret', value: 'value'})];
        const view = new EditorView({state: EditorState.create({doc, extensions})});
        setDropMarker(view, insertionFor({text: doc, at, code: 'x', shape}));
        return view;
    };
    const marked = (view: EditorView) => ['above', 'below', 'caret', 'value'].flatMap(name =>
        Array.from(view.dom.querySelectorAll(`.${name}`)).map(node => `${name}:${node.textContent}`));

    test('it shows the line or the value a block would land on', () => {
        const doc = 'when flag {\n  move 10;\n}';
        expect(marked(show(doc, 15, 'statement'))).toEqual(['below:  move 10;']);
        expect(marked(show(doc, doc.length, 'statement'))).toEqual(['above:}']);
        expect(marked(show(doc, 15, 'reporter'))).toEqual(['value:10']);
        expect(marked(show('say ;', 4, 'reporter'))).toEqual(['caret:']);
    });

    test('it goes away when cleared or when the text changes', () => {
        const cleared = show('show;', 0, 'reporter');
        setDropMarker(cleared, null);
        expect(marked(cleared)).toEqual([]);
        const typed = show('show;', 0, 'reporter');
        typed.dispatch({changes: {from: 0, insert: 'x'}});
        expect(marked(typed)).toEqual([]);
    });
});

type Listener = (...args: never[]) => void;

describe('watchBlockDrag', () => {
    const listeners = new Map<string, Listener>();
    const vm = {
        on: (name: string, listener: Listener) => listeners.set(name, listener),
        off: (name: string) => listeners.delete(name)
    };
    const emit = (name: string, ...args: unknown[]) => {
        const listener = listeners.get(name);
        if (listener) Reflect.apply(listener, null, args);
    };
    const point = (x: number, y: number) => {
        document.dispatchEvent(new MouseEvent('pointermove', {clientX: x, clientY: y}));
    };

    afterEach(() => {
        listeners.clear();
    });

    test('it reports moves only while the block is outside the blocks area, then the drop', () => {
        const handlers = {onDrop: jest.fn(), onLeave: jest.fn(), onMove: jest.fn()};
        const stop = watchBlockDrag(vm, handlers);
        point(1, 2);
        expect(handlers.onMove).not.toHaveBeenCalled();
        emit('BLOCK_DRAG_UPDATE', true);
        point(3, 4);
        expect(handlers.onMove.mock.calls).toEqual([[{x: 1, y: 2}], [{x: 3, y: 4}]]);
        emit('BLOCK_DRAG_UPDATE', false);
        expect(handlers.onLeave).toHaveBeenCalledTimes(1);
        emit('BLOCK_DRAG_END', [], 'top');
        expect(handlers.onDrop).toHaveBeenCalledWith({x: 3, y: 4}, 'top');
        stop();
        expect(listeners.size).toBe(0);
    });
});
