import {arrangeTiles, insertTile, keepTiles, moveDivider, tileIds} from '../../modules/tile-layout';
import {SCENE_KEY, closeTab, emptyTabs, openTab, sceneTab} from './tabs.js';

const MAX_GROUPS = 6;
const MAX_SPREAD = 4;
const ASSET_KINDS = ['costume', 'sound'];

const singleLayout = (tabsState = emptyTabs()) => ({
    groups: [{...tabsState, id: 'g0'}],
    focused: 'g0',
    tree: 'g0'
});

const groupById = (layout, id) => layout.groups.find(group => group.id === id) || null;

const focusedGroup = layout => groupById(layout, layout.focused) || layout.groups[0];

const activeTabOf = group => (group ? group.tabs.find(tab => tab.key === group.activeKey) || null : null);

const showsScene = group => Boolean(group) && group.activeKey === SCENE_KEY;

const hasScene = layout => layout.groups.some(group => group.tabs.some(tab => tab.key === SCENE_KEY));

const settle = (layout, groups) => {
    let kept = groups.filter(group => group.tabs.length);
    if (!kept.length) kept = [groups.find(group => group.id === layout.focused) || groups[0]];
    const focused = kept.some(group => group.id === layout.focused) ? layout.focused : kept[0].id;
    const changed = kept.length !== layout.groups.length ||
        kept.some((group, index) => group !== layout.groups[index]);
    if (!changed && focused === layout.focused) return layout;
    const tree = keepTiles(layout.tree, kept.map(group => group.id));
    return {...layout, groups: kept, focused, tree};
};

const setGroupTabs = (layout, id, tabsState) => {
    const current = groupById(layout, id);
    if (!current || tabsState === current) return layout;
    return settle(layout, layout.groups.map(group => (group.id === id ? {...tabsState, id} : group)));
};

const mapGroups = (layout, fn) => settle(layout, layout.groups.map(group => {
    const next = fn(group);
    return next === group ? group : {...next, id: group.id};
}));

const focusGroup = (layout, id) => (groupById(layout, id) && layout.focused !== id ? {...layout, focused: id} : layout);

const insertTab = (group, tab, index) => {
    const tabs = group.tabs.filter(item => item.key !== tab.key);
    const at = Math.max(0, Math.min(typeof index === 'number' ? index : tabs.length, tabs.length));
    return {
        ...group,
        tabs: tabs.slice(0, at).concat([tab], tabs.slice(at)),
        activeKey: tab.key,
        previewKey: group.previewKey === tab.key ? null : group.previewKey
    };
};

const moveTab = (layout, fromId, key, toId, index) => {
    const from = groupById(layout, fromId);
    const to = groupById(layout, toId);
    const tab = from && from.tabs.find(item => item.key === key);
    if (!tab || !to) return layout;
    if (fromId === toId) {
        const oldIndex = from.tabs.indexOf(tab);
        const target = typeof index === 'number' && index > oldIndex ? index - 1 : index;
        return focusGroup(setGroupTabs(layout, fromId, insertTab(from, tab, target)), fromId);
    }
    const groups = layout.groups.map(group => {
        if (group.id === fromId) return {...closeTab(group, key), id: fromId};
        if (group.id === toId) return insertTab(group, tab, index);
        return group;
    });
    return settle({...layout, focused: toId}, groups);
};

let groupCounter = 0;

const placeBeside = (layout, tab, besideId, side) => {
    groupCounter += 1;
    const id = `g${Date.now().toString(36)}${groupCounter}`;
    return {
        ...layout,
        groups: layout.groups.concat([{tabs: [tab], activeKey: tab.key, previewKey: null, id}]),
        focused: id,
        tree: insertTile(layout.tree, besideId, id, side)
    };
};

const canPlace = (layout, fromId, key, toId) => {
    const from = groupById(layout, fromId);
    const leavesEmpty = Boolean(from) && from.tabs.length === 1 && from.tabs[0].key === key;
    if (leavesEmpty) return fromId !== toId;
    return layout.groups.length < MAX_GROUPS;
};

const placeTab = (layout, {fromId = null, tab, toId, side}) => {
    if (!groupById(layout, toId)) return layout;
    if (!side) {
        return fromId ? moveTab(layout, fromId, tab.key, toId) :
            setGroupTabs(focusGroup(layout, toId), toId, openTab(groupById(layout, toId), tab));
    }
    if (!canPlace(layout, fromId, tab.key, toId)) return layout;
    const placed = placeBeside(layout, tab, toId, side);
    if (!fromId) return placed;
    return settle(placed, placed.groups.map(group => (
        group.id === fromId ? {...closeTab(group, tab.key), id: fromId} : group)));
};

const splitTab = (layout, fromId, key, direction, {copy = false} = {}) => {
    const from = groupById(layout, fromId);
    const tab = from && from.tabs.find(item => item.key === key);
    if (!tab) return layout;
    return placeTab(layout, {
        fromId: copy && key !== SCENE_KEY ? null : fromId,
        side: direction === 'column' ? 'bottom' : 'end',
        tab,
        toId: fromId
    });
};

const fileGroup = layout => {
    const focused = focusedGroup(layout);
    if (!showsScene(focused)) return focused;
    return layout.groups.find(group => !showsScene(group)) || null;
};

const openInLayout = (layout, tab, {preview = false} = {}) => {
    const focused = focusedGroup(layout);
    const holders = [focused].concat(layout.groups).filter(group => group.tabs.some(item => item.key === tab.key));
    const holder = holders.find(group => !showsScene(group)) || holders[0];
    if (holder && showsScene(holder) && tab.key !== SCENE_KEY) {
        const beside = fileGroup(layout);
        return beside ? moveTab(layout, holder.id, tab.key, beside.id) :
            placeTab(layout, {fromId: holder.id, side: 'start', tab, toId: holder.id});
    }
    const group = holder || fileGroup(layout);
    if (group) return setGroupTabs(focusGroup(layout, group.id), group.id, openTab(group, tab, {preview}));
    const placed = placeBeside(layout, tab, focused.id, 'start');
    return preview ? {
        ...placed,
        groups: placed.groups.map(item => (item.id === placed.focused ? {...item, previewKey: tab.key} : item))
    } : placed;
};

const openToSide = (layout, tab) => {
    const beside = fileGroup(layout) || focusedGroup(layout);
    if (!beside.tabs.length) return openInLayout(layout, tab);
    return placeTab(layout, {side: showsScene(beside) ? 'start' : 'end', tab, toId: beside.id});
};

const openScene = layout => {
    if (hasScene(layout)) return openInLayout(layout, sceneTab());
    const focused = focusedGroup(layout);
    if (!focused.tabs.length || layout.groups.length >= MAX_GROUPS) {
        return setGroupTabs(layout, focused.id, openTab(focused, sceneTab()));
    }
    return placeBeside(layout, sceneTab(), focused.id, 'end');
};

const nextGroupId = (layout, id) => {
    const ids = tileIds(layout.tree);
    return ids[(ids.indexOf(id) + 1) % ids.length];
};

const holdsFiles = group => group.tabs.some(tab => tab.key !== SCENE_KEY);

const joinFiles = layout => {
    const focused = focusedGroup(layout);
    const holders = layout.groups.filter(holdsFiles);
    if (!holders.length) return layout;
    const kept = [focused].concat(holders).find(group => !showsScene(group)) || holders[0];
    const tabs = new Map();
    for (const id of tileIds(layout.tree)) {
        for (const tab of groupById(layout, id).tabs) if (tab.key !== SCENE_KEY) tabs.set(tab.key, tab);
    }
    const active = kept.activeKey === SCENE_KEY ? Array.from(tabs.keys())[0] : kept.activeKey;
    const scene = hasScene(layout);
    const joinedLayout = {
        groups: [{...kept, tabs: Array.from(tabs.values()), activeKey: active}],
        focused: kept.id,
        tree: kept.id
    };
    return scene ? focusGroup(placeBeside(joinedLayout, sceneTab(), kept.id, 'end'), kept.id) : joinedLayout;
};

const spreadFiles = layout => {
    const holders = layout.groups.filter(holdsFiles);
    if (holders.length !== 1) return layout;
    const [group] = holders;
    const files = group.tabs.filter(tab => tab.key !== SCENE_KEY);
    const active = files.find(tab => tab.key === group.activeKey) || files[0];
    const others = files.filter(tab => tab !== active).slice(0, MAX_SPREAD - 1);
    const chosen = files.filter(tab => tab === active || others.includes(tab));
    let next = layout;
    let beside = group.id;
    const stays = group.tabs.length > files.length ? null : chosen[0];
    for (const tab of chosen) {
        if (tab === stays) continue;
        next = placeTab(next, {fromId: group.id, side: 'end', tab, toId: beside});
        beside = next.focused;
    }
    if (stays) {
        next = setGroupTabs(next, group.id, {
            ...groupById(next, group.id),
            activeKey: stays.key,
            previewKey: null
        });
    }
    const holder = next.groups.find(item => item.activeKey === active.key);
    return holder ? focusGroup(next, holder.id) : next;
};

const arrangeLayout = (layout, arrangement) => {
    if (arrangement === 'single') return joinFiles(layout);
    const spread = spreadFiles(layout);
    return {...spread, tree: arrangeTiles(tileIds(spread.tree), arrangement)};
};

const keepScene = (layout, previous) => (hasScene(previous) && !hasScene(layout) ?
    focusGroup(openScene(layout), layout.focused) : layout);

const resizeGroups = (layout, {index, path}, position) => {
    const tree = moveDivider(layout.tree, path, index, position);
    return tree === layout.tree ? layout : {...layout, tree};
};

const closeInGroup = (layout, id, key) => {
    const group = groupById(layout, id);
    return group ? setGroupTabs(layout, id, closeTab(group, key)) : layout;
};

const closeEverywhere = (layout, key) => mapGroups(layout, group => closeTab(group, key));

const mountsAssetEditor = (layout, id) => {
    const tab = activeTabOf(groupById(layout, id));
    if (!tab || !ASSET_KINDS.includes(tab.kind)) return false;
    const holders = layout.groups.filter(group => {
        const active = activeTabOf(group);
        return active && active.kind === tab.kind;
    });
    const owner = holders.find(group => group.id === layout.focused) || holders[0];
    return owner.id === id;
};

export {
    MAX_GROUPS,
    activeTabOf,
    arrangeLayout,
    canPlace,
    closeEverywhere,
    closeInGroup,
    focusGroup,
    focusedGroup,
    groupById,
    hasScene,
    keepScene,
    mapGroups,
    mountsAssetEditor,
    moveTab,
    nextGroupId,
    openInLayout,
    openScene,
    openToSide,
    placeTab,
    resizeGroups,
    setGroupTabs,
    singleLayout,
    splitTab
};
