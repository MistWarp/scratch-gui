import {expect, jest, test} from '@jest/globals';
import {installImageMenu, loadBlockImages} from '../../../src/modules/block-images';

const svg = (tag: string) => document.createElementNS('http://www.w3.org/2000/svg', tag);

test('exports static artwork without commands or remote image links', async () => {
    const {copyArtwork} = await loadBlockImages();
    const group = svg('g');
    group.setAttribute('transform', 'translate(400,20) scale(2)');
    const text = svg('text');
    text.setAttribute('transform', 'translate(5,5)');
    text.setAttribute('onclick', 'alert(1)');
    text.textContent = '<script> test & more';
    const image = svg('image');
    image.setAttribute('href', 'https://example.com/icon.svg');
    group.append(text, image, svg('script'), svg('foreignObject'));
    const artwork = await copyArtwork(group);
    expect(artwork.getAttribute('transform')).toBeNull();
    expect(artwork.children).toHaveLength(2);
    expect(artwork.querySelector('text')?.getAttribute('transform')).toBe('translate(5,5)');
    expect(artwork.textContent).toBe(text.textContent);
    expect(artwork.outerHTML).not.toMatch(/onclick|example.com|<script|foreignObject/);
    expect(group.children).toHaveLength(4);
});

test('PNG dimensions keep small blocks sharp and cap very large canvases', async () => {
    const {pngSize} = await loadBlockImages();
    expect(pngSize(120, 36)).toEqual({width: 240, height: 72});
    expect(pngSize(100000, 100000)).toEqual({width: 4000, height: 4000});
    expect(pngSize(1, 100000)).toEqual({width: 1, height: 8192});
});

test('workspace exports draw offscreen scripts only on request and ignore flyouts', () => {
    const uncull = jest.fn();
    const canvas = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    const workspace = {
        getTopFrames: () => [{isCollapsed: () => true, getBlockIds: () => ['inside']}],
        getCanvas: () => canvas,
        getTotalBlockCount: () => 4,
        materializeAllScripts: jest.fn(),
        getTopBlocks: () => [{childBlocks_: [], workspace: {intersectionObserver: {uncull}}}],
        currentGesture_: {}
    };
    const show = jest.fn<(_event: Event, _items: {callback: () => void}[], _rtl: boolean) => void>();
    const editor = {getMainWorkspace: () => workspace, ContextMenu: {show}};
    const save = jest.fn((root: () => {root: SVGGElement; hidden?: Set<string>}) => root());
    installImageMenu(editor, workspace, {label: () => 'Image', save});
    workspace.currentGesture_ = {startWorkspace_: workspace, flyout_: {}};
    editor.ContextMenu.show(new Event('click'), [], false);
    expect(show.mock.calls[0]?.[1]).toHaveLength(0);
    workspace.currentGesture_ = {startWorkspace_: workspace};
    editor.ContextMenu.show(new Event('click'), [], false);
    expect(show.mock.calls[1]?.[1]).toHaveLength(2);
    expect(uncull).not.toHaveBeenCalled();
    show.mock.calls[1]?.[1][0]?.callback();
    expect(workspace.materializeAllScripts).toHaveBeenCalledTimes(1);
    expect(uncull).toHaveBeenCalledTimes(1);
    expect(save).toHaveReturnedWith({root: canvas, hidden: new Set(['inside'])});
    Object.assign(workspace, {materializeAllScripts: null});
    show.mock.calls[1]?.[1][1]?.callback();
    expect(save).toHaveBeenCalledTimes(2);
});

test('keeps offscreen scripts without exposing collapsed frames or hidden Boolean artwork', async () => {
    const {copyArtwork} = await loadBlockImages();
    const root = svg('g');
    root.classList.add('blocklyBlockCanvas');
    const offscreen = svg('g');
    offscreen.style.display = 'none';
    const check = svg('text');
    check.setAttribute('visibility', 'hidden');
    const slot = svg('path');
    slot.style.visibility = 'hidden';
    const synthetic = svg('g');
    synthetic.setAttribute('display', 'none');
    const other = svg('g');
    other.style.display = 'none';
    const collapsed = svg('g');
    collapsed.setAttribute('data-id', 'inside');
    offscreen.append(check, slot, synthetic, other, svg('rect'));
    root.append(offscreen, collapsed);
    const result = await copyArtwork(root, new Set(['inside']));
    expect(result.querySelectorAll('g')).toHaveLength(1);
    expect(result.querySelectorAll('*')).toHaveLength(2);
    expect(result.querySelector('rect')).not.toBeNull();
});
