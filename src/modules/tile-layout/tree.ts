type TileDirection = 'column' | 'row';
type TileSide = 'bottom' | 'end' | 'start' | 'top';
type TileArrangement = 'columns' | 'grid' | 'rows';

interface TileBranch {
    children: TileTree[];
    direction: TileDirection;
    sizes: number[];
}

type TileTree = TileBranch | string;

interface TileRect {
    height: number;
    start: number;
    top: number;
    width: number;
}

interface TileDivider {
    direction: TileDirection;
    index: number;
    key: string;
    path: number[];
    rect: TileRect;
    within: TileRect;
}

const MIN_SHARE = 0.1;

const branchOf = (direction: TileDirection, children: TileTree[]): TileTree => {
    const [only] = children;
    if (children.length === 1 && only !== undefined) return only;
    return {children, direction, sizes: children.map(() => 1 / children.length)};
};

const joined = (direction: TileDirection, parts: {node: TileTree; size: number}[]): TileTree | null => {
    const [first] = parts;
    if (!first) return null;
    if (parts.length === 1) return first.node;
    const total = parts.reduce((sum, {size}) => sum + size, 0);
    const flat = parts.flatMap(({node, size}) => (typeof node === 'string' || node.direction !== direction ?
        [{node, size}] :
        node.children.map((child, index) => ({node: child, size: size * (node.sizes[index] ?? 0)}))));
    return {
        children: flat.map(({node}) => node),
        direction,
        sizes: flat.map(({size}) => size / total)
    };
};

const mapBranch = (branch: TileBranch, change: (child: TileTree) => TileTree | null): TileTree | null =>
    joined(branch.direction, branch.children.flatMap((child, index) => {
        const node = change(child);
        return node === null ? [] : [{node, size: branch.sizes[index] ?? 0}];
    }));

const tileIds = (tree: TileTree): string[] => (typeof tree === 'string' ? [tree] : tree.children.flatMap(tileIds));

const keepTiles = (tree: TileTree, ids: readonly string[]): TileTree | null => {
    if (typeof tree === 'string') return ids.includes(tree) ? tree : null;
    if (tileIds(tree).every(id => ids.includes(id))) return tree;
    return mapBranch(tree, child => keepTiles(child, ids));
};

const insertTile = (tree: TileTree, besideId: string, newId: string, side: TileSide): TileTree => {
    if (typeof tree === 'string') {
        if (tree !== besideId) return tree;
        const direction = side === 'top' || side === 'bottom' ? 'column' : 'row';
        return branchOf(direction, side === 'top' || side === 'start' ? [newId, tree] : [tree, newId]);
    }
    return mapBranch(tree, child => insertTile(child, besideId, newId, side)) ?? tree;
};

const arrangeTiles = (ids: string[], arrangement: TileArrangement): TileTree => {
    if (arrangement !== 'grid') return branchOf(arrangement === 'rows' ? 'column' : 'row', ids);
    const across = Math.ceil(Math.sqrt(ids.length));
    const rows: TileTree[] = [];
    for (let from = 0; from < ids.length; from += across) rows.push(branchOf('row', ids.slice(from, from + across)));
    return branchOf('column', rows);
};

const WHOLE: TileRect = {height: 1, start: 0, top: 0, width: 1};

const partOf = (rect: TileRect, direction: TileDirection, from: number, share: number): TileRect => (
    direction === 'row' ?
        {...rect, start: rect.start + (rect.width * from), width: rect.width * share} :
        {...rect, top: rect.top + (rect.height * from), height: rect.height * share}
);

const measureTiles = (tree: TileTree): {dividers: TileDivider[]; tiles: Map<string, TileRect>} => {
    const dividers: TileDivider[] = [];
    const tiles = new Map<string, TileRect>();
    const visit = (node: TileTree, rect: TileRect, path: number[]) => {
        if (typeof node === 'string') {
            tiles.set(node, rect);
            return;
        }
        let from = 0;
        node.children.forEach((child, index) => {
            const share = node.sizes[index] ?? 0;
            visit(child, partOf(rect, node.direction, from, share), [...path, index]);
            from += share;
            if (index === node.children.length - 1) return;
            dividers.push({
                direction: node.direction,
                index,
                key: [...path, index].join('.'),
                path,
                rect: partOf(rect, node.direction, from, 0),
                within: rect
            });
        });
    };
    visit(tree, WHOLE, []);
    return {dividers, tiles};
};

const moveDivider = (tree: TileTree, path: number[], index: number, position: number): TileTree => {
    if (typeof tree === 'string') return tree;
    const [step, ...rest] = path;
    if (step !== undefined) {
        const child = tree.children[step];
        if (child === undefined) return tree;
        const next = moveDivider(child, rest, index, position);
        if (next === child) return tree;
        return {...tree, children: tree.children.map((item, at) => (at === step ? next : item))};
    }
    const first = tree.sizes[index];
    const second = tree.sizes[index + 1];
    if (first === undefined || second === undefined || !Number.isFinite(position)) return tree;
    const before = tree.sizes.slice(0, index).reduce((sum, size) => sum + size, 0);
    const both = first + second;
    const least = Math.min(MIN_SHARE, both / 2);
    const size = Math.min(both - least, Math.max(least, position - before));
    if (size === first) return tree;
    const sizes = tree.sizes.map((item, at) => {
        if (at === index) return size;
        return at === index + 1 ? both - size : item;
    });
    return {...tree, sizes};
};

export {
    arrangeTiles,
    insertTile,
    keepTiles,
    measureTiles,
    moveDivider,
    tileIds,
    type TileArrangement,
    type TileBranch,
    type TileDirection,
    type TileDivider,
    type TileRect,
    type TileSide,
    type TileTree
};
