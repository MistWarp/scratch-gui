interface TextRange {
    from: number;
    to: number;
}

type BlockRanges = Readonly<Record<string, TextRange>>;

const blockIdAt = (ranges: BlockRanges, offset: number): string | null => {
    let found: string | null = null;
    let size = Infinity;
    for (const [id, {from, to}] of Object.entries(ranges)) {
        if (offset < from || offset > to || to - from >= size) continue;
        found = id;
        size = to - from;
    }
    return found;
};

export {blockIdAt, type BlockRanges, type TextRange};
