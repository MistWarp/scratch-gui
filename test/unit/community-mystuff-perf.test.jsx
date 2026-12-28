import React from 'react';
import {act} from 'react-dom/test-utils';
import {MemoryRouter} from 'react-router-dom';
import {mount} from 'enzyme';

import {
    mergeProjectsByEditedDesc,
    runWithConcurrency
} from '../../src/community/pages/MyStuff.jsx';
import MyStuffProjects from '../../src/community/components/MyStuffProjects.jsx';
import {UserProvider, useUser} from '../../src/community/UserContext.jsx';
import api from '../../src/community/api';
import {onRoturLogin} from '../../src/lib/rotur/cloud-sync.js';
import * as identity from '../../src/lib/rotur/identity.js';
import rotur from '../../src/community/rotur.js';

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {me: jest.fn()},
    editorUrl: ({platformProject} = {}) => (platformProject ? `/editor#mw-${platformProject}` : '/editor'),
    projectUrl: project => `/project/${typeof project === 'object' ? project.id : project}`
}));
jest.mock('../../src/lib/rotur/cloud-sync.js', () => ({onRoturLogin: jest.fn()}));
jest.mock('../../src/community/rotur.js', () => ({profile: jest.fn()}));
jest.mock('../../src/lib/rotur/identity.js', () => ({
    subscribe: jest.fn(() => jest.fn()),
    restore: jest.fn(),
    login: jest.fn(),
    logout: jest.fn()
}));
jest.mock('../../src/lib/rotur/client.js', () => ({
    subscribeNotifications: jest.fn(() => jest.fn()),
    subscribeNotificationRemovals: jest.fn(() => jest.fn())
}));
jest.mock('../../src/lib/themes/themePersistance.js', () => ({
    applyThemeVisuals: jest.fn(),
    detectTheme: jest.fn(() => ({}))
}));
jest.mock('../../src/lib/themes/custom-themes.js', () => ({
    customThemeManager: {themes: {clear: jest.fn()}, loadCustomThemes: jest.fn()}
}));

describe('MyStuff performance helpers', () => {
    test('mergeProjectsByEditedDesc merges without duplicates and keeps newest edited first', () => {
        const existing = [
            {id: 'a', title: 'Old A', edited: 100},
            {id: 'b', title: 'B', edited: 300}
        ];
        const incoming = [
            {id: 'a', title: 'Updated A', edited: 500},
            {id: 'c', title: 'C', edited: 200}
        ];
        expect(mergeProjectsByEditedDesc(existing, incoming).map(p => [p.id, p.title])).toEqual([
            ['a', 'Updated A'],
            ['b', 'B'],
            ['c', 'C']
        ]);
    });

    test('runWithConcurrency bounds parallelism and preserves item order', async () => {
        let active = 0;
        let peak = 0;
        const items = [1, 2, 3, 4, 5, 6, 7];
        const results = await runWithConcurrency(items, 3, async value => {
            active += 1;
            if (active > peak) peak = active;
            await new Promise(resolve => setTimeout(resolve, (8 - value) * 2));
            active -= 1;
            return value * 10;
        });
        expect(peak).toBeLessThanOrEqual(3);
        expect(results).toEqual([10, 20, 30, 40, 50, 60, 70]);
    });
});

describe('MyStuffProjects incremental rendering', () => {
    const noop = () => {};
    const makeProjects = count => Array.from({length: count}, (_, i) => ({
        id: `p_${i}`,
        title: `Project ${i}`,
        shared: false,
        visibility: 'private',
        edited: 10000 - i,
        created: 10000 - i,
        views: i,
        loveCount: 0,
        sizeBytes: 1024
    }));

    test('caps initial rendered rows when filtered or sorted and expands on Load more', () => {
        const projects = makeProjects(120);
        const wrapper = mount(
            <MemoryRouter>
                <MyStuffProjects
                    projects={projects}
                    show="all"
                    sort="title"
                    onCollection={noop}
                    onFeature={noop}
                    onLoadMore={noop}
                    onNeedAll={noop}
                    onRetry={noop}
                    onShare={noop}
                    onShowChange={noop}
                    onSortChange={noop}
                    onTrash={noop}
                    onUpload={noop}
                />
            </MemoryRouter>
        );
        expect(wrapper.find('li')).toHaveLength(48);
        const loadMore = wrapper.find('button').filterWhere(btn => btn.text().includes('Load more projects'));
        expect(loadMore).toHaveLength(1);
        act(() => {
            loadMore.simulate('click');
        });
        wrapper.update();
        expect(wrapper.find('li')).toHaveLength(96);

        wrapper.setProps({
            children: (
                <MyStuffProjects
                    projects={projects}
                    show="all"
                    sort="edited"
                    onCollection={noop}
                    onFeature={noop}
                    onLoadMore={noop}
                    onNeedAll={noop}
                    onRetry={noop}
                    onShare={noop}
                    onShowChange={noop}
                    onSortChange={noop}
                    onTrash={noop}
                    onUpload={noop}
                />
            )
        });
        wrapper.update();
        expect(wrapper.find('li')).toHaveLength(48);
        wrapper.unmount();
    });
});

describe('UserProvider non-blocking cloud sync and stable subscription', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        rotur.profile.mockResolvedValue({});
    });

    test('finishes loading as soon as /me resolves without blocking on onRoturLogin', async () => {
        let resolveSync;
        onRoturLogin.mockReturnValue(new Promise(resolve => {
            resolveSync = resolve;
        }));
        api.me.mockResolvedValue({username: 'tester', subscription: 'Pro'});
        let latest = null;
        const Probe = () => {
            latest = useUser();
            return <span>{latest.loading ? 'loading' : latest.user?.username}</span>;
        };
        const wrapper = mount(<UserProvider><Probe /></UserProvider>);
        const handleIdentity = identity.subscribe.mock.calls[0][0];

        await act(async () => {
            handleIdentity({user: {username: 'tester'}, status: 'ready'});
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.text()).toBe('tester');
        expect(onRoturLogin).toHaveBeenCalledTimes(1);

        const userBefore = latest.user;
        act(() => {
            latest.setSubscription('Pro');
        });
        wrapper.update();
        expect(latest.user).toBe(userBefore);

        await act(async () => {
            resolveSync({applied: false});
            await Promise.resolve();
        });
        wrapper.unmount();
    });

    test('still applies theme visuals when loadCustomThemes throws after cloud sync', async () => {
        const {applyThemeVisuals} = require('../../src/lib/themes/themePersistance.js');
        const {customThemeManager} = require('../../src/lib/themes/custom-themes.js');
        onRoturLogin.mockResolvedValue({applied: true});
        customThemeManager.loadCustomThemes.mockImplementationOnce(() => {
            throw new Error('corrupt theme');
        });
        api.me.mockResolvedValue({username: 'tester', subscription: 'Pro'});

        const Probe = () => {
            const {user} = useUser();
            return <span>{user?.username || ''}</span>;
        };
        const wrapper = mount(<UserProvider><Probe /></UserProvider>);
        const handleIdentity = identity.subscribe.mock.calls[0][0];

        await act(async () => {
            handleIdentity({user: {username: 'tester'}, status: 'ready'});
            for (let i = 0; i < 6; i++) await Promise.resolve();
        });
        expect(applyThemeVisuals).toHaveBeenCalled();
        wrapper.unmount();
    });
});
