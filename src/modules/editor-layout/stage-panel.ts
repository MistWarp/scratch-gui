import {FIXED_WIDTH} from '../../lib/constants/layout-constants';
import {COMPACT_SPRITE_INFO_WIDTH, fitsCompactSpriteInfo} from './arrangement';
import {
    HIDE_STAGE_DRAG_SLOP,
    MIN_STAGE_PANEL_WIDTH,
    MIN_TARGET_PANE_HEIGHT,
    SMALL_STAGE_WIDTH,
    STAGE_PANEL_CHROME_WIDTH,
    STAGE_RESIZER_WIDTH,
    minEditorPaneWidth
} from './page';

const AUTO_SMALL_STAGE_INNER_WIDTH = Math.round(FIXED_WIDTH);
const STAGE_CANVAS_BORDER = 2;
const KEYBOARD_STEP = 24;
const KEYBOARD_LARGE_STEP = 80;
const DEFAULT_ASPECT_RATIO = 4 / 3;
const COMPACT_INFO_EXTRA_HEIGHT = 34;
const STAGE_CONTROLS_HEIGHT = 44;
const MOBILE_GAMEPAD_HEIGHT = 210;
const MIN_MOBILE_STAGE_WIDTH = 240;
const MAX_MOBILE_STAGE_WIDTH = 640;
const MAX_LANDSCAPE_PHONE_HEIGHT = 420;
const LANDSCAPE_STAGE_WIDTH_SHARE = 0.6;

const widthOrNative = (projectStageWidth: number): number => projectStageWidth || FIXED_WIDTH;

export interface PanelChrome {
    paddingLeft: number;
    paddingRight: number;
    borderExtra: number;
}

export interface ProjectStageSize {
    width: number;
    height: number;
}

export interface StagePanelStyle {
    width: string;
    flexBasis: string;
    flexGrow?: number;
    flexShrink: number;
}

export interface StageDragMeasurements {
    chrome: PanelChrome;
    containerWidth: number;
    chatDocked: boolean;
    resizerWidth: number;
    panelHeight: number;
    stageOverheadHeight: number;
    projectStageSize: ProjectStageSize | null | undefined;
}

export interface StageDragBounds {
    clampWidth: (requestedWidth: number) => number;
    minWidth: number;
    maxWidth: number;
}

export const maxStagePanelWidth = (
    containerWidth: number,
    chatDocked: boolean,
    resizerWidth: number = STAGE_RESIZER_WIDTH
): number => containerWidth - minEditorPaneWidth(chatDocked) - resizerWidth;

export const canFitStagePanel = (availableWidth: number): boolean => availableWidth >= MIN_STAGE_PANEL_WIDTH;

export const stageInnerWidth = (outerWidth: number, {paddingLeft, paddingRight, borderExtra}: PanelChrome): number => (
    Math.max(0, outerWidth - paddingLeft - paddingRight - borderExtra)
);

export const stageContentWidthForPanel = (
    outerWidth: number,
    {paddingLeft, paddingRight, borderExtra}: PanelChrome
): number => Math.max(0, outerWidth - paddingLeft - paddingRight - borderExtra - STAGE_CANVAS_BORDER);

export const stagePanelOuterWidth = (
    contentWidth: number,
    {paddingLeft, paddingRight, borderExtra}: PanelChrome
): number => contentWidth + STAGE_CANVAS_BORDER + paddingLeft + paddingRight + borderExtra;

export type StageSizeMode = 'large' | 'small' | 'full' | 'hidden';

export const getStageContentWidthForMode = (stageSizeMode: StageSizeMode): number | null => {
    if (stageSizeMode === 'small') return SMALL_STAGE_WIDTH;
    if (stageSizeMode === 'large') return FIXED_WIDTH;
    return null;
};

export const isSmallStageWidth = (stageContainerWidth: number, projectStageWidth: number): boolean => (
    stageContainerWidth < Math.min(AUTO_SMALL_STAGE_INNER_WIDTH, widthOrNative(projectStageWidth))
);

export const getKeyboardStagePanelWidth = (
    currentWidth: number,
    direction: number,
    largeStep: boolean
): {panelWidth: number; containerWidth: number} => {
    const step = largeStep ? KEYBOARD_LARGE_STEP : KEYBOARD_STEP;
    const panelWidth = Math.max(MIN_STAGE_PANEL_WIDTH, currentWidth + (direction * step));
    return {
        panelWidth,
        containerWidth: Math.max(0, panelWidth - STAGE_PANEL_CHROME_WIDTH)
    };
};

export const getStageDragBounds = ({
    chrome,
    containerWidth,
    chatDocked,
    resizerWidth,
    panelHeight,
    stageOverheadHeight,
    projectStageSize
}: StageDragMeasurements): StageDragBounds => {
    const {paddingLeft, paddingRight, borderExtra} = chrome;
    const minWidth = Math.max(0, SMALL_STAGE_WIDTH + paddingLeft + paddingRight + borderExtra);
    const maxWidthByEditor = Math.max(minWidth, maxStagePanelWidth(containerWidth, chatDocked, resizerWidth));
    const maxStageCanvasHeight = Math.max(0, panelHeight - MIN_TARGET_PANE_HEIGHT - stageOverheadHeight);
    const widthPerHeight = (projectStageSize && projectStageSize.height > 0) ?
        (projectStageSize.width / projectStageSize.height) :
        DEFAULT_ASPECT_RATIO;
    const maxWidthForHeight = (extraHeight: number): number => Math.max(
        minWidth,
        stagePanelOuterWidth((maxStageCanvasHeight - extraHeight) * widthPerHeight, chrome)
    );
    const maxWidth = Math.min(maxWidthByEditor, maxWidthForHeight(0));
    const clampWidth = (requestedWidth: number): number => {
        const width = Math.min(maxWidth, Math.max(minWidth, requestedWidth));
        const innerWidth = stageInnerWidth(width, chrome);
        if (fitsCompactSpriteInfo(innerWidth) && isSmallStageWidth(innerWidth, projectStageSize?.width ?? 0)) {
            const twoRowWidth = COMPACT_SPRITE_INFO_WIDTH - 1 + paddingLeft + paddingRight + borderExtra;
            return Math.min(width, Math.max(twoRowWidth, maxWidthForHeight(COMPACT_INFO_EXTRA_HEIGHT)));
        }
        return width;
    };
    return {minWidth, maxWidth, clampWidth};
};

export const shouldHideStageOnDrag = (rawWidth: number, minWidth: number): boolean => (
    rawWidth < minWidth - HIDE_STAGE_DRAG_SLOP
);

export const getStagePanelStyle = (panelWidth: number | null, isStageHidden: boolean): StagePanelStyle | null => {
    if (isStageHidden) {
        return {
            width: 'auto',
            flexBasis: 'auto',
            flexGrow: 0,
            flexShrink: 0
        };
    }
    if (!panelWidth) return null;
    return {
        width: `${String(panelWidth)}px`,
        flexBasis: `${String(panelWidth)}px`,
        flexShrink: 0
    };
};

/**
 * Width of the player's stage, border included. Small stages are scaled up to the usual 480 pixels and larger ones
 * keep their own width, as long as the whole stage fits below the menu bar and stage controls and inside the window.
 */
export const getPlayerStageWidth = (
    windowWidth: number,
    windowHeight: number,
    projectStageSize: ProjectStageSize,
    reservedHeight: number
): number => {
    const nativeWidth = widthOrNative(projectStageSize.width);
    const widthPerHeight = projectStageSize.height ? nativeWidth / projectStageSize.height : DEFAULT_ASPECT_RATIO;
    const widthByHeight = Math.max(0, windowHeight - reservedHeight - STAGE_CANVAS_BORDER) * widthPerHeight;
    const contentWidth = Math.min(Math.max(FIXED_WIDTH, nativeWidth), widthByHeight, windowWidth - STAGE_CANVAS_BORDER);
    return Math.max(0, Math.floor(contentWidth)) + STAGE_CANVAS_BORDER;
};

export const getMobileStageWidth = (
    availableWidth: number,
    availableHeight: number,
    projectStageSize: ProjectStageSize | null | undefined
): number => {
    const isLandscape = availableHeight < MAX_LANDSCAPE_PHONE_HEIGHT && availableWidth > availableHeight;
    const widthPerHeight = projectStageSize && projectStageSize.height > 0 ?
        projectStageSize.width / projectStageSize.height :
        DEFAULT_ASPECT_RATIO;
    const reservedHeight = STAGE_CONTROLS_HEIGHT + (isLandscape ? 0 : MOBILE_GAMEPAD_HEIGHT);
    const widthByHeight = Math.max(
        MIN_MOBILE_STAGE_WIDTH,
        Math.floor((availableHeight - reservedHeight) * widthPerHeight)
    );
    return Math.min(
        isLandscape ? availableWidth * LANDSCAPE_STAGE_WIDTH_SHARE : availableWidth,
        MAX_MOBILE_STAGE_WIDTH + STAGE_CANVAS_BORDER,
        widthByHeight
    );
};
