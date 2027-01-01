export const COSMETIC_TYPES = [
    'overlay', 'profile_overlay', 'background', 'wallpaper', 'nameplate', 'typing_indicator'
] as const;

export type CosmeticType = typeof COSMETIC_TYPES[number];

export type ItemStatus = 'available' | 'gold_top3' | 'event' | 'upcoming' | 'sold_out' | 'vaulted' | 'retired';

export interface ShopItem {
    requiredGold?: number;
    aiLevel?: string;
    createdAt?: number;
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
    discovery?: {collectionId: string; spotlight: string; picks: string[]};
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

const STATUSES: readonly string[] = ['available', 'gold_top3', 'event', 'upcoming', 'sold_out', 'vaulted', 'retired'];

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
        requiredGold: count(raw.required_gold),
        createdAt: count(raw.created_at),
        aiLevel: text(raw.ai_level),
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
    const feature = body.discovery;
    return {
        ...(isRaw(feature) ? {discovery: {
            collectionId: text(feature.collection_id),
            spotlight: text(feature.spotlight),
            picks: Array.isArray(feature.picks) ?
                feature.picks.filter((id): id is string => typeof id === 'string') : []
        }} : {}),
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


export const shopSelection = (store: Storefront): {
    items: ShopItem[];
    creators: Map<string, ShopItem[]>;
    lead: ShopCollection | undefined;
    picks: ShopItem[];
    spotlight: string | undefined;
} => {
    const all = [...store.collections.flatMap(group => group.items), ...store.individuals];
    const byId = new Map(all.map(item => [item.id, item]));
    const items = [...byId.values()].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    const creators = new Map<string, ShopItem[]>();
    for (const item of items) {
        if (!item.creator) continue;
        const group = creators.get(item.creator) ?? [];
        group.push(item);
        creators.set(item.creator, group);
    }
    const feature = store.discovery;
    const lead = feature ?
        store.collections.find(group => group.id === feature.collectionId) :
        leadCollection(store.collections) ?? store.collections[0];
    const picked = new Set<string>();
    const picks = feature ?
        feature.picks.map(id => byId.get(id)).filter((item): item is ShopItem => item?.status === 'available') :
        items.filter(item => {
            if (item.status !== 'available' || (item.creator && picked.has(item.creator))) return false;
            picked.add(item.creator);
            return true;
        }).slice(0, 5);
    const spotlight = feature?.spotlight ?? items.find(item => item.creator)?.creator;
    return {items, creators, lead, picks, spotlight};
};

export interface ShopFilters {
    query: string;
    category: string;
    price: number;
    animated: boolean;
    hideAI: boolean;
    hideOwned: boolean;
    sort: string;
}

export const defaultFilters: ShopFilters = {
    query: '', category: '', price: -1, animated: false, hideAI: false, hideOwned: false, sort: 'new'
};

export const filterItems = (
    items: ShopItem[],
    filters: ShopFilters,
    owned: (item: ShopItem) => boolean,
    collections: ShopCollection[] = []
): ShopItem[] => {
    const query = filters.query.trim().toLowerCase();
    const term = query.replace(/^@/, '');
    const grouped = new Set(term ? collections
        .filter(c => [c.name, c.description].some(word => word.toLowerCase().includes(term)))
        .flatMap(c => c.items.map(item => item.id)) : []);
    const matches = items.filter(item =>
        (!filters.category || item.type === filters.category) &&
        (!filters.animated || item.animated) &&
        (!filters.hideOwned || !owned(item)) &&
        (!filters.hideAI || (item.aiLevel !== 'generated' && item.aiLevel !== 'assisted')) &&
        (filters.price < 0 || (item.status === 'available' &&
            !item.requiredGold && item.viewerPrice <= filters.price)) &&
        (!term || grouped.has(item.id) || [item.name, item.creator, item.description, item.typingText]
            .some(value => value.toLowerCase().includes(term)))
    );
    if (filters.sort === 'price') matches.sort((a, b) => a.viewerPrice - b.viewerPrice);
    if (filters.sort === 'name') matches.sort((a, b) => a.name.localeCompare(b.name));
    return matches;
};
