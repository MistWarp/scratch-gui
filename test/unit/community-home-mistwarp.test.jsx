import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter} from 'react-router-dom';

import api from '../../src/community/api';
import rotur from '../../src/community/rotur';
import {MistWarpSection} from '../../src/community/components/HomeSections.jsx';
import {useUser} from '../../src/community/UserContext.jsx';
import {postSummary, homePosts} from '../../src/community/mistwarp-posts.js';

jest.mock('../../src/community/rotur', () => ({__esModule: true, default: {userPosts: jest.fn(), likePost: jest.fn(), unlikePost: jest.fn()}}));
jest.mock('../../src/community/UserContext.jsx', () => ({useUser: jest.fn()}));
jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {mistwarpClawAccess: jest.fn(), postAsMistWarp: jest.fn(), checkPostMilestones: jest.fn()},
    editorUrl: () => '/editor',
    projectUrl: project => `/project/${project.id || project}`
}));
jest.mock('../../src/community/components/PostComposer.jsx', () => props => (
    <div
        data-composer={props.postAs}
        data-user={props.user.username}
        data-tier={props.postAsTier}
    />
));
jest.mock('../../src/community/components/HomeDiscovery.jsx', () => ({SuggestedCreators: () => null}));
jest.mock('../../src/community/components/HomeWorkspace.jsx', () => ({
    DeviceBackup: () => null,
    useRecentProjects: () => [{projects: []}, () => {}]
}));
jest.mock('../../src/community/components/ScratchImport.jsx', () => () => null);
jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));

const now = Date.now();

const flush = async wrapper => {
    for (let i = 0; i < 4; i++) {
        await act(async () => {
            await Promise.resolve();
        });
    }
    wrapper.update();
};

const render = viewer => mount(
    <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
        <MistWarpSection viewer={viewer} />
    </MemoryRouter>
);

describe('MistWarp posts on Home', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        api.mistwarpClawAccess.mockResolvedValue({ok: true, canPost: false});
        api.checkPostMilestones.mockResolvedValue({ok: true});
        useUser.mockReturnValue({user: null, login: jest.fn(), loading: false});
    });

    test('puts pinned posts first, then the newest, without replies, reposts or repeats', () => {
        const page = {
            pinned: [{id: 'pin', content: 'Pinned', timestamp: now - 100000}],
            items: [
                {id: 'old', content: 'Old', timestamp: now - 50000},
                {id: 'pin', content: 'Pinned', timestamp: now - 100000},
                {id: 'reply', content: 'A reply', reply_to: 'x', timestamp: now},
                {id: 'repost', is_repost: true, content: '', timestamp: now},
                {id: 'gone', deleted: true, timestamp: now},
                {id: 'new', content: 'New', timestamp: now - 1000}
            ]
        };
        expect(homePosts(page).map(post => post.id)).toEqual(['pin', 'new', 'old']);
        expect(homePosts(page)[0].pinned).toBe(true);
        expect(homePosts(null)).toEqual([]);
        expect(postSummary({content: 'Two\n\nlines ', poll: {options: []}})).toEqual({text: 'Two lines', poll: true, media: false});
    });

    test('links each post to its page on the main feed and marks polls', async () => {
        rotur.userPosts.mockResolvedValue({
            pinned: [],
            items: [
                {id: 'p1', content: 'Which feature next?', poll: {options: [{text: 'A'}, {text: 'B'}]}, reply_count: 3, timestamp: now - 60000},
                {id: 'p2', content: '', attachments: ['https://example.com/a.png'], timestamp: now - 120000}
            ]
        });
        const wrapper = render(null);
        await flush(wrapper);

        expect(rotur.userPosts).toHaveBeenCalledWith('MistWarp', {limit: 6});
        expect(wrapper.find('h2').text()).toBe('From MistWarp');
        const links = wrapper.find('a').map(link => link.prop('href'));
        expect(links).toEqual(['/posts/p1', '/posts/p1', '/posts/p1', '/posts/p2', '/posts/p2', '/posts/p2']);
        expect(wrapper.find('a').at(0)
            .text()).toContain('Which feature next?');
        const first = wrapper.find('a').at(0);
        expect(first.text()).toContain('MistWarp');
        expect(first.text()).toContain('@MistWarp');
        expect(first.find('[className*="postPollOption"]').map(option => option.text())).toEqual(['A', 'B']);
        const rows = wrapper.find('li');
        expect(rows.at(0).text()).toContain('Vote on Claw');
        expect(rows.at(0).text()).toContain('3');
        const second = rows.at(1);
        expect(second.find('img').filterWhere(img => img.prop('src') === 'https://example.com/a.png')).toHaveLength(1);
        expect(second.text()).toContain('Reply on Claw');
        expect(wrapper.find('a a')).toHaveLength(0);
        expect(api.mistwarpClawAccess).not.toHaveBeenCalled();
        expect(wrapper.find('a button')).toHaveLength(0);
        expect(wrapper.find('button').map(button => button.prop('aria-label'))).toEqual(['Like post', 'Like post']);
        wrapper.unmount();
    });

    test('lets members who can post as MistWarp open a composer for it', async () => {
        rotur.userPosts.mockResolvedValue({pinned: [], items: []});
        api.mistwarpClawAccess.mockResolvedValue({ok: true, canPost: true, tier: 'Plus'});
        const wrapper = render({username: 'pia'});
        await flush(wrapper);

        expect(wrapper.text()).toContain('Announcements from MistWarp will show up here.');
        const post = wrapper.find('button').filterWhere(button => button.text() === 'Post');
        expect(post).toHaveLength(1);
        post.simulate('click');
        wrapper.update();
        expect(wrapper.find('[data-composer="MistWarp"]').prop('data-user')).toBe('pia');
        expect(wrapper.find('[data-composer="MistWarp"]').prop('data-tier')).toBe('Plus');
        wrapper.unmount();
    });

    test('offers no composer to someone who cannot post, and a retry when posts fail', async () => {
        rotur.userPosts.mockRejectedValueOnce(new Error('down'));
        const wrapper = render({username: 'bea'});
        await flush(wrapper);

        expect(wrapper.text()).toContain("Couldn't load posts from MistWarp.");
        expect(wrapper.find('button').filterWhere(button => button.text() === 'Post')).toHaveLength(0);
        rotur.userPosts.mockResolvedValue({pinned: [], items: [{id: 'p3', content: 'Back', timestamp: now}]});
        wrapper.find('button').filterWhere(button => /try again|retry/i.test(button.text()))
            .simulate('click');
        await flush(wrapper);
        expect(wrapper.find('a').map(link => link.prop('href'))).toContain('/posts/p3');
        wrapper.unmount();
    });

    describe('liking', () => {
        const like = wrapper => wrapper.find('button[aria-pressed]');
        const load = post => rotur.userPosts.mockResolvedValue({
            pinned: [], items: [{id: 'p1', content: 'Hello', timestamp: now, dislike_count: 0, ...post}]
        });
        const signIn = () => useUser.mockReturnValue({user: {username: 'pia'}, login: jest.fn(), loading: false});

        test('likes and unlikes a post in place', async () => {
            signIn();
            load({like_count: 2, viewer: {liked: false}});
            rotur.likePost.mockResolvedValue({});
            rotur.unlikePost.mockResolvedValue({});
            const wrapper = render({username: 'pia'});
            await flush(wrapper);

            like(wrapper).simulate('click');
            like(wrapper).simulate('click');
            await flush(wrapper);
            expect(rotur.likePost).toHaveBeenCalledTimes(1);
            expect(rotur.likePost).toHaveBeenCalledWith('p1');
            expect(api.checkPostMilestones).toHaveBeenCalledWith('p1');
            expect(like(wrapper).prop('aria-pressed')).toBe(true);
            expect(like(wrapper).text()).toBe('3');

            like(wrapper).simulate('click');
            await flush(wrapper);
            expect(rotur.unlikePost).toHaveBeenCalledWith('p1');
            expect(like(wrapper).prop('aria-pressed')).toBe(false);
            expect(like(wrapper).text()).toBe('2');
            wrapper.unmount();
        });

        test('puts the like back and says why when it fails', async () => {
            signIn();
            load({like_count: 2, viewer: {liked: false, disliked: true}, dislike_count: 1});
            rotur.likePost.mockRejectedValue(new Error('Slow down'));
            const wrapper = render({username: 'pia'});
            await flush(wrapper);
            like(wrapper).simulate('click');
            await flush(wrapper);
            expect(like(wrapper).prop('aria-pressed')).toBe(false);
            expect(like(wrapper).text()).toBe('2');
            expect(wrapper.find('[role="alert"]').text()).toBe('Slow down');
            wrapper.unmount();
        });

        test('asks signed-out visitors to sign in, and waits while the session loads', async () => {
            const login = jest.fn();
            load({like_count: 0});
            useUser.mockReturnValue({user: null, login, loading: true});
            const wrapper = render(null);
            await flush(wrapper);
            like(wrapper).simulate('click');
            expect(login).not.toHaveBeenCalled();
            wrapper.unmount();
            useUser.mockReturnValue({user: null, login, loading: false});

            const ready = render(null);
            await flush(ready);
            like(ready).simulate('click');
            expect(login).toHaveBeenCalledTimes(1);
            expect(rotur.likePost).not.toHaveBeenCalled();
            ready.unmount();
        });

        test('reloads with your likes once you are signed in', async () => {
            load({like_count: 1});
            const Host = props => (
                <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
                    <MistWarpSection {...props} />
                </MemoryRouter>
            );
            const wrapper = mount(<Host viewer={null} />);
            await flush(wrapper);
            expect(like(wrapper).prop('aria-pressed')).toBe(false);
            signIn();
            load({like_count: 1, viewer: {liked: true}});
            wrapper.setProps({viewer: {username: 'pia'}});
            expect(like(wrapper)).toHaveLength(1);
            await flush(wrapper);
            expect(like(wrapper).prop('aria-pressed')).toBe(true);

            useUser.mockReturnValue({user: null, login: jest.fn(), loading: false});
            rotur.userPosts.mockRejectedValue(new Error('down'));
            wrapper.setProps({viewer: null});
            await flush(wrapper);
            expect(like(wrapper).prop('aria-pressed')).toBe(false);
            wrapper.unmount();
        });

        test('keeps a like made while your likes are still loading', async () => {
            signIn();
            load({like_count: 1});
            const Host = props => (
                <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
                    <MistWarpSection {...props} />
                </MemoryRouter>
            );
            const wrapper = mount(<Host viewer={null} />);
            await flush(wrapper);
            let finish;
            rotur.likePost.mockReturnValue(new Promise(resolve => {
                finish = resolve;
            }));
            like(wrapper).simulate('click');
            load({like_count: 1, viewer: {liked: false}});
            wrapper.setProps({viewer: {username: 'pia'}});
            await flush(wrapper);
            finish({});
            await flush(wrapper);
            expect(like(wrapper).prop('aria-pressed')).toBe(true);
            expect(like(wrapper).text()).toBe('2');
            wrapper.unmount();
        });
    });
});
