import {lockedEditor} from '../../../src/lib/locked-editor.js';
import React from 'react';
import {Provider} from 'react-redux';
const {mountWithIntl} = require('../../helpers/intl-helpers.jsx');

import configureStore from 'redux-mock-store';

import CrashMessageComponent from '../../../src/components/crash-message/crash-message.jsx';
import ErrorBoundary from '../../../src/containers/error-boundary.jsx';

const ChildComponent = () => <div>hello</div>;

const waitForDownload = async () => {
    for (let tries = 0; tries < 200 && !window.URL.createObjectURL.mock.calls.length; tries++) {
        await new Promise(resolve => setTimeout(resolve, 5));
    }
};

describe('ErrorBoundary', () => {
    const mockStore = configureStore();
    let store;

    beforeEach(() => {
        store = mockStore({
            locales: {
                isRtl: false,
                locale: 'en-US'
            }
        });
    });

    test('ErrorBoundary shows children before error and CrashMessageComponent after', () => {
        const child = <ChildComponent />;
        const wrapper = mountWithIntl(
            <Provider store={store}><ErrorBoundary action="test">{child}</ErrorBoundary></Provider>
        );
        const errorSite = wrapper.childAt(0).childAt(0);

        // @ts-ignore: 'onReload' prop is absent because this component will only be used for pattern matching
        const crashMessagePattern = <CrashMessageComponent />;

        expect(wrapper.containsMatchingElement(child)).toBeTruthy();
        expect(wrapper.containsMatchingElement(crashMessagePattern)).toBeFalsy();

        errorSite.simulateError(new Error('fake error for testing purposes'));

        expect(wrapper.containsMatchingElement(child)).toBeFalsy();
        expect(wrapper.containsMatchingElement(crashMessagePattern)).toBeTruthy();
    });

    test('reload preserves the requested project URL', () => {
        const originalLocation = window.location;
        const reload = jest.fn();
        Object.defineProperty(window, 'location', {
            configurable: true,
            value: {reload}
        });
        try {
            new ErrorBoundary({action: 'test'}).handleReload();
            expect(reload).toHaveBeenCalledTimes(1);
        } finally {
            Object.defineProperty(window, 'location', {configurable: true, value: originalLocation});
        }
    });

    test('the crash screen can download the project while the VM is still alive', async () => {
        const blob = new Blob(['sb3']);
        window.vm = {
            runtime: {targets: [{}]},
            saveProjectSb3: jest.fn(() => Promise.resolve(blob))
        };
        const createObjectURL = window.URL.createObjectURL;
        const revokeObjectURL = window.URL.revokeObjectURL;
        window.URL.createObjectURL = jest.fn(() => 'blob:project');
        window.URL.revokeObjectURL = jest.fn();
        try {
            const wrapper = mountWithIntl(
                <Provider store={store}><ErrorBoundary action="test"><ChildComponent /></ErrorBoundary></Provider>
            );
            wrapper.childAt(0).childAt(0)
                .simulateError(new Error('render failed'));
            wrapper.update();
            const button = wrapper.find('button').filterWhere(node => /Download project/.test(node.text()));
            expect(button).toHaveLength(1);
            button.simulate('click');
            await waitForDownload();
            expect(window.vm.saveProjectSb3).toHaveBeenCalledTimes(1);
            expect(window.URL.createObjectURL).toHaveBeenCalledWith(blob);
        } finally {
            delete window.vm;
            window.URL.createObjectURL = createObjectURL;
            window.URL.revokeObjectURL = revokeObjectURL;
        }
    });

    test('the crash screen dates its copy and downloads it without reading the closed editor', async () => {
        window.vm = {runtime: {targets: []}, addLoadProjectInterceptor: jest.fn(), saveProjectSb3: jest.fn()};
        const editor = lockedEditor(window.vm);
        editor.isolate();
        editor.hasCopy = () => true;
        editor.copyTime = () => new Date(2026, 0, 1, 10, 21).getTime();
        editor.refresh = jest.fn().mockRejectedValue(new Error('closed'));
        editor.files = jest.fn(() => ({'project.json': new TextEncoder().encode('{"targets":[]}')}));
        const {createObjectURL, revokeObjectURL} = window.URL;
        window.URL.createObjectURL = jest.fn(() => 'blob:copy');
        window.URL.revokeObjectURL = jest.fn();
        const wrapper = mountWithIntl(
            <Provider store={store}><ErrorBoundary action="test"><ChildComponent /></ErrorBoundary></Provider>
        );
        try {
            wrapper.find(ChildComponent).simulateError(new Error('boom'));
            wrapper.update();
            expect(wrapper.text()).toContain('Anything changed since 10:21');
            expect(editor.files).not.toHaveBeenCalled();
            wrapper.find('button').filterWhere(node => /Download project/.test(node.text()))
                .simulate('click');
            await waitForDownload();
            expect(editor.refresh).not.toHaveBeenCalled();
            expect(window.vm.saveProjectSb3).not.toHaveBeenCalled();
            expect(editor.files).toHaveBeenCalled();
            expect(window.URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
        } finally {
            wrapper.unmount();
            delete window.vm;
            window.URL.createObjectURL = createObjectURL;
            window.URL.revokeObjectURL = revokeObjectURL;
        }
    });

    test('the crash download is named after the project, not the page title', async () => {
        const blob = new Blob(['sb3']);
        window.vm = {
            runtime: {targets: [{}]},
            saveProjectSb3: jest.fn(() => Promise.resolve(blob))
        };
        const projectStore = mockStore({
            locales: {isRtl: false, locale: 'en-US'},
            scratchGui: {projectTitle: 'My: Game'}
        });
        const createObjectURL = window.URL.createObjectURL;
        const revokeObjectURL = window.URL.revokeObjectURL;
        window.URL.createObjectURL = jest.fn(() => 'blob:project');
        window.URL.revokeObjectURL = jest.fn();
        const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
        try {
            const wrapper = mountWithIntl(
                <Provider store={projectStore}>
                    <ErrorBoundary action="test"><ChildComponent /></ErrorBoundary>
                </Provider>
            );
            wrapper.childAt(0)
                .childAt(0)
                .simulateError(new Error('render failed'));
            wrapper.update();
            wrapper.find('button').filterWhere(node => /Download project/.test(node.text()))
                .simulate('click');
            await waitForDownload();
            expect(click.mock.instances[0].download).toBe('My_ Game.sb3');
        } finally {
            click.mockRestore();
            delete window.vm;
            window.URL.createObjectURL = createObjectURL;
            window.URL.revokeObjectURL = revokeObjectURL;
        }
    });

    test('an embed offers no download, because it may be playing smaller copies of the sounds', () => {
        window.vm = {runtime: {targets: [{}]}, saveProjectSb3: jest.fn()};
        const embedStore = mockStore({
            ...store.getState(),
            scratchGui: {...store.getState().scratchGui, mode: {isEmbedded: true}}
        });
        const wrapper = mountWithIntl(
            <Provider store={embedStore}><ErrorBoundary action="test"><ChildComponent /></ErrorBoundary></Provider>
        );
        try {
            wrapper.find(ChildComponent).simulateError(new Error('boom'));
            wrapper.update();
            expect(wrapper.containsMatchingElement(<CrashMessageComponent />)).toBeTruthy();
            expect(wrapper.find('button').filterWhere(node => /Download project/.test(node.text()))).toHaveLength(0);
        } finally {
            delete window.vm;
            wrapper.unmount();
        }
    });

    test('renderFallback replaces the crash screen and can reset', () => {
        let shouldThrow = true;
        const Thrower = () => {
            if (shouldThrow) throw new Error('panel broke');
            return <div>recovered</div>;
        };
        const renderFallback = jest.fn(({error, reset}) => (
            <button
                type="button"
                onClick={reset}
            >{error.message}</button>
        ));
        jest.spyOn(console, 'error').mockImplementation(() => {});
        try {
            const wrapper = mountWithIntl(
                <Provider store={store}>
                    <ErrorBoundary
                        action="test"
                        renderFallback={renderFallback}
                    ><Thrower /></ErrorBoundary>
                </Provider>
            );
            expect(wrapper.containsMatchingElement(<CrashMessageComponent />)).toBeFalsy();
            expect(wrapper.text()).toBe('panel broke');
            shouldThrow = false;
            wrapper.find('button').simulate('click');
            expect(wrapper.text()).toBe('recovered');
        } finally {
            console.error.mockRestore(); // eslint-disable-line no-console
        }
    });

    test('the download action is hidden when no project is loaded', () => {
        delete window.vm;
        const wrapper = mountWithIntl(
            <Provider store={store}><ErrorBoundary action="test"><ChildComponent /></ErrorBoundary></Provider>
        );
        wrapper.childAt(0).childAt(0)
            .simulateError(new Error('render failed'));
        wrapper.update();
        expect(wrapper.find('button').filterWhere(node => /Download project/.test(node.text()))).toHaveLength(0);
    });

    test('changing the reset key clears the crash and renders the children again', () => {
        const wrapper = mountWithIntl(
            <Provider store={store}>
                <ErrorBoundary
                    action="test"
                    resetKey="/one"
                ><ChildComponent /></ErrorBoundary>
            </Provider>
        );
        wrapper.childAt(0).childAt(0)
            .simulateError(new Error('render failed'));
        wrapper.update();
        expect(wrapper.containsMatchingElement(<CrashMessageComponent />)).toBeTruthy();

        wrapper.setProps({
            children: (
                <ErrorBoundary
                    action="test"
                    resetKey="/two"
                ><ChildComponent /></ErrorBoundary>
            )
        });
        wrapper.update();
        expect(wrapper.containsMatchingElement(<CrashMessageComponent />)).toBeFalsy();
        expect(wrapper.text()).toContain('hello');
    });
});
