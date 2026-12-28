import {beforeEach, expect, test} from '@jest/globals';
import {blockMenuColor, installBlockMenuColor} from '../../../src/modules/block-menu-color';

beforeEach(() => {
    localStorage.clear();
});

const openMenu = (fill: string) => {
    const widget = document.createElement('div');
    const svgPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svgPath.setAttribute('fill', fill);
    const block = {
        svgPath_: svgPath,
        showContextMenu_: (event: MouseEvent) => {
            expect(event.type).toBe('contextmenu');
            widget.innerHTML = '<div class="blocklyContextMenu"></div>';
        }
    };
    const editor = {BlockSvg: {prototype: block}, ContextMenu: {currentBlock: block}, WidgetDiv: {DIV: widget}};
    installBlockMenuColor(editor, 'tint');
    block.showContextMenu_(new MouseEvent('contextmenu'));
    return widget.querySelector<HTMLElement>('.blocklyContextMenu');
};

test('neutral by default and native choices override the old addon', () => {
    expect(openMenu('#000000')?.classList.contains('tint')).toBe(false);
    localStorage.setItem('tw:addons', JSON.stringify({_: 5, [blockMenuColor.addonId]: {enabled: true}}));
    expect(openMenu('#000000')?.classList.contains('tint')).toBe(true);
    expect(localStorage.getItem(blockMenuColor.key)).toBe('true');
    blockMenuColor.set(false);
    expect(openMenu('#000000')?.classList.contains('tint')).toBe(false);
});

test.each([['#000000', '#fff'], ['#ff990088', '#000'], ['#FFFFFF', '#000']])(
    'choose legible text on %s', (fill, text) => {
        blockMenuColor.set(true);
        const menu = openMenu(fill);
        expect(menu?.style.getPropertyValue('--block-menu-text')).toBe(text);
        expect(menu?.style.getPropertyValue('--block-menu-fill')).toBe(fill.slice(0, 7));
    }
);

test('a paint server cannot become a menu background', () => {
    blockMenuColor.set(true);
    expect(openMenu('url(#gradient)')?.classList.contains('tint')).toBe(false);
});
