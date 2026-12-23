import {MAX_TAGS, parseTags, toggleTag} from '../../src/modules/project-tags';

test('tags are split, cleaned, unique and capped', () => {
    expect(parseTags('#Games, games  pixel-art')).toEqual(['games', 'pixel-art']);
    expect(parseTags(Array.from({length: 14}, (_, index) => `t${index}`).join(' '))).toHaveLength(MAX_TAGS);
});

test('a suggested tag switches on and off without passing the cap', () => {
    expect(toggleTag(['art'], 'games')).toEqual(['art', 'games']);
    expect(toggleTag(['art', 'games'], 'art')).toEqual(['games']);
    const full = Array.from({length: MAX_TAGS}, (_, index) => `t${index}`);
    expect(toggleTag(full, 'games')).toEqual(full);
});
