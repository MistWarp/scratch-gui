let reorderTiles = null;

const setSpriteTileReorder = reorder => {
    reorderTiles = reorder;
};

const reorderSpriteTile = (vm, from, to) => (
    reorderTiles ? reorderTiles(from, to) : vm.reorderTarget(from, to)
);

export {reorderSpriteTile, setSpriteTileReorder};
