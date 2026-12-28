import {isChunkLoadError, laterImport} from '../lazy-with-retry.js';
import {reportDamagedHistory} from '../../modules/project-file';
import {mayHoldHistory} from './repo.js';
import {deleteRepo} from './workspace.js';

export {createRepoBackup, deleteRepo, getFs, repoExists} from './workspace.js';

let browserGit = null;

export const loadBrowserGit = laterImport(async () => {
    browserGit = await import('./browser-git.js');
    return browserGit;
});
export const getLoadedBrowserGit = () => browserGit;

const loadMwpFiles = laterImport(() => import('./mwp.js'));
const loadFractchTree = laterImport(() => import('./fractch-tree.js'));
const loadStoredAssets = laterImport(() => import('./stored-assets.js'));

const DOWNLOAD_FAILED = 'Part of the editor could not be downloaded. Your project is unchanged. ' +
    'Check your connection and try again, or save a Scratch project (.sb3) copy from the File menu ' +
    'and reload the page.';

const explainDownload = error => {
    throw isChunkLoadError(error) ? new Error(DOWNLOAD_FAILED, {cause: error}) : error;
};

const whenUsed = (load, name) => async (...args) => (await load().catch(explainDownload))[name](...args);

export const cloneRepo = whenUsed(loadBrowserGit, 'cloneRepo');
export const cloneRepoFromArchive = whenUsed(loadBrowserGit, 'cloneRepoFromArchive');
export const cloneRepoFromHistory = whenUsed(loadBrowserGit, 'cloneRepoFromHistory');
export const commitProject = whenUsed(loadBrowserGit, 'commitProject');
export const computeCommitGraph = whenUsed(loadBrowserGit, 'computeCommitGraph');
export const embedRepoIntoSb3Blob = whenUsed(loadBrowserGit, 'embedRepoIntoSb3Blob');
export const getCurrentProjectBranch = whenUsed(loadBrowserGit, 'getCurrentProjectBranch');
export const getRemotes = whenUsed(loadBrowserGit, 'getRemotes');
export const getRepoStatus = whenUsed(loadBrowserGit, 'getRepoStatus');
export const pull = whenUsed(loadBrowserGit, 'pull');
export const push = whenUsed(loadBrowserGit, 'push');
export const readReadme = whenUsed(loadBrowserGit, 'readReadme');
export const recallHistorySounds = whenUsed(loadBrowserGit, 'recallHistorySounds');

export const importRepoFromSb3 = async (input, options = {}) => {
    const {preserveExisting = false} = options;
    const forget = () => (preserveExisting ? null : deleteRepo().catch(() => null));
    if (!input) return false;
    if (!mayHoldHistory(input)) {
        await forget();
        return false;
    }
    let git;
    try {
        git = await loadBrowserGit();
    } catch (error) {
        console.warn('Opening the project without its history:', error);
        await forget();
        reportDamagedHistory();
        return false;
    }
    return git.importRepoFromSb3(input, options);
};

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
