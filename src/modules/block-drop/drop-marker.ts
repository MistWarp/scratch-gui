import {StateEffect, StateField, type EditorState, type Extension} from '@codemirror/state';
import {Decoration, EditorView, WidgetType, type DecorationSet} from '@codemirror/view';
import type {Insertion} from './insertion';

interface DropMarkerClasses {
    above: string;
    below: string;
    caret: string;
    value: string;
}

class CaretWidget extends WidgetType {
    readonly className: string;

    constructor (className: string) {
        super();
        this.className = className;
    }
    override eq (other: CaretWidget) {
        return other.className === this.className;
    }
    override toDOM () {
        const caret = document.createElement('span');
        caret.className = this.className;
        return caret;
    }
}

const setMarker = StateEffect.define<Insertion | null>();

const decorationsFor = (state: EditorState, place: Insertion, classes: DropMarkerClasses): DecorationSet => {
    const {from, insert, to} = place;
    if (from > state.doc.length || to > state.doc.length) return Decoration.none;
    if (place.inline) {
        const value = to > from ? Decoration.mark({class: classes.value}).range(from, to) :
            Decoration.widget({widget: new CaretWidget(classes.caret)}).range(from);
        return Decoration.set([value]);
    }
    const line = state.doc.lineAt(from);
    const below = insert.startsWith('\n') || !line.text.trim();
    return Decoration.set([Decoration.line({class: below ? classes.below : classes.above}).range(line.from)]);
};

const dropMarkerExtension = (classes: DropMarkerClasses): Extension => StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update: (value, transaction) => {
        let next = transaction.docChanged ? Decoration.none : value;
        for (const effect of transaction.effects) {
            if (!effect.is(setMarker)) continue;
            next = effect.value ? decorationsFor(transaction.state, effect.value, classes) : Decoration.none;
        }
        return next;
    },
    provide: field => EditorView.decorations.from(field)
});

const setDropMarker = (view: EditorView, place: Insertion | null): void => {
    view.dispatch({effects: setMarker.of(place)});
};

export {dropMarkerExtension, setDropMarker, type DropMarkerClasses};
