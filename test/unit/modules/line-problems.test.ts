import {describe, expect, jest, test} from '@jest/globals';
import {setDiagnostics, type Diagnostic} from '@codemirror/lint';
import {ChangeSet, EditorState} from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import {lineProblemsExtension, shiftEdits} from '../../../src/modules/line-problems';

const CLASSES = {error: 'error', fix: 'fix', message: 'message', warning: 'warning'};
const DOC = 'say score;\nmoove 5;\nshow;';

const open = (diagnostics: Diagnostic[]) => {
    const view = new EditorView({
        state: EditorState.create({doc: DOC, extensions: [lineProblemsExtension(CLASSES)]})
    });
    view.dispatch(setDiagnostics(view.state, diagnostics));
    return view;
};

const shown = (view: EditorView) => [...view.contentDOM.querySelectorAll('.message')].map(node => node.textContent);

describe('line problems', () => {
    test('each line shows its worst problem and leaves hints out', () => {
        const view = open([
            {from: 0, to: 3, severity: 'warning', message: 'slow'},
            {from: 4, to: 9, severity: 'error', message: 'not declared'},
            {from: 11, to: 16, severity: 'warning', message: 'unknown'},
            {from: 20, to: 24, severity: 'info', message: 'note'}
        ]);
        expect(shown(view)).toEqual(['not declared', 'unknown']);
        expect(view.contentDOM.querySelectorAll('.error')).toHaveLength(1);
        view.destroy();
    });

    test('a problem leaves the line that is being edited and stays on the others', () => {
        const view = open([
            {from: 4, to: 9, severity: 'error', message: 'first'},
            {from: 11, to: 16, severity: 'error', message: 'second'}
        ]);
        view.dispatch({changes: {from: 9, insert: 's'}});
        expect(shown(view)).toEqual(['second']);
        view.dispatch(setDiagnostics(view.state, []));
        expect(shown(view)).toEqual([]);
        view.destroy();
    });

    test('the fix button runs the action', () => {
        const apply = jest.fn();
        const view = open([
            {from: 4, to: 9, severity: 'error', message: 'first', actions: [{name: 'Declare score', apply}]}
        ]);
        const button = view.contentDOM.querySelector<HTMLButtonElement>('.fix');
        expect(button?.textContent).toBe('Declare score');
        button?.click();
        expect(apply).toHaveBeenCalledWith(view, 4, 9);
        view.destroy();
    });
});

test('shiftEdits follows typing before and inside an edit', () => {
    const edits = [{from: 4, text: 'a', to: 9}, {from: 11, text: 'b', to: 11}];
    const changes = ChangeSet.of([{from: 0, insert: '// '}, {from: 5, to: 7}], DOC.length);
    expect(shiftEdits(edits, changes)).toEqual([{from: 7, text: 'a', to: 10}, {from: 12, text: 'b', to: 12}]);
});
