import React from 'react';
import {act} from 'react-dom/test-utils';
import {mount} from 'enzyme';
import {MemoryRouter, Route, Routes, useLocation, useNavigationType} from 'react-router-dom';

import {fetchStorefront, fetchWardrobe, openCheckout} from '../../src/modules/rotur-shop';
import {ensureScopes} from '../../src/lib/rotur/client.js';
import Shop from '../../src/community/pages/Shop.jsx';

jest.mock('../../src/community/UserContext.jsx', () => {
    const state = {user: {username: 'kit'}, loading: false};
    return {useUser: () => state};
});
jest.mock('../../src/lib/rotur/client.js', () => ({ensureScopes: jest.fn()}));
jest.mock('../../src/lib/rotur/identity.js', () => ({getRoturToken: () => 'token'}));
jest.mock('../../src/community/components/ShopBalance.jsx', () => () => null);
jest.mock('../../src/community/components/ShopPreview.jsx', () => ({
    __esModule: true,
    default: () => <span />,
    ShopItemStage: () => <span />,
    useLivePreview: () => ({live: false, handlers: {}})
}));
jest.mock('../../src/community/rotur.js', () => ({profile: () => Promise.resolve({display_name: 'Kit'})}));
jest.mock('../../src/modules/rotur-shop', () => {
    const actual = jest.requireActual('../../src/modules/rotur-shop');
    return {...actual, fetchStorefront: jest.fn(), fetchWardrobe: jest.fn(), openCheckout: jest.fn()};
});

const {normalizeStorefront} = jest.requireActual('../../src/modules/rotur-shop');

const storefront = normalizeStorefront({
    owned: ['halo'],
    collections: [],
    individuals: [
        {id: 'halo', cosmetic_type: 'overlay', name: 'Halo', price: 10, status: 'available'},
        {id: 'moon', cosmetic_type: 'background', name: 'Moon', price: 50, status: 'available'}
    ]
});

let probe = {};
const Probe = () => {
    const location = useLocation();
    probe = {search: location.search, type: useNavigationType()};
    return null;
};

const flush = async wrapper => {
    await act(async () => {
        for (let i = 0; i < 6; i++) await Promise.resolve();
    });
    wrapper.update();
};

const render = async () => {
    const wrapper = mount(
        <MemoryRouter
            initialEntries={['/', '/shop']}
            initialIndex={1}
            future={{v7_startTransition: true, v7_relativeSplatPath: true}}
        >
            <Routes>
                <Route
                    path="/shop"
                    element={<><Shop /><Probe /></>}
                />
                <Route
                    path="/"
                    element={<Probe />}
                />
            </Routes>
        </MemoryRouter>
    );
    await flush(wrapper);
    return wrapper;
};

const card = (wrapper, name) => wrapper.find('li button').filterWhere(node => node.text().includes(name));
const button = (wrapper, label) => wrapper.find('button').filterWhere(node => node.text() === label);

describe('Shop page', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        fetchStorefront.mockResolvedValue(storefront);
        ensureScopes.mockResolvedValue(false);
    });

    test('marks what the storefront says is owned without cosmetics:view', async () => {
        const wrapper = await render();
        expect(card(wrapper, 'Halo').text()).toContain('Owned');
        expect(card(wrapper, 'Moon').text()).toContain('50 credits');
        expect(fetchWardrobe).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    test('every link to the Rotur store names MistWarp as the affiliate', async () => {
        const wrapper = await render();
        const links = () => wrapper.find('a[target="_blank"]').map(node => new URL(node.prop('href')));
        const seen = links();
        button(wrapper, 'Your items').simulate('click');
        await flush(wrapper);
        seen.push(...links());
        card(wrapper, 'Halo').simulate('click');
        await flush(wrapper);
        seen.push(...links());
        expect(new Set(seen.map(url => url.pathname)))
            .toEqual(new Set(['/store', '/store/gifts', '/store/item/halo']));
        expect(seen.some(url => url.searchParams.get('view') === 'owned')).toBe(true);
        expect(seen.every(url => url.searchParams.get('affiliate') === 'mistwarp')).toBe(true);
        wrapper.unmount();
    });

    test('keeps a purchase marked after the wardrobe reloads', async () => {
        let handlers = null;
        openCheckout.mockImplementation((id, next) => {
            handlers = next;
            return {window: {}, stop: jest.fn()};
        });
        const wrapper = await render();
        card(wrapper, 'Moon').simulate('click');
        await flush(wrapper);
        button(wrapper, 'Buy on rotur.dev').simulate('click');
        expect(openCheckout).toHaveBeenCalledWith('moon', expect.any(Object), expect.any(Object));
        await act(async () => {
            handlers.onResult({id: 'moon', status: 'bought'});
            handlers.onClosed();
        });
        await flush(wrapper);
        expect(wrapper.text()).toContain('Moon is yours.');
        expect(card(wrapper, 'Moon').text()).toContain('Owned');
        expect(button(wrapper, 'Wear it on rotur.dev').exists()).toBe(true);
        wrapper.unmount();
    });

    test('marks a worn item even before the wardrobe catches up', async () => {
        let handlers = null;
        openCheckout.mockImplementation((id, next) => {
            handlers = next;
            return {window: {}, stop: jest.fn()};
        });
        const wrapper = await render();
        card(wrapper, 'Halo').simulate('click');
        await flush(wrapper);
        button(wrapper, 'Wear it on rotur.dev').simulate('click');
        await act(async () => {
            handlers.onResult({id: 'halo', status: 'worn'});
        });
        await flush(wrapper);
        expect(card(wrapper, 'Halo').text()).toContain('Wearing');
        wrapper.unmount();
    });

    test('closing an item opened from the grid goes back instead of stacking history', async () => {
        const wrapper = await render();
        card(wrapper, 'Moon').simulate('click');
        await flush(wrapper);
        expect(probe.search).toBe('?item=moon');
        expect(probe.type).toBe('PUSH');
        wrapper.find('button[aria-label="Close"]').simulate('click');
        await flush(wrapper);
        expect(probe.search).toBe('');
        expect(probe.type).toBe('POP');
        wrapper.unmount();
    });
});
