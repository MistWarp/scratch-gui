import {
    MAX_GROUPS,
    activeTabOf,
    arrangeLayout,
    closeEverywhere,
    closeInGroup,
    focusGroup,
    focusedGroup,
    hasScene,
    keepScene,
    mountsAssetEditor,
    moveTab,
    openInLayout,
    openScene,
    openToSide,
    placeTab,
    resizeGroups,
    singleLayout,
    splitTab
} from '../../../src/lib/code-mode/editor-groups.js';
import {SCENE_KEY, assetTab, scriptTab} from '../../../src/lib/code-mode/tabs.js';
import {tileIds} from '../../../src/modules/tile-layout';

const a = scriptTab('a');
const b = scriptTab('b');
const c = scriptTab('c');
const costume1 = assetTab('costume', 'a', 1);
const costume2 = assetTab('costume', 'b', 2);
const sound = assetTab('sound', 'a', 3);

const withTabs = (...tabs) => tabs.reduce((layout, tab) => openInLayout(layout, tab), singleLayout());
const keys = group => group.tabs.map(tab => tab.key);

describe('editor groups', () => {
    test('splitting moves the tab into a new focused group', () => {
        const layout = splitTab(withTabs(a, b), 'g0', b.key, 'row');
        expect(layout.groups).toHaveLength(2);
        expect(layout.tree).toEqual({children: ['g0', layout.focused], direction: 'row', sizes: [0.5, 0.5]});
        expect(keys(layout.groups[0])).toEqual([a.key]);
        expect(keys(layout.groups[1])).toEqual([b.key]);
        expect(layout.focused).toBe(layout.groups[1].id);
        expect(layout.groups[1].activeKey).toBe(b.key);
    });

    test('splitting the only tab of the only group does nothing, copying works', () => {
        const single = withTabs(a);
        expect(splitTab(single, 'g0', a.key, 'column')).toBe(single);
        const copied = splitTab(single, 'g0', a.key, 'column', {copy: true});
        expect(copied.tree.direction).toBe('column');
        expect(copied.groups.map(keys)).toEqual([[a.key], [a.key]]);
    });

    test('a group can be split again, up to the most groups', () => {
        let layout = withTabs(a);
        for (let count = 1; count < MAX_GROUPS; count++) {
            layout = splitTab(layout, layout.focused, a.key, count % 2 ? 'row' : 'column', {copy: true});
            expect(layout.groups).toHaveLength(count + 1);
        }
        expect(splitTab(layout, layout.focused, a.key, 'row', {copy: true})).toBe(layout);
        expect(tileIds(layout.tree).sort()).toEqual(layout.groups.map(group => group.id).sort());
    });

    test('a dropped tab lands on the chosen side of any group', () => {
        const two = splitTab(withTabs(a, b, c), 'g0', c.key, 'row');
        const right = two.focused;
        const three = placeTab(two, {fromId: 'g0', side: 'top', tab: b, toId: right});
        const column = {children: [three.focused, right], direction: 'column', sizes: [0.5, 0.5]};
        expect(three.tree.children).toEqual(['g0', column]);
        expect(keys(focusedGroup(three))).toEqual([b.key]);
        const moved = placeTab(three, {fromId: right, side: 'start', tab: c, toId: 'g0'});
        expect(moved.groups).toHaveLength(3);
        expect(tileIds(moved.tree)).toEqual([moved.focused, 'g0', three.focused]);
    });

    test('opening a file never covers the scene', () => {
        const scene = openScene(withTabs(a));
        expect(keys(focusedGroup(scene))).toEqual([SCENE_KEY]);
        const beside = openInLayout(scene, b, {preview: true});
        expect(keys(beside.groups[0])).toEqual([a.key, b.key]);
        const alone = closeEverywhere(scene, a.key);
        expect(alone.groups).toHaveLength(1);
        const opened = openInLayout(alone, b, {preview: true});
        expect(opened.groups).toHaveLength(2);
        expect(tileIds(opened.tree)[0]).toBe(opened.focused);
        expect(focusedGroup(opened).previewKey).toBe(b.key);
        expect(opened.groups.some(group => group.activeKey === SCENE_KEY)).toBe(true);
    });

    test('a file kept behind the scene opens in a tile of its own', () => {
        const scene = openScene(withTabs(a, b));
        const stacked = moveTab(scene, scene.focused, SCENE_KEY, 'g0');
        expect(stacked.groups.map(keys)).toEqual([[a.key, b.key, SCENE_KEY]]);
        const opened = openInLayout(stacked, a, {preview: true});
        expect(opened.groups.map(keys)).toEqual([[b.key, SCENE_KEY], [a.key]]);
        expect(opened.groups[0].activeKey).toBe(SCENE_KEY);
        const both = openInLayout(focusGroup(opened, 'g0'), b);
        expect(both.groups.map(keys)).toEqual([[SCENE_KEY], [a.key, b.key]]);
    });

    test('the scene stays open when another project loads', () => {
        const next = openInLayout(keepScene(singleLayout(), openScene(withTabs(a))), b);
        expect(next.groups.map(keys)).toEqual([[SCENE_KEY], [b.key]]);
        const saved = withTabs(c);
        expect(keepScene(saved, withTabs(a))).toBe(saved);
        const restored = keepScene(saved, openScene(withTabs(a)));
        expect(hasScene(restored)).toBe(true);
        expect(keys(focusedGroup(restored))).toEqual([c.key]);
    });

    test('splitting the scene moves it, as there is only one stage', () => {
        const scene = openScene(withTabs(a));
        const same = splitTab(scene, scene.focused, SCENE_KEY, 'row', {copy: true});
        expect(same).toBe(scene);
        expect(openScene(scene).groups).toHaveLength(2);
        expect(hasScene(closeEverywhere(scene, SCENE_KEY))).toBe(false);
    });

    test('opening to the side makes a group beside the file', () => {
        const two = openToSide(withTabs(a), b);
        expect(two.groups.map(keys)).toEqual([[a.key], [b.key]]);
        const scene = closeEverywhere(openScene(withTabs(a)), a.key);
        expect(tileIds(openToSide(scene, b).tree)).toHaveLength(2);
    });

    test('arranging tiles the open tabs and one group brings them back', () => {
        const grid = arrangeLayout(withTabs(a, b, c, costume1), 'grid');
        expect(tileIds(grid.tree).map(id => keys(grid.groups.find(group => group.id === id))))
            .toEqual([[a.key], [b.key], [c.key], [costume1.key]]);
        expect(grid.tree.children.map(row => row.children.length)).toEqual([2, 2]);
        expect(activeTabOf(focusedGroup(grid)).key).toBe(costume1.key);
        const single = arrangeLayout(grid, 'single');
        expect(single.groups.map(keys)).toEqual([[a.key, b.key, c.key, costume1.key]]);
        expect(single.groups[0].activeKey).toBe(costume1.key);
        const withScene = arrangeLayout(openScene(grid), 'single');
        expect(withScene.groups.map(keys)).toEqual([[a.key, b.key, c.key, costume1.key], [SCENE_KEY]]);
    });

    test('tabs that do not get a tile stay behind the first one', () => {
        const extra = [1, 2, 3].map(index => scriptTab(`extra${index}`));
        const layout = arrangeLayout(withTabs(a, b, c, ...extra), 'columns');
        expect(layout.groups).toHaveLength(4);
        expect(layout.groups.flatMap(keys)).toHaveLength(6);
        expect(focusedGroup(layout).activeKey).toBe(extra[2].key);
    });

    test('tabs move between groups and reorder within a group', () => {
        const two = splitTab(withTabs(a, b, c), 'g0', c.key, 'row');
        const other = two.groups[1].id;
        const moved = moveTab(two, 'g0', a.key, other, 0);
        expect(keys(moved.groups[0])).toEqual([b.key]);
        expect(keys(moved.groups[1])).toEqual([a.key, c.key]);
        expect(moved.focused).toBe(other);
        const reordered = moveTab(moved, other, a.key, other, 2);
        expect(keys(reordered.groups[1])).toEqual([c.key, a.key]);
        expect(reordered.groups[1].activeKey).toBe(a.key);
    });

    test('each group keeps its own active tab', () => {
        const two = splitTab(withTabs(a, b, c), 'g0', c.key, 'row');
        const back = focusGroup(two, 'g0');
        const opened = openInLayout(back, a);
        expect(opened.groups[0].activeKey).toBe(a.key);
        expect(opened.groups[1].activeKey).toBe(c.key);
    });

    test('opening a file shown in the other group focuses that group', () => {
        const two = focusGroup(splitTab(withTabs(a, b), 'g0', b.key, 'row'), 'g0');
        const opened = openInLayout(two, b);
        expect(opened.focused).toBe(two.groups[1].id);
        expect(keys(opened.groups[0])).toEqual([a.key]);
    });

    test('closing the last tab of a group removes the group', () => {
        const two = splitTab(withTabs(a, b), 'g0', b.key, 'row');
        const closed = closeInGroup(two, two.groups[1].id, b.key);
        expect(closed.groups).toHaveLength(1);
        expect(closed.focused).toBe('g0');
        const moved = moveTab(two, two.groups[1].id, b.key, 'g0');
        expect(moved.groups).toHaveLength(1);
        expect(keys(moved.groups[0])).toEqual([a.key, b.key]);
    });

    test('closing everywhere keeps one empty group', () => {
        const two = splitTab(withTabs(a), 'g0', a.key, 'row', {copy: true});
        const closed = closeEverywhere(two, a.key);
        expect(closed.groups).toHaveLength(1);
        expect(closed.groups[0].tabs).toEqual([]);
        expect(focusedGroup(closed)).toBe(closed.groups[0]);
    });

    test('only one asset editor of a kind mounts, in the focused group first', () => {
        const two = splitTab(withTabs(costume1, costume2), 'g0', costume2.key, 'row');
        const other = two.groups[1].id;
        expect(mountsAssetEditor(two, other)).toBe(true);
        expect(mountsAssetEditor(two, 'g0')).toBe(false);
        const refocused = focusGroup(two, 'g0');
        expect(mountsAssetEditor(refocused, 'g0')).toBe(true);
        expect(mountsAssetEditor(refocused, other)).toBe(false);
    });

    test('different asset kinds and text tabs mount side by side', () => {
        const two = splitTab(withTabs(costume1, sound), 'g0', sound.key, 'row');
        expect(mountsAssetEditor(two, 'g0')).toBe(true);
        expect(mountsAssetEditor(two, two.groups[1].id)).toBe(true);
        const text = splitTab(withTabs(b, a), 'g0', a.key, 'row', {copy: true});
        expect(mountsAssetEditor(text, 'g0')).toBe(false);
    });

    test('a divider resizes its two groups', () => {
        const two = splitTab(withTabs(a, b), 'g0', b.key, 'row');
        const divider = {index: 0, path: []};
        expect(resizeGroups(two, divider, 0.4).tree.sizes).toEqual([0.4, 0.6]);
        expect(resizeGroups(two, divider, 0.5)).toBe(two);
    });
});
