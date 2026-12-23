import type {ChangeDesc} from '@codemirror/state';

interface FixEdit {
    from: number;
    text: string;
    to: number;
}

const shiftEdits = (edits: readonly FixEdit[], changes: ChangeDesc): FixEdit[] => edits.map(edit => {
    const from = changes.mapPos(edit.from, 1);
    return {...edit, from, to: Math.max(from, changes.mapPos(edit.to, -1))};
});

export {shiftEdits, type FixEdit};
