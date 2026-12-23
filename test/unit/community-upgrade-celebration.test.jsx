import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter} from 'react-router-dom';
import {watchTier} from '../../src/community/tier-watch.js';
import {useUser} from '../../src/community/UserContext.jsx';
import UpgradeCelebration from '../../src/community/components/UpgradeCelebration.jsx';

jest.mock('../../src/community/tier-watch.js', () => ({watchTier: jest.fn()}));
jest.mock('../../src/community/UserContext.jsx', () => ({useUser: jest.fn()}));

const pro = {
    tier: 'Pro',
    mistwarp: {
        advancedAnalytics: true,
        analyticsDays: 0,
        customProjectBranding: true,
        historyCheckpoints: true,
        recoveryDays: 90,
        vanityProjectUrls: true
    },
    rotur: {storageBytes: 50000000000}
};
const plus = {
    ...pro,
    tier: 'Plus',
    mistwarp: {...pro.mistwarp, analyticsDays: 365, recoveryDays: 30, vanityProjectUrls: false}
};

const celebrate = change => {
    const acknowledge = jest.fn();
    watchTier.mockImplementation((username, onChange) => {
        onChange({acknowledge, ...change});
        return () => {};
    });
    let wrapper;
    act(() => {
        wrapper = mount(<MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
            <UpgradeCelebration />
        </MemoryRouter>);
    });
    wrapper.update();
    return {acknowledge, wrapper};
};

beforeEach(() => {
    useUser.mockReturnValue({user: {username: 'Mist'}, setSubscription: jest.fn()});
});

test('congratulates a new Pro member and links to everything they can do now', () => {
    const {acknowledge, wrapper} = celebrate({current: pro, upgraded: true});
    expect(wrapper.text()).toContain('Congratulations, Mist!');
    expect(wrapper.text()).toContain('You have Pro');
    expect(wrapper.text()).toContain('Claim a custom project URL');
    expect(wrapper.text()).toContain('See your whole view history');
    expect(wrapper.find('li a')).toHaveLength(5);
    expect(acknowledge).not.toHaveBeenCalled();
    wrapper.find('li a').at(0)
        .simulate('click');
    expect(acknowledge).toHaveBeenCalledTimes(1);
    expect(wrapper.find('li a')).toHaveLength(0);
    wrapper.unmount();
});

test('only offers a Plus member what Plus includes', () => {
    const {wrapper} = celebrate({current: plus, upgraded: true});
    expect(wrapper.text()).toContain('Brand a project');
    expect(wrapper.text()).toContain('Export up to 365 days of views');
    expect(wrapper.text()).not.toContain('Claim a custom project URL');
    wrapper.unmount();
});

test('stays quiet when the membership did not go up', () => {
    const {wrapper} = celebrate({current: pro, upgraded: false});
    expect(wrapper.text()).toBeFalsy();
    wrapper.unmount();
});
