import {foldSameLines, lineDiff} from '../../../src/lib/line-diff.js';

const shown = rows => rows.map(({type, text}) => `${{added: '+', removed: '-', same: ' '}[type]}${text}`);

describe('line diff', () => {
    test('keeps the lines around a change', () => {
        expect(shown(lineDiff('a\nb\nc', 'a\nx\nc'))).toEqual([' a', '+x', '-b', ' c']);
        expect(shown(lineDiff('a\nb', 'a\nb\nc'))).toEqual([' a', ' b', '+c']);
        expect(shown(lineDiff('a\na', 'a'))).toEqual([' a', '-a']);
        expect(shown(lineDiff('same', 'same'))).toEqual([' same']);
    });

    test('still finds a small change in a very long file', () => {
        const long = Array.from({length: 9000}, (_, index) => `line ${index}`);
        const changed = [...long];
        changed[4500] = 'new';
        const rows = lineDiff(long.join('\n'), changed.join('\n'));
        expect(rows.filter(({type}) => type !== 'same')).toHaveLength(2);
    });

    test('folds unchanged lines away from a change', () => {
        const before = Array.from({length: 20}, (_, index) => String(index));
        const after = [...before];
        after[10] = 'x';
        const rows = foldSameLines(lineDiff(before.join('\n'), after.join('\n')), 2);
        expect(rows[0]).toMatchObject({type: 'fold', count: 8});
        expect(rows[rows.length - 1]).toMatchObject({type: 'fold', count: 7});
        expect(rows).toHaveLength(8);
    });
});
