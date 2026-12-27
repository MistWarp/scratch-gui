import smartSave from '../../../src/lib/mw/smart-save.js';
import openMistWarpShareWindow from '../../../src/lib/mw/open-mw-share-window.js';
import {createMwp} from '../../../src/lib/git/mwp.js';
import {getRememberedPlatformProjectState, publishToMistWarp} from '../../../src/lib/community/publish.js';
import downloadBlob from '../../../src/lib/utils/download-blob';
import {request} from '../../../src/lib/community/api.js';
import {getSaveFeedback, SAVE_FEEDBACK_EVENT} from '../../../src/lib/mw/save-feedback.js';
import {beginProjectOperation} from '../../../src/lib/project-operation.js';

jest.mock('../../../src/lib/community/enabled.js', () => true);
jest.mock('../../../src/lib/mw/open-mw-share-window.js', () => jest.fn());
jest.mock('../../../src/lib/git/mwp.js', () => ({
    createMwp: jest.fn(() => Promise.resolve({blob: new Blob()}))
}));
jest.mock('../../../src/lib/community/api.js', () => ({
    request: jest.fn(() => Promise.resolve({agreement: {accepted: true, version: 1}}))
}));
jest.mock('../../../src/lib/community/publish.js', () => ({
    getRememberedPlatformProjectState: jest.fn(),
    publishToMistWarp: jest.fn()
}));
jest.mock('../../../src/lib/utils/download-blob', () => jest.fn());
const mockSavedCloud = {server: 'mistwarp', id: 'a'.repeat(20)};
jest.mock('../../../src/modules/cloud-server', () => ({
    ...jest.requireActual('../../../src/modules/cloud-server'),
    savedCloudOf: jest.fn(() => mockSavedCloud)
}));

describe('MistWarp smart save results', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('returns true after downloading a new native project', async () => {
        getRememberedPlatformProjectState.mockReturnValue(null);
        const onSaved = jest.fn();

        await expect(smartSave({vm: {}, title: 'My/Project', onSaved})).resolves.toBe(true);
        expect(createMwp).toHaveBeenCalledTimes(1);
        expect(createMwp).toHaveBeenCalledWith(expect.objectContaining({savedCloud: mockSavedCloud}));
        expect(downloadBlob).toHaveBeenCalledWith('My_Project.mwp', expect.any(Blob));
        expect(onSaved).toHaveBeenCalledTimes(1);
    });

    test('reports download progress and failure as save feedback', async () => {
        getRememberedPlatformProjectState.mockReturnValue(null);
        const vm = {};
        const seen = [];
        const record = () => seen.push(getSaveFeedback(vm));
        window.addEventListener(SAVE_FEEDBACK_EVENT, record);
        try {
            await smartSave({vm, title: 'Project'});
            expect(seen).toEqual(['downloading', 'downloaded']);

            seen.length = 0;
            createMwp.mockRejectedValueOnce(new Error('disk full'));
            await expect(smartSave({vm, title: 'Project'})).rejects.toThrow('disk full');
            expect(seen).toEqual(['downloading', 'downloadFailed']);
            expect(downloadBlob).toHaveBeenCalledTimes(1);
        } finally {
            window.removeEventListener(SAVE_FEEDBACK_EVENT, record);
        }
    });

    test('a cancelled save is not a failure', async () => {
        getRememberedPlatformProjectState.mockReturnValue(null);
        const vm = {};
        const onSaved = jest.fn();
        createMwp.mockRejectedValueOnce(Object.assign(
            new Error('cancelled'), {name: 'AbortError', code: 'history_unavailable'}
        ));
        await expect(smartSave({vm, title: 'Project', onSaved})).resolves.toBe(false);
        expect(getSaveFeedback(vm)).toBeFalsy();
        expect(downloadBlob).not.toHaveBeenCalled();
        expect(onSaved).not.toHaveBeenCalled();
    });

    test('returns false when saving needs a remix window', async () => {
        getRememberedPlatformProjectState.mockReturnValue({isOwner: false});

        await expect(smartSave({vm: {}, title: 'Project'})).resolves.toBe(false);
        expect(openMistWarpShareWindow).toHaveBeenCalledWith(expect.objectContaining({action: 'remix'}));
    });

    test('downloads a copy of a project that can be neither saved nor remixed', async () => {
        getRememberedPlatformProjectState.mockReturnValue({isOwner: false, canRemix: false});

        await expect(smartSave({vm: {}, title: 'Project'})).resolves.toBe(true);
        expect(openMistWarpShareWindow).not.toHaveBeenCalled();
        expect(downloadBlob).toHaveBeenCalledWith('Project.mwp', expect.any(Blob));
    });

    test('opens the agreement UI when the agreement check fails', async () => {
        getRememberedPlatformProjectState.mockReturnValue({isOwner: true});
        request.mockRejectedValueOnce(new Error('offline'));

        await expect(smartSave({vm: {}, title: 'Project'})).resolves.toBe(false);
        expect(publishToMistWarp).not.toHaveBeenCalled();
        expect(openMistWarpShareWindow).toHaveBeenCalledWith(expect.objectContaining({
            action: 'update'
        }));
    });

    test('an imported repository must be confirmed before replacing cloud history', async () => {
        const vm = {};
        getRememberedPlatformProjectState.mockReturnValue({isOwner: true, id: 'project'});
        require('../../../src/modules/project-session').projectSession(vm).historyHydration = {replaceHistory: true};
        await expect(smartSave({vm, title: 'Project'})).resolves.toBe(false);
        expect(publishToMistWarp).not.toHaveBeenCalled();
        expect(openMistWarpShareWindow).toHaveBeenCalledWith(expect.objectContaining({action: 'update'}));
    });

    test('returns true after a silent platform update', async () => {
        getRememberedPlatformProjectState.mockReturnValue({isOwner: true});
        publishToMistWarp.mockResolvedValue({id: 'project'});
        const onSaved = jest.fn();

        await expect(smartSave({vm: {}, title: 'Project', onSaved})).resolves.toBe(true);
        expect(onSaved).toHaveBeenCalledWith({id: 'project'});
    });

    test('returns false when a failed update opens recovery UI', async () => {
        getRememberedPlatformProjectState.mockReturnValue({isOwner: true});
        publishToMistWarp.mockRejectedValue(new Error('offline'));

        await expect(smartSave({vm: {}, title: 'Project'})).resolves.toBe(false);
        expect(openMistWarpShareWindow).toHaveBeenCalledWith(expect.objectContaining({
            action: 'update',
            initialError: expect.any(Error)
        }));
    });

    test('does not clear a newer edit when a slow update finishes', async () => {
        let finishPublish;
        let projectChanged;
        const vm = {
            on: jest.fn((event, callback) => {
                if (event === 'PROJECT_CHANGED') projectChanged = callback;
            })
        };
        const onSaved = jest.fn();
        getRememberedPlatformProjectState.mockReturnValue({isOwner: true});
        publishToMistWarp.mockImplementationOnce(() => new Promise(resolve => {
            finishPublish = resolve;
        }));

        const saving = smartSave({vm, title: 'Project', onSaved});
        await Promise.resolve();
        await Promise.resolve();
        projectChanged();
        finishPublish({id: 'saved-version'});

        await expect(saving).resolves.toBe(true);
        expect(onSaved).not.toHaveBeenCalled();
    });

    test('does not clear a newer edit after publishing through the save window', async () => {
        let projectChanged;
        const vm = {
            on: jest.fn((event, callback) => {
                if (event === 'PROJECT_CHANGED') projectChanged = callback;
            })
        };
        const onSaved = jest.fn();
        getRememberedPlatformProjectState.mockReturnValue({isOwner: false});

        await smartSave({vm, title: 'Project', onSaved});
        const {onPublished} = openMistWarpShareWindow.mock.calls[0][0];
        projectChanged();
        onPublished({id: 'remix'});

        expect(onSaved).not.toHaveBeenCalled();
    });

    test('ignores a second save while the first is still running', async () => {
        let finishPublish;
        getRememberedPlatformProjectState.mockReturnValue({isOwner: true});
        publishToMistWarp.mockImplementationOnce(() => new Promise(resolve => {
            finishPublish = resolve;
        }));
        const vm = {};

        const first = smartSave({vm, title: 'Project'});
        await expect(smartSave({vm, title: 'Project'})).resolves.toBe(false);
        for (let i = 0; i < 5; i++) await Promise.resolve();
        finishPublish({id: 'project'});

        await expect(first).resolves.toBe(true);
        expect(publishToMistWarp).toHaveBeenCalledTimes(1);
        expect(openMistWarpShareWindow).not.toHaveBeenCalled();
    });

    test('does nothing while another project operation holds the lock', async () => {
        getRememberedPlatformProjectState.mockReturnValue(null);
        const vm = {};
        const release = beginProjectOperation(vm);
        try {
            await expect(smartSave({vm, title: 'Project'})).resolves.toBe(false);
        } finally {
            release();
        }
        expect(createMwp).not.toHaveBeenCalled();
        expect(downloadBlob).not.toHaveBeenCalled();
    });

    test('does not open the save window when an autosave took the lock first', async () => {
        getRememberedPlatformProjectState.mockReturnValue({isOwner: true});
        publishToMistWarp.mockRejectedValueOnce(Object.assign(new Error('still running'), {
            code: 'project_operation_active'
        }));

        await expect(smartSave({vm: {}, title: 'Project'})).resolves.toBe(false);
        expect(openMistWarpShareWindow).not.toHaveBeenCalled();
    });
});
