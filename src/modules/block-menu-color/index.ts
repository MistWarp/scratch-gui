import {createRetiredAddonToggle} from '../retired-addons';

export const blockMenuColor = createRetiredAddonToggle({
    key: 'mw:editor-colored-context-menus',
    addonId: 'editor-colored-context-menus',
    enabledByDefault: false
});

interface MenuBlock {
    showContextMenu_: (event: MouseEvent) => void;
    svgPath_?: SVGPathElement;
}

interface MenuEditor {
    BlockSvg?: {prototype: MenuBlock};
    ContextMenu: {currentBlock?: MenuBlock};
    WidgetDiv: {DIV?: HTMLElement};
}

const linear = (byte: number): number => {
    const value = byte / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const foreground = (fill: string): string => {
    const rgb = parseInt(fill.slice(1), 16);
    const luminance = (linear(rgb >> 16) * 0.2126) + (linear((rgb >> 8) & 255) * 0.7152) +
        (linear(rgb & 255) * 0.0722);
    return luminance > 0.179 ? '#000' : '#fff';
};

export const installBlockMenuColor = (editor: MenuEditor, className: string): void => {
    const prototype = editor.BlockSvg?.prototype;
    const show = prototype?.showContextMenu_;
    if (!prototype || !show) return;
    prototype.showContextMenu_ = function (event) {
        show.call(this, event);
        if (editor.ContextMenu.currentBlock !== this || !blockMenuColor.get()) return;
        const menu = editor.WidgetDiv.DIV?.querySelector<HTMLElement>('.blocklyContextMenu');
        const fill = this.svgPath_?.getAttribute('fill');
        if (!menu || !fill || !/^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(fill)) return;
        const color = fill.slice(0, 7);
        menu.classList.add(className);
        menu.style.setProperty('--block-menu-fill', color);
        menu.style.setProperty('--block-menu-text', foreground(color));
    };
};
