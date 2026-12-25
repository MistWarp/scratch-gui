const NOTHING_SHOWN = {rowId: null, place: -1};

const stepThrough = ({direction, neighbour, placeCount, row, shown}) => {
    if (shown.rowId !== row.id) return {row, place: direction > 0 ? 0 : Math.max(0, placeCount - 1)};
    const place = shown.place + direction;
    if (place >= 0 && place < placeCount) return {row, place};
    const nextRow = neighbour(direction);
    if (nextRow.id === row.id) return {row, place: direction > 0 ? 0 : Math.max(0, placeCount - 1)};
    return {row: nextRow, place: direction > 0 ? 0 : null};
};

const limitRows = (sections, limit) => {
    let remaining = limit;
    return sections.map(section => {
        const rows = section.rows.slice(0, remaining);
        remaining -= rows.length;
        return {...section, rows};
    }).filter(section => section.rows.length > 0);
};

export {
    NOTHING_SHOWN,
    limitRows,
    stepThrough
};
