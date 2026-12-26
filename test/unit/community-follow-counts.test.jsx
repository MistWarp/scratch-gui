import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter, Route, Routes} from 'react-router-dom';
import Profile from '../../src/community/pages/Profile.jsx';
import {bioPreview} from '../../src/community/components/ProfileCard.jsx';
import Following from '../../src/community/pages/Following.jsx';
import api from '../../src/community/api';
import rotur from '../../src/community/rotur';
import {fetchWorn, normalizeWorn} from '../../src/modules/rotur-shop';
import {setMockUser} from '../../src/community/UserContext.jsx';

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {getUser: jest.fn(), userReviews: jest.fn(), themes: jest.fn()}
}));
jest.mock('../../src/community/rotur', () => ({
    follow: jest.fn(),
    profile: jest.fn(),
    profileComments: jest.fn(async () => ({comments: [], enabled: true, can_comment: true})),
    postProfileComment: jest.fn(async () => null),
    commentPermission: jest.fn(async () => true),
    myFollowing: jest.fn(),
    friendState: jest.fn(() => Promise.resolve(null)),
    avatar: () => '',
    banner: () => ''
}));
jest.mock('../../src/community/UserContext.jsx', () => {
    let user = null;
    return {
        useUser: () => ({user, loading: false}),
        setMockUser: next => {
            user = next;
        }
    };
});
jest.mock('../../src/lib/rotur/client.js', () => ({}));
jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));

const render = path => mount(
    <MemoryRouter
        initialEntries={[path]}
        future={{v7_startTransition: true, v7_relativeSplatPath: true}}
    >
        <Routes>
            <Route
                path="/users/:name"
                element={<Profile />}
            />
            <Route
                path="/users/:name/following"
                element={<Following />}
            />
        </Routes>
    </MemoryRouter>
);

const settle = async wrapper => {
    for (let i = 0; i < 4; i++) {
        await act(async () => {
            await Promise.resolve();
        });
    }
    wrapper.update();
};

const links = wrapper => wrapper.find('a').map(link => link.prop('href'));

jest.mock('../../src/modules/rotur-shop', () => ({
    ...jest.requireActual('../../src/modules/rotur-shop'),
    fetchWorn: jest.fn()
}));

describe('follower and following counts', () => {
    beforeAll(() => {
        Object.defineProperty(HTMLMediaElement.prototype, 'muted', {configurable: true, value: true, writable: true});
    });

    beforeEach(() => {
        jest.clearAllMocks();
        setMockUser(null);
        api.getUser.mockResolvedValue({banned: false, projects: []});
        fetchWorn.mockResolvedValue([]);
        api.userReviews.mockResolvedValue({reviews: []});
        api.themes.mockResolvedValue({themes: []});
        rotur.profile.mockResolvedValue({username: 'alice', followers: 97, following: 31});
        rotur.myFollowing.mockResolvedValue({following: ['bob', 'cat']});
    });

    test('a hidden profile never requests a banner', async () => {
        rotur.profile.mockResolvedValue({username: 'alice', restricted: true});
        const banner = jest.spyOn(rotur, 'banner');
        const wrapper = render('/users/alice');
        await settle(wrapper);
        expect(banner).not.toHaveBeenCalled();
        expect(fetchWorn).not.toHaveBeenCalled();
        expect(wrapper.text()).toContain('This profile is private.');
        expect(wrapper.text()).not.toMatch(/\d+(followers|following)/);
        wrapper.unmount();
        banner.mockRestore();
    });

    test('following a restricted profile and rolling back preserves hidden counts', async () => {
        setMockUser({username: 'viewer'});
        rotur.profile.mockResolvedValue({username: 'alice', restricted: true});
        let reject;
        rotur.follow.mockReturnValueOnce(new Promise((resolve, fail) => {
            reject = fail;
        }));
        const wrapper = render('/users/alice');
        await settle(wrapper);
        wrapper.find('button').filterWhere(button => button.text() === 'Follow')
            .simulate('click');
        await settle(wrapper);
        expect(rotur.follow).toHaveBeenCalledWith('alice');
        expect(wrapper.text()).not.toMatch(/\d+followers/);
        reject(new Error('Not allowed'));
        await settle(wrapper);
        expect(wrapper.text()).toContain('Not allowed');
        expect(wrapper.text()).not.toMatch(/\d+followers/);
        wrapper.unmount();
    });

    test('every cosmetic someone wears shows on their profile', async () => {
        rotur.profile.mockResolvedValue({
            username: 'alice',
            status: {presence: 'dnd', status: 'making a game'},
            background: 'https://cdn.test/card.mp4',
            profile_overlay: 'https://cdn.test/snow.webp',
            profile_wallpaper: 'https://cdn.test/stars.mp4',
            profile_wallpaper_poster: 'https://cdn.test/stars.jpg'
        });
        fetchWorn.mockResolvedValue(normalizeWorn({active_cosmetics: {
            background: {
                id: 'moon', cosmetic_type: 'background', name: 'Moon', tier: 'epic', poster_url: 'https://cdn.test/moon.jpg'
            },
            typing_indicator: {id: 'old', cosmetic_type: 'typing_indicator', typing_text: 'is hacking'}
        }}));
        const wrapper = render('/users/alice');
        await settle(wrapper);
        const card = wrapper.getDOMNode().querySelector('.rotur-ui');
        expect(card.querySelector('h1').textContent).toBe('alice');
        expect(card.querySelector('[data-profile-cover] img').getAttribute('src')).toBe('https://cdn.test/moon.jpg');
        expect(card.querySelector('[data-profile-overlay] img').getAttribute('src')).toBe('https://cdn.test/snow.webp');
        expect(wrapper.find('ProfileWallpaper').find('video')
            .prop('src')).toBe('https://cdn.test/stars.mp4');
        expect(card.textContent).toContain('making a game');
        expect(card.textContent).toContain('Do not disturb');
        expect(wrapper.find('ProfileWearing').find('span[role="img"]')
            .prop('aria-label')).toContain('alice is hacking');
        expect(links(wrapper)).toContain('/shop?item=moon');
        expect(links(wrapper)).not.toContain('/shop?item=old');
        wrapper.unmount();
    });

    test('public accounts can still have zero followers and following', async () => {
        rotur.profile.mockResolvedValue({username: 'alice', followers: 0, following: 0});
        const wrapper = render('/users/alice');
        await settle(wrapper);
        expect(wrapper.text()).toContain('0followers');
        expect(wrapper.text()).toContain('0following');
        wrapper.unmount();
    });

    test('the last link in a collapsed bio has its original target', async () => {
        rotur.profile.mockResolvedValue({username: 'alice', bio: 'One\nTwo\nhttps://example.test/doc\nFour'});
        const wrapper = render('/users/alice');
        await settle(wrapper);
        expect(links(wrapper)).toContain('https://example.test/doc');
        wrapper.unmount();
    });

    test("someone else's profile shows both counts and no lists", async () => {
        setMockUser({username: 'viewer'});
        const wrapper = render('/users/alice');
        await settle(wrapper);
        expect(wrapper.text()).toContain('97followers');
        expect(wrapper.text()).toContain('31following');
        expect(links(wrapper).filter(href => /\/(followers|following)$/.test(href))).toEqual([]);
        expect(rotur.myFollowing).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    test('your own following count opens your own list', async () => {
        setMockUser({username: 'alice'});
        const wrapper = render('/users/alice');
        await settle(wrapper);
        expect(links(wrapper)).toContain('/users/alice/following');
        expect(links(wrapper)).not.toContain('/users/alice/followers');
        wrapper.unmount();
    });

    test('the owner sees projects and can open comments on Rotur', async () => {
        setMockUser({username: 'alice'});
        const wrapper = render('/users/alice#comment-id-14');
        await settle(wrapper);
        expect(wrapper.text()).toContain('Open on Rotur');
        expect(wrapper.text()).not.toContain('Sign in to comment');
        const composer = wrapper.find('section#comments textarea');
        composer.simulate('change', {target: {value: 'Hi Rotur'}});
        wrapper.find('section#comments button').filterWhere(b => b.text() === 'Post')
            .simulate('click');
        await settle(wrapper);
        expect(rotur.postProfileComment).toHaveBeenCalledWith('alice', 'alice', 'Hi Rotur');
        expect(rotur.commentPermission).not.toHaveBeenCalledWith(true);
        expect(links(wrapper)).toEqual(expect.arrayContaining([
            'https://rotur.dev/account/profile?app=mistwarp#apps', 'https://rotur.dev/account/profile'
        ]));
        expect(wrapper.text()).toContain('No shared projects yet');
        wrapper.unmount();
    });

    test('profile threads reuse project rows, rich text and nested reply controls', async () => {
        setMockUser({username: 'alice'});
        const root = {id: 'x:1', username: 'kit', text: '@alice hello', pinned: true};
        const reply = {id: 'x:2', username: 'sam', parent: 'x:1', text: '<img src="https://outside.test/a">'};
        const page = {enabled: true, can_comment: true, comments: [root, reply], next_cursor: 'after'};
        rotur.profileComments.mockResolvedValueOnce(page).mockResolvedValueOnce({
            ...page, comments: [root, {id: 'x:3', username: 'alex', text: 'Another root'}], next_cursor: ''
        });
        const wrapper = render('/users/alice');
        await settle(wrapper);
        const section = () => wrapper.find('section#comments');
        expect(section().find('CommentRow')).toHaveLength(2);
        expect(section().find('ReactionButtons')).toHaveLength(0);
        expect(section().text()).toContain('Pinned');
        expect(section().text()).toContain('<img src=');
        expect(section().text()).toContain('outside.test/a');
        expect(section().find('img[src="https://outside.test/a"]')).toHaveLength(0);
        expect(section().find('a')
            .someWhere(a => a.text() === '@alice' && a.prop('href') === '/users/alice')).toBe(true);
        section().find('button')
            .filterWhere(b => b.text() === 'More comments')
            .simulate('click');
        await settle(wrapper);
        expect(rotur.profileComments).toHaveBeenCalledWith('alice', 'after');
        expect(section().find('CommentRow')).toHaveLength(3);
        section().find('button[aria-label="Reply"]')
            .at(1)
            .simulate('click');
        const composer = section().find('textarea[aria-label="Write a reply"]');
        expect(composer.prop('value')).toBe('@sam ');
        expect(composer.prop('maxLength')).toBe(1000);
        composer.simulate('change', {target: {value: '@sam hi'}});
        section().find('button')
            .filterWhere(b => b.text() === 'Reply')
            .simulate('click');
        await settle(wrapper);
        expect(rotur.postProfileComment).toHaveBeenCalledWith('alice', 'alice', '@sam hi', 'x:1');
        wrapper.unmount();
    });

    test('an older grant can enable private profile comments without a page reload', async () => {
        setMockUser({username: 'alice'});
        rotur.profileComments.mockRejectedValueOnce({status: 404});
        rotur.commentPermission.mockResolvedValueOnce(false);
        const wrapper = render('/users/alice');
        await settle(wrapper);
        const allow = wrapper.find('section#comments button').filterWhere(b =>
            b.text() === 'Allow profile comments on Rotur'
        );
        expect(allow).toHaveLength(1);
        allow.simulate('click');
        await settle(wrapper);
        expect(rotur.commentPermission).toHaveBeenCalledWith(true);
        expect(wrapper.find('section#comments textarea')).toHaveLength(1);
        wrapper.unmount();
    });

    test('a visitor can expand the bio and reach safety actions without owner controls', async () => {
        setMockUser({username: 'viewer'});
        rotur.profile.mockResolvedValue({username: 'alice', bio: 'One\nTwo\nThree\nFour'});
        const wrapper = render('/users/alice');
        await settle(wrapper);
        expect(wrapper.text()).not.toContain('Four');
        expect(wrapper.find('button[aria-label="More profile actions"]')).toHaveLength(1);
        expect(links(wrapper).some(href => href.includes('/account/profile'))).toBe(false);
        wrapper.find('button').filterWhere(b => b.text() === 'Show more')
            .simulate('click');
        expect(wrapper.text()).toContain('Four');
        wrapper.find('button').filterWhere(b => b.text() === 'Show less')
            .simulate('click');
        expect(wrapper.text()).not.toContain('Four');
        wrapper.unmount();
    });

    test('bio previews preserve short paragraphs and whole Unicode characters', () => {
        expect(bioPreview('Short\nbio')).toBe('Short\nbio');
        const long = '𝄞'.repeat(220);
        expect(bioPreview(`${long}last`)).toBe(long);
        const prefix = 'x'.repeat(214);
        for (const token of ['@another-user', 'https://example.test/a', '[my site](https://example.test)']) {
            expect(bioPreview(`${prefix} ${token}`)).toBe(prefix);
        }
    });

    test('the following page lists only your own following', async () => {
        setMockUser({username: 'alice'});
        const own = render('/users/alice/following');
        await settle(own);
        expect(links(own)).toEqual(expect.arrayContaining(['/users/bob', '/users/cat']));
        own.unmount();

        setMockUser({username: 'viewer'});
        const theirs = render('/users/alice/following');
        await settle(theirs);
        expect(rotur.myFollowing).toHaveBeenCalledTimes(1);
        expect(theirs.text()).toContain('31following');
        theirs.unmount();
    });
});
