import {useState} from 'react';

const useActiveRow = (sections, query) => {
    const [choice, setChoice] = useState({query, id: null});
    const rows = sections.flatMap(section => section.rows);
    const chosen = choice.query === query ? rows.findIndex(row => row.id === choice.id) : -1;
    const position = Math.max(0, chosen);
    return {
        activeRow: rows[position] || null,
        activate: row => setChoice({query, id: row.id}),
        neighbour: (step, isWrapping = true) => {
            if (!rows.length) return null;
            const next = position + step;
            if (isWrapping) return rows[(next + rows.length) % rows.length];
            return rows[Math.min(rows.length - 1, Math.max(0, next))];
        }
    };
};

export default useActiveRow;
