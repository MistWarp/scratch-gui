import * as gitWhenUsed from '../git/when-used.js';
import {completeScratchBlocks} from '../scratch-blocks-rest.js';
import {getScratchBlocks} from '../../modules/blocks-registry';

const prepareBlocks = async () => {
    const ScratchBlocks = getScratchBlocks();
    if (ScratchBlocks) await completeScratchBlocks(ScratchBlocks);
};

export const getBrowserGit = () => gitWhenUsed.getLoadedBrowserGit() || gitWhenUsed;

export const prepareExtensionLibraries = () => Promise.allSettled([gitWhenUsed.loadBrowserGit(), prepareBlocks()]);
