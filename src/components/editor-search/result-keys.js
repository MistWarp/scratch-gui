const DISTANCES = {
    ArrowDown: [1, true],
    ArrowUp: [-1, true],
    PageDown: [8, false],
    PageUp: [-8, false]
};

const resultKeys = ({activate, activeRow, neighbour, onClose, onOpen}) => event => {
    if (DISTANCES[event.key]) {
        const row = neighbour(...DISTANCES[event.key]);
        if (row) activate(row);
    } else if (event.key === 'Enter') {
        if (activeRow) onOpen(activeRow, event);
    } else if (event.key === 'Escape') {
        onClose();
    } else {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
};

export default resultKeys;
