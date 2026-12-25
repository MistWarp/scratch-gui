import {EventEmitter} from 'events';
import React from 'react';
import {IntlProvider} from 'react-intl';
import {act} from 'react-dom/test-utils';

import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import FindBar from '../../../src/components/editor-search/find-bar.jsx';
import {limitRows, NOTHING_SHOWN, stepThrough} from '../../../src/components/editor-search/find-places.js';
import {getProjectSearch} from '../../../src/components/editor-search/project-search.js';
import {paletteSections, recentChoiceOf} from '../../../src/components/editor-search/palette-results.js';
import {setScratchBlocks} from '../../../src/modules/blocks-registry';
import {createMatcher} from '../../../src/modules/editor-search';
import {COSTUMES_TAB_INDEX} from '../../../src/reducers/editor-tab.js';

const {intl} = new IntlProvider({locale: 'en'}, {}).getChildContext();

const makeTarget = (id, name, costumeCount, isStage = false) => {
    const costumes = Array.from({length: costumeCount}, (unused, index) => ({name: `${name} look ${index}`}));
    return {
        id,
        isOriginal: true,
        isStage,
        sprite: {name},
        blocks: {_blocks: {}},
        variables: {},
        currentCostume: 0,
        getCostumes: () => costumes,
        getSounds: () => []
    };
};

const makeVm = targets => {
    const vm = new EventEmitter();
    vm.runtime = Object.assign(new EventEmitter(), {
        targets,
        getTargetById: id => targets.find(target => target.id === id)
    });
    vm.editingTarget = targets[1];
    vm.setEditingTarget = jest.fn(id => {
        vm.editingTarget = vm.runtime.getTargetById(id);
    });
    return vm;
};

const makeProject = costumeCount => makeVm([
    makeTarget('stage', 'Stage', 1, true),
    makeTarget('cat', 'Cat', costumeCount),
    makeTarget('dog', 'Dog', 2)
]);

describe('find bar on the costumes tab', () => {
    let wrapper;
    let vm;
    let dispatch;

    const open = costumeCount => {
        window.HTMLElement.prototype.scrollIntoView = jest.fn();
        vm = makeProject(costumeCount);
        dispatch = jest.fn();
        wrapper = mountWithIntl(
            <FindBar
                activeTabIndex={COSTUMES_TAB_INDEX}
                dispatch={dispatch}
                intl={intl}
                isAvailable
                vm={vm}
            />
        );
        wrapper.find('input').simulate('focus');
    };
    const rows = () => wrapper.find('[role="option"]').hostNodes();
    const press = key => wrapper.find('input').simulate('keydown', {key});
    const type = value => wrapper.find('input').simulate('change', {target: {value}});

    afterEach(() => wrapper.unmount());

    test('a long list is shown in pages', () => {
        open(500);
        expect(rows().length).toBe(60);
    });

    test('typing narrows the list and Enter opens the result', () => {
        open(500);
        type('cat look 499');
        expect(rows().length).toBe(1);
        press('Enter');
        expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
            expect.objectContaining({targetId: 'cat', index: 499})
        ]);
    });

    test('results in another sprite are found and open that sprite', () => {
        open(3);
        type('dog look 1');
        press('Enter');
        expect(vm.setEditingTarget).toHaveBeenCalledWith('dog');
    });

    test('confirming text from an input method does not open a result', () => {
        open(3);
        type('cat');
        wrapper.find('input').simulate('keydown', {key: 'Enter', keyCode: 229});
        expect(dispatch).not.toHaveBeenCalled();
    });

    test('a search without results says so', () => {
        open(3);
        type('zebra');
        expect(rows().length).toBe(0);
        expect(wrapper.text()).toContain('zebra');
    });

    test('Escape clears the search first and closes the list second', () => {
        open(3);
        type('dog');
        press('Escape');
        expect(wrapper.find('input').prop('value')).toBe('');
        const blur = jest.spyOn(window.HTMLInputElement.prototype, 'blur');
        press('Escape');
        expect(blur).toHaveBeenCalledTimes(1);
        blur.mockRestore();
        wrapper.find('input').simulate('blur');
        expect(rows().length).toBe(0);
    });

    test('a changed project does not break an open list', () => {
        open(3);
        act(() => {
            vm.emit('PROJECT_CHANGED');
        });
        wrapper.update();
        expect(rows().length).toBeGreaterThan(0);
    });
});

describe('the shared project index', () => {
    const settings = {greenFlag: 'flag', locale: 'en', theme: null};
    let vm;
    let search;

    beforeEach(() => {
        setScratchBlocks({Blocks: {}, Colours: {}});
        vm = makeProject(1);
        search = getProjectSearch(vm);
    });
    afterEach(() => setScratchBlocks(null));

    test('survives switching sprites', () => {
        const index = search.getIndex(settings);
        vm.editingTarget = vm.runtime.targets[2];
        vm.emit('workspaceUpdate');
        expect(search.getIndex(settings)).toBe(index);
    });

    test('is rebuilt after edits and after another project loads', () => {
        const index = search.getIndex(settings);
        vm.emit('workspaceUpdate');
        const edited = search.getIndex(settings);
        expect(edited).not.toBe(index);
        vm.runtime.targets = [makeTarget('new', 'New', 1)];
        vm.editingTarget = vm.runtime.targets[0];
        vm.emit('workspaceUpdate');
        const loaded = search.getIndex(settings);
        expect(loaded).not.toBe(edited);
        vm.runtime.emit('PROJECT_LOADED');
        expect(search.getIndex(settings)).not.toBe(loaded);
    });
});

describe('stepping through places', () => {
    const row = {id: 'score'};
    const other = {id: 'speed'};
    const step = (direction, place, neighbour = () => other) => stepThrough({
        direction, neighbour, placeCount: 3, row, shown: place === null ? NOTHING_SHOWN : {rowId: row.id, place}
    });

    test('starts at the first place, or at the last when going back', () => {
        expect(step(1, null)).toEqual({row, place: 0});
        expect(step(-1, null)).toEqual({row, place: 2});
    });

    test('moves inside a result and then on to the next one', () => {
        expect(step(1, 0)).toEqual({row, place: 1});
        expect(step(1, 2)).toEqual({row: other, place: 0});
    });

    test('wraps inside the only result', () => {
        expect(step(1, 2, () => row)).toEqual({row, place: 0});
        expect(step(-1, 0, () => row)).toEqual({row, place: 2});
    });
});

test('limiting rows keeps sections in order and drops empty ones', () => {
    const sections = [{id: 'a', rows: [1, 2]}, {id: 'b', rows: [3, 4]}, {id: 'c', rows: [5]}];
    expect(limitRows(sections, 3)).toEqual([{id: 'a', rows: [1, 2]}, {id: 'b', rows: [3]}]);
});

describe('palette results', () => {
    const results = (query, extra = {}) => paletteSections({
        blocks: [],
        dispatch: jest.fn(),
        filter: 'all',
        homeTargetId: 'cat',
        index: null,
        intl,
        matcher: createMatcher(query),
        recents: [],
        vm: makeProject(3),
        ...extra
    });
    const titles = (sections, id) => {
        const section = sections.find(candidate => candidate.id === id);
        return section ? section.rows.map(row => row.title) : [];
    };

    test('opens with suggestions and the other sprites', () => {
        const sections = results('');
        expect(titles(sections, 'suggested').length).toBeGreaterThan(3);
        expect(titles(sections, 'sprites')).toEqual(['Stage', 'Dog']);
    });

    test('recent choices come first and are not repeated', () => {
        const [dog] = results('dog').find(({id}) => id === 'sprites').rows;
        const sections = results('', {recents: [recentChoiceOf(dog)]});
        expect(sections[0].id).toBe('recent');
        expect(titles(sections, 'recent')).toEqual(['Dog']);
        expect(titles(sections, 'sprites')).toEqual(['Stage']);
    });

    test('finds sprites, costumes and commands', () => {
        expect(titles(results('dog'), 'sprites')).toEqual(['Dog']);
        expect(titles(results('dog look'), 'costumes')).toEqual(['Dog look 0', 'Dog look 1']);
        expect(results('save')[0].id).toBe('commands');
    });

    test('a filter shows only its own kind', () => {
        expect(results('dog', {filter: 'costumes'}).map(({id}) => id)).toEqual(['costumes']);
    });

    test('nothing matches nonsense', () => {
        expect(results('qqzzxx')).toEqual([]);
    });
});
