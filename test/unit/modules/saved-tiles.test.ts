import {beforeEach, describe, expect, test} from '@jest/globals';

import {recallLayout, rememberLayout, type SavedTab} from '../../../src/modules/saved-tiles';
import {local} from '../../../src/modules/storage';
import {arrangeTiles, insertTile} from '../../../src/modules/tile-layout';

interface Tab {
    key: string;
}

const name = ({key}: Tab): SavedTab | null => (key.startsWith('temporary') ? null : {name: key.replace(/#.*/, '')});
const find = (id: string, gone: string[] = []) => (saved: SavedTab): Tab | null => {
    const label = String(saved.name);
    return gone.includes(label) ? null : {key: `${label}#${id}`};
};
const group = (id: string, active: string, ...keys: string[]) => (
    {activeKey: active, id, previewKey: null, tabs: keys.map(key => ({key}))}
);
const layout = {
    focused: 'g2',
    groups: [group('g0', 'cat#1', 'dog#1', 'cat#1'), group('g1', 'temporary', 'temporary', 'owl#1'),
        group('g2', 'fox#1', 'fox#1')],
    tree: insertTile(arrangeTiles(['g0', 'g1'], 'columns'), 'g1', 'g2', 'bottom')
};

describe('saved tiles', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    test('a layout comes back with its tabs found again by name', () => {
        rememberLayout('project:1', layout, name);
        const found = recallLayout('project:1', find('2'));
        expect(found?.tree).toEqual(layout.tree);
        expect(found?.focused).toBe('g2');
        expect(found?.groups.map(({activeKey, tabs}) => [activeKey, tabs.map(({key}) => key)])).toEqual([
            ['cat#2', ['dog#2', 'cat#2']],
            ['owl#2', ['owl#2']],
            ['fox#2', ['fox#2']]
        ]);
        expect(recallLayout('project:2', find('2'))).toBeNull();
    });

    test('tabs that are gone close, and their tile with them', () => {
        rememberLayout('project:1', layout, name);
        const found = recallLayout('project:1', find('2', ['cat', 'fox']));
        expect(found?.tree).toEqual(arrangeTiles(['g0', 'g1'], 'columns'));
        expect(found?.focused).toBe('g0');
        expect(found?.groups[0]?.activeKey).toBe('dog#2');
        expect(recallLayout('project:1', () => null)).toBeNull();
    });

    test('damaged storage is ignored', () => {
        local.writeString('mw:code-mode:layouts', '{');
        expect(recallLayout('project:1', find('2'))).toBeNull();
        rememberLayout('project:1', layout, name);
        const [saved] = local.readJSON('mw:code-mode:layouts') as Record<string, unknown>[];
        for (const change of [{tree: 'g0'}, {tree: {children: ['g0']}}, {groups: [null]}, {focused: 4}]) {
            local.writeJSON('mw:code-mode:layouts', [{...saved, ...change}]);
            expect(recallLayout('project:1', find('2'))).toBeNull();
        }
    });

    test('only the most recent projects are kept', () => {
        for (let id = 0; id < 40; id++) rememberLayout(`project:${String(id)}`, layout, name);
        expect(local.readJSON('mw:code-mode:layouts')).toHaveLength(30);
        expect(recallLayout('project:9', find('2'))).toBeNull();
        expect(recallLayout('project:39', find('2'))).not.toBeNull();
    });
});
