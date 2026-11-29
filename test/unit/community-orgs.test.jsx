import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter, Route, Routes, useLocation} from 'react-router-dom';

import Org, {normalizeOrgTabParams, safeLinks} from '../../src/community/pages/Org.jsx';
import {OrgRedirect, accountKind, kindAfterError} from '../../src/community/pages/Account.jsx';
import OrgLabel, {isOrgOwned, ownershipMovable} from '../../src/community/components/OrgLabel.jsx';
import OrgMoveRow from '../../src/community/components/OrgMoveRow.jsx';
import {ownerOptions, publishableOrgs} from '../../src/community/use-publishable-orgs.js';
import api from '../../src/community/api';
import rotur from '../../src/community/rotur.js';

let mockUser = null;
const mockLogin = jest.fn();

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {org: jest.fn()}
}));
jest.mock('../../src/community/rotur.js', () => ({
    __esModule: true,
    default: {
        avatar: name => `https://avatars.rotur.dev/${name}`,
        banner: name => `https://avatars.rotur.dev/.banners/${name}`,
        profile: jest.fn(),
        follow: jest.fn(),
        unfollow: jest.fn()
    }
}));
jest.mock('../../src/community/UserContext.jsx', () => ({
    useUser: () => ({user: mockUser, loading: false, login: mockLogin})
}));
jest.mock('../../src/community/i18n.jsx', () => ({
    useCommunityIntl: () => ({text: (key, values) => (values ? `${key} ${JSON.stringify(values)}` : key)})
}));
jest.mock('../../src/community/page-meta.js', () => jest.fn());
jest.mock('../../src/community/components/ProjectCard.jsx', () => ({project}) => <div className="project">{project.title}</div>);
jest.mock('../../src/community/components/SpaceCard.jsx', () => ({space}) => <div className="space">{space.title}</div>);
jest.mock('../../src/community/components/Avatar.jsx', () => () => <div className="avatar" />);

const orgData = {
    ok: true,
    org: {username: 'studio',
        displayName: 'The Studio',
        bio: '# Hello',
        memberCount: 3,
        links: [
            {name: 'Site', url: 'https://studio.example'},
            {name: 'Bad', url: 'javascript:alert(1)'}
        ]},
    members: [{username: 'ada', displayName: 'Ada', admin: true}],
    projects: [{id: 'p1', title: 'Game', ownerType: 'org'}],
    spaces: [{_id: 's1', title: 'Jam', kind: 'challenge'}],
    isMember: false,
    canManage: false
};

const buttonNamed = (wrapper, label) => wrapper.find('button').filterWhere(node => node.text() === label);

const renderOrg = async (path = '/users/studio', data = orgData, profile = {followers: 0, followed: false}) => {
    api.org.mockResolvedValue(data);
    if (profile) rotur.profile.mockResolvedValue(profile);
    let wrapper;
    await act(async () => {
        wrapper = mount(
            <MemoryRouter
                initialEntries={[path]}
                future={{v7_startTransition: true, v7_relativeSplatPath: true}}
            >
                <Routes><Route
                    path="/users/:name"
                    element={<Org name="studio" />}
                /></Routes>
            </MemoryRouter>
        );
        await Promise.resolve();
    });
    wrapper.update();
    return wrapper;
};

describe('Rotur orgs on MistWarp', () => {
    beforeEach(() => {
        mockUser = null;
        mockLogin.mockClear();
        rotur.profile.mockReset();
        rotur.follow.mockReset();
        rotur.unfollow.mockReset();
    });

    test('an org account is told apart from a person by Rotur', () => {
        expect(accountKind({account_type: 'org'})).toBe('org');
        expect(accountKind({account_type: 'bot'})).toBe('person');
        expect(accountKind(null)).toBe('person');
        expect(kindAfterError({status: 404})).toBe('person');
        expect(kindAfterError({status: 503})).toBe('unknown');
        expect(kindAfterError(new Error('offline'))).toBe('unknown');
    });

    test('an old org link keeps its tab when it moves to the account page', async () => {
        const Where = () => {
            const location = useLocation();
            return <p className="where">{`${location.pathname}${location.search}`}</p>;
        };
        let wrapper;
        await act(async () => {
            wrapper = mount(
                <MemoryRouter
                    initialEntries={['/orgs/studio?tab=members']}
                    future={{v7_startTransition: true, v7_relativeSplatPath: true}}
                >
                    <Routes>
                        <Route
                            path="/orgs/:name"
                            element={<OrgRedirect />}
                        />
                        <Route
                            path="/users/:name"
                            element={<Where />}
                        />
                    </Routes>
                </MemoryRouter>
            );
            await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.find('.where').text()).toBe('/users/studio?tab=members');
    });

    test('only content marked as org-owned gets the label', () => {
        expect(isOrgOwned({ownerType: 'org'})).toBe(true);
        expect(isOrgOwned({ownerType: ''})).toBe(false);
        expect(isOrgOwned(null)).toBe(false);
        expect(mount(<OrgLabel owned={false} />).html()).toBeNull();
        expect(mount(<OrgLabel owned />).text()).toBe('Organisation');
    });

    test('only an org admin may move org content out of the org', () => {
        expect(ownershipMovable({ownerType: ''})).toBe(true);
        expect(ownershipMovable({ownerType: 'org', canMoveOut: true})).toBe(true);
        expect(ownershipMovable({ownerType: 'org', canMoveOut: false})).toBe(false);
        expect(ownershipMovable({ownerType: 'org'})).toBe(false);
        expect(ownershipMovable(null)).toBe(false);
    });

    test('canonicalizes default and invalid org tabs', () => {
        expect(normalizeOrgTabParams(new URLSearchParams('tab=unknown')).toString()).toBe('');
        expect(normalizeOrgTabParams(new URLSearchParams('tab=projects')).toString()).toBe('');
        expect(normalizeOrgTabParams(new URLSearchParams('tab=members')).toString()).toBe('tab=members');
    });

    test('only https links from the org profile are shown', () => {
        expect(safeLinks(orgData.org.links)).toEqual([{name: 'Site', url: 'https://studio.example'}]);
        expect(safeLinks(null)).toEqual([]);
    });

    test('an org that is gone says so in words people can read', async () => {
        api.org.mockRejectedValue(Object.assign(new Error('organisation not found'), {status: 404}));
        let wrapper;
        await act(async () => {
            wrapper = mount(
                <MemoryRouter
                    initialEntries={['/users/studio']}
                    future={{v7_startTransition: true, v7_relativeSplatPath: true}}
                >
                    <Routes><Route
                        path="/users/:name"
                        element={<Org name="studio" />}
                    /></Routes>
                </MemoryRouter>
            );
            await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.text()).toContain('Organisation not found.');
    });

    test('the org page lists its projects and links to Rotur', async () => {
        const wrapper = await renderOrg();
        expect(api.org).toHaveBeenCalledWith('studio');
        expect(wrapper.find('.project').map(node => node.text())).toEqual(['Game']);
        expect(wrapper.find('a[href="https://rotur.dev/@studio"]').exists()).toBe(true);
        expect(wrapper.find('a[href="https://rotur.dev/orgs/studio/settings"]').exists()).toBe(false);
        expect(wrapper.find('a[href="https://studio.example"]').exists()).toBe(true);
        expect(wrapper.text()).not.toContain('javascript');
    });

    test('a signed-in person can follow an org on Rotur', async () => {
        mockUser = {username: 'ada'};
        rotur.follow.mockResolvedValue({});
        const wrapper = await renderOrg('/users/studio', orgData, {followers: 4, followed: false});
        expect(rotur.profile).toHaveBeenCalledWith('studio');
        expect(wrapper.text()).toContain('4followers');
        await act(async () => {
            buttonNamed(wrapper, 'Follow').simulate('click');
            await Promise.resolve();
        });
        wrapper.update();
        expect(rotur.follow).toHaveBeenCalledWith('studio');
        expect(wrapper.text()).toContain('5followers');
        expect(buttonNamed(wrapper, 'Following').exists()).toBe(true);
    });

    test('an unfollow Rotur refuses is put back with its reason', async () => {
        mockUser = {username: 'ada'};
        rotur.unfollow.mockRejectedValue(new Error('Rotur said no'));
        const wrapper = await renderOrg('/users/studio', orgData, {followers: 2, followed: true});
        await act(async () => {
            buttonNamed(wrapper, 'Following').simulate('click');
            await Promise.resolve();
        });
        wrapper.update();
        expect(rotur.unfollow).toHaveBeenCalledWith('studio');
        expect(wrapper.text()).toContain('2followers');
        expect(wrapper.text()).toContain('Rotur said no');
        expect(buttonNamed(wrapper, 'Following').exists()).toBe(true);
    });

    test('a follow still on its way says it is following', async () => {
        mockUser = {username: 'ada'};
        let finish;
        rotur.follow.mockReturnValue(new Promise(resolve => {
            finish = resolve;
        }));
        const wrapper = await renderOrg('/users/studio', orgData, {followers: 1, followed: false});
        await act(async () => {
            buttonNamed(wrapper, 'Follow').simulate('click');
            await Promise.resolve();
        });
        wrapper.update();
        const pending = wrapper.find('button[aria-busy=true]');
        expect(pending.text()).toContain('Following…');
        expect(pending.text()).not.toContain('Unfollowing…');
        await act(async () => {
            finish({});
            await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.find('button[aria-pressed=true]').text()).toBe('Following');
    });

    test('followers that could not load can be tried again', async () => {
        mockUser = {username: 'ada'};
        api.org.mockResolvedValue(orgData);
        rotur.profile.mockRejectedValueOnce(new Error('rate limited')).mockResolvedValue({followers: 7, followed: false});
        const wrapper = await renderOrg('/users/studio', orgData, null);
        expect(wrapper.text()).toContain('Could not load followers.');
        expect(buttonNamed(wrapper, 'Follow').exists()).toBe(false);
        await act(async () => {
            buttonNamed(wrapper, 'Try again').simulate('click');
            await Promise.resolve();
            await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.text()).toContain('7followers');
        expect(buttonNamed(wrapper, 'Follow').exists()).toBe(true);
    });

    test('a signed-out visitor is asked to sign in to follow', async () => {
        const wrapper = await renderOrg();
        const signIn = buttonNamed(wrapper, 'Sign in to follow');
        expect(signIn.exists()).toBe(true);
        signIn.simulate('click');
        expect(mockLogin).toHaveBeenCalled();
        expect(buttonNamed(wrapper, 'Follow').exists()).toBe(false);
    });

    test('managers see creation links for the org', async () => {
        const wrapper = await renderOrg('/users/studio?tab=challenges', {...orgData, isMember: true, canManage: true});
        expect(wrapper.find('.space').map(node => node.text())).toEqual(['Jam']);
        expect(wrapper.find('a[href="/spaces?create=1&org=studio&kind=challenge"]').exists()).toBe(true);
        expect(wrapper.find('a[href="https://rotur.dev/orgs/studio/settings"]').exists()).toBe(true);
    });

    test('only orgs someone can publish for are offered as owners', () => {
        const orgs = publishableOrgs({orgs: [
            {username: 'studio', displayName: 'The Studio', canPublish: true},
            {username: 'bank', canPublish: false},
            null
        ]});
        expect(orgs.map(org => org.username)).toEqual(['studio']);
        expect(ownerOptions({selfLabel: 'You', orgs, current: ''})).toEqual([
            {value: '', label: 'You'},
            {value: 'studio', label: 'The Studio (@studio)'}
        ]);
        expect(ownerOptions({selfLabel: 'You', orgs: [], current: 'studio'}).map(choice => choice.value))
            .toEqual(['', 'studio']);
    });

    test('moving to an org skips the one that already owns it', () => {
        const onMove = jest.fn();
        const orgs = [{username: 'studio'}, {username: 'other', displayName: 'Other'}];
        const wrapper = mount(<OrgMoveRow
            orgs={orgs}
            owner="Studio"
            onMove={onMove}
        />);
        expect(wrapper.find('option').map(node => node.prop('value'))).toEqual(['', 'other']);
        wrapper.find('select').simulate('change', {target: {value: 'other'}});
        wrapper.find('button').simulate('click');
        expect(onMove).toHaveBeenCalledWith('other');
        expect(wrapper.find('select').prop('value')).toBe('other');
        const owned = mount(<OrgMoveRow
            orgs={[{username: 'studio'}]}
            owner="studio"
            onMove={onMove}
        />);
        expect(owned.find('a[href="https://rotur.dev/orgs/new"]').exists()).toBe(true);
        expect(owned.text()).toContain('Other organisations you can publish for will appear here.');
        const none = mount(<OrgMoveRow
            orgs={[]}
            owner="ada"
            onMove={onMove}
        />);
        expect(none.text()).toContain('Organisations you can publish for will appear here.');
        expect(none.text()).not.toContain('Other');
    });

    test('org content can move back to the person managing it', () => {
        const onMove = jest.fn();
        const wrapper = mount(<OrgMoveRow
            orgs={[{username: 'studio'}, {username: 'other'}]}
            owner="studio"
            self="ada"
            ownedByOrg
            onMove={onMove}
        />);
        expect(wrapper.find('option').map(node => node.prop('value'))).toEqual(['', 'ada', 'other']);
        wrapper.find('select').simulate('change', {target: {value: 'ada'}});
        wrapper.find('button').simulate('click');
        expect(onMove).toHaveBeenCalledWith('ada');
        const personal = mount(<OrgMoveRow
            orgs={[{username: 'studio'}]}
            owner="ada"
            self="ada"
            onMove={onMove}
        />);
        expect(personal.find('option').map(node => node.prop('value'))).toEqual(['', 'studio']);
    });

    test('the org list says when it is loading or failed instead of offering nothing', () => {
        const onMove = jest.fn();
        expect(mount(<OrgMoveRow
            orgs={[]}
            loaded={false}
            onMove={onMove}
        />).text()).toBe('Loading your organisations…');
        const onRetry = jest.fn();
        const failed = mount(<OrgMoveRow
            orgs={[]}
            failed
            onMove={onMove}
            onRetry={onRetry}
        />);
        expect(failed.text()).toContain('Could not load your organisations.');
        failed.find('button').simulate('click');
        expect(onRetry).toHaveBeenCalled();
        const ownedFailed = mount(<OrgMoveRow
            orgs={[]}
            owner="studio"
            self="ada"
            ownedByOrg
            failed
            onMove={onMove}
            onRetry={onRetry}
        />);
        expect(ownedFailed.text()).toContain('Could not load your organisations.');
        expect(ownedFailed.find('option').map(node => node.prop('value'))).toEqual(['', 'ada']);
    });
});
