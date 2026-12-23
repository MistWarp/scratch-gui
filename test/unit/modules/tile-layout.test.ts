import {describe, expect, test} from '@jest/globals';

import {
    arrangeTiles,
    insertTile,
    keepTiles,
    measureTiles,
    moveDivider,
    tileIds
} from '../../../src/modules/tile-layout';

const row = (...ids: string[]) => arrangeTiles(ids, 'columns');

describe('tile layout', () => {
    test('splitting along the same direction shares the space of the split tile', () => {
        const three = insertTile(row('a', 'b'), 'b', 'c', 'end');
        expect(three).toEqual({children: ['a', 'b', 'c'], direction: 'row', sizes: [0.5, 0.25, 0.25]});
        expect(tileIds(insertTile(three, 'a', 'd', 'start'))).toEqual(['d', 'a', 'b', 'c']);
    });

    test('splitting across nests a branch', () => {
        const nested = insertTile(row('a', 'b'), 'b', 'c', 'top');
        expect(tileIds(nested)).toEqual(['a', 'c', 'b']);
        expect(measureTiles(nested).tiles.get('b')).toEqual({height: 0.5, start: 0.5, top: 0.5, width: 0.5});
    });

    test('closing a tile gives its space to the others and flattens the tree', () => {
        const nested = insertTile(row('a', 'b'), 'b', 'c', 'bottom');
        expect(keepTiles(nested, ['a', 'c'])).toEqual({children: ['a', 'c'], direction: 'row', sizes: [0.5, 0.5]});
        expect(keepTiles(nested, ['c'])).toBe('c');
        expect(keepTiles(nested, [])).toBeNull();
        expect(keepTiles(nested, ['a', 'b', 'c'])).toBe(nested);
        const wide = insertTile(insertTile('a', 'a', 'b', 'bottom'), 'b', 'c', 'end');
        const deep = insertTile(wide, 'c', 'd', 'bottom');
        expect(keepTiles(deep, ['a', 'c', 'd'])).toEqual({
            children: ['a', 'c', 'd'], direction: 'column', sizes: [0.5, 0.25, 0.25]
        });
    });

    test('a grid puts the tiles in even rows', () => {
        const {dividers, tiles} = measureTiles(arrangeTiles(['a', 'b', 'c'], 'grid'));
        expect(tiles.get('a')).toEqual({height: 0.5, start: 0, top: 0, width: 0.5});
        expect(tiles.get('c')).toEqual({height: 0.5, start: 0, top: 0.5, width: 1});
        expect(dividers.map(({direction, key}) => `${direction} ${key}`).sort()).toEqual(['column 0', 'row 0.0']);
        expect(arrangeTiles(['a'], 'grid')).toBe('a');
    });

    test('a nested divider only resizes its neighbours and leaves both some room', () => {
        const tree = insertTile(row('a', 'b'), 'b', 'c', 'bottom');
        const divider = measureTiles(tree).dividers.find(({direction}) => direction === 'column');
        expect(divider?.path).toEqual([1]);
        const moved = moveDivider(tree, [1], 0, 0.8);
        expect(measureTiles(moved).tiles.get('b')?.height).toBeCloseTo(0.8);
        expect(measureTiles(moved).tiles.get('a')).toEqual(measureTiles(tree).tiles.get('a'));
        expect(measureTiles(moveDivider(tree, [1], 0, 5)).tiles.get('c')?.height).toBeCloseTo(0.1);
        expect(moveDivider(tree, [1], 0, NaN)).toBe(tree);
        expect(moveDivider(tree, [4], 0, 0.3)).toBe(tree);
    });
});
