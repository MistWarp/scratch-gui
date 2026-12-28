import {completeScratchBlocks} from '../../src/lib/scratch-blocks-rest.js';
import {setScratchBlocks} from '../../src/modules/blocks-registry';
import addRest from '../../src/generated/scratch-blocks-rest.js';

jest.mock('../../src/generated/scratch-blocks-rest.js', () => ({__esModule: true, default: jest.fn()}));

beforeEach(() => addRest.mockReset());

test('adds the rest of the library once, before an extension receives it', async () => {
    addRest.mockImplementation(goog => {
        goog.extra = true;
    });
    const ScratchBlocks = {goog: {}};
    await Promise.all([completeScratchBlocks(ScratchBlocks), completeScratchBlocks(ScratchBlocks)]);
    expect(await completeScratchBlocks(ScratchBlocks)).toBe(ScratchBlocks);
    expect(ScratchBlocks.goog.extra).toBe(true);
    expect(addRest).toHaveBeenCalledTimes(1);
});

test('the editor adds the rest without waiting for an extension', async () => {
    addRest.mockImplementation(goog => {
        goog.extra = true;
    });
    const {preloadLazyGuiComponents} = await import('../../src/components/gui/gui-components.js');
    const ScratchBlocks = {goog: {}};
    setScratchBlocks(ScratchBlocks);
    preloadLazyGuiComponents();
    for (let turn = 0; turn < 50 && !ScratchBlocks.goog.extra; turn++) {
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    expect(ScratchBlocks.goog.extra).toBe(true);
    expect(addRest).toHaveBeenCalledTimes(1);
}, 60000);
