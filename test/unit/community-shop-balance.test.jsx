import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter} from 'react-router-dom';

import {allowWallet, claimDailyCredits, getDailyWait, getWallet} from '../../src/lib/rotur/wallet.js';
import ShopBalance from '../../src/community/components/ShopBalance.jsx';

jest.mock('../../src/lib/rotur/wallet.js', () => ({
    allowWallet: jest.fn(),
    claimDailyCredits: jest.fn(),
    getDailyWait: jest.fn(),
    getWallet: jest.fn()
}));

const flush = async wrapper => {
    await act(async () => {
        for (let i = 0; i < 4; i++) await Promise.resolve();
    });
    wrapper.update();
};

const render = async (props = {username: 'kit'}) => {
    const wrapper = mount(
        <MemoryRouter future={{v7_startTransition: true, v7_relativeSplatPath: true}}>
            <ShopBalance {...props} />
        </MemoryRouter>
    );
    await flush(wrapper);
    return wrapper;
};

const button = (wrapper, label) => wrapper.find('button').filterWhere(node => node.text().includes(label));

describe('ShopBalance', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        getWallet.mockResolvedValue({allowed: true, balance: 42.5, transactions: []});
        getDailyWait.mockResolvedValue(0);
    });

    test('renders nothing when signed out', async () => {
        const wrapper = await render({username: ''});
        expect(wrapper.html()).toBe('');
        expect(getWallet).not.toHaveBeenCalled();
    });

    test('shows the balance and claims daily credits', async () => {
        claimDailyCredits.mockResolvedValue({claimed: true});
        const wrapper = await render();
        expect(wrapper.text()).toContain('42.5 credits');
        expect(wrapper.find('a[href="/wallet"]').exists()).toBe(true);
        getWallet.mockResolvedValue({allowed: true, balance: 45.5, transactions: []});
        await act(async () => {
            button(wrapper, 'Claim daily credits').simulate('click');
        });
        await flush(wrapper);
        expect(claimDailyCredits).toHaveBeenCalledTimes(1);
        expect(wrapper.text()).toContain('Daily credits claimed.');
        expect(wrapper.text()).toContain('45.5 credits');
        expect(button(wrapper, 'Claim again in 24h').prop('disabled')).toBe(true);
    });

    test('waits out the daily cooldown', async () => {
        getDailyWait.mockResolvedValue(3 * 60 * 60 * 1000);
        const wrapper = await render();
        expect(button(wrapper, 'Claim again in 3h').prop('disabled')).toBe(true);
    });

    test('asks to show the balance when Rotur has not shared it', async () => {
        getWallet.mockResolvedValueOnce({allowed: false, balance: null, transactions: []});
        allowWallet.mockResolvedValue(true);
        const wrapper = await render();
        await act(async () => {
            button(wrapper, 'Show my balance').simulate('click');
        });
        await flush(wrapper);
        expect(allowWallet).toHaveBeenCalledTimes(1);
        expect(wrapper.text()).toContain('42.5 credits');
    });

    test('refetches after a purchase', async () => {
        const wrapper = await render();
        getWallet.mockResolvedValue({allowed: true, balance: 2.5, transactions: []});
        wrapper.setProps({children: <ShopBalance
            username="kit"
            refresh={1}
        />});
        await flush(wrapper);
        expect(wrapper.text()).toContain('2.5 credits');
    });
});
