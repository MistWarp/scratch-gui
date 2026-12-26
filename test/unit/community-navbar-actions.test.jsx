import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter, useNavigate} from 'react-router-dom';

import NavBar from '../../src/community/components/NavBar.jsx';
import Button from '../../src/community/components/ui/Button.jsx';
import api from '../../src/community/api';
import SECTIONS from '../../src/community/site-sections.js';
import {clearSectionPreviews} from '../../src/community/section-previews.js';
import {loginOrThrow} from '../../src/community/UserContext.jsx';
import {fetchNotifications} from '../../src/lib/rotur/client.js';

let mockUser = null;

jest.mock('../../src/community/UserContext.jsx', () => {
    const login = jest.fn();
    return {
        loginOrThrow: login,
        useUser: () => ({user: mockUser, loading: false, loginOrThrow: login, logout: jest.fn()})
    };
});
jest.mock('../../src/components/menu-bar/mw-rotur-account.jsx', () => ({
    RoturAccount: () => <div>Account</div>
}));
jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {
        explore: jest.fn(() => Promise.resolve({projects: []})),
        searchUsers: jest.fn(() => Promise.resolve({users: [{username: 'Alex'}]})),
        spaces: jest.fn(() => Promise.resolve({spaces: []}))
    },
    editorUrl: jest.fn(() => '/editor')
}));
jest.mock('../../src/lib/rotur/client.js', () => ({
    fetchNotifications: jest.fn(() => Promise.resolve([]))
}));
jest.mock('../../src/community/faviconBadge.js', () => jest.fn());
jest.mock('../../src/community/i18n.jsx', () => ({
    useCommunityIntl: () => ({t: key => key, text: key => key})
}));

const renderNav = (path = '/') => mount(
    <MemoryRouter
        initialEntries={[path]}
        future={{v7_startTransition: true, v7_relativeSplatPath: true}}
    >
        <NavBar />
    </MemoryRouter>
);

describe('community navigation actions', () => {
    beforeEach(() => {
        mockUser = null;
        jest.clearAllMocks();
        api.explore.mockResolvedValue({projects: []});
        api.searchUsers.mockResolvedValue({users: [{username: 'Alex'}]});
        api.spaces.mockResolvedValue({spaces: []});
    });

    test('shows notifications in the signed-in mobile dock', () => {
        mockUser = {username: 'Sophie', isAdmin: false};
        const wrapper = renderNav();
        const notificationLinks = wrapper
            .find('nav[aria-label="Mobile navigation"]')
            .find('a[aria-label="Notifications"]');

        expect(notificationLinks).toHaveLength(1);
        expect(notificationLinks.prop('href')).toBe('/notifications');
        wrapper.unmount();
    });

    test('shows notifications in the signed-in desktop menu bar', () => {
        mockUser = {username: 'Sophie', isAdmin: false};
        const wrapper = renderNav();
        const notificationLinks = wrapper.find('a[aria-label="Notifications"]');

        expect(notificationLinks).toHaveLength(2);
        expect(notificationLinks.everyWhere(link => link.prop('href') === '/notifications')).toBe(true);
        wrapper.unmount();
    });

    test('does not reload notifications when the same account object changes', () => {
        mockUser = {username: 'Sophie', isAdmin: false};
        const wrapper = renderNav();
        mockUser = {username: 'Sophie', isAdmin: false, subscription: 'Pro'};
        act(() => {
            wrapper.setProps({});
        });

        expect(fetchNotifications).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('leaves the shop to the account menu', () => {
        mockUser = {username: 'Sophie', isAdmin: false};
        const wrapper = renderNav();

        expect(wrapper.find('a[href="/shop"]')).toHaveLength(0);
        expect(wrapper.find('a[aria-label="Memberships"]')).toHaveLength(1);
        wrapper.unmount();
    });

    test('keeps two actions to the right of create when signed out', () => {
        const wrapper = renderNav();
        const dockItems = wrapper.find('nav[aria-label="Mobile navigation"]').children();

        expect(dockItems).toHaveLength(5);
        expect(dockItems.at(3).prop('aria-label')).toBe('Notifications');
        expect(dockItems.at(4).prop('aria-label')).toBe('Sign in');
        wrapper.unmount();
    });

    test('locks rapid sign-in attempts across navigation controls', async () => {
        let finishLogin;
        loginOrThrow.mockReturnValue(new Promise(resolve => {
            finishLogin = resolve;
        }));
        const wrapper = renderNav();
        const signIn = wrapper.find(Button).filterWhere(button => button.text().includes('Sign in'))
            .prop('onClick');

        let first;
        act(() => {
            first = signIn();
            signIn();
        });
        expect(loginOrThrow).toHaveBeenCalledTimes(1);

        await act(async () => {
            finishLogin();
            await first;
        });
        wrapper.unmount();
    });

    test('ends quick-search loading when every quick search fails', async () => {
        jest.useFakeTimers();
        api.explore.mockRejectedValue(new Error('Unavailable'));
        api.searchUsers.mockRejectedValue(new Error('Unavailable'));
        api.spaces.mockRejectedValue(new Error('Unavailable'));
        const wrapper = renderNav();
        const desktopSearch = wrapper.find('input[role="combobox"]').first();

        desktopSearch.simulate('focus');
        desktopSearch.simulate('change', {target: {value: 'al'}});
        await act(async () => {
            jest.advanceTimersByTime(200);
            await Promise.resolve();
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();

        expect(wrapper.text()).toContain('Could not load quick results. Press Enter to search.');
        expect(wrapper.text()).not.toContain('Searching…');
        wrapper.unmount();
        jest.useRealTimers();
    });

    test('moves through every quick result kind with the arrow keys', async () => {
        jest.useFakeTimers();
        api.explore.mockResolvedValue({projects: [{id: 'p1', title: 'Alpine', owner: 'Sophie'}]});
        api.spaces.mockResolvedValue({spaces: [{_id: 's1', title: 'Alps studio', kind: 'studio', owner: 'Sophie'}]});
        const wrapper = renderNav();
        const input = () => wrapper.find('input[role="combobox"]').first();

        input().simulate('focus');
        input().simulate('change', {target: {value: 'al'}});
        await act(async () => {
            jest.advanceTimersByTime(200);
            await Promise.resolve();
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();

        const listbox = wrapper.find('#mw-search-suggestions-desktop[role="listbox"]');
        const options = listbox.find('[role="option"]');
        expect(options).toHaveLength(4);
        expect(listbox.find('[role="group"]')).toHaveLength(3);
        expect(listbox.find('button')).toHaveLength(0);
        expect(input().prop('aria-expanded')).toBe(true);

        const highlighted = [];
        for (let step = 0; step < 4; step++) {
            input().simulate('keydown', {key: 'ArrowDown'});
            wrapper.update();
            highlighted.push(input().prop('aria-activedescendant'));
        }
        expect(new Set(highlighted).size).toBe(4);
        expect(wrapper.find(`#${highlighted[3]}`).text()).toContain('See all results');

        input().simulate('keydown', {key: 'Home'});
        wrapper.update();
        expect(input().prop('aria-activedescendant')).toBe(highlighted[0]);
        input().simulate('keydown', {key: 'End'});
        wrapper.update();
        expect(input().prop('aria-activedescendant')).toBe(highlighted[3]);
        wrapper.unmount();
        jest.useRealTimers();
    });

    test('opens the highlighted quick result with Enter', async () => {
        jest.useFakeTimers();
        const wrapper = renderNav();
        const input = () => wrapper.find('input[role="combobox"]').first();

        input().simulate('focus');
        input().simulate('change', {target: {value: 'al'}});
        await act(async () => {
            jest.advanceTimersByTime(200);
            await Promise.resolve();
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();
        input().simulate('keydown', {key: 'ArrowDown'});
        wrapper.update();
        expect(wrapper.find(`#${input().prop('aria-activedescendant')}`).text()).toContain('Alex');
        input().simulate('keydown', {key: 'Enter'});
        wrapper.update();

        // Leaving the page clears the box.
        expect(input().prop('value')).toBe('');
        wrapper.unmount();
        jest.useRealTimers();
    });

    test('keeps the query in the box on the results page without looking it up again', () => {
        const wrapper = renderNav('/search?q=platform%20game');

        expect(wrapper.find('input[role="combobox"]').first()
            .prop('value')).toBe('platform game');
        expect(api.searchUsers).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    test('marks the current main section in the desktop links', () => {
        const wrapper = renderNav('/spaces?kind=studio');
        const main = wrapper.find('nav[aria-label="nav.main"]');

        const link = label => main.find('a').filterWhere(node => node.text() === label);
        expect(link('Projects').prop('aria-current')).toBe('page');
        expect(link('Community').prop('aria-current')).toBeFalsy();
        expect(link('Workshop').prop('aria-current')).toBeFalsy();
        wrapper.unmount();
    });

    test('lists every section page from the phone browse button', () => {
        const wrapper = renderNav();
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        wrapper.find('button[aria-label="Browse"]').simulate('click');

        const links = [...document.querySelectorAll('[role="dialog"] a')].map(link => link.getAttribute('href'));
        expect(links).toEqual(SECTIONS.flatMap(section => section.pages.map(page => page.to || page.href)));
        wrapper.unmount();
    });

    test('offers matching pages before the quick results load', () => {
        const wrapper = renderNav();
        const input = () => wrapper.find('input[role="combobox"]').first();
        input().simulate('focus');
        input().simulate('change', {target: {value: 'ext'}});

        expect(wrapper.find('[role="option"]').first()
            .text()).toBe('Extensions');
        wrapper.unmount();
    });

    test('keeps the highlighted page when the quick results arrive', async () => {
        jest.useFakeTimers();
        const wrapper = renderNav();
        const input = () => wrapper.find('input[role="combobox"]').first();
        input().simulate('focus');
        input().simulate('change', {target: {value: 'ext'}});
        input().simulate('keydown', {key: 'ArrowDown'});
        await act(async () => {
            jest.advanceTimersByTime(200);
            for (let i = 0; i < 8; i++) await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.text()).toContain('Alex');
        expect(wrapper.find(`[id="${input().prop('aria-activedescendant')}"]`).text()).toBe('Extensions');
        wrapper.unmount();
        jest.useRealTimers();
    });

    test('closes the browse sheet when the page changes underneath it', () => {
        let navigate;
        const Probe = () => {
            navigate = useNavigate();
            return null;
        };
        const wrapper = mount(
            <MemoryRouter
                initialEntries={['/', '/explore']}
                future={{v7_startTransition: true, v7_relativeSplatPath: true}}
            >
                <Probe />
                <NavBar />
            </MemoryRouter>
        );
        wrapper.find('button[aria-label="Browse"]').simulate('click');
        expect(document.querySelector('[role="dialog"]')).not.toBeNull();
        act(() => navigate(-1));
        expect(document.querySelector('[role="dialog"]')).toBeNull();
        wrapper.unmount();
    });

    test('finds themes by name', async () => {
        jest.useFakeTimers();
        clearSectionPreviews();
        api.themes = jest.fn(() => Promise.resolve({themes: [
            {id: 't1', name: 'Alpenglow', owner: 'Sophie'},
            {id: 't2', name: 'Cosmos', owner: 'Sophie'}
        ]}));
        const wrapper = renderNav();
        const input = wrapper.find('input[role="combobox"]').first();
        input.simulate('focus');
        input.simulate('change', {target: {value: 'alpen'}});
        await act(async () => {
            jest.advanceTimersByTime(200);
            for (let i = 0; i < 8; i++) await Promise.resolve();
        });
        wrapper.update();

        expect(wrapper.text()).toContain('Alpenglow');
        expect(wrapper.text()).not.toContain('Cosmos');
        delete api.themes;
        clearSectionPreviews();
        wrapper.unmount();
        jest.useRealTimers();
    });
});
