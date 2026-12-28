import {laterImport} from '../lazy-with-retry.js';

export const loadBrowserGit = laterImport(() => import('./browser-git.js'));
const loadMwpFiles = laterImport(() => import('./mwp.js'));
const loadFractchTree = laterImport(() => import('./fractch-tree.js'));
const loadStoredAssets = laterImport(() => import('./stored-assets.js'));

const whenUsed = (load, name) => async (...args) => (await load())[name](...args);

export const cloneRepo = whenUsed(loadBrowserGit, 'cloneRepo');
export const cloneRepoFromArchive = whenUsed(loadBrowserGit, 'cloneRepoFromArchive');
export const cloneRepoFromHistory = whenUsed(loadBrowserGit, 'cloneRepoFromHistory');
export const commitProject = whenUsed(loadBrowserGit, 'commitProject');
export const computeCommitGraph = whenUsed(loadBrowserGit, 'computeCommitGraph');
export const createRepoBackup = whenUsed(loadBrowserGit, 'createRepoBackup');
export const deleteRepo = whenUsed(loadBrowserGit, 'deleteRepo');
export const embedRepoIntoSb3Blob = whenUsed(loadBrowserGit, 'embedRepoIntoSb3Blob');
export const getCurrentProjectBranch = whenUsed(loadBrowserGit, 'getCurrentProjectBranch');
export const getFs = whenUsed(loadBrowserGit, 'getFs');
export const getRemotes = whenUsed(loadBrowserGit, 'getRemotes');
export const getRepoStatus = whenUsed(loadBrowserGit, 'getRepoStatus');
export const importRepoFromSb3 = whenUsed(loadBrowserGit, 'importRepoFromSb3');
export const pull = whenUsed(loadBrowserGit, 'pull');
export const push = whenUsed(loadBrowserGit, 'push');
export const readReadme = whenUsed(loadBrowserGit, 'readReadme');
export const recallHistorySounds = whenUsed(loadBrowserGit, 'recallHistorySounds');
export const repoExists = whenUsed(loadBrowserGit, 'repoExists');

export const buildSb3FromCurrentRepo = whenUsed(loadMwpFiles, 'buildSb3FromCurrentRepo');

const FILE_PICKER_PATIENCE_MS = 1000;

export const checkHistoryBeforeSave = async () => {
    const mwpFiles = await Promise.race([
        loadMwpFiles(),
        new Promise(resolve => setTimeout(() => resolve(null), FILE_PICKER_PATIENCE_MS))
    ]);
    return mwpFiles ? mwpFiles.checkHistoryBeforeSave() : false;
};

export const checkoutMwpBranch = whenUsed(loadMwpFiles, 'checkoutMwpBranch');
export const createMwp = whenUsed(loadMwpFiles, 'createMwp');
export const importMwp = whenUsed(loadMwpFiles, 'importMwp');

export const buildSb3FromFractchTree = whenUsed(loadFractchTree, 'buildSb3FromFractchTree');

export const addStoredAssets = whenUsed(loadStoredAssets, 'addStoredAssets');
