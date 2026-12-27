import {EventEmitter} from 'events';
import {lockedEditor} from '../../src/lib/locked-editor.js';
import {withProjectReplacement} from '../../src/lib/project-replacement.js';
import {withProjectOperation, isProjectOperationActive} from '../../src/lib/project-operation.js';
import {leaveProjectSource, projectSession} from '../../src/modules/project-session';
import RestorePointAPI from '../../src/lib/api/restore-points.js';
import {createRepoBackup} from '../../src/lib/git/browser-git.js';
import withLoadProjectInterceptors from '../helpers/load-interceptors.js';

jest.mock('../../src/lib/api/restore-points.js', () => ({
    createSafetyRestorePoint: jest.fn(),
    isStorageUnavailableError: error => Boolean(error) && error.name === 'StorageUnavailableError',
    loadRestorePoint: jest.fn()
}));
jest.mock('../../src/lib/git/browser-git.js', () => ({createRepoBackup: jest.fn()}));

let vm;
let restoreRepo;
beforeEach(() => {
    jest.resetAllMocks();
    vm = new EventEmitter();
    vm.code = 'original';
    vm.loadProject = jest.fn(async code => {
        vm.code = code;
    });
    withLoadProjectInterceptors(vm);
    restoreRepo = jest.fn();
    createRepoBackup.mockResolvedValue(restoreRepo);
    RestorePointAPI.createSafetyRestorePoint.mockResolvedValue(42);
    RestorePointAPI.loadRestorePoint.mockImplementation(async () => {
        vm.code = 'original';
    });
});

test('automatic saves cannot choose a backup and the next manual save must ask', async () => {
    const editor = lockedEditor(vm);
    editor.isolate();
    editor.refresh = jest.fn().mockRejectedValue(new Error('closed'));
    editor.prepareSave = jest.fn().mockResolvedValue('backup');
    const save = jest.fn();
    await expect(withProjectOperation(vm, save)).rejects.toThrow('closed');
    expect(editor.prepareSave).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    await withProjectOperation(vm, save, {manualSave: true});
    expect(editor.prepareSave).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({fromBackup: true});
    expect(isProjectOperationActive(vm)).toBe(false);
});

test('backup failure prevents every mutation', async () => {
    const replace = jest.fn();
    RestorePointAPI.createSafetyRestorePoint.mockRejectedValue(new Error('disk full'));
    await expect(withProjectReplacement(vm, 'Before import', replace)).rejects.toThrow('disk full');
    expect(replace).not.toHaveBeenCalled();
    expect(vm.code).toBe('original');
    expect(isProjectOperationActive(vm)).toBe(false);
});

test('a failed load restores code and the whole previous repository', async () => {
    const unsavedData = {};
    Object.assign(projectSession(vm), {openedFrom: 'project:7', unsavedData});
    await expect(withProjectReplacement(vm, 'Before import', async () => {
        leaveProjectSource(vm);
        await vm.loadProject('partially loaded');
        throw new Error('missing asset');
    })).rejects.toThrow('missing asset');
    expect(restoreRepo).toHaveBeenCalledTimes(1);
    expect(RestorePointAPI.loadRestorePoint).toHaveBeenCalledWith(vm, 42);
    expect(vm.code).toBe('original');
    expect(projectSession(vm)).toMatchObject({openedFrom: 'project:7', unsavedData});
});

test('a switch refused before replacing the frame puts back only history and source', async () => {
    const editor = lockedEditor(vm);
    editor.isolate();
    vm.addLoadProjectInterceptor(() => Promise.reject(new Error('could not prepare the next editor')));
    projectSession(vm).openedFrom = 'project:7';
    await expect(withProjectReplacement(vm, 'Before import', async () => {
        leaveProjectSource(vm);
        await vm.loadProject('new project');
    })).rejects.toThrow('could not prepare the next editor');
    expect(restoreRepo).toHaveBeenCalledTimes(1);
    expect(projectSession(vm).openedFrom).toBe('project:7');
    expect(RestorePointAPI.loadRestorePoint).not.toHaveBeenCalled();
    expect(vm.code).toBe('original');
    expect(isProjectOperationActive(vm)).toBe(false);
});

test('edits during a slow operation are preserved and cancel the replacement', async () => {
    await expect(withProjectReplacement(vm, 'Before clone', async () => {
        vm.code = 'new edits';
        vm.emit('PROJECT_CHANGED');
        await vm.loadProject('remote');
    })).rejects.toThrow('You edited the project');
    expect(vm.code).toBe('new edits');
    expect(RestorePointAPI.loadRestorePoint).not.toHaveBeenCalled();
    expect(restoreRepo).toHaveBeenCalledTimes(1);
});

test('edits during backup stop the operation before it begins', async () => {
    RestorePointAPI.createSafetyRestorePoint.mockImplementation(async () => {
        vm.emit('PROJECT_CHANGED');
        return 42;
    });
    const replace = jest.fn();
    await expect(withProjectReplacement(vm, 'Before import', replace)).rejects.toThrow('changed while its backup');
    expect(replace).not.toHaveBeenCalled();
});

test('a save and a project replacement cannot run at the same time', async () => {
    await withProjectOperation(vm, async () => {
        const replace = jest.fn();
        await expect(withProjectReplacement(vm, 'Before import', replace)).rejects.toThrow('still running');
        expect(replace).not.toHaveBeenCalled();
    });
    expect(isProjectOperationActive(vm)).toBe(false);
});

test('without device backup storage the previous code is kept in memory for the rollback', async () => {
    const unavailable = new Error('IndexedDB is blocked');
    unavailable.name = 'StorageUnavailableError';
    RestorePointAPI.createSafetyRestorePoint.mockRejectedValue(unavailable);
    vm.saveProjectSb3 = jest.fn(async () => `sb3:${vm.code}`);
    vm._loadProjectDirectly = jest.fn(async code => {
        vm.code = code.startsWith('sb3:') ? code.slice(4) : code;
    });

    await expect(withProjectReplacement(vm, 'Before import', async () => {
        projectSession(vm).openedFrom = null;
        await vm.loadProject('partially loaded');
        throw new Error('missing asset');
    })).rejects.toThrow('missing asset');

    expect(vm.saveProjectSb3).toHaveBeenCalledWith('arraybuffer');
    expect(RestorePointAPI.loadRestorePoint).not.toHaveBeenCalled();
    expect(vm.code).toBe('original');
    expect(isProjectOperationActive(vm)).toBe(false);
});

test('other backup failures still stop the replacement', async () => {
    RestorePointAPI.createSafetyRestorePoint.mockRejectedValue(new Error('quota exceeded'));
    vm.saveProjectSb3 = jest.fn();
    const replace = jest.fn();
    await expect(withProjectReplacement(vm, 'Before import', replace)).rejects.toThrow('quota exceeded');
    expect(vm.saveProjectSb3).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
});

test('the edit check only applies while the operation runs', async () => {
    await withProjectReplacement(vm, 'Before import', async () => {
        expect(vm._loadProjectInterceptors).toHaveLength(1);
        await vm.loadProject('imported');
    });
    expect(vm._loadProjectInterceptors).toHaveLength(0);
    vm.emit('PROJECT_CHANGED');
    await vm.loadProject('later');
    expect(vm.code).toBe('later');

    await expect(withProjectReplacement(vm, 'Before import', async () => {
        throw new Error('nothing loaded');
    })).rejects.toThrow('nothing loaded');
    expect(vm._loadProjectInterceptors).toHaveLength(0);
    expect(RestorePointAPI.loadRestorePoint).not.toHaveBeenCalled();
});

test('a load refused for edits leaves the other interceptors in place', async () => {
    const seen = [];
    vm.addLoadProjectInterceptor((input, options, next) => {
        seen.push(input);
        return next();
    });
    await expect(withProjectReplacement(vm, 'Before clone', async () => {
        vm.emit('PROJECT_CHANGED');
        await vm.loadProject('remote');
    })).rejects.toThrow('You edited the project');
    expect(seen).toEqual([]);
    await vm.loadProject('after');
    expect(seen).toEqual(['after']);
    expect(vm._loadProjectInterceptors).toHaveLength(1);
});
