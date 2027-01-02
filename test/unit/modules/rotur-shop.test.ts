import {expect, jest, test} from '@jest/globals';
import {
    byTypeFirst,
    checkoutUrl,
    fetchStorefront,
    fetchWorn,
    inShop,
    isWearing,
    itemPageUrl,
    normalizeStorefront,
    normalizeWardrobe,
    openCheckout,
    readCheckoutResult,
    defaultFilters,
    filterItems,
    shopSelection,
    shopLayout,
    storeUrl,
    type CheckoutHost
} from '../../../src/modules/rotur-shop';

const item = (id: string, type: string, extra: Record<string, unknown> = {}) => ({
    id, cosmetic_type: type, name: id, price: 10, status: 'available', ...extra
});

const raw = {
    now: 1000,
    owned: ['halo', 7],
    collections: [
        {id: 'moods',
            name: 'Moods',
            featured: false,
            status: 'available',
            created_at: 1,
            items: [item('pwease', 'typing_indicator'), item('sigh', 'typing_indicator')]},
        {id: 'winter',
            name: 'Winter',
            featured: true,
            status: 'available',
            created_at: 5,
            cover_id: 'snow',
            items: [item('snowed_in', 'typing_indicator'), item('snow', 'background'), item('scarf', 'overlay')]},
        {id: 'atmospheres',
            name: 'Atmospheres',
            featured: false,
            status: 'available',
            created_at: 2,
            items: [item('moon', 'background'), item('rain', 'background')]},
        {id: 'ears',
            name: 'Ears',
            featured: true,
            status: 'available',
            created_at: 3,
            items: [item('cat_ears', 'overlay')]},
        {id: 'soon', name: 'Soon', featured: false, status: 'upcoming', created_at: 9, items: []}
    ],
    individuals: [
        item('camp', 'wallpaper'),
        item('typing', 'typing_indicator'),
        item('glow', 'background'),
        item('halo', 'overlay'),
        item('frame', 'profile_overlay'),
        item('bad', 'hat'),
        {name: 'no id'}
    ]
};

test('the storefront keeps only items it can show', () => {
    const storefront = normalizeStorefront(raw);
    expect(storefront.owned).toEqual(['halo']);
    expect(storefront.individuals.map(entry => entry.id)).toEqual(['camp', 'typing', 'glow', 'halo', 'frame']);
    const halo = storefront.individuals[3];
    expect(halo?.viewerPrice).toBe(10);
    expect(normalizeStorefront({individuals: [item('x', 'overlay', {image_url: 'javascript:alert(1)'})]})
        .individuals[0]?.imageUrl).toBe('');
    expect(normalizeStorefront(null)).toEqual(expect.objectContaining({collections: [], individuals: [], owned: []}));
});

test('the shop mirrors the storefront with overlays and backgrounds first', () => {
    const layout = shopLayout(normalizeStorefront(raw));
    expect(layout.lead?.id).toBe('winter');
    expect(layout.lead?.items.map(entry => entry.id)).toEqual(['scarf', 'snow', 'snowed_in']);
    expect(layout.shelves.map(collection => collection.id)).toEqual(['ears', 'atmospheres', 'moods']);
    expect(layout.groups.map(group => group.type))
        .toEqual(['overlay', 'profile_overlay', 'background', 'wallpaper', 'typing_indicator']);
});

test('ordering by type keeps the storefront order within a type', () => {
    const items = normalizeStorefront({
        individuals: [item('b1', 'background'), item('o1', 'overlay'), item('b2', 'background'), item('o2', 'overlay')]
    }).individuals;
    expect(byTypeFirst(items).map(entry => entry.id)).toEqual(['o1', 'o2', 'b1', 'b2']);
});

test('the wardrobe says what is owned and worn', () => {
    const wardrobe = normalizeWardrobe({
        owned_cosmetics: [{id: 'halo'}, {id: 'moon'}, null, {name: 'x'}],
        active_cosmetics: {overlay: {id: 'halo'}, background: null}
    });
    expect([...wardrobe.owned]).toEqual(['halo', 'moon']);
    expect(isWearing(wardrobe, 'halo')).toBe(true);
    expect(isWearing(wardrobe, 'moon')).toBe(false);
    expect(isWearing(null, 'halo')).toBe(false);
});

test('a storefront request with a refused token falls back to signed out', async () => {
    const calls: (string | undefined)[] = [];
    const fetchImpl = (_url: string, init?: RequestInit) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        calls.push(headers.Authorization);
        const ok = !headers.Authorization;
        const body = ok ? raw : {error: 'no'};
        return Promise.resolve({ok, status: ok ? 200 : 401, json: () => Promise.resolve(body)} as unknown as Response);
    };
    const storefront = await fetchStorefront('token', fetchImpl);
    expect(calls).toEqual(['Bearer token', undefined]);
    expect(storefront.collections).toHaveLength(5);
});

test('checkout opens rotur.dev for the MistWarp app at the page origin', () => {
    expect(checkoutUrl('snow day', 'https://mistwarp.org'))
        .toBe('https://rotur.dev/store/checkout/snow%20day' +
            '?app=mistwarp&origin=https%3A%2F%2Fmistwarp.org&affiliate=mistwarp');
});

test('links to the Rotur store name MistWarp as the affiliate', () => {
    expect(storeUrl()).toBe('https://rotur.dev/store?affiliate=mistwarp');
    expect(storeUrl('/gifts')).toBe('https://rotur.dev/store/gifts?affiliate=mistwarp');
    expect(storeUrl('', {view: 'owned'})).toBe('https://rotur.dev/store?view=owned&affiliate=mistwarp');
    expect(itemPageUrl('snow day')).toBe('https://rotur.dev/store/item/snow%20day?affiliate=mistwarp');
});

test('only well formed checkout results are read', () => {
    expect(readCheckoutResult({type: 'rotur:cosmetic', id: 'halo', status: 'bought', who: 'x'}))
        .toEqual({id: 'halo', status: 'bought'});
    for (const message of [null, 'x', {type: 'rotur:cosmetic', id: 'a/b', status: 'bought'},
        {type: 'rotur:cosmetic', id: 'halo', status: 'gifted'}, {type: 'rotur:payment', id: 'halo', status: 'bought'}]) {
        expect(readCheckoutResult(message)).toBeNull();
    }
});

const fakeHost = () => {
    const listeners = new Set<(event: MessageEvent) => void>();
    let tick: (() => void) | null = null;
    const popup = {closed: false} as unknown as Window & {closed: boolean};
    const host: CheckoutHost = {
        origin: 'https://mistwarp.org',
        open: jest.fn(() => popup),
        addEventListener: (_type, listener) => listeners.add(listener),
        removeEventListener: (_type, listener) => listeners.delete(listener),
        setInterval: handler => {
            tick = handler;
            return 1;
        },
        clearInterval: () => {
            tick = null;
        }
    };
    const send = (origin: string, source: unknown, data: unknown) => {
        for (const listener of [...listeners]) listener({origin, source, data} as MessageEvent);
    };
    return {host, popup, listeners, send, tick: () => tick?.()};
};

test('checkout results count only from the rotur.dev window it opened', () => {
    const fake = fakeHost();
    const onResult = jest.fn();
    const onClosed = jest.fn();
    const opened = openCheckout('halo', {onResult, onClosed}, fake.host);
    expect(opened?.window).toBe(fake.popup);
    const message = {type: 'rotur:cosmetic', id: 'halo', status: 'bought'};
    fake.send('https://evil.example', fake.popup, message);
    fake.send('https://rotur.dev', {}, message);
    expect(onResult).not.toHaveBeenCalled();
    fake.send('https://rotur.dev', fake.popup, message);
    expect(onResult).toHaveBeenCalledWith({id: 'halo', status: 'bought'});

    fake.tick();
    expect(onClosed).not.toHaveBeenCalled();
    fake.popup.closed = true;
    fake.tick();
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(fake.listeners.size).toBe(0);
});

test('a blocked popup opens nothing', () => {
    const fake = fakeHost();
    fake.host.open = () => null;
    expect(openCheckout('halo', {onResult: jest.fn(), onClosed: jest.fn()}, fake.host)).toBeNull();
    expect(fake.listeners.size).toBe(0);
});

test('reads what an account wears, one item for each slot', async () => {
    const body = {active_cosmetics: {
        wallpaper: {id: 'stars', cosmetic_type: 'wallpaper', tier: 'rare'},
        overlay: {id: 'halo', cosmetic_type: 'overlay', tier: 'rare', status: 'retired'},
        background: {id: 'stars', cosmetic_type: 'wallpaper'},
        typing_indicator: null
    }};
    const fetchImpl = jest.fn(() => Promise.resolve({
        ok: true, json: () => Promise.resolve(body)
    } as unknown as Response));
    const worn = await fetchWorn('a b', fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith('https://api.rotur.dev/v2/users/a%20b/cosmetics', expect.anything());
    expect(worn.map(entry => [entry.id, inShop(entry)])).toEqual([['halo', false], ['stars', true]]);
});

test('indexes cross-listed items once and preserves discovery, Gold gates and viewer prices', () => {
    const reward = {id: 'stars', creator: 'kit', cosmetic_type: 'overlay', required_gold: 2};
    const paid = {id: 'ears', creator: 'kit', cosmetic_type: 'overlay', price: 25, viewer_price: 10};
    const store = normalizeStorefront({
        discovery: {collection_id: 'gold', picks: ['missing', 'stars'], spotlight: 'kit'},
        individuals: [paid],
        collections: [{id: 'gold', items: [reward]}, {id: 'themes', items: [reward]}]
    });
    const view = shopSelection(store);
    expect(view.lead?.id).toBe('gold');
    expect(view.picks.map(entry => entry.id)).toEqual(['stars']);
    expect(view.creators.get('kit')).toHaveLength(2);
    const filtered = filterItems(view.items, {...defaultFilters, price: 10, query: '@KIT'}, () => false);
    expect(filtered.map(entry => entry.id)).toEqual(['ears']);
    expect(filterItems(view.items, {...defaultFilters, hideOwned: true}, () => true)).toHaveLength(0);
});

test('legacy discovery skips unavailable items and duplicate creators and searches collection titles', () => {
    const cosmetics = [
        item('event', 'overlay', {creator: 'Kit', status: 'event'}),
        item('moon', 'overlay', {creator: 'Kit'}),
        item('sky', 'overlay', {creator: 'Kit'}),
        item('lamp', 'overlay', {creator: 'Pip'})
    ];
    const store = normalizeStorefront({collections: [{id: 'night', name: 'After Dark', items: cosmetics}]});
    const {picks, items} = shopSelection(store);
    expect(picks.map(i => i.id)).toEqual(['moon', 'lamp']);
    const filter = {...defaultFilters, query: 'AFTER DARK'};
    expect(filterItems(items, filter, () => false, store.collections)).toHaveLength(4);
});
