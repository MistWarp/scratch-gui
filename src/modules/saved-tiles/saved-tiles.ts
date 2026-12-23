import {local, type Store} from '../storage';
import {keepTiles, tileIds, type TileTree} from '../tile-layout';

type SavedTab = Record<string, unknown>;

interface TabGroup<Tab> {
    activeKey: string | null;
    id: string;
    previewKey: string | null;
    tabs: Tab[];
}

interface TiledLayout<Tab> {
    focused: string;
    groups: TabGroup<Tab>[];
    tree: TileTree;
}

interface SavedGroup {
    active: number;
    id: string;
    preview: number;
    tabs: SavedTab[];
}

interface SavedLayout {
    focused: string;
    groups: SavedGroup[];
    key: string;
    tree: TileTree;
}

const STORAGE_KEY = 'mw:code-mode:layouts';
const MAX_LAYOUTS = 30;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isTree = (value: unknown): value is TileTree => {
    if (typeof value === 'string') return true;
    if (!isRecord(value) || !Array.isArray(value.children) || !Array.isArray(value.sizes)) return false;
    const sizes: unknown[] = value.sizes;
    return (value.direction === 'row' || value.direction === 'column') &&
        value.children.length > 1 && value.children.length === sizes.length &&
        sizes.every(size => typeof size === 'number' && size > 0 && size <= 1) &&
        value.children.every(isTree);
};

const isGroup = (value: unknown): value is SavedGroup => isRecord(value) && typeof value.id === 'string' &&
    typeof value.active === 'number' && typeof value.preview === 'number' &&
    Array.isArray(value.tabs) && value.tabs.every(isRecord);

const isLayout = (value: unknown): value is SavedLayout => {
    if (!isRecord(value) || typeof value.key !== 'string' || typeof value.focused !== 'string') return false;
    if (!Array.isArray(value.groups) || !value.groups.every(isGroup) || !isTree(value.tree)) return false;
    const ids = tileIds(value.tree);
    return new Set(ids).size === ids.length && ids.length === value.groups.length &&
        value.groups.every(({id}) => ids.includes(id));
};

const readLayouts = (store: Store): SavedLayout[] => {
    const saved = store.readJSON(STORAGE_KEY);
    return Array.isArray(saved) ? saved.filter(isLayout) : [];
};

const rememberLayout = <Tab extends {key: string}>(
    key: string,
    layout: TiledLayout<Tab>,
    describe: (tab: Tab) => SavedTab | null,
    store: Store = local
): void => {
    const groups = layout.groups.map(({activeKey, id, previewKey, tabs}) => {
        const kept = tabs.flatMap(tab => {
            const saved = describe(tab);
            return saved ? [{key: tab.key, saved}] : [];
        });
        return {
            active: kept.findIndex(tab => tab.key === activeKey),
            id,
            preview: kept.findIndex(tab => tab.key === previewKey),
            tabs: kept.map(({saved}) => saved)
        };
    });
    const others = readLayouts(store).filter(saved => saved.key !== key);
    const next = {focused: layout.focused, groups, key, tree: layout.tree};
    store.writeJSON(STORAGE_KEY, [next, ...others].slice(0, MAX_LAYOUTS));
};

const recallLayout = <Tab extends {key: string}>(
    key: string,
    locate: (saved: SavedTab) => Tab | null,
    store: Store = local
): TiledLayout<Tab> | null => {
    const saved = readLayouts(store).find(layout => layout.key === key);
    if (!saved) return null;
    const groups = saved.groups.flatMap(({active, id, preview, tabs}) => {
        const found = tabs.map(locate);
        const unique = new Map(found.flatMap(tab => (tab ? [[tab.key, tab] as const] : [])));
        const [first] = unique.keys();
        if (first === undefined) return [];
        return [{
            activeKey: found[active]?.key ?? first,
            id,
            previewKey: found[preview]?.key ?? null,
            tabs: Array.from(unique.values())
        }];
    });
    const [first] = groups;
    const tree = keepTiles(saved.tree, groups.map(({id}) => id));
    if (!first || !tree) return null;
    const focused = groups.some(({id}) => id === saved.focused) ? saved.focused : first.id;
    return {focused, groups, tree};
};

export {recallLayout, rememberLayout, type SavedTab, type TabGroup, type TiledLayout};
