const MAX_CELLS = 4000000;

const row = (type, text) => ({type, text});

const compareMiddle = (a, b) => {
    if (a.length * b.length > MAX_CELLS) {
        return a.map(text => row('removed', text)).concat(b.map(text => row('added', text)));
    }
    const table = Array.from({length: a.length + 1}, () => new Uint32Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
            table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
        }
    }
    const rows = [];
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) {
            rows.push(row('same', a[i]));
            i++;
            j++;
        } else if (j < b.length && (i === a.length || table[i][j + 1] >= table[i + 1][j])) {
            rows.push(row('added', b[j]));
            j++;
        } else {
            rows.push(row('removed', a[i]));
            i++;
        }
    }
    return rows;
};

export const lineDiff = (before, after) => {
    const a = String(before || '').split('\n');
    const b = String(after || '').split('\n');
    const shorter = Math.min(a.length, b.length);
    let start = 0;
    while (start < shorter && a[start] === b[start]) start++;
    let end = 0;
    while (end < shorter - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
    const same = text => row('same', text);
    return [
        ...a.slice(0, start).map(same),
        ...compareMiddle(a.slice(start, a.length - end), b.slice(start, b.length - end)),
        ...a.slice(a.length - end).map(same)
    ];
};

export const foldSameLines = (rows, context = 3) => {
    const near = new Uint8Array(rows.length);
    rows.forEach(({type}, index) => {
        if (type !== 'same') near.fill(1, Math.max(0, index - context), index + context + 1);
    });
    const folded = [];
    rows.forEach((line, index) => {
        const last = folded[folded.length - 1];
        if (near[index]) folded.push(line);
        else if (last && last.type === 'fold') last.count++;
        else folded.push({type: 'fold', count: 1, text: ''});
    });
    return folded;
};
