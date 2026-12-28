import {expect, test} from '@jest/globals';
import {recentReleases} from '../../../src/modules/updates';

test('a newer build supplies readable notes before reload', () => {
    const releases = [{version: '4.0.0', changes: ['A new editor.']}];
    expect(recentReleases(releases)).toEqual(releases);
});

test('missing and malformed release notes fall back to built-in notes', () => {
    const local = recentReleases(undefined);
    expect(local.length).toBeGreaterThan(0);
    expect(recentReleases([null, {version: '4.0.0', changes: [{}]}])).toEqual(local);
    expect(recentReleases([])).toEqual(local);
});
