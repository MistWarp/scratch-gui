import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter} from 'react-router-dom';
import api from '../../src/community/api';
import {useUser} from '../../src/community/UserContext.jsx';
import PaidPerks from '../../src/community/pages/PaidPerks.jsx';

jest.mock('../../src/community/api', () => ({
    __esModule: true,
    default: {perks: jest.fn()},
    editorUrl: () => 'https://editor.mistwarp.org/'
}));
const mockParse = jest.fn();
jest.mock('scratchblocks', () => ({
    __esModule: true,
    default: {
        parse: source => mockParse(source),
        render: () => global.document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    }
}));
jest.mock('../../src/community/UserContext.jsx', () => ({useUser: jest.fn()}));

const plans = ['Free', 'Lite', 'Plus', 'Pro'].map((tier, index) => ({
    tier,
    mistwarp: {
        maxProjectAssetsBytes: [50, 100, 250, 1024][index] * 1048576,
        maxProjectAssetBytes: [10, 25, 50, 100][index] * 1048576,
        maxProjects: [100, 500, 2000, 10000][index],
        maxSpaces: [25, 100, 500, 2000][index],
        maxProjectReleases: [20, 50, 100, 500][index],
        maxCollabUsers: [5, 8, 20, 64][index],
        gameSaveStorageBytes: [5, 25, 100, 1000][index] * 1000000,
        maxGameInventoryItems: [1000, 5000, 20000, 100000][index],
        historyCheckpoints: index >= 1,
        recoveryDays: [7, 14, 30, 90][index],
        analyticsDays: [7, 30, 365, 0][index],
        advancedAnalytics: index >= 2,
        customProjectBranding: index >= 2,
        vanityProjectUrls: index === 3,
        salesFeeBasisPoints: [1000, 1000, 700, 500][index]
    },
    rotur: {
        dailyCreditMultiplier: [1, 1, 2, 3][index],
        storageBytes: [1, 5, 15, 50][index] * 1000000000
    }
}));
const renderPage = async () => {
    let wrapper;
    await act(async () => {
        wrapper = mount(<MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
            <PaidPerks />
        </MemoryRouter>);
        await Promise.resolve();
    });
    wrapper.update();
    return wrapper;
};

beforeEach(() => {
    global.fetch = jest.fn().mockRejectedValue(new Error('Catalog offline'));
    useUser.mockReturnValue({user: null, login: jest.fn()});
    api.perks.mockResolvedValue({plans, current: plans[0], roturMembershipUrl: 'https://rotur.dev/premium'});
});

test('shows actual plan entitlements and keeps checkout on Rotur without marking an anonymous visitor as a member',
    async () => {
        const wrapper = await renderPage();
        const cards = wrapper.find('article').filterWhere(node => node.find('h3').length > 0);
        expect(cards).toHaveLength(4);
        expect(wrapper.text()).not.toContain('history checkpoints');
        expect(cards.at(0).text()).not.toContain('Custom project branding');
        expect(cards.at(0).text()).toContain('Up to 5 people in a live collaboration room');
        expect(cards.at(1).text()).toContain('Up to 8 people in a live collaboration room');
        expect(cards.at(2).text()).toContain('Up to 20 people in a live collaboration room');
        expect(cards.at(3).text()).toContain('Up to 64 people in a live collaboration room');
        expect(wrapper.find('table').text()).toContain('Live collaboration room size');
        expect(wrapper.find('table').text()).toContain('5 people8 people20 people64 people');
        expect(cards.at(2).text()).toContain('Custom project branding');
        expect(cards.at(2).text()).not.toContain('Custom project URLs');
        expect(cards.at(3).text()).toContain('Custom project URLs');
        expect(wrapper.find('a[href="https://rotur.dev/membership?source=mistwarp"]')).toHaveLength(5);
        expect(wrapper.text()).not.toContain('Your membership');
        expect(wrapper.find('a[href="https://editor.mistwarp.org/"]').length).toBeGreaterThan(0);
        expect(wrapper.text()).not.toContain('project sales fee');
        wrapper.unmount();
    });

test('shows the one Rotur storage allowance and project allowances in the comparison without project sales', async () => {
    const wrapper = await renderPage();
    wrapper.find('button[role="tab"]').at(1)
        .simulate('click');
    expect(wrapper.find('table').text()).not.toContain('Storage for all your projects');
    expect(wrapper.find('table').text()).toContain('Rotur storage, shared with your other Rotur apps');
    expect(wrapper.find('table').text()).toContain('1 GB5 GB15 GB50 GB');
    expect(wrapper.find('a[href="/mystuff?section=uploads"]')).toHaveLength(1);
    wrapper.find('button[role="tab"]').at(2)
        .simulate('click');
    expect(wrapper.find('table').text()).toContain('Project save storage');
    expect(wrapper.find('table').text()).toContain('5 MB25 MB100 MB1 GB');
    expect(wrapper.find('button[role="tab"]')).toHaveLength(3);
    expect(wrapper.text()).not.toContain('Project sales');
    expect(wrapper.text()).not.toContain('Maximum project price');
    wrapper.unmount();
});

test('explains how daily credits pay for Lite using the plan allowances', async () => {
    const wrapper = await renderPage();
    const callout = wrapper.find('section#lite-free');
    const copy = callout.text().replace(/\u00a0/g, ' ');
    expect(copy).toContain('Get Lite free by showing up');
    expect(copy).toContain('At 1 credit a day, 20 days of claims pays for a month of Lite');
    expect(copy).toContain('raises your Rotur storage from 1 GB to 5 GB');
    expect(copy).toContain('fewer than 20 credits when it renews, you go back to Free');
    expect(callout.find('a[href="/wallet"]').text()).toBe('Claim daily credits');
    expect(callout.find('a[href="https://rotur.dev/membership?source=mistwarp"]').text()).toBe('Get Lite with credits');
    const lite = wrapper.find('article').filterWhere(node => node.find('h3').text() === 'Lite');
    expect(lite.find('strong').text()).toBe('20 credits/month');
    expect(lite.find('p').text()).toBe('Free with daily credits, or pay with credits you already have.');
    expect(lite.find('a[href="#lite-free"]').text()).toBe('Free with daily credits');
    expect(wrapper.text()).not.toContain('RC');
    wrapper.unmount();
});

test('leaves out the daily credit note for members above Lite', async () => {
    useUser.mockReturnValue({user: {username: 'Member', subscription: 'Pro'}, login: jest.fn()});
    api.perks.mockResolvedValue({plans, current: plans[3], roturMembershipUrl: 'https://rotur.dev/premium'});
    const wrapper = await renderPage();
    expect(wrapper.find('section#lite-free')).toHaveLength(0);
    expect(wrapper.find('a[href="#lite-free"]')).toHaveLength(0);
    wrapper.unmount();
});

test('marks only the authenticated current membership', async () => {
    useUser.mockReturnValue({user: {username: 'Member', subscription: 'Plus'}, login: jest.fn()});
    api.perks.mockResolvedValue({plans, current: plans[2], roturMembershipUrl: 'https://rotur.dev/premium'});
    const wrapper = await renderPage();
    const selected = wrapper.find('article').filterWhere(node => node.text().includes('Your membership'));
    expect(selected).toHaveLength(1);
    expect(selected.find('h3').text()).toBe('Plus');
    wrapper.unmount();
});

test('picking a power level rebuilds the script and updates the toys', async () => {
    const wrapper = await renderPage();
    const pick = async tier => {
        await act(async () => {
            wrapper.find(`input[value="${tier}"]`).simulate('change');
            await Promise.resolve();
        });
        wrapper.update();
        return mockParse.mock.calls[mockParse.mock.calls.length - 1][0];
    };
    expect(wrapper.find('input[value="Plus"]').prop('checked')).toBe(true);
    const pro = await pick('Pro');
    expect(pro).toContain('set project URL to [/p/star-garden]');
    expect(pro).toContain('make up to (10000) projects');
    expect(wrapper.find('button[aria-pressed=true]').filterWhere(node => node.text() === 'Pro')).toHaveLength(1);
    const plus = await pick('Plus');
    expect(plus).toContain('paint my project');
    expect(plus).not.toContain('set project URL');
    expect(await pick('Free')).not.toContain('paint my project');
    expect(wrapper.find('PerkToys').text()).toContain('7 days to undo a deletion');
    wrapper.unmount();
});

test('starts on the membership someone already has', async () => {
    useUser.mockReturnValue({user: {username: 'Member', subscription: 'Pro'}, login: jest.fn()});
    api.perks.mockResolvedValue({plans, current: plans[3], roturMembershipUrl: 'https://rotur.dev/premium'});
    const wrapper = await renderPage();
    expect(wrapper.find('input[value="Pro"]').prop('checked')).toBe(true);
    wrapper.unmount();
});

test('the branding toy turns a project name into a custom URL', async () => {
    const wrapper = await renderPage();
    wrapper.find('BrandingToy input').at(0)
        .simulate('change', {target: {value: 'Cat vs. Moon!'}});
    expect(wrapper.find('BrandingToy code').text()).toBe('mistwarp.org/p/cat-vs-moon');
    wrapper.unmount();
});

test('renders shared benefit values and icons on cards and in a new comparison group', async () => {
    const perk = {
        id: 'motion',
        label: 'Motion',
        values: [false, false, '5 seconds', '15 seconds'],
        card: 'Motion up to {value}',
        icon: 'https://rotur.dev/motion.svg'
    };
    const groups = [{id: 'new', title: 'Animation', perks: [perk]}];
    const catalog = {tiers: plans.map(plan => plan.tier), apps: [{id: 'mistwarp', groups}]};
    global.fetch.mockResolvedValueOnce({ok: true, json: async () => catalog});
    const wrapper = await renderPage();
    expect(wrapper.find('table').text()).toContain('Motion5 seconds15 seconds');
    const cards = wrapper.find('article').filterWhere(node => node.find('h3').length > 0);
    expect(cards.at(2).text()).toContain('Motion up to 5 seconds');
    expect(wrapper.find('img[src="https://rotur.dev/motion.svg"]')).toHaveLength(3);
    wrapper.unmount();
});
