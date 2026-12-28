const NEEDED_LATER = 1;
const NEEDED_AT_START = 2;

const reachableFrom = (roots, imports) => {
    const seen = new Set();
    const waiting = [...roots];
    while (waiting.length) {
        const id = waiting.pop();
        if (seen.has(id)) continue;
        seen.add(id);
        waiting.push(...imports(id));
    }
    return seen;
};

export const nameStartChunks = (entries, libraries, getModuleInfo) => {
    const statically = id => getModuleInfo(id)?.importedIds ?? [];
    const always = id => [...statically(id), ...(getModuleInfo(id)?.dynamicallyImportedIds ?? [])];
    const uses = new Map();
    entries.forEach((entry, index) => {
        const mark = (id, use) => {
            if (!uses.has(id)) uses.set(id, Array(entries.length).fill(0));
            uses.get(id)[index] = use;
        };
        for (const id of reachableFrom([entry], always)) mark(id, NEEDED_LATER);
        for (const id of reachableFrom([entry], statically)) mark(id, NEEDED_AT_START);
    });
    const parts = Object.entries(libraries).map(([name, isLibrary]) => (
        [name, reachableFrom([...uses.keys()].filter(isLibrary), statically)]
    ));
    const names = new Map();
    for (const [id, use] of uses) {
        if (!use.includes(NEEDED_AT_START)) continue;
        const [part = 'app'] = parts.find(([, modules]) => modules.has(id)) ?? [];
        names.set(id, `${part}-${use.join('')}`);
    }
    return names;
};

export const startChunks = (entries, libraries) => {
    const builds = new WeakMap();
    return (id, context) => {
        if (!builds.has(context.getModuleInfo)) {
            builds.set(context.getModuleInfo,
                nameStartChunks(entries, libraries, moduleId => context.getModuleInfo(moduleId)));
        }
        return builds.get(context.getModuleInfo).get(id) ?? null;
    };
};
