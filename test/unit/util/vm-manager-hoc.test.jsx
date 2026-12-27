import 'web-audio-test-api';
WebAudioTestAPI.setState({
    'AudioContext#resume': 'enabled'
});

import React from 'react';
import configureStore from 'redux-mock-store';
import {mount} from 'enzyme';
import VM from 'scratch-vm';
import {LoadingState} from '../../../src/reducers/project-state';

import vmManagerHOC from '../../../src/lib/components/vm-manager-hoc.jsx';
import {setLoadHandoff} from '../../../src/modules/project-session';
import {lockedEditor} from '../../../src/lib/locked-editor.js';
import {ProjectReadError} from '../../../src/modules/locked-editor';

describe('VMManagerHOC', () => {
    const mockStore = configureStore();
    let store;
    let vm;

    beforeEach(() => {
        store = mockStore({
            scratchGui: {
                projectState: {},
                mode: {},
                vmStatus: {}
            },
            locales: {
                locale: '',
                messages: {}
            }
        });
        vm = new VM();
        vm.attachAudioEngine = jest.fn();
        vm.setCompatibilityMode = jest.fn();
        vm.setLocale = jest.fn();
        vm.start = jest.fn();
    });
    test('when it mounts in player mode, the vm is initialized but not started', () => {
        const Component = () => (<div />);
        const WrappedComponent = vmManagerHOC(Component);
        mount(
            <WrappedComponent
                isPlayerOnly
                isStarted={false}
                store={store}
                vm={vm}
            />
        );
        expect(vm.attachAudioEngine.mock.calls.length).toBe(1);
        expect(vm.setLocale.mock.calls.length).toBe(1);
        expect(vm.initialized).toBe(true);

        // But vm should not be started automatically
        expect(vm.start).not.toHaveBeenCalled();
    });
    test('when it mounts in editor mode, the vm is initialized and started', () => {
        const Component = () => (<div />);
        const WrappedComponent = vmManagerHOC(Component);
        mount(
            <WrappedComponent
                isPlayerOnly={false}
                isStarted={false}
                store={store}
                vm={vm}
            />
        );
        expect(vm.attachAudioEngine.mock.calls.length).toBe(1);
        expect(vm.setLocale.mock.calls.length).toBe(1);
        expect(vm.initialized).toBe(true);

        expect(vm.start).toHaveBeenCalled();
    });
    test('if it mounts with an initialized vm, it does not reinitialize the vm but will start it', () => {
        const Component = () => <div />;
        const WrappedComponent = vmManagerHOC(Component);
        vm.initialized = true;
        mount(
            <WrappedComponent
                isPlayerOnly={false}
                isStarted={false}
                store={store}
                vm={vm}
            />
        );
        expect(vm.attachAudioEngine.mock.calls.length).toBe(0);
        expect(vm.setLocale.mock.calls.length).toBe(0);
        expect(vm.initialized).toBe(true);

        expect(vm.start).toHaveBeenCalled();
    });

    test('if it mounts without starting the VM, it can be started by switching to editor mode', () => {
        const Component = () => <div />;
        const WrappedComponent = vmManagerHOC(Component);
        vm.initialized = true;
        const mounted = mount(
            <WrappedComponent
                isPlayerOnly
                isStarted={false}
                store={store}
                vm={vm}
            />
        );
        expect(vm.start).not.toHaveBeenCalled();
        mounted.setProps({
            isPlayerOnly: false
        });
        expect(vm.start).toHaveBeenCalled();
    });
    test('if it mounts with an initialized and started VM, it does not start again', () => {
        const Component = () => <div />;
        const WrappedComponent = vmManagerHOC(Component);
        vm.initialized = true;
        const mounted = mount(
            <WrappedComponent
                isPlayerOnly
                isStarted
                store={store}
                vm={vm}
            />
        );
        expect(vm.start).not.toHaveBeenCalled();
        mounted.setProps({
            isPlayerOnly: false
        });
        expect(vm.start).not.toHaveBeenCalled();
    });
    test('if the isLoadingWithId prop becomes true, it loads project data into the vm', () => {
        vm.loadProject = jest.fn(() => Promise.resolve());
        const mockedOnLoadedProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = vmManagerHOC(Component);
        const mounted = mount(
            <WrappedComponent
                fontsLoaded
                isLoadingWithId={false}
                store={store}
                vm={vm}
                onLoadedProject={mockedOnLoadedProject}
            />
        );
        mounted.setProps({
            canSave: true,
            isLoadingWithId: true,
            loadingState: LoadingState.LOADING_VM_WITH_ID,
            projectData: '100'
        });
        expect(vm.loadProject).toHaveBeenLastCalledWith('100', {skipGitImport: true});
        // nextTick needed since vm.loadProject is async, and we have to wait for it :/
        process.nextTick(() => (
            expect(mockedOnLoadedProject).toHaveBeenLastCalledWith(LoadingState.LOADING_VM_WITH_ID, true)
        ));
    });
    test('font loading state does not gate project loading', () => {
        vm.loadProject = jest.fn(() => Promise.resolve());
        const mockedOnLoadedProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = vmManagerHOC(Component);
        const mounted = mount(
            <WrappedComponent
                isLoadingWithId={false}
                store={store}
                vm={vm}
                onLoadedProject={mockedOnLoadedProject}
            />
        );
        mounted.setProps({
            canSave: false,
            fontsLoaded: false,
            isLoadingWithId: true,
            loadingState: LoadingState.LOADING_VM_WITH_ID,
            projectData: '100'
        });
        expect(vm.loadProject).toHaveBeenLastCalledWith('100', {skipGitImport: true});
        process.nextTick(() => (
            expect(mockedOnLoadedProject).toHaveBeenLastCalledWith(LoadingState.LOADING_VM_WITH_ID, false)
        ));
    });

    test('a second load cannot replace code while the first load is running', async () => {
        const loadResolvers = [];
        vm.loadProject = jest.fn(() => new Promise(resolve => loadResolvers.push(resolve)));
        const onLoadedProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = vmManagerHOC(Component);
        const mounted = mount(
            <WrappedComponent
                fontsLoaded
                isLoadingWithId={false}
                isStarted
                onLoadedProject={onLoadedProject}
                store={store}
                vm={vm}
            />
        );

        mounted.setProps({
            canSave: false,
            isLoadingWithId: true,
            loadingState: LoadingState.LOADING_VM_WITH_ID,
            projectData: 'old'
        });
        mounted.setProps({isLoadingWithId: false});
        mounted.setProps({
            canSave: true,
            isLoadingWithId: true,
            loadingState: LoadingState.LOADING_VM_WITH_ID,
            projectData: 'new'
        });

        expect(loadResolvers).toHaveLength(1);
        loadResolvers[0]();
        for (let i = 0; i < 10; i++) await Promise.resolve();
        expect(onLoadedProject).not.toHaveBeenCalled();
    });

    const mountWithFailure = async error => {
        const editor = lockedEditor(vm);
        editor.isolate();
        let state = {...editor.getState(), phase: 'stopped'};
        let listener;
        jest.spyOn(editor, 'getState').mockImplementation(() => state);
        jest.spyOn(editor, 'subscribe').mockImplementation(callback => {
            listener = callback;
            return () => {
                listener = null;
            };
        });
        vm.loadProject = jest.fn(() => Promise.reject(error));
        vm.runtime.handleProjectLoaded = jest.fn();
        const onError = jest.fn();
        const onLoadedProject = jest.fn();
        const WrappedComponent = vmManagerHOC(() => <div />);
        const mounted = mount(
            <WrappedComponent
                isLoadingWithId
                loadingState={LoadingState.LOADING_VM_WITH_ID}
                projectData="project"
                store={store}
                vm={vm}
                onError={onError}
                onLoadedProject={onLoadedProject}
            />
        );
        const flush = () => new Promise(resolve => setTimeout(resolve));
        await flush();
        return {
            mounted,
            onError,
            onLoadedProject,
            editor,
            retry: async readError => {
                state = {...state, phase: 'starting'};
                listener();
                state = {...state, phase: readError ? 'stopped' : 'open', readError};
                listener();
                await flush();
            }
        };
    };

    test('a file rejected by the isolated editor shows its error without waiting for a retry', async () => {
        const error = new ProjectReadError('Unknown extension: example');
        const {mounted, onError, onLoadedProject, editor} = await mountWithFailure(error);
        expect(onError).toHaveBeenCalledWith(error);
        expect(editor.subscribe).not.toHaveBeenCalled();
        expect(onLoadedProject).not.toHaveBeenCalled();
        mounted.unmount();
    });

    test('a frame that failed to start can finish the first load on retry', async () => {
        const {mounted, onError, onLoadedProject, retry} = await mountWithFailure(new Error('No frame'));
        expect(onError).not.toHaveBeenCalled();
        expect(onLoadedProject).not.toHaveBeenCalled();
        await retry();
        expect(vm.runtime.handleProjectLoaded).toHaveBeenCalledTimes(1);
        expect(onLoadedProject).toHaveBeenCalledTimes(1);
        expect(onError).not.toHaveBeenCalled();
        mounted.unmount();
    });

    test('a file rejected after a startup retry still reaches the error screen', async () => {
        const {mounted, onError, onLoadedProject, retry} = await mountWithFailure(new Error('No frame'));
        const error = new ProjectReadError('The project file is empty.');
        await retry(error);
        expect(onError).toHaveBeenCalledWith(error);
        expect(onLoadedProject).not.toHaveBeenCalled();
        mounted.unmount();
    });

    test('version history does not keep the editor on the loading screen', async () => {
        let finishHistory;
        vm.loadProject = jest.fn(() => Promise.resolve());
        const prepareProjectHistory = jest.fn(() => new Promise(resolve => {
            finishHistory = resolve;
        }));
        setLoadHandoff(vm, {prepareHistory: prepareProjectHistory});
        const onLoadedProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = vmManagerHOC(Component);
        const mounted = mount(
            <WrappedComponent
                fontsLoaded
                isLoadingWithId={false}
                isStarted
                onLoadedProject={onLoadedProject}
                store={store}
                vm={vm}
            />
        );

        mounted.setProps({
            canSave: true,
            isLoadingWithId: true,
            loadingState: LoadingState.LOADING_VM_WITH_ID,
            projectData: 'project'
        });
        await Promise.resolve();

        for (let i = 0; i < 10; i++) await Promise.resolve();
        expect(onLoadedProject).toHaveBeenCalledWith(LoadingState.LOADING_VM_WITH_ID, true);
        await Promise.resolve();
        expect(prepareProjectHistory).toHaveBeenCalledTimes(1);
        finishHistory();
    });
});
