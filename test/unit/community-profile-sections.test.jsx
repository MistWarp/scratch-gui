import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter, Route, Routes} from 'react-router-dom';
import Profile from '../../src/community/pages/Profile.jsx';
import api from '../../src/community/api';
import rotur from '../../src/community/rotur';

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {getUser: jest.fn(), userReviews: jest.fn(), themes: jest.fn()},
    projectUrl: id => `/project/${id}`
}));
jest.mock('../../src/community/rotur', () => ({
    profile: jest.fn(),
    profileComments: jest.fn(async () => ({comments: [], enabled: true})),
    avatar: () => '',
    banner: () => ''
}));
jest.mock('../../src/community/UserContext.jsx', () => ({useUser: () => ({user: null, loading: false})}));
jest.mock('../../src/lib/rotur/client.js', () => ({}));
jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));
jest.mock('../../src/modules/rotur-shop', () => ({fetchWorn: () => Promise.resolve([])}));
jest.mock('../../src/community/components/ProfilePosts.jsx', () => ({posts, limit}) =>
    `posts ${limit ? Math.min(limit, posts.length) : posts.length}`);
jest.mock('../../src/community/components/ProjectCard.jsx', () => ({project}) => <i className="card">{project.id}</i>);
jest.mock('../../src/community/components/ProfileCard.jsx', () => () => 'the card');

const open = async (user, profile = {}) => {
    api.getUser.mockResolvedValue({projects: [], ...user});
    api.userReviews.mockResolvedValue({reviews: []});
    api.themes.mockResolvedValue({themes: []});
    rotur.profile.mockResolvedValue({username: 'alice', ...profile});
    const wrapper = mount(
        <MemoryRouter
            initialEntries={['/users/alice']}
            future={{v7_startTransition: true, v7_relativeSplatPath: true}}
        >
            <Routes><Route
                path="/users/:name"
                element={<Profile />}
            /></Routes>
        </MemoryRouter>
    );
    for (let i = 0; i < 3; i++) {
        await act(async () => {
            await Promise.resolve();
        });
    }
    wrapper.update();
    return wrapper;
};
const sections = wrapper => wrapper.find('section[id]').map(section => section.prop('id'));
const projects = count => Array.from({length: count}, (_, index) => ({id: `p${index}`}));

test('projects, posts and comments are on one page beside the card', async () => {
    const wrapper = await open({projects: projects(2)}, {posts: [{id: 'a'}]});
    expect(wrapper.text()).toContain('the card');
    expect(sections(wrapper)).toEqual(['projects', 'posts', 'comments']);
    expect(wrapper.find('i.card')).toHaveLength(2);
    expect(rotur.profileComments).toHaveBeenCalledWith('alice', undefined);
    expect(wrapper.text()).toContain('Sign in to comment');
    wrapper.unmount();
});

test('empty sections are left out for visitors, but replies stay reachable', async () => {
    const wrapper = await open({});
    expect(sections(wrapper)).toEqual(['projects', 'posts', 'comments']);
    wrapper.unmount();
});

test('long lists start short and open with View all', async () => {
    const wrapper = await open({projects: projects(9)}, {posts: Array.from({length: 5}, (_, id) => ({id}))});
    expect(wrapper.find('i.card')).toHaveLength(3);
    expect(wrapper.text()).toContain('posts 2');
    const toggle = id => act(() => {
        wrapper.find(`section#${id} button[aria-expanded]`).simulate('click');
    });
    toggle('projects');
    toggle('posts');
    wrapper.update();
    expect(wrapper.find('i.card')).toHaveLength(9);
    expect(wrapper.text()).toContain('posts 5');
    toggle('projects');
    wrapper.update();
    expect(wrapper.find('i.card')).toHaveLength(3);
    wrapper.unmount();
});
