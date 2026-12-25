import {useEffect, useRef} from 'react';

const DISTANCES = {
    ArrowDown: [1, true],
    ArrowUp: [-1, true],
    PageDown: [8, false],
    PageUp: [-8, false]
};

const useResultKeys = ({activate, activeRow, findNow, isPending, neighbour, onClose, onOpen}) => {
    const isOpeningNext = useRef(false);
    useEffect(() => {
        if (isPending || !isOpeningNext.current) return;
        isOpeningNext.current = false;
        if (activeRow) onOpen(activeRow);
    }, [activeRow, isPending, onOpen]);

    return event => {
        if (DISTANCES[event.key]) {
            const row = neighbour(...DISTANCES[event.key]);
            if (row) activate(row);
        } else if (event.key === 'Enter') {
            if (isPending) {
                isOpeningNext.current = true;
                findNow();
            } else if (activeRow) {
                onOpen(activeRow, event);
            }
        } else if (event.key === 'Escape') {
            onClose();
        } else {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    };
};

export default useResultKeys;
