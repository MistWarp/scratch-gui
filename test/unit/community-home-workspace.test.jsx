import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter} from 'react-router-dom';
import Home from '../../src/community/pages/Home';
import {ContinueProjects} from '../../src/community/components/HomeWorkspace';
import {useUser} from '../../src/community/UserContext';
import {rememberEditedProject} from '../../src/lib/mw/recent-projects';
import api from '../../src/community/api';

jest.mock('../../src/community/UserContext', () => ({useUser: jest.fn()}));
jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {
        myProjectPage: jest.fn(),
        getProject: jest.fn(),
        spaces: jest.fn(),
        explore: jest.fn(),
        news: jest.fn(),
        roadmap: jest.fn(),
        featuredProject: jest.fn(() => Promise.resolve({})),
        leaderboard: jest.fn(() => Promise.resolve({users: []})),
        getUser: jest.fn(() => Promise.resolve({recentActivity: []})),
        activity: jest.fn(() => Promise.resolve({activity: []})),
        mistwarpClawAccess: jest.fn(() => Promise.resolve({canPost: false}))
    },
    editorUrl: ({platformProject, starter} = {}) => (platformProject ? `/editor#mw-${platformProject}` : `/editor${starter ? `?starter=${starter}` : ''}`),
    projectUrl: id => `/project/${id}`
}));
jest.mock('../../src/community/rotur', () => ({
    myFollowing: () => Promise.resolve({following: []}),
    userPosts: () => Promise.resolve({pinned: [], items: []})
}));
jest.mock('../../src/lib/rotur/client', () => ({fetchFollowingFeed: () => Promise.resolve([]), fetchNotifications: () => Promise.resolve([])}));
jest.mock('../../src/lib/api/restore-points', () => ({getAllRestorePoints: () => Promise.resolve({restorePoints: []})}));
jest.mock('../../src/lib/themes/custom-themes', () => ({customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}}));

const flush = async wrapper => {
    await act(async () => {
        await Promise.resolve(); await Promise.resolve();
    });
    wrapper.update();
};
const render = element => mount(
    <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>{element}</MemoryRouter>
);

beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    useUser.mockReturnValue({user: {username: 'alice'}, login: jest.fn(), loading: false});
    api.spaces.mockResolvedValue({spaces: []});
    api.explore.mockResolvedValue({projects: []});
    api.news.mockResolvedValue({news: []});
    api.roadmap.mockResolvedValue({ideas: []});
});

test.each([
    [0, ['Start a project', 'New project', 'Cloud clicker', 'Cloud explorer', 'Cloud dance']],
    [2, ['Continue editing', 'New project', 'First', 'Second', 'Cloud clicker']],
    [3, ['Continue editing', 'New project', 'First', 'Second', 'Third']]
])('an account with %i projects fills the row with starters', async (count, headings) => {
    api.myProjectPage.mockResolvedValue({projects: ['First', 'Second', 'Third'].slice(0, count)
        .map((title, index) => ({id: `p${index}`, owner: 'alice', title, edited: 10 - index})),
    total: count});
    const wrapper = render(<ContinueProjects username="alice" />);
    await flush(wrapper);
    expect(Array.from(wrapper.getDOMNode().querySelectorAll('h2, h3'), node => node.textContent)).toEqual(headings);
    await act(async () => wrapper.unmount());
});

test('shows starter projects only to signed-out visitors', async () => {
    api.myProjectPage.mockResolvedValue({projects: [], total: 0});
    const wrapper = render(<Home />);
    await flush(wrapper);
    expect(wrapper.find('#starter-heading')).toHaveLength(0);
    await act(async () => wrapper.unmount());

    useUser.mockReturnValue({user: null, login: jest.fn(), loading: false});
    const signedOut = render(<Home />);
    await flush(signedOut);
    expect(signedOut.find('h2#starter-heading')).toHaveLength(1);
    expect(signedOut.find('a[href="/editor?starter=clicker"]').length).toBeGreaterThan(0);
    await act(async () => signedOut.unmount());
});

test('puts the last edited project first and removes duplicates', async () => {
    rememberEditedProject('alice', 'last');
    api.getProject.mockResolvedValue({project: {id: 'last', owner: 'alice', title: 'Last edited', edited: 1}});
    api.myProjectPage.mockResolvedValue({projects: [
        {id: 'newest', owner: 'alice', title: 'Newest saved', edited: 10},
        {id: 'last', owner: 'alice', title: 'Last edited', edited: 1}
    ],
    total: 2});
    const wrapper = render(<ContinueProjects username="alice" />);
    await flush(wrapper);
    expect(wrapper.find('h3 a[href="/editor#mw-last"]')).toHaveLength(1);
    expect(wrapper.find('h3').map(node => node.text())).toEqual(['New project', 'Last edited', 'Newest saved', 'Cloud clicker']);
    await act(async () => wrapper.unmount());
});

test('ignores a late project response from the previous account', async () => {
    let resolveAlice;
    api.myProjectPage.mockImplementation(name => (name === 'alice' ? new Promise(resolve => {
        resolveAlice = resolve;
    }) : Promise.resolve({projects: [], total: 0})));
    const Harness = ({username}) => <MemoryRouter><ContinueProjects username={username} /></MemoryRouter>;
    const wrapper = mount(<Harness username="alice" />);
    act(() => wrapper.setProps({username: 'bob'}));
    await flush(wrapper);
    resolveAlice({projects: [{id: 'secret', owner: 'alice', title: 'Private draft'}], total: 1});
    await flush(wrapper);
    expect(wrapper.text()).not.toContain('Private draft');
    await act(async () => wrapper.unmount());
});

test('offers a retry when your projects fail to load', async () => {
    api.myProjectPage.mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce({projects: [{id: 'a', owner: 'alice', title: 'First', edited: 1}], total: 1});
    const wrapper = render(<ContinueProjects username="alice" />);
    await flush(wrapper);
    expect(wrapper.text()).toContain('Could not load your projects.');
    expect(wrapper.find('h2').text()).toBe('Your projects');
    wrapper.find('button').filterWhere(button => button.text() === 'Try again')
        .simulate('click');
    await flush(wrapper);
    expect(wrapper.find('a[href="/editor#mw-a"]').length).toBeGreaterThan(0);
    await act(async () => wrapper.unmount());
});

test('holds the Continue playing column while play history loads, then drops it when there is none', async () => {
    let resolvePlays;
    api.myProjectPage.mockResolvedValue({projects: [], total: 0});
    api.getUser.mockImplementationOnce(() => new Promise(resolve => {
        resolvePlays = resolve;
    }));
    const wrapper = render(<Home />);
    await flush(wrapper);
    expect(wrapper.find('h2#home-playing-heading')).toHaveLength(1);
    resolvePlays({recentActivity: []});
    await flush(wrapper);
    expect(wrapper.find('h2#home-playing-heading')).toHaveLength(0);
    await act(async () => wrapper.unmount());
});
