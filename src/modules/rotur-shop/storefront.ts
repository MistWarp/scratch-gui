export const COSMETIC_TYPES = [
    'overlay', 'profile_overlay', 'background', 'wallpaper', 'nameplate', 'typing_indicator'
] as const;

export type CosmeticType = typeof COSMETIC_TYPES[number];

export type ItemStatus = 'available' | 'upcoming' | 'sold_out' | 'vaulted' | 'retired';

export interface ShopItem {
    id: string;
    type: CosmeticType;
    name: string;
    description: string;
    imageUrl: string;
    thumbUrl: string;
    posterUrl: string;
    typingText: string;
    price: number;
    viewerPrice: number;
    memberPrice: number | null;
    proPrice: number | null;
    tier: string;
    creator: string;
    status: ItemStatus;
    stock: number;
    remaining: number | null;
    animated: boolean;
}

export interface ShopCollection {
    id: string;
    name: string;
    description: string;
    coverId: string;
    featured: boolean;
    status: ItemStatus;
    availableFrom: number;
    availableUntil: number;
    createdAt: number;
    items: ShopItem[];
}

export interface Storefront {
    now: number;
    collections: ShopCollection[];
    individuals: ShopItem[];
    owned: string[];
}

type Raw = Record<string, unknown>;

const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const count = (value: unknown, fallback = 0): number => (
    typeof value === 'number' && Number.isFinite(value) ? value : fallback
);
const optionalCount = (value: unknown): number | null => (
    typeof value === 'number' && Number.isFinite(value) ? value : null
);
const httpsUrl = (value: unknown): string => {
    const url = text(value);
    return /^https:\/\//i.test(url) ? url : '';
};

const STATUSES: readonly string[] = ['available', 'upcoming', 'sold_out', 'vaulted', 'retired'];

const asStatus = (value: unknown): ItemStatus => {
    const status = text(value);
    return STATUSES.includes(status) ? status as ItemStatus : 'available';
};

const asType = (value: unknown): CosmeticType | null => {
    const type = text(value);
    return (COSMETIC_TYPES as readonly string[]).includes(type) ? type as CosmeticType : null;
};

export const normalizeItem = (raw: unknown): ShopItem | null => {
    if (!isRaw(raw)) return null;
    const id = text(raw.id);
    const type = asType(raw.cosmetic_type);
    if (!id || !type) return null;
    const price = Math.max(0, count(raw.price));
    return {
        id,
        type,
        name: text(raw.name) || id,
        description: text(raw.description),
        imageUrl: httpsUrl(raw.image_url),
        thumbUrl: httpsUrl(raw.thumb_url),
        posterUrl: httpsUrl(raw.poster_url),
        typingText: text(raw.typing_text),
        price,
        viewerPrice: Math.max(0, count(raw.viewer_price, price)),
        memberPrice: optionalCount(raw.member_price),
        proPrice: optionalCount(raw.pro_price),
        tier: text(raw.tier),
        creator: text(raw.creator),
        status: asStatus(raw.status),
        stock: count(raw.stock),
        remaining: optionalCount(raw.remaining),
        animated: raw.animated === true
    };
};

const normalizeItems = (raw: unknown): ShopItem[] => {
    if (!Array.isArray(raw)) return [];
    const items: ShopItem[] = [];
    for (const entry of raw) {
        const item = normalizeItem(entry);
        if (item) items.push(item);
    }
    return items;
};

const normalizeCollection = (raw: unknown): ShopCollection | null => {
    if (!isRaw(raw)) return null;
    const id = text(raw.id);
    if (!id) return null;
    return {
        id,
        name: text(raw.name) || id,
        description: text(raw.description),
        coverId: text(raw.cover_id),
        featured: raw.featured === true,
        status: asStatus(raw.status),
        availableFrom: count(raw.available_from),
        availableUntil: count(raw.available_until),
        createdAt: count(raw.created_at),
        items: normalizeItems(raw.items)
    };
};

export const normalizeStorefront = (raw: unknown): Storefront => {
    const body = isRaw(raw) ? raw : {};
    const collections: ShopCollection[] = [];
    if (Array.isArray(body.collections)) {
        for (const entry of body.collections) {
            const collection = normalizeCollection(entry);
            if (collection) collections.push(collection);
        }
    }
    return {
        now: count(body.now, Date.now()),
        collections,
        individuals: normalizeItems(body.individuals),
        owned: Array.isArray(body.owned) ? body.owned.filter((id): id is string => typeof id === 'string') : []
    };
};

const TYPE_RANK: Record<CosmeticType, number> = {
    overlay: 0,
    profile_overlay: 1,
    background: 2,
    wallpaper: 3,
    nameplate: 4,
    typing_indicator: 5
};

export const typeRank = (type: CosmeticType): number => TYPE_RANK[type];

export const byTypeFirst = (items: readonly ShopItem[]): ShopItem[] => items
    .map((item, index) => ({item, index}))
    .sort((left, right) => (typeRank(left.item.type) - typeRank(right.item.type)) || (left.index - right.index))
    .map(entry => entry.item);

export const mainType = (collection: ShopCollection): CosmeticType | null => {
    const tally = new Map<CosmeticType, number>();
    for (const item of collection.items) tally.set(item.type, (tally.get(item.type) ?? 0) + 1);
    let best: CosmeticType | null = null;
    let bestCount = 0;
    for (const [type, total] of tally) {
        if (total > bestCount || (total === bestCount && best !== null && typeRank(type) < typeRank(best))) {
            best = type;
            bestCount = total;
        }
    }
    return best;
};

export const leadCollection = (collections: readonly ShopCollection[]): ShopCollection | null => {
    let lead: ShopCollection | null = null;
    for (const collection of collections) {
        if (!collection.featured) continue;
        if (collection.status === 'available' && collection.items.length === 0) continue;
        if (!lead || collection.createdAt > lead.createdAt) lead = collection;
    }
    return lead;
};

export const coverItem = (collection: ShopCollection): ShopItem | null => (
    collection.items.find(item => item.id === collection.coverId) ?? collection.items[0] ?? null
);

export interface TypeGroup {
    type: CosmeticType;
    items: ShopItem[];
}

export interface ShopLayout {
    lead: ShopCollection | null;
    shelves: ShopCollection[];
    groups: TypeGroup[];
}

export const shopLayout = (storefront: Storefront): ShopLayout => {
    const ordered = (collection: ShopCollection): ShopCollection => ({
        ...collection,
        items: byTypeFirst(collection.items)
    });
    const lead = leadCollection(storefront.collections);
    const shelves = storefront.collections
        .filter(collection => collection !== lead && collection.items.length > 0)
        .map((collection, index) => ({collection, index, rank: mainType(collection)}))
        .sort((left, right) => {
            const leftRank = left.rank === null ? COSMETIC_TYPES.length : typeRank(left.rank);
            const rightRank = right.rank === null ? COSMETIC_TYPES.length : typeRank(right.rank);
            return (leftRank - rightRank) || (left.index - right.index);
        })
        .map(entry => ordered(entry.collection));
    const groups: TypeGroup[] = [];
    for (const type of COSMETIC_TYPES) {
        const items = storefront.individuals.filter(item => item.type === type);
        if (items.length) groups.push({type, items});
    }
    return {lead: lead ? ordered(lead) : null, shelves, groups};
};

export const isVideoType = (type: CosmeticType): boolean => type === 'background' || type === 'wallpaper';

export const stillOf = (item: ShopItem): string => (
    isVideoType(item.type) ? item.posterUrl : item.thumbUrl || item.imageUrl
);
