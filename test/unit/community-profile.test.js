import {
    mergeProjects,
    profileThemeStyle,
    profileLoadMessage,
    scrollToCommentAnchor,
    profileTabFromHash
} from '../../src/community/pages/Profile.jsx';
import {badgePercent, badgeTooltipPosition} from '../../src/community/components/ProfileBadges.jsx';
import {
    postMetricCount,
    postTimestamp,
    pouncePostUrl,
    sortProfilePosts
} from '../../src/community/components/ProfilePosts.jsx';

jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));

describe('Profile loading', () => {
    test('uses URL hashes for profile tabs', () => {
        expect(profileTabFromHash('#posts')).toBe('posts');
        expect(profileTabFromHash('#themes')).toBe('themes');
        expect(profileTabFromHash('#comments')).toBe('comments');
        expect(profileTabFromHash('#comment-id-52')).toBe('comments');
        expect(profileTabFromHash('#activity')).toBe('activity');
        expect(profileTabFromHash('#invalid')).toBe('projects');
    });
    test('merges later project pages without duplicating a featured project', () => {
        expect(mergeProjects(
            [{id: 'featured', title: 'Old'}, {id: 'one'}],
            [{id: 'featured', title: 'Updated'}, {id: 'two'}]
        )).toEqual([
            {id: 'featured', title: 'Updated'},
            {id: 'one'},
            {id: 'two'}
        ]);
    });

    test('distinguishes a missing account from an outage', () => {
        expect(profileLoadMessage({status: 404})).toBe('This user does not exist on Rotur.');
        expect(profileLoadMessage({status: 503})).toBe('Could not load this profile.');
    });

    test('maps valid Rotur profile theme colors into scoped page variables', () => {
        expect(profileThemeStyle({
            accent: '#7cc2f8',
            background: '#090a0b',
            primary: '#1a1d28',
            secondary: '#313f4e',
            tertiary: '#4f617d',
            text: '#bae3ee'
        })).toMatchObject({
            '--accent': '#7cc2f8',
            '--profile-card-background': '#090a0b',
            '--bg-card': '#1a1d28',
            '--bg-raised': '#313f4e',
            '--border': '#4f617d',
            '--mw-text': '#bae3ee'
        });
        expect(profileThemeStyle({accent: 'red', background: 'url(javascript:bad)'})).toEqual({});
    });

    test('cancels pending comment-anchor retries when leaving the profile', () => {
        jest.useFakeTimers();
        const originalGetElementById = document.getElementById;
        document.getElementById = jest.fn(() => null);

        const cancel = scrollToCommentAnchor('comment-1');
        expect(document.getElementById).toHaveBeenCalledTimes(1);
        cancel();
        jest.advanceTimersByTime(6000);
        expect(document.getElementById).toHaveBeenCalledTimes(1);

        document.getElementById = originalGetElementById;
        jest.useRealTimers();
    });
});

describe('Profile badges and posts', () => {
    test('clamps evolving badge progress', () => {
        expect(badgePercent({evolving: true, progress: 25, next_threshold: 100})).toBe(25);
        expect(badgePercent({evolving: true, progress: 120, next_threshold: 100})).toBe(100);
        expect(badgePercent({evolving: false, progress: 25, next_threshold: 100})).toBe(0);
    });

    test('centers badge tooltips and keeps them inside the viewport', () => {
        expect(badgeTooltipPosition({left: 146, top: 200, width: 28}, 320)).toMatchObject({
            left: 160,
            arrowOffset: 0
        });
        expect(badgeTooltipPosition({left: 10, top: 200, width: 28}, 320)).toMatchObject({
            left: 137,
            arrowOffset: -113
        });
        expect(badgeTooltipPosition({left: 286, top: 200, width: 28}, 320)).toMatchObject({
            left: 183,
            arrowOffset: 117
        });
    });

    test('sorts pinned posts first and each group newest first', () => {
        const posts = [
            {id: 'old', timestamp: 100},
            {id: 'pin', timestamp: 200, pinned: true},
            {id: 'new', timestamp: 300}
        ];
        expect(sortProfilePosts(posts).map(post => post.id)).toEqual(['pin', 'new', 'old']);
    });

    test('normalizes post metadata and links', () => {
        expect(postMetricCount(['a', 'b'])).toBe(2);
        expect(postMetricCount(4)).toBe(4);
        expect(postTimestamp(1724000000)).toBe(1724000000000);
        expect(postTimestamp(1724000000000)).toBe(1724000000000);
        expect(postTimestamp('not-a-date')).toBeNull();
        expect(postTimestamp()).toBeNull();
        expect(pouncePostUrl('post/id with spaces')).toBe('/posts/post%2Fid%20with%20spaces');
    });
});
