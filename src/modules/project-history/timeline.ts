interface TimelineEntry {
    oid: string;
    commit: {message?: string; author?: {name?: string}};
}

interface BranchLog {
    branch: string;
    oids: string[];
}

export const filterCommits = <T extends TimelineEntry>(
    nodes: T[], logs: BranchLog[], branch: string, search: string
): T[] => {
    const included = branch ? new Set(logs.find(log => log.branch === branch)?.oids) : null;
    const terms = search.trim().toLowerCase()
        .split(/\s+/u);
    return nodes.filter(({oid, commit}) => {
        if (included && !included.has(oid)) return false;
        const text = [oid, commit.message, commit.author?.name].join(' ').toLowerCase();
        return terms.every(term => text.includes(term));
    });
};

interface HistoryNode {
    oid: string;
    parents: string[];
}

interface TimelineRow extends HistoryNode {
    row: number;
    lane: number;
    branch?: string | null;
}

interface Timeline {
    rows: TimelineRow[];
    edges: {from: TimelineRow; to: TimelineRow}[];
    laneCount: number;
}

export const layoutTimeline = (nodes: HistoryNode[], logs: BranchLog[], current: string | null): Timeline => {
    const tips = new Map(logs.map(log => [log.oids[0], log.branch]));
    const byId = new Map(nodes.map(node => [node.oid, node]));
    const active = logs.find(log => log.branch === current)?.oids[0];
    const head = active && byId.has(active) ? active : nodes[0]?.oid;
    const mainline = new Set<string>();
    let next = head;
    while (next && !mainline.has(next)) {
        mainline.add(next);
        next = byId.get(next)?.parents[0];
    }
    const lanes: (string | undefined)[] = [head];
    const colors: (string | null)[] = [current];
    const assign = (oid: string, branch: string | null) => {
        const free = lanes.findIndex((tip, i) => i > 0 && !tip);
        const lane = free < 0 ? lanes.length : free;
        lanes[lane] = oid;
        colors[lane] = branch;
        return lane;
    };
    const rows = nodes.map(({oid, parents}, row) => {
        const index = mainline.has(oid) ? 0 : lanes.indexOf(oid);
        const lane = index < 0 ? assign(oid, tips.get(oid) ?? null) : index;
        const branch = colors[lane];
        for (const [i, entry] of lanes.entries()) {
            if (entry === oid) lanes[i] = undefined;
        }
        for (const [i, parent] of parents.entries()) {
            if (!byId.has(parent)) continue;
            if (i === 0 && lane > 0) lanes[lane] = parent;
            else if (!mainline.has(parent) && !lanes.includes(parent)) assign(parent, tips.get(parent) ?? null);
        }
        return {oid, parents, row, lane, branch};
    });
    const byOid = new Map(rows.map(row => [row.oid, row]));
    const edges = rows.flatMap(from => from.parents.flatMap(parent => {
        const to = byOid.get(parent);
        return to ? [{from, to}] : [];
    }));
    return {rows, edges, laneCount: lanes.length};
};
