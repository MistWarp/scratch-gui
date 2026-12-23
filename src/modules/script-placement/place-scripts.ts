interface PlaceableBlock {
    inputs?: Record<string, {block?: string | null}>;
    next?: string | null;
    opcode?: string;
    parent?: string | null;
    topLevel?: boolean;
    x?: number;
    y?: number;
}

type BlockMap = Record<string, PlaceableBlock | undefined>;

interface Position {
    x: number;
    y: number;
}

const MARGIN = 40;
const GAP = 48;
const ROW = 60;
const HAT_EXTRA = 20;
const BRANCH_EDGE = 40;
const EMPTY_BRANCH = 24;

const stackHeight = (blocks: BlockMap, topId: string): number => {
    const seen = new Set<string>();
    const measure = (from: string): number => {
        let height = 0;
        let id: string | null | undefined = from;
        while (id && !seen.has(id)) {
            seen.add(id);
            const block: PlaceableBlock | undefined = blocks[id];
            if (!block) break;
            height += ROW;
            for (const [name, input] of Object.entries(block.inputs ?? {})) {
                if (!name.startsWith('SUBSTACK')) continue;
                height += BRANCH_EDGE + (input.block ? measure(input.block) : EMPTY_BRANCH);
            }
            id = block.next;
        }
        return height;
    };
    return measure(topId) + HAT_EXTRA;
};

const placeScripts = (existing: BlockMap, added: BlockMap, newIds: readonly string[]): Map<string, Position> => {
    const placed = Object.entries(existing).filter(([, block]) => block?.topLevel);
    let left = MARGIN;
    let bottom = MARGIN - GAP;
    if (placed.length) {
        left = Math.min(...placed.map(([, block]) => block?.x ?? 0));
        bottom = Math.max(...placed.map(([id, block]) => (block?.y ?? 0) + stackHeight(existing, id)));
    }
    const positions = new Map<string, Position>();
    for (const id of newIds) {
        const y = Math.round(bottom + GAP);
        positions.set(id, {x: Math.round(left), y});
        bottom = y + stackHeight(added, id);
    }
    return positions;
};

export {placeScripts, type PlaceableBlock};
