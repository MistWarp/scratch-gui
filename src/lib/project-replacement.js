import RestorePointAPI from './api/restore-points.js';
import {createRepoBackup} from './git/browser-git.js';
import {
    keepSizeAnswer, lockedEditor, opensInFrame, originalBackup, pauseProject, projectZip, zipProjectCopy
} from './locked-editor.js';
import {withProjectOperation, projectRevision} from './project-operation.js';
import {projectSession, projectSource} from '../modules/project-session';

// Consent belongs to the caller. This protects both code and history if the
// approved operation fails after it has started changing the workspace.
// Where device backups cannot be written (no IndexedDB, or an embed that
// blocks it) the current project is held in memory for the rollback instead.
const backupCurrentCode = async (vm, title) => {
    try {
        const backupId = await RestorePointAPI.createSafetyRestorePoint(vm, title);
        return () => RestorePointAPI.loadRestorePoint(vm, backupId);
    } catch (error) {
        const restore = originalBackup(vm);
        if (restore) return restore;
        if (!RestorePointAPI.isStorageUnavailableError(error)) throw error;
        const sb3 = await (opensInFrame(vm) ? zipProjectCopy : projectZip)(vm, 'arraybuffer');
        return () => vm.loadProject(sb3, {mwSameProject: true});
    }
};

const prepareReplacement = async (vm, title) => {
    const {historyHydration: hydration} = projectSession(vm);
    const putBackSource = projectSource(vm);
    const putBackSizeAnswer = keepSizeAnswer(vm);
    if (hydration && hydration.promise) await hydration.promise;
    const revision = projectRevision(vm);
    const restoreCode = await backupCurrentCode(vm, title);
    const restoreRepo = await createRepoBackup();
    if (projectRevision(vm) !== revision) {
        throw new Error('The project changed while its backup was being made. Nothing was replaced. Try again.');
    }
    return async ({restoreCode: shouldRestoreCode = true} = {}) => {
        await restoreRepo();
        projectSession(vm).historyHydration = hydration;
        putBackSource();
        if (shouldRestoreCode) await restoreCode();
        putBackSizeAnswer();
    };
};

const prepareProjectReplacement = async (vm, title) => {
    const resume = pauseProject(vm);
    try {
        return await prepareReplacement(vm, title);
    } finally {
        resume();
    }
};

const replaceProject = async (vm, title, operation) => {
    const rollback = await prepareReplacement(vm, title);
    const revision = projectRevision(vm);
    const frame = opensInFrame(vm) ? lockedEditor(vm) : null;
    const generation = frame?.getState().generation;
    let replacedCode = false;
    const removeInterceptor = vm.addLoadProjectInterceptor((input, options, next) => {
        if (!replacedCode && projectRevision(vm) !== revision) {
            throw new Error('You edited the project while this operation was running. ' +
                'Nothing was replaced. Try again.');
        }
        replacedCode = true;
        return next();
    });
    try {
        return await operation();
    } catch (error) {
        try {
            removeInterceptor();
            const restoreCode = frame ? frame.getState().generation !== generation : replacedCode;
            await rollback({restoreCode});
        } catch (restoreError) {
            throw new Error(`${error.message} Automatic recovery failed. ` +
                `Your previous code is in File > Device backups as "${title}". ${restoreError.message}`);
        }
        throw error;
    } finally {
        removeInterceptor();
    }
};

const withProjectReplacement = (vm, title, operation) => withProjectOperation(vm, async () => {
    const resume = pauseProject(vm);
    try {
        return await replaceProject(vm, title, operation);
    } finally {
        resume();
    }
}, {readsProject: false});

export {prepareProjectReplacement, withProjectReplacement};
