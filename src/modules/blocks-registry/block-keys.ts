interface KeyboardBlocks {
    onKeyDown_?: (event: KeyboardEvent) => void;
}

let isAllowed: () => boolean = () => true;
const limited = new WeakSet<KeyboardBlocks>();

const limitBlockKeys = (blocks: KeyboardBlocks, allowed: () => boolean): void => {
    isAllowed = allowed;
    const original = blocks.onKeyDown_;
    if (!original || limited.has(blocks)) return;
    limited.add(blocks);
    blocks.onKeyDown_ = event => {
        if (event.key === 'Escape' || isAllowed()) original.call(blocks, event);
    };
};

export {limitBlockKeys, type KeyboardBlocks};
