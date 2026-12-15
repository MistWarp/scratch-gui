import {runAutosave} from '../../../src/lib/mw/autosave.js';
import {getRememberedPlatformProjectState, publishToMistWarp} from '../../../src/lib/community/publish.js';
import {projectSession} from '../../../src/modules/project-session';
import {getSaveFeedback} from '../../../src/lib/mw/save-feedback.js';

jest.mock('../../../src/lib/community/publish.js', () => ({
    getRememberedPlatformProjectState: jest.fn(),
    publishToMistWarp: jest.fn()
}));
jest.mock('../../../src/lib/community/enabled.js', () => ({
    __esModule: true,
    default: true
}));

const settings = {
    enabled: true,
    interval: 5,
    notifications: true,
    only_when_changed: true
};

beforeEach(() => {
    localStorage.clear();
    publishToMistWarp.mockReset();
    getRememberedPlatformProjectState.mockReset();
    getRememberedPlatformProjectState.mockReturnValue({id: '1', isOwner: true});
    publishToMistWarp.mockResolvedValue({id: '1'});
});

test('does nothing when autosave is disabled', async () => {
    const showToast = jest.fn();

    await expect(runAutosave({
        vm: {},
        projectChanged: true,
        showToast,
        settings: {...settings, enabled: false}
    })).resolves.toBe(false);

    expect(publishToMistWarp).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
});

test('skips unchanged projects when configured', async () => {
    await expect(runAutosave({
        vm: {},
        projectChanged: false,
        showToast: jest.fn(),
        settings
    })).resolves.toBe(false);

    expect(publishToMistWarp).not.toHaveBeenCalled();
});

test('skips projects missing from MistWarp or owned by someone else', async () => {
    getRememberedPlatformProjectState.mockReturnValueOnce(null);
    await expect(runAutosave({vm: {}, projectChanged: true, settings})).resolves.toBe(false);

    getRememberedPlatformProjectState.mockReturnValueOnce({id: '1', isOwner: false});
    await expect(runAutosave({vm: {}, projectChanged: true, settings})).resolves.toBe(false);

    expect(publishToMistWarp).not.toHaveBeenCalled();
});

test('pushes the worktree without committing', async () => {
    const onSaved = jest.fn();
    const showToast = jest.fn();

    await expect(runAutosave({
        vm: {},
        projectChanged: true,
        onSaved,
        showToast,
        settings
    })).resolves.toBe(true);

    expect(publishToMistWarp).toHaveBeenCalledWith(expect.objectContaining({
        updateOnly: true,
        commitChanges: false
    }));
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(expect.anything(), 'success');
    expect(showToast.mock.calls[0][0].props.defaultMessage).toBe('Project autosaved.');
});

test('marks the save status as autosaved', async () => {
    const vm = {};
    await expect(runAutosave({vm, projectChanged: true, settings})).resolves.toBe(true);
    expect(getSaveFeedback(vm)).toBe('autosaved');
});

test('leaves the save status alone when the project changed during the upload', async () => {
    const listeners = {};
    const vm = {on: (name, fn) => {
        listeners[name] = fn;
    }};
    publishToMistWarp.mockImplementation(async () => {
        listeners.PROJECT_CHANGED();
        return {id: '1'};
    });
    const onSaved = jest.fn();
    await expect(runAutosave({vm, projectChanged: true, onSaved, settings})).resolves.toBe(true);
    expect(getSaveFeedback(vm)).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
});

test('stays quiet when the upload agreement is pending', async () => {
    publishToMistWarp.mockRejectedValue(Object.assign(new Error('Accept the guidelines'), {
        code: 'agreement_required'
    }));
    const showToast = jest.fn();

    await expect(runAutosave({
        vm: {},
        projectChanged: true,
        showToast,
        settings
    })).resolves.toBe(false);

    expect(showToast).not.toHaveBeenCalled();
});

test('notifies on unexpected failures', async () => {
    publishToMistWarp.mockRejectedValue(new Error('offline'));
    const showToast = jest.fn();

    await expect(runAutosave({
        vm: {},
        projectChanged: true,
        showToast,
        settings
    })).resolves.toBe(false);

    expect(showToast).toHaveBeenCalledWith(expect.anything(), 'error');
    expect(showToast.mock.calls[0][0].props.id).toBe('mw.autosave.failed');
});


test.each([
    {pendingDiskOverwrite: true},
    {historyHydration: {replaceHistory: true}}
])('does not publish an imported replacement before a manual save', async session => {
    const vm = {};
    Object.assign(projectSession(vm), session);
    await expect(runAutosave({vm, projectChanged: true, settings})).resolves.toBe(false);
    expect(publishToMistWarp).not.toHaveBeenCalled();
});

test.each(['head_changed', 'history_diverged', 'invalid_workspace'])(
    'a %s pauses background retries until an explicit save resolves the conflict',
    async code => {
        const vm = {};
        publishToMistWarp.mockRejectedValueOnce(Object.assign(new Error('History changed'), {code}));
        const showToast = jest.fn();
        const save = () => runAutosave({vm, projectChanged: true, showToast, settings});
        expect(await save()).toBe(false);
        expect(await save()).toBe(false);
        expect(publishToMistWarp).toHaveBeenCalledTimes(1);
        expect(showToast).toHaveBeenCalledTimes(1);
        expect(showToast.mock.calls[0][0].props.id).toBe('mw.autosave.historyConflict');
        projectSession(vm).pendingDiskOverwrite = false;
        expect(await save()).toBe(true);
    }
);
