import {lockedEditor} from '../../../src/lib/locked-editor.js';
import {SB3Downloader} from '../../../src/containers/sb3-downloader.jsx';
import downloadBlob from '../../../src/lib/utils/download-blob';
import {convertSoundsToWav} from '../../../src/lib/saved-sounds.js';

jest.mock('../../../src/lib/utils/download-blob', () => jest.fn());
jest.mock('../../../src/lib/saved-sounds.js', () => ({convertSoundsToWav: jest.fn()}));

const opusHeader = new Uint8Array(40);
opusHeader.set(new TextEncoder().encode('OggS'), 0);
opusHeader[26] = 1;
opusHeader.set(new TextEncoder().encode('OpusHead'), 28);
const opusProject = {assets: [{data: opusHeader}]};

const makeProps = ({vm, saveProjectSb3, saveProjectSb3Stream, ...overrides} = {}) => ({
    canSaveProject: true,
    children: () => null,
    fileHandle: null,
    onProjectUnchanged: jest.fn(),
    onSetFileHandle: jest.fn(),
    onSetProjectTitle: jest.fn(),
    onShowSaveErrorAlert: jest.fn(),
    onShowSaveSuccessAlert: jest.fn(),
    onShowSavingAlert: jest.fn(),
    onShowSoundsNotConvertedAlert: jest.fn(),
    projectFilename: 'Project.sb3',
    vm: {
        saveProjectSb3: saveProjectSb3 || jest.fn(() => Promise.resolve(new Blob())),
        saveProjectSb3Stream: saveProjectSb3Stream || jest.fn(),
        ...vm
    },
    ...overrides
});

describe('SB3Downloader save results', () => {
    test('ignores another save while one is running', async () => {
        let finishSave;
        const props = makeProps({
            saveProjectSb3: jest.fn(() => new Promise(resolve => {
                finishSave = resolve;
            }))
        });
        const downloader = new SB3Downloader(props);

        const firstSave = downloader.downloadProject();
        await expect(downloader.downloadProject()).resolves.toBe(false);
        expect(props.vm.saveProjectSb3).toHaveBeenCalledTimes(1);

        finishSave(new Blob());
        await expect(firstSave).resolves.toBe(true);
        expect(props.onProjectUnchanged).toHaveBeenCalledTimes(1);
    });

    test('cancelling a backup clears the progress alert without reporting a save or an error', async () => {
        const props = makeProps({
            vm: {addLoadProjectInterceptor: jest.fn(), runtime: {}},
            onCloseSavingAlert: jest.fn()
        });
        const editor = lockedEditor(props.vm);
        editor.isolate();
        editor.prepareSave = jest.fn().mockRejectedValue({code: 'stayed_in_project'});
        const downloader = new SB3Downloader(props);
        await expect(downloader.downloadProject()).resolves.toBe(false);
        expect(props.onShowSavingAlert).toHaveBeenCalledTimes(1);
        expect(props.onCloseSavingAlert).toHaveBeenCalledTimes(1);
        expect(props.onShowSaveErrorAlert).not.toHaveBeenCalled();
        expect(props.onShowSaveSuccessAlert).not.toHaveBeenCalled();
        expect(props.onProjectUnchanged).not.toHaveBeenCalled();
        expect(props.vm.saveProjectSb3).not.toHaveBeenCalled();
    });

    test('returns false when project serialization fails', async () => {
        const props = makeProps({
            saveProjectSb3: jest.fn(() => Promise.reject(new Error('broken project')))
        });
        const downloader = new SB3Downloader(props);

        await expect(downloader.downloadProject()).resolves.toBe(false);
        expect(props.onShowSaveErrorAlert).toHaveBeenCalledTimes(1);
        expect(props.onProjectUnchanged).not.toHaveBeenCalled();
    });

    test('does not clear an edit made while the project is serializing', async () => {
        let finishSave;
        let projectChanged;
        const props = makeProps({
            saveProjectSb3: jest.fn(() => new Promise(resolve => {
                finishSave = resolve;
            })),
            vm: {
                on: jest.fn((event, callback) => {
                    if (event === 'PROJECT_CHANGED') projectChanged = callback;
                })
            }
        });
        const downloader = new SB3Downloader(props);

        const saving = downloader.downloadProject();
        projectChanged();
        finishSave(new Blob());

        await expect(saving).resolves.toBe(true);
        expect(props.onProjectUnchanged).not.toHaveBeenCalled();
        expect(props.onShowSaveSuccessAlert).toHaveBeenCalledTimes(1);
    });

    test('does not claim success when starting the download fails', async () => {
        downloadBlob.mockImplementationOnce(() => {
            throw new Error('download blocked');
        });
        const props = makeProps();
        const downloader = new SB3Downloader(props);

        await expect(downloader.downloadProject()).resolves.toBe(false);

        expect(props.onProjectUnchanged).not.toHaveBeenCalled();
        expect(props.onShowSaveSuccessAlert).not.toHaveBeenCalled();
        expect(props.onShowSaveErrorAlert).toHaveBeenCalledTimes(1);
    });

    test('a file with Opus sounds is converted before it is downloaded or written', async () => {
        const converted = new Blob(['wav']);
        convertSoundsToWav.mockResolvedValue(converted);
        const writable = {close: jest.fn(() => Promise.resolve()), write: jest.fn(() => Promise.resolve())};
        const props = makeProps({
            vm: opusProject,
            fileHandle: {createWritable: () => Promise.resolve(writable), name: 'Project.sb3'}
        });
        const downloader = new SB3Downloader(props);

        await expect(downloader.downloadProject()).resolves.toBe(true);
        expect(downloadBlob).toHaveBeenLastCalledWith('Project.sb3', converted);

        await expect(downloader.saveToLastFile()).resolves.toBe(true);
        expect(writable.write).toHaveBeenCalledWith(converted);
        expect(writable.close).toHaveBeenCalledTimes(1);
        expect(props.vm.saveProjectSb3Stream).not.toHaveBeenCalled();
        expect(props.onShowSoundsNotConvertedAlert).not.toHaveBeenCalled();
    });

    test('permission and progress come before a slow read but the file only opens after approval', async () => {
        const handle = {
            requestPermission: jest.fn().mockResolvedValueOnce('denied')
                .mockResolvedValueOnce('granted'),
            createWritable: jest.fn()
        };
        const props = makeProps({
            vm: {runtime: {}, addLoadProjectInterceptor: jest.fn()},
            fileHandle: handle,
            onCloseSavingAlert: jest.fn()
        });
        const editor = lockedEditor(props.vm);
        editor.isolate();
        let cancel;
        editor.prepareSave = jest.fn(() => new Promise((resolve, reject) => {
            cancel = () => reject(Object.assign(new Error('Cancelled'), {code: 'stayed_in_project'}));
        }));
        const downloader = new SB3Downloader(props);
        await expect(downloader.saveToLastFile()).resolves.toBe(false);
        expect(handle.requestPermission).toHaveBeenCalledWith({mode: 'readwrite'});
        expect(props.onShowSavingAlert).not.toHaveBeenCalled();
        expect(editor.prepareSave).not.toHaveBeenCalled();

        const save = downloader.saveToLastFile();
        expect(handle.requestPermission).toHaveBeenCalledTimes(2);
        await Promise.resolve();
        expect(props.onShowSavingAlert).toHaveBeenCalledTimes(1);
        expect(editor.prepareSave).toHaveBeenCalledTimes(1);
        expect(handle.createWritable).not.toHaveBeenCalled();
        cancel();
        await expect(save).resolves.toBe(false);
        expect(props.onCloseSavingAlert).toHaveBeenCalledTimes(1);
        expect(handle.createWritable).not.toHaveBeenCalled();
        expect(props.onShowSaveErrorAlert).not.toHaveBeenCalled();
    });

    test('saving to the last handle asks once per attempt even when converting sounds', async () => {
        const converted = new Blob(['wav']);
        convertSoundsToWav.mockResolvedValue(converted);
        const writable = {write: jest.fn(), close: jest.fn()};
        const props = makeProps({
            vm: {runtime: {}, addLoadProjectInterceptor: jest.fn()},
            fileHandle: {createWritable: jest.fn().mockResolvedValue(writable)},
            onCloseSavingAlert: jest.fn()
        });
        const editor = lockedEditor(props.vm);
        editor.isolate();
        editor.prepareSave = jest.fn().mockRejectedValueOnce({code: 'stayed_in_project'})
            .mockResolvedValueOnce('backup');
        editor.files = () => ({
            'project.json': new TextEncoder().encode('{"targets":[]}'),
            'audio.wav': opusHeader
        });
        const downloader = new SB3Downloader(props);
        await expect(downloader.saveToLastFile()).resolves.toBe(false);
        expect(props.fileHandle.createWritable).not.toHaveBeenCalled();
        expect(props.onShowSaveErrorAlert).not.toHaveBeenCalled();
        await expect(downloader.saveToLastFile()).resolves.toBe(true);
        expect(editor.prepareSave).toHaveBeenCalledTimes(2);
        expect(writable.write).toHaveBeenCalledWith(converted);
        expect(writable.close).toHaveBeenCalledTimes(1);
        expect(props.vm.saveProjectSb3).not.toHaveBeenCalled();
    });

    test('the project is still saved, with a warning, when its sounds cannot be converted', async () => {
        convertSoundsToWav.mockRejectedValue(new Error('broken sound'));
        const project = new Blob(['ogg']);
        const props = makeProps({vm: opusProject, saveProjectSb3: () => Promise.resolve(project)});

        await expect(new SB3Downloader(props).downloadProject()).resolves.toBe(true);
        expect(downloadBlob).toHaveBeenLastCalledWith('Project.sb3', project);
        expect(props.onShowSoundsNotConvertedAlert).toHaveBeenCalledTimes(1);
    });

    test('warns when a sound was too large to convert', async () => {
        const partly = new Blob(['partly']);
        convertSoundsToWav.mockImplementation((project, onSkipped) => {
            onSkipped();
            return Promise.resolve(partly);
        });
        const props = makeProps({vm: opusProject});

        await expect(new SB3Downloader(props).downloadProject()).resolves.toBe(true);
        expect(downloadBlob).toHaveBeenLastCalledWith('Project.sb3', partly);
        expect(props.onShowSoundsNotConvertedAlert).toHaveBeenCalledTimes(1);
    });

    test('treats cancelling the file picker as an unsuccessful save without an error alert', async () => {
        const cancelled = new Error('cancelled');
        cancelled.name = 'AbortError';
        const props = makeProps({
            showSaveFilePicker: jest.fn(() => Promise.reject(cancelled))
        });
        const downloader = new SB3Downloader(props);

        await expect(downloader.saveAsNew()).resolves.toBe(false);
        expect(props.onShowSaveErrorAlert).not.toHaveBeenCalled();
        expect(props.onProjectUnchanged).not.toHaveBeenCalled();
    });

    test('aborts the writable file when stream creation fails', async () => {
        const writable = {
            abort: jest.fn(() => Promise.resolve()),
            close: jest.fn(),
            write: jest.fn()
        };
        const props = makeProps({
            saveProjectSb3Stream: jest.fn(() => {
                throw new Error('stream failed');
            }),
            showSaveFilePicker: jest.fn(() => Promise.resolve({
                createWritable: () => Promise.resolve(writable),
                name: 'Project.sb3'
            }))
        });
        const downloader = new SB3Downloader(props);

        await expect(downloader.saveAsNew()).resolves.toBe(false);

        expect(writable.abort).toHaveBeenCalledTimes(1);
        expect(props.onShowSaveErrorAlert).toHaveBeenCalledTimes(1);
        expect(props.onSetFileHandle).not.toHaveBeenCalled();
    });
});
