import {
    COSMETIC_TYPES, normalizeItem, normalizeStorefront, type CosmeticType, type ShopItem, type Storefront
} from './storefront';

export const ROTUR_API = 'https://api.rotur.dev';

export interface Wardrobe {
    owned: Set<string>;
    wearing: Map<CosmeticType, string>;
}

export class ShopRequestError extends Error {
    readonly status: number;

    constructor (status: number) {
        super(`Rotur answered ${String(status)}`);
        this.name = 'ShopRequestError';
        this.status = status;
    }
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const getJson = async (path: string, token: string | null, fetchImpl: Fetch): Promise<unknown> => {
    const response = await fetchImpl(`${ROTUR_API}${path}`, {
        headers: token ? {Authorization: `Bearer ${token}`} : {}
    });
    if (!response.ok) throw new ShopRequestError(response.status);
    return response.json() as Promise<unknown>;
};

export const fetchStorefront = async (token: string | null, fetchImpl: Fetch = fetch): Promise<Storefront> => {
    try {
        return normalizeStorefront(await getJson('/v3/cosmetics/storefront', token, fetchImpl));
    } catch (error) {
        if (token && error instanceof ShopRequestError && error.status === 401) {
            return normalizeStorefront(await getJson('/v3/cosmetics/storefront', null, fetchImpl));
        }
        throw error;
    }
};

const idOf = (entry: unknown): string => {
    if (typeof entry !== 'object' || entry === null) return '';
    const id = (entry as Record<string, unknown>).id;
    return typeof id === 'string' ? id : '';
};

export const normalizeWardrobe = (raw: unknown): Wardrobe => {
    const body = typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : {};
    const owned = new Set<string>();
    if (Array.isArray(body.owned_cosmetics)) {
        for (const entry of body.owned_cosmetics) {
            const id = idOf(entry);
            if (id) owned.add(id);
        }
    }
    const wearing = new Map<CosmeticType, string>();
    const active = body.active_cosmetics;
    if (typeof active === 'object' && active !== null) {
        for (const [type, entry] of Object.entries(active as Record<string, unknown>)) {
            const id = idOf(entry);
            if (id) wearing.set(type as CosmeticType, id);
        }
    }
    return {owned, wearing};
};

export const fetchWardrobe = async (token: string, fetchImpl: Fetch = fetch): Promise<Wardrobe> => (
    normalizeWardrobe(await getJson('/v3/cosmetics/mine', token, fetchImpl))
);

export const isWearing = (wardrobe: Wardrobe | null, id: string): boolean => {
    if (!wardrobe) return false;
    for (const worn of wardrobe.wearing.values()) {
        if (worn === id) return true;
    }
    return false;
};

export const normalizeWorn = (raw: unknown): ShopItem[] => {
    const body = typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : {};
    const active = body.active_cosmetics;
    if (typeof active !== 'object' || active === null) return [];
    const slots = active as Record<string, unknown>;
    const worn: ShopItem[] = [];
    for (const type of COSMETIC_TYPES) {
        const item = normalizeItem(slots[type]);
        if (item?.type === type) worn.push(item);
    }
    return worn;
};

export const fetchWorn = async (username: string, fetchImpl: Fetch = fetch): Promise<ShopItem[]> => (
    normalizeWorn(await getJson(`/v2/users/${encodeURIComponent(username)}/cosmetics`, null, fetchImpl))
);

export const inShop = (item: ShopItem): boolean => (
    item.tier !== '' && item.status !== 'retired' && item.status !== 'vaulted' && !item.id.startsWith('custom')
);
