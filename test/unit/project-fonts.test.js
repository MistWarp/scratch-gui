let mockReady;
let mockDrawable;
const mockListeners = [];
jest.mock('scratch-render-fonts', () => ({
    fontsReady: () => mockReady,
    fontsCanDraw: () => mockDrawable,
    loadFonts: jest.fn(),
    readFonts: jest.fn(),
    whenReady: listener => mockListeners.push(listener)
}));

import {loadFonts, readFonts} from 'scratch-render-fonts';
import {waitForProjectFonts} from '../../src/lib/project-fonts.js';

const START = 'cd21514d0531fdffb22204e0ec5ed84a';
const withCostume = (costume, extensions = []) => ({projectVersion: 3, extensions, targets: [{costumes: [costume]}]});
const VECTOR = withCostume({assetId: 'a', dataFormat: 'svg'});
const BITMAP = withCostume({assetId: 'a', dataFormat: 'png'});

const makeVm = () => {
    const real = Object.fromEntries(['deserializeProject', '_addSprite2', '_addSprite3', 'addCostume', 'addBackdrop']
        .map(name => [name, jest.fn(() => Promise.resolve(name))]));
    const vm = {...real, editingTarget: {id: 'cat'}, _projectLoadGeneration: 1, runtime: {targets: []}};
    waitForProjectFonts(vm);
    return {real, vm};
};

const slow = fonts => {
    let finish;
    fonts.mockReturnValue(new Promise(resolve => {
        finish = resolve;
    }));
    return () => finish();
};

beforeEach(() => {
    mockReady = false;
    mockDrawable = false;
    mockListeners.length = 0;
    loadFonts.mockReset().mockResolvedValue();
    readFonts.mockReset().mockResolvedValue();
});

test.each([
    ['the pictures of a new project', withCostume({assetId: START, dataFormat: 'svg'})],
    ['bitmap pictures', BITMAP]
])('%s open in the same step', (_, project) => {
    const {real, vm} = makeVm();
    vm.deserializeProject(project, 'zip');
    expect(real.deserializeProject).toHaveBeenCalledWith(project, 'zip');
});

test('every project opens in the same step once the fonts are there', () => {
    mockReady = true;
    mockDrawable = true;
    const {real, vm} = makeVm();
    vm.deserializeProject(withCostume({assetId: 'a', dataFormat: 'svg'}, ['text']), 'zip');
    expect(real.deserializeProject).toHaveBeenCalledTimes(1);
});

test.each([
    ['vector pictures', VECTOR, readFonts],
    ['older vector pictures', withCostume({assetId: 'a', md5ext: 'a.svg'}), readFonts],
    ['pen blocks, which can print text', withCostume({assetId: 'a', dataFormat: 'png'}, ['pen']), loadFonts],
    ['Scratch 2 projects', {projectVersion: 2}, loadFonts]
])('%s wait for fonts', async (_, project, fonts) => {
    const finish = slow(fonts);
    const {real, vm} = makeVm();
    const opening = vm.deserializeProject(project, 'zip', () => true);
    expect(real.deserializeProject).not.toHaveBeenCalled();
    finish();
    await expect(opening).resolves.toBe('deserializeProject');
});

test('a project that was replaced while it waited does not clear the newer one', async () => {
    const finish = slow(readFonts);
    const {real, vm} = makeVm();
    let isActive = true;
    const opening = vm.deserializeProject(VECTOR, 'zip', () => isActive);
    isActive = false;
    finish();
    await expect(opening).rejects.toThrow('Project load cancelled');
    expect(real.deserializeProject).not.toHaveBeenCalled();
});

test('sprites wait too, and stop when the project changes', async () => {
    const finish = slow(readFonts);
    const {real, vm} = makeVm();
    const sprite = {projectVersion: 3, costumes: [{assetId: 'a', dataFormat: 'svg'}]};
    let isActive = true;
    const kept = vm._addSprite3(sprite, null, false, () => true);
    const stopped = vm._addSprite3(sprite, null, false, () => isActive);
    isActive = false;
    finish();
    await expect(kept).resolves.toBe('_addSprite3');
    await expect(stopped).rejects.toThrow('Project load cancelled');
    expect(real._addSprite3).toHaveBeenCalledTimes(1);
});

test('a vector costume goes to the sprite that was open when it was added', async () => {
    const finish = slow(readFonts);
    const {real, vm} = makeVm();
    const costume = {name: 'sign'};
    const adding = vm.addCostume('a.svg', costume);
    const backdrop = vm.addBackdrop('b.svg', costume);
    vm.editingTarget = {id: 'dog'};
    finish();
    await adding;
    await backdrop;
    expect(real.addCostume).toHaveBeenCalledWith('a.svg', costume, 'cat', undefined);
    expect(real.addBackdrop).toHaveBeenCalledWith('b.svg', costume);
    mockReady = false;
    vm.addCostume('a.png', costume, 'fish', 2);
    expect(real.addCostume).toHaveBeenLastCalledWith('a.png', costume, 'fish', 2);
});

test('pictures drawn before the fonts arrive are drawn again if they have text', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    readFonts.mockRejectedValue(new Error('offline'));
    const {vm} = makeVm();
    await expect(vm.deserializeProject(VECTOR, 'zip')).resolves.toBe('deserializeProject');
    vm.renderer = {updateSVGSkin: jest.fn()};
    const picture = (svg, skinId) => ({
        asset: {decodeText: () => svg},
        dataFormat: 'svg',
        rotationCenterX: 3,
        rotationCenterY: 4,
        skinId
    });
    const text = '<svg><text font-family="Pixel">Hi</text></svg>';
    const getCostumes = () => [picture(text, 7), picture('<svg/>', 8), {dataFormat: 'png', skinId: 9}];
    vm.runtime.targets = [{getCostumes, isOriginal: true}, {getCostumes, isOriginal: false}];
    expect(mockListeners).toHaveLength(1);
    mockListeners[0]();
    expect(vm.renderer.updateSVGSkin.mock.calls).toEqual([[7, text, [3, 4]]]);
    warn.mockRestore();
});
