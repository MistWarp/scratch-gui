import {expect, test} from '@jest/globals';

import {placeScripts, type PlaceableBlock} from '../../../src/modules/script-placement';

const top = (y: number, extra: Partial<PlaceableBlock> = {}): PlaceableBlock => ({topLevel: true, x: 10, y, ...extra});

test('the first scripts start away from the corner and do not overlap', () => {
    const added = {
        a: top(0, {next: 'loop'}),
        loop: {inputs: {SUBSTACK: {block: 'inner'}}},
        inner: {},
        b: top(0)
    };
    const places = placeScripts({}, added, ['a', 'b']);
    expect(places.get('a')).toEqual({x: 40, y: 40});
    expect(places.get('b')?.x).toBe(40);
    expect(places.get('b')?.y).toBeGreaterThan(40 + (3 * 48));
});

test('a new script goes below the lowest end of the scripts already there, in line with them', () => {
    const existing = {
        tall: top(100, {next: 'second'}),
        second: {next: 'third'},
        third: {},
        low: top(150)
    };
    const place = placeScripts(existing, {fresh: top(0)}, ['fresh']).get('fresh');
    expect(place?.x).toBe(10);
    expect(place?.y).toBeGreaterThan(100 + (3 * 48));
});

test('blocks that point at each other do not hang it', () => {
    const existing = {a: top(0, {next: 'b'}), b: {next: 'a'}};
    expect(placeScripts(existing, {c: top(0)}, ['c']).get('c')?.y).toBeGreaterThan(0);
});
