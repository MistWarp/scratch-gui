import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';
import {
    drawOffscreenBlocks, installBlockDragOverflow, withWholeScripts,
    type ContextMenuItem, type DragSurface, type DrawnScript
} from '../../../src/modules/block-drawing';

interface LabelledItem extends ContextMenuItem {
    text: string;
}

const marked = () => Array.from(document.querySelectorAll('[data-holds-block-drag]')).map(element => element.id);

describe('installBlockDragOverflow', () => {
    let surface: DragSurface;
    let hide: jest.Mock<DragSurface['clearAndHide']>;
    let show: jest.Mock<DragSurface['setBlocksAndShow']>;

    beforeEach(() => {
        document.body.innerHTML = '<div id="body"><div id="flex"><svg id="surface"><g></g></svg></div>' +
            '<div id="stage"></div></div>';
        hide = jest.fn<DragSurface['clearAndHide']>();
        show = jest.fn<DragSurface['setBlocksAndShow']>();
        surface = {
            getGroup: () => document.querySelector('g') as SVGElement,
            setBlocksAndShow: show,
            clearAndHide: hide
        };
        installBlockDragOverflow({getBlockDragSurface: () => surface});
    });

    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('marks only the elements around the drag surface while a block is dragged', () => {
        const block = document.querySelector('g') as SVGElement;
        surface.setBlocksAndShow(block);
        expect(show).toHaveBeenCalledWith(block);
        expect(marked().filter(Boolean)).toEqual(['body', 'flex', 'surface']);
        surface.clearAndHide(document.body);
        expect(hide).toHaveBeenCalledWith(document.body);
        expect(marked()).toEqual([]);
    });

    test('ignores a workspace without a drag surface', () => {
        expect(() => {
            installBlockDragOverflow({getBlockDragSurface: () => null});
        }).not.toThrow();
        expect(() => {
            installBlockDragOverflow({});
        }).not.toThrow();
    });
});

describe('drawOffscreenBlocks', () => {
    test('draws every block of a script before it is copied', () => {
        const uncull = jest.fn();
        const block = {childBlocks_: [], workspace: {intersectionObserver: {uncull}}};
        drawOffscreenBlocks(block);
        expect(uncull).toHaveBeenCalledWith(block);
    });

    test('leaves alone comments and workspaces that hide nothing', () => {
        const uncull = jest.fn();
        drawOffscreenBlocks({workspace: {intersectionObserver: {uncull}}});
        expect(uncull).not.toHaveBeenCalled();
        expect(() => {
            drawOffscreenBlocks({childBlocks_: [], workspace: {}});
        }).not.toThrow();
    });
});

describe('withWholeScripts', () => {
    test('draws the scripts before running an item an addon added', () => {
        const order: string[] = [];
        const script: DrawnScript = {
            childBlocks_: [],
            workspace: {intersectionObserver: {uncull: (): number => order.push('drawn')}}
        };
        const label: LabelledItem = {text: 'Label'};
        const builtIn: LabelledItem = {text: 'Delete', callback: (): number => order.push('delete')};
        const added: LabelledItem = {text: 'Export', callback: (name: unknown): number => order.push(`export ${name as string}`)};
        const items = withWholeScripts([builtIn, added, label], [builtIn], () => [script]);

        expect(items.map(item => item.text)).toEqual(['Delete', 'Export', 'Label']);
        items[0]?.callback?.();
        expect(order).toEqual(['delete']);
        items[1]?.callback?.('png');
        expect(order).toEqual(['delete', 'drawn', 'export png']);
    });
});
