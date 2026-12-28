import {laterImport} from './lazy-with-retry.js';

const readRest = laterImport(() => import('../generated/scratch-blocks-rest.js'));

const completed = new WeakSet();

export const completeScratchBlocks = async ScratchBlocks => {
    if (completed.has(ScratchBlocks)) return ScratchBlocks;
    const rest = await readRest().catch(error => {
        console.warn('Some of ScratchBlocks.goog could not be loaded', error);
        return null;
    });
    if (rest && !completed.has(ScratchBlocks)) {
        rest.default(ScratchBlocks.goog);
        completed.add(ScratchBlocks);
    }
    return ScratchBlocks;
};
