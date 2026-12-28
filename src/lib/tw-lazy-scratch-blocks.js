import {installCommentAlignment, installScriptSpacing, installVariableVisibility} from '../modules/retired-addons';
import {blockMessages} from '../generated/editor-locales/index.js';
import {getVanillaPalette} from './mw-vanilla-palette';
import {applyCatBlocksToLoadedBlockly} from './mw-cat-blocks';
import {installTwoColumnCategories} from './mw-two-column-categories';
import {installSteadySvgResize} from './mw-svg-resize';
import {installBlocklyContextMenuIcons} from './context-menu-icons';
import BundledScratchBlocks from 'scratch-blocks';
import {local} from '../modules/storage';

let _ScratchBlocks = null;

const isLoaded = () => !!_ScratchBlocks;

const get = () => {
    if (!isLoaded()) {
        throw new Error('scratch-blocks is not loaded yet');
    }
    return _ScratchBlocks;
};

const set = ScratchBlocks => {
    if (_ScratchBlocks) return _ScratchBlocks;
    _ScratchBlocks = ScratchBlocks;
    if (_ScratchBlocks.ScratchMsgs) {
        Object.assign(_ScratchBlocks.ScratchMsgs.locales, blockMessages);
    }

    try {
        const operatorUtils = _ScratchBlocks.ScratchBlocks && _ScratchBlocks.ScratchBlocks.OperatorUtils;
        if (operatorUtils) {
            operatorUtils.arrowsHidden = local.readString('mw:hide-operator-arrows') === 'true';
        }
    } catch (e) {
        // ignore
    }

    try {
        applyCatBlocksToLoadedBlockly();
    } catch (e) {
        // ignore
    }

    if (_ScratchBlocks.BlockSvg?.prototype.bumpNeighbours_) installScriptSpacing(_ScratchBlocks.BlockSvg.prototype);
    if (_ScratchBlocks.Variables?.createVariable) installVariableVisibility(_ScratchBlocks.Variables);
    if (_ScratchBlocks.BubbleDragger?.prototype.endBubbleDrag && _ScratchBlocks.ScratchBubble) {
        installCommentAlignment(_ScratchBlocks.BubbleDragger.prototype, _ScratchBlocks.ScratchBubble.TOP_BAR_HEIGHT);
    }
    installSteadySvgResize(_ScratchBlocks);
    installBlocklyContextMenuIcons(_ScratchBlocks);

    const Procedures = _ScratchBlocks.Procedures;
    if (Procedures && typeof Procedures.flyoutCategory === 'function') {
        const originalFlyoutCategory = Procedures.flyoutCategory;
        Procedures.flyoutCategory = workspace => originalFlyoutCategory(workspace).filter(node => !(
            getVanillaPalette() && node.getAttribute('type') === 'procedures_return'
        ));
    }

    const FlyoutProto = _ScratchBlocks.Flyout && _ScratchBlocks.Flyout.prototype;
    if (FlyoutProto) {
        const originalGetWidth = FlyoutProto.getWidth;
        if (typeof originalGetWidth === 'function' && typeof FlyoutProto.setWidth !== 'function') {
            FlyoutProto.setWidth = function (width) {
                this.twUserWidth_ = (typeof width === 'number' && Number.isFinite(width)) ? width : null;
            };
            FlyoutProto.getWidth = function () {
                if (typeof this.twUserWidth_ === 'number') return this.twUserWidth_;
                return originalGetWidth.call(this);
            };
        }
    }

    installTwoColumnCategories(_ScratchBlocks);

    const ToolboxProto = _ScratchBlocks.Toolbox && _ScratchBlocks.Toolbox.prototype;

    if (ToolboxProto && typeof ToolboxProto.setFlyoutWidth !== 'function') {
        ToolboxProto.setFlyoutWidth = function (flyoutWidth) {
            const CATEGORY_MENU_WIDTH = 60;
            if (!(typeof flyoutWidth === 'number' && Number.isFinite(flyoutWidth))) return;
            if (typeof this.twLayoutWidth_ !== 'number') this.twLayoutWidth_ = this.width;
            this.width = CATEGORY_MENU_WIDTH + flyoutWidth;
            if (this.flyout_ && typeof this.flyout_.setWidth === 'function') {
                this.flyout_.setWidth(flyoutWidth);
            }
        };
    }

    const WorkspaceSvg = _ScratchBlocks.WorkspaceSvg;
    const originalTopLevelMetrics = WorkspaceSvg && WorkspaceSvg.getTopLevelWorkspaceMetrics_;
    if (typeof originalTopLevelMetrics === 'function' && !originalTopLevelMetrics.twFixedPalette) {
        WorkspaceSvg.getTopLevelWorkspaceMetrics_ = function () {
            const toolbox = this.toolbox_;
            const layoutWidth = toolbox && toolbox.twLayoutWidth_;
            if (typeof layoutWidth !== 'number' || toolbox.width === layoutWidth) {
                return originalTopLevelMetrics.call(this);
            }
            const paletteWidth = toolbox.width;
            toolbox.width = layoutWidth;
            try {
                return originalTopLevelMetrics.call(this);
            } finally {
                toolbox.width = paletteWidth;
            }
        };
        WorkspaceSvg.getTopLevelWorkspaceMetrics_.twFixedPalette = true;
    }

    const verticalFlyoutProto = _ScratchBlocks.VerticalFlyout && _ScratchBlocks.VerticalFlyout.prototype;

    if (verticalFlyoutProto && verticalFlyoutProto.createRect_) {
        verticalFlyoutProto.createRect_ = function (block, x, y, blockHW, index) {
            const rect = _ScratchBlocks.utils.createSvgElement('rect', {
                'fill-opacity': 0,
                'x': x,
                'y': y,
                'height': blockHW.height,
                'width': blockHW.width
            }, null);

            rect.tooltip = block;

            const blockSvgRoot = block.getSvgRoot();
            const canvas = this.workspace_.getCanvas();

            if (blockSvgRoot &&
                blockSvgRoot.parentNode === canvas &&
                canvas.contains &&
                canvas.contains(blockSvgRoot)) {
                try {
                    canvas.insertBefore(rect, blockSvgRoot);
                } catch (e) {
                    console.warn('Flyout insertBefore failed, using appendChild as fallback:', e);
                    canvas.appendChild(rect);
                }
            } else {
                canvas.appendChild(rect);
            }

            block.flyoutRect_ = rect;
            this.backgroundButtons_[index] = rect;
            return rect;
        };
    }

    return _ScratchBlocks;
};

const load = () => {
    if (_ScratchBlocks) {
        return Promise.resolve();
    }
    return Promise.resolve(set(BundledScratchBlocks));
};

export default {
    get,
    isLoaded,
    load,
    set
};
