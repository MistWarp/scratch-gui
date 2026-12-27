import {storeExtensionId, storeExtensionVersion} from '../extension-trust';

interface Credit {
    name: string;
    link: string | null;
}

interface CatalogItem {
    extensionId: string;
    source: string;
    name: unknown;
    description: unknown;
    credits: Credit[];
    tags: string[];
    keywords: string[];
    permissions: string[];
    extensionURL?: string;
    iconURL?: string | null;
    docsURI?: string | null;
    sampleURI?: string | null;
    storeId?: string;
    version?: string;
    votes?: number;
    voted?: boolean;
    projects?: number;
    updated?: number;
}

interface GalleryCredit {
    name: string;
    link?: string;
}

interface GalleryExtension {
    id: string;
    slug: string;
    name: string;
    description: string;
    nameTranslations?: Record<string, string>;
    descriptionTranslations?: Record<string, string>;
    image?: string;
    featured?: boolean;
    docs?: boolean;
    samples?: string[];
    by?: GalleryCredit[];
    original?: GalleryCredit[];
}

interface StoreListing {
    id: string;
    blockId: string;
    name: string;
    description: string;
    author: string;
    version: string;
    url: string;
    image: string;
    tags: string[];
    permissions?: string[];
    votes: number;
    voted?: boolean;
    projects: number;
    updated: number;
}

interface ProjectEntry {
    id: string;
    url: string | null;
    status: string;
}

type ItemState = 'available' | 'added' | 'taken';

interface Row<Entry extends ProjectEntry> {
    key: string;
    item: CatalogItem | null;
    entry: Entry | null;
}

interface Group<Entry extends ProjectEntry> {
    name: string;
    rows: Row<Entry>[];
}

const TURBOWARP = 'https://extensions.turbowarp.org';
const MISTIUM = 'https://extensions.mistium.com';
const PAGE_SIZE = 100;
const MAX_PAGES = 20;
const SOURCES = ['scratch', 'community', 'mistwarp', 'turbowarp'];

const galleryItem = (extension: GalleryExtension, locale: string) => ({
    extensionId: extension.id,
    name: extension.nameTranslations?.[locale] ?? extension.name,
    description: extension.descriptionTranslations?.[locale] ?? extension.description,
    credits: [...(extension.by ?? []), ...(extension.original ?? [])]
        .map(({name, link}) => ({name, link: link ?? null})),
    keywords: [],
    permissions: []
});

const sampleAddress = (extension: GalleryExtension, base: string, editorUrl: string): string | null => {
    const sample = extension.samples?.[0];
    return sample ? `${editorUrl}?project_url=${base}/samples/${encodeURIComponent(sample)}.sb3` : null;
};

const turboWarpItems = (extensions: GalleryExtension[], locale: string, editorUrl: string): CatalogItem[] => (
    extensions.map(extension => ({
        ...galleryItem(extension, locale),
        source: 'turbowarp',
        tags: ['turbowarp'],
        extensionURL: `${TURBOWARP}/${extension.slug}.js`,
        iconURL: extension.image ? `${TURBOWARP}/${extension.image}` : null,
        docsURI: extension.docs ? `${TURBOWARP}/${extension.slug}` : null,
        sampleURI: sampleAddress(extension, TURBOWARP, editorUrl)
    }))
);

const mistiumItems = (extensions: GalleryExtension[], locale: string, editorUrl: string): CatalogItem[] => (
    extensions.filter(extension => extension.featured).map(extension => ({
        ...galleryItem(extension, locale),
        source: 'community',
        tags: ['community'],
        extensionURL: `${MISTIUM}/featured/${extension.name}.js`,
        iconURL: extension.image ? `${MISTIUM}/${extension.image}` : null,
        docsURI: null,
        sampleURI: sampleAddress(extension, 'https://extensions-mistium.pages.dev', editorUrl)
    }))
);

const storeItem = (listing: StoreListing): CatalogItem => ({
    extensionId: listing.blockId,
    source: 'community',
    name: listing.name,
    description: listing.description,
    credits: [{name: listing.author, link: null}],
    tags: ['community'],
    keywords: listing.tags,
    permissions: listing.permissions ?? [],
    extensionURL: listing.url,
    iconURL: listing.image || null,
    storeId: listing.id,
    version: listing.version,
    votes: listing.votes,
    voted: listing.voted ?? false,
    projects: listing.projects,
    updated: listing.updated
});

const loadStoreItems = async (
    get: (path: string) => Promise<{extensions: StoreListing[]; total: number}>
): Promise<CatalogItem[]> => {
    const found: StoreListing[] = [];
    for (let page = 0; page < MAX_PAGES; page++) {
        const {extensions, total} = await get(`/extensions?limit=${String(PAGE_SIZE)}&offset=${String(found.length)}`);
        found.push(...extensions);
        if (!extensions.length || found.length >= total) break;
    }
    return found.map(storeItem);
};

const isNewerVersion = (version: string, than: string): boolean => {
    const [left, right] = [version, than].map(value => value.split('.').map(Number)) as [number[], number[]];
    for (let part = 0; part < Math.max(left.length, right.length); part++) {
        const difference = (left[part] ?? 0) - (right[part] ?? 0);
        if (difference) return difference > 0;
    }
    return false;
};

const isSameExtension = (item: CatalogItem, entry: ProjectEntry): boolean => {
    if (item.extensionId !== entry.id) return false;
    if (!item.extensionURL || !entry.url) return !item.extensionURL && !entry.url;
    if (item.extensionURL === entry.url) return true;
    const storeId = storeExtensionId(entry.url);
    if (storeId) return storeId === item.storeId;
    return item.source === 'community' && entry.url.startsWith(`${MISTIUM}/`);
};

const itemState = (item: CatalogItem, entries: ProjectEntry[]): ItemState => {
    const entry = entries.find(({id, status}) => id === item.extensionId && status === 'loaded');
    if (!entry) return 'available';
    return isSameExtension(item, entry) ? 'added' : 'taken';
};

const itemOfEntry = (entry: ProjectEntry, items: CatalogItem[]): CatalogItem | null => (
    items.find(item => isSameExtension(item, entry)) ?? null
);

const updateFor = (entry: ProjectEntry, items: CatalogItem[]): CatalogItem | null => {
    const version = storeExtensionVersion(entry.url);
    const item = version && entry.status === 'loaded' ? itemOfEntry(entry, items) : null;
    if (!item?.version || !version || storeExtensionId(item.extensionURL) !== item.storeId) return null;
    return isNewerVersion(item.version, version) ? item : null;
};

const byUse = (a: CatalogItem, b: CatalogItem): number => (
    (b.votes ?? 0) - (a.votes ?? 0) || (b.projects ?? 0) - (a.projects ?? 0)
);

const groupRows = <Entry extends ProjectEntry>(
    items: CatalogItem[], entries: Entry[]
): Group<Entry>[] => {
    const entryOf = (item: CatalogItem) => entries.find(entry => isSameExtension(item, entry)) ?? null;
    const used = entries.map(entry => ({key: `project:${entry.id}`, item: itemOfEntry(entry, items), entry}));
    const listed = SOURCES.map(source => {
        const found = items.filter(item => item.source === source);
        if (source === 'community') found.sort(byUse);
        return {
            name: source,
            rows: found.map(item => ({
                key: `${source}:${item.storeId ?? item.extensionURL ?? item.extensionId}`, item, entry: entryOf(item)
            }))
        };
    });
    return [{name: 'project', rows: used}, ...listed];
};

const searchRows = <Entry extends ProjectEntry>(
    items: CatalogItem[], entries: Entry[], rankOf: (found: CatalogItem | Entry) => number
): Group<Entry>[] => {
    const [project, ...listed] = groupRows(items, entries) as [Group<Entry>, ...Group<Entry>[]];
    const found = [...project.rows.filter(({item}) => !item), ...listed.flatMap(({rows}) => rows)]
        .flatMap(row => {
            const candidate = row.item ?? row.entry;
            const rank = candidate ? rankOf(candidate) : -1;
            return rank < 0 ? [] : [{row, rank}];
        })
        .sort((a, b) => a.rank - b.rank);
    return [{name: 'results', rows: found.map(({row}) => row)}];
};

export {groupRows, itemOfEntry, itemState, loadStoreItems, mistiumItems, searchRows, turboWarpItems, updateFor};
export type {CatalogItem, Group, ItemState, ProjectEntry, Row};
