import {describe, expect, jest, test} from '@jest/globals';
import {EditorState} from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import {
    blockIdAt,
    createWorkspaceLink,
    limitBlockKeys,
    linkedRangeExtension,
    setLinkedRange,
    setPaletteFolded,
    type LinkableWorkspace
} from '../../../src/modules/block-link';

test('blockIdAt finds the innermost block around the cursor', () => {
    const ranges = {hat: {from: 0, to: 40}, say: {from: 14, to: 30}, join: {from: 18, to: 29}};
    expect(blockIdAt(ranges, 2)).toBe('hat');
    expect(blockIdAt(ranges, 15)).toBe('say');
    expect(blockIdAt(ranges, 20)).toBe('join');
    expect(blockIdAt(ranges, 41)).toBeNull();
});

test('the linked range is marked and moves with edits', () => {
    const view = new EditorView({
        state: EditorState.create({doc: 'when flag {\n  show;\n}', extensions: [linkedRangeExtension('linked')]})
    });
    setLinkedRange(view, {from: 14, to: 19});
    expect(view.contentDOM.querySelector('.linked')?.textContent).toBe('show;');
    view.dispatch({changes: {from: 0, insert: '// note\n'}});
    expect(view.contentDOM.querySelector('.linked')?.textContent).toBe('show;');
    setLinkedRange(view, null);
    expect(view.contentDOM.querySelector('.linked')).toBeNull();
    view.destroy();
});

describe('createWorkspaceLink', () => {
    const box = (top: number, bottom: number, left = 0, right = 100): DOMRect => ({
        top, bottom, left, right, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => null
    });

    const rect = (...sides: Parameters<typeof box>) => {
        const element = document.createElement('div');
        element.getBoundingClientRect = () => box(...sides);
        return element;
    };

    const makeWorkspace = () => {
        const listeners: Parameters<LinkableWorkspace['addChangeListener']>[0][] = [];
        const make = (element: Element, x: number, y: number) => ({
            getRelativeToSurfaceXY: () => ({x, y}),
            getSvgRoot: () => element
        });
        const blocks: Record<string, ReturnType<typeof make>> = {
            near: make(rect(10, 40), 0, 0),
            far: make(rect(900, 940), 20, 900)
        };
        const scrollTo = jest.fn<(x: number, y: number) => void>();
        const workspace = {
            addChangeListener: jest.fn((listener: (typeof listeners)[number]) => listeners.push(listener)),
            getBlockById: (id: string) => blocks[id] ?? null,
            getMetrics: () => ({contentLeft: -100, contentTop: -100, viewWidth: 600}),
            getParentSvg: () => rect(0, 800, 0, 600),
            glowBlock: jest.fn<(id: string, glowing: boolean) => void>(),
            removeChangeListener: jest.fn<LinkableWorkspace['removeChangeListener']>(),
            scale: 0.5,
            scrollbar: {set: scrollTo}
        };
        return {blocks, listeners, make, scrollTo, workspace};
    };

    test('one block glows at a time and only hidden blocks are scrolled to', () => {
        const {scrollTo, workspace} = makeWorkspace();
        const link = createWorkspaceLink(workspace, () => undefined);
        link.highlight('near');
        link.highlight('near');
        expect(scrollTo).not.toHaveBeenCalled();
        link.highlight('far');
        expect(scrollTo.mock.calls).toEqual([[62, 502]]);
        expect(workspace.glowBlock.mock.calls).toEqual([['near', true], ['near', false], ['far', true]]);
        link.highlight('missing');
        expect(workspace.glowBlock).toHaveBeenLastCalledWith('far', false);
    });

    test('a block that was rebuilt glows again and a removed one is left alone', () => {
        const {blocks, make, workspace} = makeWorkspace();
        const link = createWorkspaceLink(workspace, () => undefined);
        link.highlight('near');
        blocks.near = make(rect(10, 40), 0, 0);
        link.highlight('near');
        expect(workspace.glowBlock).toHaveBeenLastCalledWith('near', true);
        delete blocks.near;
        workspace.glowBlock.mockClear();
        link.highlight(null);
        expect(workspace.glowBlock).not.toHaveBeenCalled();
    });

    test('selecting a block is reported and disposing cleans up', () => {
        const {listeners, workspace} = makeWorkspace();
        const onSelect = jest.fn();
        const link = createWorkspaceLink(workspace, onSelect);
        listeners[0]?.({type: 'ui', element: 'selected', newValue: 'near'});
        listeners[0]?.({type: 'ui', element: 'click'});
        listeners[0]?.({type: 'ui', element: 'selected', newValue: null});
        expect(onSelect.mock.calls).toEqual([['near'], [null]]);
        link.highlight('near');
        link.dispose();
        expect(workspace.glowBlock).toHaveBeenLastCalledWith('near', false);
        expect(workspace.removeChangeListener).toHaveBeenCalledTimes(1);
    });
});

test('folding the toolbox frees its space and opening it gives the same width back', () => {
    const toolbox = {HtmlDiv: document.createElement('div'), twLayoutWidth_: 310, width: 420};
    const flyout = {setContainerVisible: jest.fn<(visible: boolean) => void>()};
    const resize = jest.fn();
    const workspace = {getFlyout: () => flyout, getToolbox: () => toolbox, resize};
    setPaletteFolded(workspace, false);
    expect(resize).not.toHaveBeenCalled();
    setPaletteFolded(workspace, true);
    setPaletteFolded(workspace, true);
    expect(toolbox.width).toBe(0);
    expect(toolbox.twLayoutWidth_).toBe(0);
    expect(toolbox.HtmlDiv.style.display).toBe('none');
    setPaletteFolded(workspace, false);
    expect(toolbox.width).toBe(420);
    expect(toolbox.twLayoutWidth_).toBe(310);
    expect(toolbox.HtmlDiv.style.display).toBe('');
    expect(flyout.setContainerVisible).toHaveBeenLastCalledWith(true);
});

test('keys only reach the blocks when they are allowed to, except Escape', () => {
    const seen: string[] = [];
    const blocks = {onKeyDown_: (event: KeyboardEvent) => {
        seen.push(event.key);
    }};
    let allowed = false;
    limitBlockKeys(blocks, () => allowed);
    limitBlockKeys(blocks, () => allowed);
    const press = (key: string) => {
        blocks.onKeyDown_(new KeyboardEvent('keydown', {key}));
    };
    press('Delete');
    press('Escape');
    allowed = true;
    press('Delete');
    expect(seen).toEqual(['Escape', 'Delete']);
});
