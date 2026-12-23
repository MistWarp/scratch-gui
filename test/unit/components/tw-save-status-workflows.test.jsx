import React from 'react';
import {act} from 'react-dom/test-utils';
import {mountWithIntl} from '../../helpers/intl-helpers.jsx';

import {getSaveStatus, TWSaveStatus} from '../../../src/components/menu-bar/tw-save-status.jsx';
import {beginProjectOperation} from '../../../src/lib/project-operation.js';
import openMistWarpShareWindow from '../../../src/lib/mw/open-mw-share-window.js';
import {
    getMistWarpAction,
    getRememberedPlatformProjectState,
    getScratchOrigin
} from '../../../src/lib/community/publish.js';
import {resetEditorIntent} from '../../../src/lib/mw/editor-intent.js';
import {unappliedFileCount} from '../../../src/lib/code-mode/text-store.js';

jest.mock('../../../src/lib/community/enabled.js', () => true);
jest.mock('../../../src/lib/community/publish.js', () => ({
    getMistWarpAction: jest.fn(() => 'update'),
    getRememberedPlatformProjectState: jest.fn(() => ({id: 'project', isOwner: true})),
    getScratchOrigin: jest.fn(() => null)
}));
jest.mock('../../../src/lib/mw/open-mw-share-window.js', () => jest.fn());
jest.mock('../../../src/lib/code-mode/text-store.js', () => ({
    ...jest.requireActual('../../../src/lib/code-mode/text-store.js'),
    unappliedFileCount: jest.fn(() => 0)
}));

const {setSaveFeedback} = require('../../../src/lib/mw/save-feedback.js');

describe('MistWarp save status', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('opens the update window for an existing MistWarp project', () => {
        const onProjectUnchanged = jest.fn();
        const vm = {};
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectChanged
                projectTitle="Project"
                roturReady
                onProjectUnchanged={onProjectUnchanged}
                vm={vm}
            />
        );

        wrapper.find('button').simulate('click');

        expect(openMistWarpShareWindow).toHaveBeenCalledWith({
            vm,
            initialTitle: 'Project',
            action: 'update',
            onPublished: expect.any(Function)
        });
        openMistWarpShareWindow.mock.calls[0][0].onPublished();
        expect(onProjectUnchanged).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('describes how a local project will be saved', () => {
        getRememberedPlatformProjectState.mockReturnValueOnce(null);
        getMistWarpAction.mockReturnValueOnce('save');
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectChanged
                projectTitle="Project"
                roturReady
                onProjectUnchanged={jest.fn()}
                vm={{}}
            />
        );

        const button = wrapper.find('button');
        expect(button.text()).toBe('Save to MistWarpUnsaved changesUnsaved changes');
        // The button uploads, but Ctrl+S downloads a project not on MistWarp yet; the tooltip says so.
        expect(button.prop('title')).toBe('Unsaved changes. Uploads this project to your MistWarp account. ' +
            'Ctrl+S saves a copy to your computer instead.');
        expect(button.text()).not.toContain('Local project');
        wrapper.unmount();
    });

    test('keeps the remix label for someone else\'s project while signed out', () => {
        getRememberedPlatformProjectState.mockReturnValue({id: 'p9', isOwner: false, canRemix: true});
        getMistWarpAction.mockReturnValue('remix');
        const vm = {};
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectChanged
                projectTitle="Racer"
                roturStatus="idle"
                onProjectUnchanged={jest.fn()}
                vm={vm}
            />
        );

        const button = wrapper.find('button');
        expect(button.text()).toBe('Remix to MistWarpUnsaved changesUnsaved changes');
        button.simulate('click');
        expect(openMistWarpShareWindow).toHaveBeenCalledWith(expect.objectContaining({action: 'remix'}));
        wrapper.unmount();
        getRememberedPlatformProjectState.mockReturnValue({id: 'project', isOwner: true});
        getMistWarpAction.mockReturnValue('update');
    });

    test('shows the remix tip once the project from a Remix button has loaded', () => {
        window.history.replaceState(null, '', '/editor?from=remix#mw-p9');
        resetEditorIntent();
        getRememberedPlatformProjectState.mockReturnValue({id: 'p9', owner: 'ana', isOwner: false, canRemix: true});
        const listeners = {};
        const vm = {
            runtime: {
                targets: [],
                on: jest.fn((name, fn) => {
                    listeners[name] = fn;
                }),
                off: jest.fn()
            }
        };
        const onAlertDone = jest.fn();
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectTitle="Racer"
                roturReady
                onAlertDone={onAlertDone}
                onProjectUnchanged={jest.fn()}
                vm={vm}
            />
        );

        expect(window.location.search).toBe('');
        expect(window.location.hash).toBe('#mw-p9');
        expect(onAlertDone).not.toHaveBeenCalledWith('mwRemixHint');
        act(() => {
            listeners.PROJECT_LOADED();
        });
        expect(onAlertDone).toHaveBeenCalledWith('mwRemixHint');
        expect(vm.runtime.off).toHaveBeenCalledWith('PROJECT_LOADED', listeners.PROJECT_LOADED);
        wrapper.unmount();
        getRememberedPlatformProjectState.mockReturnValue({id: 'project', isOwner: true});
        window.history.replaceState(null, '', '/');
        resetEditorIntent();
    });

    test('shows the Scratch tip for a project opened from the Scratch import box', () => {
        window.history.replaceState(null, '', '/editor?from=scratch#123456');
        resetEditorIntent();
        getRememberedPlatformProjectState.mockReturnValue(null);
        getMistWarpAction.mockReturnValue('save');
        getScratchOrigin.mockReturnValue('123456');
        const vm = {runtime: {targets: [{}], on: jest.fn(), off: jest.fn()}};
        const onAlertDone = jest.fn();
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectTitle="Racer"
                roturReady
                onAlertDone={onAlertDone}
                onProjectUnchanged={jest.fn()}
                vm={vm}
            />
        );

        expect(onAlertDone).toHaveBeenCalledWith('mwScratchHint');
        wrapper.unmount();
        getRememberedPlatformProjectState.mockReturnValue({id: 'project', isOwner: true});
        getMistWarpAction.mockReturnValue('update');
        getScratchOrigin.mockReturnValue(null);
        window.history.replaceState(null, '', '/');
        resetEditorIntent();
    });

    test('shows visible progress and results for a download save', () => {
        const vm = {};
        const onShowAlert = jest.fn();
        const onCloseAlert = jest.fn();
        const onAlertDone = jest.fn();
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectChanged
                projectTitle="Project"
                roturReady
                vm={vm}
                onAlertDone={onAlertDone}
                onCloseAlert={onCloseAlert}
                onProjectUnchanged={jest.fn()}
                onShowAlert={onShowAlert}
            />
        );

        act(() => setSaveFeedback(vm, 'downloading'));
        expect(onShowAlert).toHaveBeenLastCalledWith('savingMwp');
        act(() => setSaveFeedback(vm, 'downloaded'));
        expect(onAlertDone).toHaveBeenCalledWith('twSaveToDiskSuccess');
        act(() => setSaveFeedback(vm, 'downloadFailed'));
        expect(onCloseAlert).toHaveBeenCalledWith('savingMwp');
        expect(onShowAlert).toHaveBeenLastCalledWith('savingError');
        // Another editor's saves do not show alerts here.
        onShowAlert.mockClear();
        act(() => setSaveFeedback({}, 'downloading'));
        expect(onShowAlert).not.toHaveBeenCalled();
        wrapper.unmount();
    });

    test('shows upload progress and the saved state next to the button', () => {
        const vm = {};
        const onShowAlert = jest.fn();
        const props = {
            alertsList: [],
            projectTitle: 'Project',
            roturReady: true,
            vm,
            onAlertDone: jest.fn(),
            onCloseAlert: jest.fn(),
            onProjectUnchanged: jest.fn(),
            onShowAlert
        };
        const wrapper = mountWithIntl(<TWSaveStatus
            projectChanged
            {...props}
        />);
        const statusText = () => wrapper.find('[role="status"]').text();
        expect(statusText()).toBe('Unsaved changes');

        act(() => setSaveFeedback(vm, 'uploading'));
        wrapper.update();
        expect(statusText()).toBe('Saving…');
        // Uploads (including background autosaves) don't flash alerts.
        expect(onShowAlert).not.toHaveBeenCalled();

        act(() => setSaveFeedback(vm, 'cloud'));
        wrapper.setProps({projectChanged: false});
        wrapper.update();
        expect(statusText()).toBe('Saved');
        expect(wrapper.find('button').text()).toBe('Save changesSaved just nowSavedSaved');
        wrapper.unmount();
    });

    test('says when autosave last uploaded the project and that leaving is safe', () => {
        jest.useFakeTimers();
        const start = new Date(2026, 10, 18, 16, 0, 0).getTime();
        const clock = jest.spyOn(Date, 'now').mockReturnValue(start);
        const vm = {};
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectChanged
                projectTitle="Project"
                roturReady
                onProjectUnchanged={jest.fn()}
                vm={vm}
            />
        );
        act(() => setSaveFeedback(vm, 'uploading'));
        act(() => setSaveFeedback(vm, 'cloud'));
        act(() => setSaveFeedback(vm, 'autosaved'));
        wrapper.setProps({projectChanged: false});
        wrapper.update();
        const button = () => wrapper.find('button');
        expect(button().text()).toBe('Save changesAutosaved just nowAutosavedAutosaved');
        expect(wrapper.find('[role="status"]').text()).toBe('Autosaved');
        expect(button().prop('title')).toBe('Autosaved just now. Autosave uploaded your latest changes to ' +
            'MistWarp, so it is safe to leave the editor.');

        clock.mockReturnValue(start + (4 * 60 * 1000));
        act(() => {
            jest.advanceTimersByTime(15 * 1000);
        });
        wrapper.update();
        expect(button().text()).toContain('Autosaved 4 min ago');

        clock.mockReturnValue(start + (2 * 60 * 60 * 1000));
        act(() => {
            jest.advanceTimersByTime(15 * 1000);
        });
        wrapper.update();
        expect(button().text()).toContain('Autosaved at 4:00 PM');

        wrapper.setProps({projectChanged: true});
        wrapper.update();
        expect(wrapper.find('[role="status"]').text()).toBe('Unsaved changes');
        expect(button().prop('title')).toContain('Autosave is off.');
        wrapper.unmount();
        clock.mockRestore();
        jest.useRealTimers();
    });

    test('does not call leaving safe while code edits are unapplied after an autosave', () => {
        unappliedFileCount.mockReturnValue(2);
        const vm = {};
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectChanged
                projectTitle="Project"
                roturReady
                onProjectUnchanged={jest.fn()}
                vm={vm}
            />
        );
        act(() => setSaveFeedback(vm, 'autosaved'));
        wrapper.setProps({projectChanged: false});
        wrapper.update();
        expect(wrapper.find('[role="status"]').text()).toBe('Saved. 2 files have changes that are not live');
        const [save, open] = wrapper.find('button').map(button => button);
        expect(save.prop('title')).not.toContain('safe to leave');
        expect(open.text()).toBe('Open');
        wrapper.unmount();
        unappliedFileCount.mockReturnValue(0);
    });

    test('keeps one live region while the status changes', () => {
        const vm = {};
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectChanged
                projectTitle="Project"
                roturReady
                onProjectUnchanged={jest.fn()}
                vm={vm}
            />
        );
        const live = () => wrapper.find('[role="status"]').getDOMNode();
        const before = live();
        act(() => setSaveFeedback(vm, 'autosaved'));
        wrapper.setProps({projectChanged: false});
        wrapper.update();
        expect(live()).toBe(before);
        expect(live().textContent).toBe('Autosaved');
        wrapper.unmount();
    });

    test('ignores clicks while another save or project change runs', () => {
        const vm = {};
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectChanged
                projectTitle="Project"
                roturReady
                onProjectUnchanged={jest.fn()}
                vm={vm}
            />
        );
        let release;
        act(() => {
            release = beginProjectOperation(vm);
        });
        wrapper.update();
        expect(wrapper.find('button').prop('aria-disabled')).toBe(true);
        wrapper.find('button').simulate('click');
        expect(openMistWarpShareWindow).not.toHaveBeenCalled();

        act(() => release());
        wrapper.update();
        expect(wrapper.find('button').prop('aria-disabled')).toBe(false);
        wrapper.find('button').simulate('click');
        expect(openMistWarpShareWindow).toHaveBeenCalledTimes(1);
        wrapper.unmount();
    });

    test('explains why a read-only project cannot be saved', () => {
        getRememberedPlatformProjectState.mockReturnValueOnce({id: 'p', isOwner: false, canRemix: false});
        getMistWarpAction.mockReturnValueOnce('remix');
        const wrapper = mountWithIntl(
            <TWSaveStatus
                alertsList={[]}
                projectChanged
                projectTitle="Project"
                roturReady
                onProjectUnchanged={jest.fn()}
                vm={{}}
            />
        );
        const button = wrapper.find('button');
        expect(button.prop('aria-disabled')).toBe(true);
        expect(button.prop('title')).toContain('You can\'t save changes to this project');
        expect(wrapper.find('[role="status"]').text()).toBe('Read-only');
        button.simulate('click');
        expect(openMistWarpShareWindow).not.toHaveBeenCalled();
        wrapper.unmount();
    });
});

describe('getSaveStatus', () => {
    const base = {busy: false, downloadError: false, feedback: null, isOwner: false, projectChanged: false};

    test('prefers progress, then failures, then unsaved edits, then the last save', () => {
        expect(getSaveStatus({...base, projectChanged: true, feedback: 'uploading'})).toBe('saving');
        expect(getSaveStatus({...base, busy: true})).toBe('preparingDownload');
        expect(getSaveStatus({...base, projectChanged: true, feedback: 'cloudFailed'})).toBe('saveFailed');
        expect(getSaveStatus({...base, projectChanged: true, feedback: 'cloud'})).toBe('unsaved');
        expect(getSaveStatus({...base, feedback: 'cloud'})).toBe('saved');
        expect(getSaveStatus({...base, isOwner: true, feedback: 'autosaved'})).toBe('autosaved');
        expect(getSaveStatus({...base, projectChanged: true, feedback: 'autosaved'})).toBe('unsaved');
        expect(getSaveStatus({...base, isOwner: true})).toBe('saved');
        expect(getSaveStatus({...base, feedback: 'downloaded'})).toBe('downloaded');
        expect(getSaveStatus({...base, readOnly: true, projectChanged: true})).toBe('readOnly');
        expect(getSaveStatus(base)).toBeNull();
    });
});
