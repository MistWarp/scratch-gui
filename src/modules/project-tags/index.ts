export const MAX_TAGS = 10;

export const SUGGESTED_TAGS = [
    'games', 'multiplayer', 'mobile', 'animation', 'art', 'music', 'tools', 'tutorial'
] as const;

export const parseTags = (text: string): string[] => {
    const tags = text.split(/[\s,]+/)
        .map(raw => raw.replace(/^#+/, '').trim()
            .toLowerCase())
        .filter(Boolean);
    return [...new Set(tags)].slice(0, MAX_TAGS);
};

export const toggleTag = (tags: readonly string[], tag: string): string[] => {
    if (tags.includes(tag)) return tags.filter(item => item !== tag);
    return tags.length < MAX_TAGS ? [...tags, tag] : [...tags];
};
