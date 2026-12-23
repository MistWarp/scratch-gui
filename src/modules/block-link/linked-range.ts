import {StateEffect, StateField, type Extension} from '@codemirror/state';
import {Decoration, EditorView, type DecorationSet} from '@codemirror/view';
import type {TextRange} from './block-at';

const setRange = StateEffect.define<TextRange | null>();

const linkedRangeExtension = (className: string): Extension => {
    const mark = Decoration.mark({class: className});
    return StateField.define<DecorationSet>({
        create: () => Decoration.none,
        update: (value, transaction) => {
            let next = value.map(transaction.changes);
            for (const effect of transaction.effects) {
                if (!effect.is(setRange)) continue;
                const range = effect.value;
                next = range && range.to > range.from ?
                    Decoration.set([mark.range(range.from, range.to)]) : Decoration.none;
            }
            return next;
        },
        provide: field => EditorView.decorations.from(field)
    });
};

const setLinkedRange = (view: EditorView, range: TextRange | null): void => {
    const effects: StateEffect<unknown>[] = [setRange.of(range)];
    if (range) effects.push(EditorView.scrollIntoView(range.from, {y: 'nearest', yMargin: 48}));
    view.dispatch({effects});
};

export {linkedRangeExtension, setLinkedRange};
