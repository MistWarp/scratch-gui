import React from 'react';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import EditorTabs from '../../../src/components/code-mode/editor-tabs.jsx';
import {CodeWorkbench} from '../../../src/containers/code-workbench.jsx';
import {extensionDevInitialState} from '../../../src/reducers/extension-dev.js';
import {clearTexts, getText, hasUnappliedCode, updateText} from '../../../src/lib/code-mode/text-store.js';
import {splitTab} from '../../../src/lib/code-mode/editor-groups.js';
import {projectSession} from '../../../src/modules/project-session';
import {executeShortcut} from '../../../src/lib/shortcuts/event-router.js';

const mockApply = jest.fn(() => Promise.resolve({status: 'committed'}));

jest.mock('../../../src/lib/code-mode/text-controller.js', () => {
    const store = require('../../../src/lib/code-mode/text-store.js');
    const text = 'when flag at 0,0 {\n  say "hi";\n}\n';
    const controller = {
        configure: () => {},
        flush: () => Promise.resolve(),
        isIdle: () => true,
        isLive: () => false,
        tidy: () => {},
        refresh: targetId => {
            if (!store.getText(targetId)) {
                store.setText(targetId, {
                    targetId,
                    status: 'ready',
                    doc: text,
                    baseline: {text, sourceMap: {scripts: {hat: {from: 0, to: 30}}}},
                    units: {'script:hat': {from: 0, to: 30}},
                    unitsVersion: 1,
                    lockedScripts: [],
                    diagnostics: []
                });
            }
            return Promise.resolve(store.getText(targetId));
        },
        edit: (targetId, doc) => store.updateText(targetId, {doc}),
        apply: (...args) => mockApply(...args),
        applyNow: (...args) => mockApply(...args),
        setMessage: () => {},
        resolve: () => {},
        revert: () => {},
        discardDraft: () => {}
    };
    return {getTextController: () => controller};
});

const makeTarget = (id, name, isStage) => {
    const costumes = [{name: `${name} costume`, asset: null}];
    const sounds = [{name: 'pop', rate: 48000, sampleCount: 48000}];
    return {
        id,
        isOriginal: true,
        isStage,
        currentCostume: 0,
        getName: () => name,
        getCostumes: () => costumes,
        getSounds: () => sounds,
        setCostume: jest.fn(),
        blocks: {getTopLevelScript: () => 'hat'}
    };
};

const makeVm = () => {
    const stage = makeTarget('stage', 'Stage', true);
    const sprite = makeTarget('sprite', 'Sprite1', false);
    const listeners = () => ({on: jest.fn(), off: jest.fn()});
    const vm = {
        ...listeners(),
        editingTarget: sprite,
        setEditingTarget: jest.fn(id => {
            vm.editingTarget = id === 'stage' ? stage : sprite;
        }),
        extensionManager: {getExtensionEntries: () => [], isCoreExtension: () => false},
        runtime: {
            ...listeners(),
            targets: [stage, sprite],
            _blockInfo: [],
            getTargetForStage: () => stage,
            getTargetById: id => [stage, sprite].find(target => target.id === id)
        }
    };
    return vm;
};

const render = (props = {}) => mountWithIntl(
    <CodeWorkbench
        devState={extensionDevInitialState}
        dispatch={jest.fn()}
        editingTarget="sprite"
        sprites={{sprite: {order: 0}}}
        vm={makeVm()}
        {...props}
    />
);

describe('code workbench', () => {
    beforeEach(() => {
        clearTexts();
        mockApply.mockClear();
        localStorage.setItem('mw:code-mode:explorer-open', 'true');
    });

    test('first entry opens the editing target scripts file and lists every target', async () => {
        const wrapper = render();
        await Promise.resolve();
        await Promise.resolve();
        wrapper.update();
        const rows = wrapper.find('[role="treeitem"]').map(node => node.text());
        expect(rows).toEqual(expect.arrayContaining(['Stage', 'Sprite1', 'scripts.fractch', 'Extensions']));
        expect(wrapper.find(EditorTabs)
            .find('[role="tab"]')
            .map(node => node.text())).toEqual([
            expect.stringContaining('scripts.fractch')
        ]);
        expect(wrapper.find('[data-mw-text-tab="true"]').length).toBe(1);
        wrapper.unmount();
    });

    test('a reveal request is consumed and opens the block target', () => {
        const dispatch = jest.fn();
        const wrapper = render({dispatch, reveal: {kind: 'block', targetId: 'sprite', id: 'b', nonce: 7}});
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({nonce: 7}));
        wrapper.unmount();
    });

    test('opening a costume of another sprite makes it the editing target', () => {
        const vm = makeVm();
        const wrapper = render({vm});
        const instance = wrapper.find(CodeWorkbench).instance();
        const stage = vm.runtime.getTargetForStage();
        const costume = stage.getCostumes()[0];
        instance.handleExplorerOpen({
            type: 'costume',
            targetId: 'stage',
            itemId: require('../../../src/lib/asset-identity.js').itemIdFor(costume)
        }, {preview: true});
        expect(vm.setEditingTarget).toHaveBeenCalledWith('stage');
        wrapper.unmount();
    });

    test('a dirty script tab shows the dot, has no Apply button and applies on Mod+Enter', async () => {
        const wrapper = render();
        wrapper.find(CodeWorkbench).instance()
            .handleActivateTab('script:sprite');
        await Promise.resolve();
        await Promise.resolve();
        wrapper.update();
        const apply = () => wrapper.find('button').filterWhere(node => node.prop('aria-label') === 'Apply');
        expect(apply()).toHaveLength(0);
        updateText('sprite', {doc: `${getText('sprite').doc}\n// note\n`});
        wrapper.update();
        expect(hasUnappliedCode()).toBe(true);
        expect(apply()).toHaveLength(0);
        const tabs = wrapper.find('EditorTabs').first()
            .prop('tabs');
        expect(tabs.find(tab => tab.key === 'script:sprite').dirty).toBe(true);
        executeShortcut({actionType: 'callback', action: 'applyFile'});
        expect(mockApply).toHaveBeenCalledWith('sprite');
        wrapper.unmount();
    });

    test('collaboration makes the text read only and shows the lock message first', async () => {
        const wrapper = render({collaborating: true});
        wrapper.find(CodeWorkbench).instance()
            .handleActivateTab('script:sprite');
        await Promise.resolve();
        await Promise.resolve();
        wrapper.update();
        updateText('sprite', {doc: 'changed'});
        wrapper.update();
        expect(wrapper.text()).toContain('Editing code is unavailable during collaboration');
        wrapper.unmount();
    });

    describe('saved tiles', () => {
        const activeTabs = wrapper => wrapper.instance().state.layout.groups.map(group => group.activeKey);
        const renamedVm = prefix => {
            const vm = makeVm();
            for (const target of vm.runtime.targets) target.id = `${prefix}-${target.id}`;
            vm.runtime.getTargetById = id => vm.runtime.targets.find(target => target.id === id);
            return vm;
        };
        const openFrom = (openedFrom, props) => {
            const vm = props.vm || makeVm();
            projectSession(vm).openedFrom = openedFrom;
            return render({projectReady: true, ...props, vm});
        };
        const saveTwoTiles = openedFrom => {
            const wrapper = openFrom(openedFrom, {});
            wrapper.instance().handleReveal({kind: 'target', targetId: 'stage'});
            wrapper.instance().updateLayout(layout => splitTab(layout, 'g0', 'script:stage', 'row'));
            wrapper.unmount();
        };

        beforeEach(() => {
            localStorage.clear();
            sessionStorage.clear();
        });

        test('come back once the project has loaded, with new sprite ids', () => {
            saveTwoTiles('project:7');
            const vm = renamedVm('new');
            const wrapper = openFrom('project:7', {projectReady: false, editingTarget: 'new-sprite', vm});
            expect(activeTabs(wrapper)).toEqual(['script:new-sprite']);
            wrapper.setProps({projectReady: true});
            expect(activeTabs(wrapper)).toEqual(['script:new-sprite', 'script:new-stage']);
            expect(vm.setEditingTarget).toHaveBeenLastCalledWith('new-stage');
            wrapper.unmount();
            const other = openFrom('project:8', {vm: renamedVm('other')});
            expect(activeTabs(other)).toHaveLength(1);
            other.unmount();
        });

        test('each MistWarp project has its own', () => {
            const open = id => sessionStorage.setItem('mw:mistwarp-current-project', JSON.stringify({id}));
            open('one');
            saveTwoTiles('unsaved');
            open('two');
            const two = openFrom('unsaved', {vm: renamedVm('two')});
            expect(activeTabs(two)).toHaveLength(1);
            two.unmount();
            open('one');
            const one = openFrom('unsaved', {vm: renamedVm('one')});
            expect(activeTabs(one)).toHaveLength(2);
            one.unmount();
        });

        test.each([true, false])('a revealed block opens on top of them (project ready: %s)', projectReady => {
            saveTwoTiles('project:7');
            const id = `reveal${projectReady}`;
            const wrapper = openFrom('project:7', {
                projectReady,
                reveal: {kind: 'block', targetId: `${id}-sprite`, id: 'b', nonce: 3},
                vm: renamedVm(id)
            });
            wrapper.setProps({projectReady: true});
            expect(activeTabs(wrapper)).toHaveLength(2);
            const {focused, groups} = wrapper.instance().state.layout;
            expect(groups.find(group => group.id === focused).activeKey).toBe(`script:${id}-sprite`);
            wrapper.unmount();
        });

        test('restoring a costume tab leaves the costume the sprite wears alone', () => {
            const saving = openFrom('project:9', {vm: renamedVm('worn')});
            saving.instance().handleReveal({kind: 'currentCostume'});
            saving.unmount();
            const vm = renamedVm('later');
            const sprite = vm.runtime.targets[1];
            sprite.currentCostume = 1;
            const wrapper = openFrom('project:9', {editingTarget: 'other', vm});
            expect(activeTabs(wrapper)[0]).toMatch(/^costume:later-sprite/);
            expect(sprite.setCostume).not.toHaveBeenCalled();
            wrapper.unmount();
        });

        test('come back when the project is replaced in place, but not in a live session', () => {
            saveTwoTiles('project:7');
            const vm = renamedVm('pulled');
            const wrapper = openFrom('project:7', {vm});
            expect(activeTabs(wrapper)).toHaveLength(2);
            for (const target of vm.runtime.targets) target.id = `again-${target.id}`;
            wrapper.instance().handleProjectLoaded();
            expect(activeTabs(wrapper)).toEqual(['script:again-pulled-sprite', 'script:again-pulled-stage']);
            wrapper.setProps({collaborating: true});
            for (const target of vm.runtime.targets) target.id = `host-${target.id}`;
            wrapper.instance().handleProjectLoaded();
            expect(activeTabs(wrapper)).toHaveLength(1);
            wrapper.unmount();
            const back = openFrom('project:7', {vm: renamedVm('back')});
            expect(activeTabs(back)).toHaveLength(2);
            back.unmount();
        });

        test('a project from somewhere else never takes or replaces them', () => {
            saveTwoTiles('project:7');
            const vm = renamedVm('mine');
            const wrapper = openFrom('project:7', {vm});
            projectSession(vm).openedFrom = null;
            for (const target of vm.runtime.targets) target.id = `cloned-${target.id}`;
            wrapper.instance().handleProjectLoaded();
            expect(activeTabs(wrapper)).toHaveLength(1);
            wrapper.unmount();
            const link = openFrom('link:abc', {vm: renamedVm('link')});
            expect(activeTabs(link)).toHaveLength(1);
            link.unmount();
            const back = openFrom('project:7', {vm: renamedVm('returned')});
            expect(activeTabs(back)).toHaveLength(2);
            back.unmount();
        });
    });
});

describe('code workbench target updates', () => {
    test('renders sprite movement once per interval and an added sprite at once', () => {
        jest.useFakeTimers();
        let now = 1000;
        jest.spyOn(Date, 'now').mockImplementation(() => now);
        const renders = jest.spyOn(CodeWorkbench.prototype, 'render');
        const sprites = x => ({sprite: {order: 0, x}});
        const vm = makeVm();
        vm.runtime.threads = [];
        const wrapper = render({sprites: sprites(0), vm});
        now += 1000;
        wrapper.setProps({sprites: sprites(1)});
        const before = renders.mock.calls.length;
        for (let x = 2; x < 10; x++) {
            now += 16;
            wrapper.setProps({sprites: sprites(x)});
        }
        expect(renders.mock.calls.length).toBe(before);
        jest.advanceTimersByTime(250);
        expect(renders.mock.calls.length).toBe(before + 1);
        wrapper.setProps({sprites: {...sprites(9), other: {order: 1}}});
        expect(renders.mock.calls.length).toBe(before + 2);
        wrapper.unmount();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });
});
