import PropTypes from 'prop-types';
import React, {useState} from 'react';
import {act} from 'react-dom/test-utils';
import {Provider} from 'react-redux';
import {createStore} from 'redux';

import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import LockedEditorFrame from '../../../src/containers/locked-editor-frame.jsx';
import WindowManager from '../../../src/addons/window-system/window-manager.js';
import {setText} from '../../../src/lib/code-mode/text-store.js';
import {lockedEditor} from '../../../src/lib/locked-editor.js';
import {beginProjectOperation} from '../../../src/lib/project-operation.js';
import useLockedEditor from '../../../src/lib/use-locked-editor.js';
import {PROJECT_CODE, extensionAccess} from '../../../src/modules/extension-access';
import {runShortcut} from '../../../src/lib/shortcuts/event-router.js';

jest.mock('../../../src/addons/settings-store-singleton', () => ({
    addEventListener: () => {}, removeEventListener: () => {}
}));
jest.mock('../../../src/containers/locked-backpack.jsx', () => () => null);
jest.mock('../../../src/lib/shortcuts/event-router.js', () => ({runShortcut: jest.fn()}));
jest.mock('../../../src/lib/rotur/availability.js', () => ({hasRotur: () => true}));

const makeVM = () => ({
    addLoadProjectInterceptor: jest.fn(),
    loadProject: jest.fn(() => Promise.resolve()),
    runtime: {emitProjectChanged: jest.fn(), off: jest.fn(), on: jest.fn()},
    saveProjectSb3: jest.fn(() => Promise.resolve(new ArrayBuffer(1))),
    saveProjectSb3DontZip: jest.fn(() => ({})),
    stopAll: jest.fn()
});

const makeStore = (vm, {live = false, settings = {}} = {}) => {
    const actions = [];
    const store = createStore((state, action) => {
        actions.push(action);
        return {
            locales: {locale: 'en'},
            scratchGui: {
                assetDrag: {dragging: false},
                collaboration: {isConnected: live},
                modals: {settingsModal: false},
                projectState: {loadingState: 'SHOWING_WITH_ID'},
                projectTitle: 'Game',
                rotur: {id: '1', username: 'mist'},
                theme: {theme: {}},
                tw: {username: 'mist', ...settings},
                vm
            }
        };
    });
    return {actions, store};
};

const Editor = ({isPlayerOnly, vm}) => {
    const [slot, setSlot] = useState(null);
    const {phase} = useLockedEditor(vm);
    return (
        <div data-phase={phase}>
            {isPlayerOnly ? null : <div ref={setSlot} />}
            <LockedEditorFrame
                isPlayerOnly={isPlayerOnly}
                slot={slot}
            />
        </div>
    );
};

Editor.propTypes = {
    isPlayerOnly: PropTypes.bool,
    vm: PropTypes.shape({})
};

const Page = ({isPlayerOnly, store, vm}) => (
    <Provider store={store}>
        <Editor
            isPlayerOnly={isPlayerOnly}
            vm={vm}
        />
    </Provider>
);

Page.propTypes = {
    isPlayerOnly: PropTypes.bool,
    store: PropTypes.shape({}),
    vm: PropTypes.shape({})
};

const mountFrame = (vm, options) => mountWithIntl(
    <Page
        store={makeStore(vm, options).store}
        vm={vm}
    />
);

describe('LockedEditorFrame', () => {
    test('stays out of the way of a project that needs nothing', () => {
        const wrapper = mountFrame(makeVM());
        expect(wrapper.find('iframe')).toHaveLength(0);
        wrapper.unmount();
    });

    test('opens a locked frame once something needs the whole page', () => {
        const vm = makeVM();
        const wrapper = mountFrame(vm);
        act(() => extensionAccess(vm).withhold({url: PROJECT_CODE}));
        wrapper.update();
        const frame = wrapper.find('iframe');
        expect(frame.prop('sandbox')).not.toContain('allow-same-origin');
        expect(frame.prop('sandbox')).not.toContain('allow-top-navigation');
        expect(frame.prop('referrerPolicy')).toBe('no-referrer');
        expect(frame.prop('allow')).not.toMatch(/camera|microphone|geolocation|clipboard-read/);
        expect(lockedEditor(vm).isLocked()).toBe(true);
        expect(wrapper.text()).toContain('Opening the project');
        wrapper.unmount();
    });

    test('hands over the saved copies, and extensions that come later once it is open', () => {
        const vm = makeVM();
        const editor = lockedEditor(vm);
        const start = jest.spyOn(editor, 'start');
        const add = jest.spyOn(editor, 'addExtensions').mockImplementation(() => {});
        const {subscribe} = editor;
        const listeners = new Set();
        jest.spyOn(editor, 'subscribe').mockImplementation(listener => {
            listeners.add(listener);
            return subscribe(listener);
        });
        const notify = () => listeners.forEach(listener => listener());
        const access = extensionAccess(vm);
        const wrapper = mountFrame(vm);
        act(() => access.withhold({url: 'https://example.com/a.js', source: 'https://api.mistwarp.org/copy'}));
        expect(start.mock.calls[0][0]).toMatchObject({
            extensions: ['https://example.com/a.js'],
            sources: {'https://example.com/a.js': 'https://api.mistwarp.org/copy'}
        });
        act(() => access.withhold({url: 'https://example.com/b.js'}));
        expect(add).not.toHaveBeenCalled();
        const state = {...editor.getState(), phase: 'open'};
        jest.spyOn(editor, 'getState').mockReturnValue(state);
        act(() => notify());
        expect(add).toHaveBeenCalledWith({extensions: ['https://example.com/b.js'], sources: {}});
        act(() => access.withhold({url: 'https://example.com/c.js', source: 'https://api.mistwarp.org/c'}));
        expect(add).toHaveBeenLastCalledWith({
            extensions: ['https://example.com/c.js'],
            sources: {'https://example.com/c.js': 'https://api.mistwarp.org/c'}
        });
        wrapper.unmount();
    });

    test('a recovered frame gets the full current options after opening, while a new project keeps its own', () => {
        const vm = makeVM();
        const editor = lockedEditor(vm);
        const run = jest.spyOn(editor, 'run');
        const listeners = new Set();
        jest.spyOn(editor, 'subscribe').mockImplementation(listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        });
        const initial = {...editor.getState(), phase: 'open', direct: true};
        const state = jest.spyOn(editor, 'getState').mockReturnValue(initial);
        const change = next => act(() => {
            state.mockReturnValue({...initial, ...next});
            for (const listener of listeners) listener();
        });
        const settings = {framerate: 47, compilerOptions: {warpTimer: true}, runtimeOptions: {realLayerIndexes: true}};
        const {store} = makeStore(vm, {settings});
        const wrapper = mountWithIntl(<Page
            store={store}
            vm={vm}
        />);
        const options = () => run.mock.calls.filter(([command]) => command === 'options');
        expect(options()).toHaveLength(0);
        change({phase: 'stopped'});
        change({phase: 'starting', generation: 1, reopened: true});
        settings.interpolation = true;
        act(() => {
            store.dispatch({type: 'interpolation'});
        });
        expect(options()).toHaveLength(0);
        change({generation: 1, reopened: true});
        expect(options()).toEqual([['options', expect.objectContaining(settings)]]);
        change({phase: 'starting', generation: 2});
        change({generation: 2});
        expect(options()).toHaveLength(1);
        wrapper.unmount();
    });

    test('locks during a live session too, and leaves the window with the invite link open', () => {
        const windows = ['collaborationModal', 'other'].map(id => ({id, close: jest.fn()}));
        jest.spyOn(WindowManager, 'getAllWindows').mockReturnValue(windows);
        const vm = makeVM();
        extensionAccess(vm).withhold({url: PROJECT_CODE});
        const wrapper = mountFrame(vm, {live: true});
        wrapper.update();
        expect(wrapper.find('iframe')).toHaveLength(1);
        expect(lockedEditor(vm).isLocked()).toBe(true);
        expect(windows.map(({close}) => close.mock.calls.length)).toEqual([0, 1]);
        WindowManager.getAllWindows.mockRestore();
        wrapper.unmount();
    });

    test('offers to open the project again after it closed its frame', async () => {
        const vm = makeVM();
        vm.saveProjectSb3.mockImplementationOnce(() => Promise.reject(new Error('broken')));
        extensionAccess(vm).withhold({url: PROJECT_CODE});
        const wrapper = mountFrame(vm);
        await act(async () => {
            for (let index = 0; index < 5; index++) await Promise.resolve();
        });
        wrapper.update();
        expect(wrapper.find('iframe')).toHaveLength(0);
        act(() => wrapper.find('button').prop('onClick')());
        wrapper.update();
        expect(wrapper.find('iframe')).toHaveLength(1);
        wrapper.unmount();
    });

    test('runs what the project asks for through the usual shortcuts', () => {
        const vm = makeVM();
        const editor = lockedEditor(vm);
        const onCommand = jest.spyOn(editor, 'onCommand');
        const wrapper = mountFrame(vm);
        const requested = jest.fn();
        window.addEventListener('mw:request-new-project', requested);
        onCommand.mock.calls[0][0]('save');
        onCommand.mock.calls[0][0]('newProject');
        expect(runShortcut.mock.calls).toEqual([['save']]);
        expect(requested).toHaveBeenCalledTimes(1);
        window.removeEventListener('mw:request-new-project', requested);
        wrapper.unmount();
    });

    test('opens a project again only once it has loaded', async () => {
        const vm = makeVM();
        extensionAccess(vm).withhold({url: PROJECT_CODE});
        const wrapper = mountFrame(vm);
        const editor = lockedEditor(vm);
        const first = editor.getState().generation;
        const [[interceptor]] = vm.addLoadProjectInterceptor.mock.calls;
        let finish;
        let loading;
        act(() => {
            loading = interceptor(null, {}, () => new Promise(resolve => {
                finish = resolve;
            }));
        });
        expect(editor.isLocked()).toBe(false);
        await act(async () => {
            finish();
            await loading;
        });
        expect(editor.getState()).toMatchObject({generation: first + 1, phase: 'starting'});
        wrapper.unmount();
    });

    test('leaving the editor brings the latest version out before the frame goes', async () => {
        const vm = makeVM();
        extensionAccess(vm).withhold({url: PROJECT_CODE});
        const {store} = makeStore(vm);
        const wrapper = mountWithIntl(
            <Page
                store={store}
                vm={vm}
            />
        );
        const editor = lockedEditor(vm);
        const release = jest.spyOn(editor, 'release').mockImplementation(() => new Promise(() => {}));
        const finishSave = beginProjectOperation(vm);
        wrapper.setProps({isPlayerOnly: true});
        await Promise.resolve();
        expect(release).not.toHaveBeenCalled();
        finishSave();
        for (let index = 0; index < 5; index++) await Promise.resolve();
        wrapper.update();
        expect(release).toHaveBeenCalledTimes(1);
        expect(wrapper.find('iframe')).toHaveLength(1);
        expect(editor.getState().phase).toBe('starting');
        wrapper.unmount();
        expect(editor.getState().phase).toBe('stopped');
    });

    test('waits for code that is not applied yet', () => {
        const vm = makeVM();
        extensionAccess(vm).withhold({url: PROJECT_CODE});
        setText('sprite', {targetId: 'sprite', draft: true, doc: 'x'});
        const wrapper = mountFrame(vm);
        wrapper.update();
        expect(lockedEditor(vm).isLocked()).toBe(false);
        expect(wrapper.text()).toContain('Code mode');
        act(() => {
            setText('sprite', null);
        });
        wrapper.update();
        expect(lockedEditor(vm).isLocked()).toBe(true);
        expect(wrapper.find('iframe')).toHaveLength(1);
        wrapper.unmount();
    });

    test('asks before going on with an older copy', async () => {
        const vm = makeVM();
        const editor = lockedEditor(vm);
        const onUnreadable = jest.spyOn(editor, 'onUnreadable');
        const {actions, store} = makeStore(vm);
        const wrapper = mountWithIntl(
            <Page
                store={store}
                vm={vm}
            />
        );
        const answer = onUnreadable.mock.calls[0][0](Date.now());
        const {dialogConfig} = actions[actions.length - 1];
        expect(dialogConfig.type).toBe('confirm');
        dialogConfig.onCancel();
        await expect(answer).resolves.toBe(false);
        wrapper.unmount();
    });
});
