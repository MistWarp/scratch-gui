import {afterEach, describe, expect, test} from '@jest/globals';
import {
    aiLevelOf, aiUsesOf, asksBeforeSharing, isAiLabelled, passesAiFilter, readAiFilter, toggleAiUse, writeAiFilter
} from '../../../src/modules/ai-disclosure';

afterEach(() => {
    localStorage.clear();
});

describe('AI disclosure', () => {
    test('reads the level from a project page or a card', () => {
        expect(aiLevelOf({aiDisclosure: {level: 'assisted'}})).toBe('assisted');
        expect(aiLevelOf({aiLevel: 'generated'})).toBe('generated');
        expect(aiLevelOf({aiLevel: 'something else'})).toBe('');
        expect(aiLevelOf({})).toBe('');
        expect(aiUsesOf({aiDisclosure: {level: 'assisted', uses: ['writing', 'code', 'vibes']}})).toEqual(['code', 'writing']);
    });

    test('only labels projects that use AI', () => {
        expect(isAiLabelled({aiLevel: 'assisted'})).toBe(true);
        expect(isAiLabelled({aiLevel: 'none'})).toBe(false);
        expect(isAiLabelled({})).toBe(false);
    });

    test('asks once, before the first share', () => {
        expect(asksBeforeSharing({sharedAt: 0})).toBe(true);
        expect(asksBeforeSharing({sharedAt: 5})).toBe(false);
        expect(asksBeforeSharing({sharedAt: 0, aiLevel: 'none'})).toBe(false);
        expect(asksBeforeSharing({sharedAt: 0, contributionOnly: true})).toBe(false);
    });

    test('toggles uses in a fixed order', () => {
        expect(toggleAiUse(['writing'], 'art')).toEqual(['art', 'writing']);
        expect(toggleAiUse(['art', 'writing'], 'art')).toEqual(['writing']);
    });

    test('remembers the filter and ignores unknown ones', () => {
        expect(readAiFilter()).toBe('');
        writeAiFilter('hide-ai');
        expect(readAiFilter()).toBe('hide-ai');
        writeAiFilter('');
        expect(localStorage.length).toBe(0);
        localStorage.setItem('mw:ai-filter', 'nonsense');
        expect(readAiFilter()).toBe('');
    });

    test('filters like the server does', () => {
        const levels = ['generated', 'assisted', 'none', ''];
        const kept = (filter: Parameters<typeof passesAiFilter>[1]) =>
            levels.filter(aiLevel => passesAiFilter({aiLevel}, filter));
        expect(kept('')).toEqual(levels);
        expect(kept('hide-generated')).toEqual(['assisted', 'none', '']);
        expect(kept('hide-ai')).toEqual(['none', '']);
        expect(kept('declared-none')).toEqual(['none']);
    });
});
