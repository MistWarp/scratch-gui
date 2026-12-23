import {beforeEach, describe, expect, test} from '@jest/globals';
import {buildKindOf, passesBuildFilter, readBuildFilter, writeBuildFilter} from '../../../src/modules/build-kind';

describe('build kinds', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('ignores kinds this version does not know', () => {
        expect(buildKindOf({builtWith: 'code'})).toBe('code');
        expect(buildKindOf({builtWith: 'crystals'})).toBe('');
        expect(buildKindOf({})).toBe('');
    });

    test('filters by kind and treats everything undetected as blocks', () => {
        const kinds = [{builtWith: 'code'}, {builtWith: 'javascript'}, {builtWith: ''}, {}];
        const kept = (filter: '' | 'blocks' | 'code' | 'javascript') =>
            kinds.map(project => passesBuildFilter(project, filter));
        expect(kept('')).toEqual([true, true, true, true]);
        expect(kept('blocks')).toEqual([false, false, true, true]);
        expect(kept('code')).toEqual([true, false, false, false]);
        expect(kept('javascript')).toEqual([false, true, false, false]);
    });

    test('remembers only the choice to stick to blocks', () => {
        writeBuildFilter('blocks');
        expect(readBuildFilter()).toBe('blocks');
        writeBuildFilter('code');
        expect(readBuildFilter()).toBe('');
        writeBuildFilter('blocks');
        writeBuildFilter('');
        expect(readBuildFilter()).toBe('');
    });
});
