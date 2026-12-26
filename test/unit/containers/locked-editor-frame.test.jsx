import React from 'react';
import {act} from 'react-dom/test-utils';
import {Provider} from 'react-redux';
import {createStore} from 'redux';

import {mountWithIntl} from '../../helpers/intl-helpers.jsx';
import LockedEditorFrame from '../../../src/containers/locked-editor-frame.jsx';
import {lockedEditor} from '../../../src/lib/locked-editor.js';
import {PROJECT_CODE, extensionAccess} from '../../../src/modules/extension-access';
import {runShortcut} from '../../../src/lib/shortcuts/event-router.js';

jest.mock('../../../src/addons/settings-store-singleton', () => ({
    addEventListener: () => {}, removeEventListener: () => {}
}));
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

const mountFrame = (vm, {live = false} = {}) => mountWithIntl(
    <Provider
        store={createStore(() => ({
            locales: {locale: 'en'},
            scratchGui: {
                collaboration: {isConnected: live},
                modals: {settingsModal: false},
                projectState: {loadingState: 'SHOWING_WITH_ID'},
                projectTitle: 'Game',
                rotur: {id: '1', username: 'mist'},
                theme: {theme: {}},
                tw: {username: 'mist'},
                vm
            }
        }))}
    >
        <LockedEditorFrame />
    </Provider>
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
        expect(frame.prop('allow')).not.toMatch(/camera|microphone|geolocation|clipboard-read/);
        expect(lockedEditor(vm).isLocked()).toBe(true);
        wrapper.unmount();
    });

    test('a live session is left as it is', () => {
        const vm = makeVM();
        extensionAccess(vm).withhold({url: PROJECT_CODE});
        const wrapper = mountFrame(vm, {live: true});
        wrapper.update();
        expect(wrapper.find('iframe')).toHaveLength(0);
        expect(lockedEditor(vm).isLocked()).toBe(false);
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
});
