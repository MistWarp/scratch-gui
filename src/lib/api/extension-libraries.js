import * as gitWhenUsed from '../git/when-used.js';
import {completeScratchBlocks} from '../scratch-blocks-rest.js';
import {getScratchBlocks} from '../../modules/blocks-registry';

let browserGit = null;

const prepareGit = () => gitWhenUsed.loadBrowserGit().then(module => {
    browserGit = module;
});

const prepareBlocks = async () => {
    const ScratchBlocks = getScratchBlocks();
    if (ScratchBlocks) await completeScratchBlocks(ScratchBlocks);
};

export const getBrowserGit = () => browserGit || gitWhenUsed;

export const prepareExtensionLibraries = () => Promise.allSettled([prepareGit(), prepareBlocks()]);
