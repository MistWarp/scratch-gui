import {setDiagnosticsEffect, type Diagnostic} from '@codemirror/lint';
import {StateField, type ChangeDesc, type Extension, type Range, type Text} from '@codemirror/state';
import {Decoration, EditorView, WidgetType, type DecorationSet} from '@codemirror/view';

interface LineProblemClasses {
    error: string;
    fix: string;
    message: string;
    warning: string;
}

const SHOWN = ['error', 'warning'];

class ProblemWidget extends WidgetType {
    readonly diagnostic: Diagnostic;
    readonly classes: LineProblemClasses;

    constructor (diagnostic: Diagnostic, classes: LineProblemClasses) {
        super();
        this.diagnostic = diagnostic;
        this.classes = classes;
    }

    override eq (other: ProblemWidget): boolean {
        return other.diagnostic === this.diagnostic;
    }

    toDOM (view: EditorView): HTMLElement {
        const document = view.dom.ownerDocument;
        const root = document.createElement('span');
        root.className = this.diagnostic.severity === 'error' ? this.classes.error : this.classes.warning;
        const message = document.createElement('span');
        message.className = this.classes.message;
        message.textContent = this.diagnostic.message;
        message.title = this.diagnostic.message;
        root.append(message);
        for (const action of this.diagnostic.actions ?? []) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = this.classes.fix;
            button.textContent = action.name;
            button.addEventListener('mousedown', event => {
                event.preventDefault();
            });
            button.addEventListener('click', () => {
                action.apply(view, this.diagnostic.from, this.diagnostic.to);
                view.focus();
            });
            root.append(button);
        }
        return root;
    }

    override ignoreEvent (event: Event): boolean {
        return event.target instanceof Element && event.target.closest('button') !== null;
    }
}

const worstPerLine = (doc: Text, diagnostics: readonly Diagnostic[]): Map<number, Diagnostic> => {
    const lines = new Map<number, Diagnostic>();
    for (const diagnostic of diagnostics) {
        const rank = SHOWN.indexOf(diagnostic.severity);
        if (rank === -1) continue;
        const {to} = doc.lineAt(Math.min(diagnostic.from, doc.length));
        const known = lines.get(to);
        if (!known || rank < SHOWN.indexOf(known.severity)) lines.set(to, diagnostic);
    }
    return lines;
};

const decorate = (doc: Text, diagnostics: readonly Diagnostic[], classes: LineProblemClasses): DecorationSet => {
    const ranges: Range<Decoration>[] = [];
    for (const [at, diagnostic] of worstPerLine(doc, diagnostics)) {
        ranges.push(Decoration.widget({widget: new ProblemWidget(diagnostic, classes), side: 1}).range(at));
    }
    return Decoration.set(ranges, true);
};

const withoutEditedLines = (value: DecorationSet, doc: Text, changes: ChangeDesc): DecorationSet => {
    const mapped = value.map(changes);
    if (changes.empty || !mapped.size) return mapped;
    const edited: [number, number][] = [];
    changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
        edited.push([doc.lineAt(fromB).from, doc.lineAt(toB).to]);
    });
    return mapped.update({filter: from => !edited.some(([start, end]) => from >= start && from <= end)});
};

const lineProblemsExtension = (classes: LineProblemClasses): Extension => StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update: (value, transaction) => {
        let next = transaction.docChanged ?
            withoutEditedLines(value, transaction.state.doc, transaction.changes) : value;
        for (const effect of transaction.effects) {
            if (effect.is(setDiagnosticsEffect)) next = decorate(transaction.state.doc, effect.value, classes);
        }
        return next;
    },
    provide: field => EditorView.decorations.from(field)
});

export {lineProblemsExtension, type LineProblemClasses};
