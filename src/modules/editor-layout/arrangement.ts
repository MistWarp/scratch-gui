import {FIXED_WIDTH} from '../../lib/constants/layout-constants';
import {
    MIN_STAGE_PANEL_WIDTH,
    STAGE_RESIZER_WIDTH,
    minEditorPaneWidth
} from './page';
import type {ProjectStageSize} from './stage-panel';

export type EditorArrangement = 'side' | 'stacked' | 'phone';

const COMFORTABLE_EDITOR_PANE_WIDTH = 660;
const MIN_STACKED_WIDTH = 640;
const MIN_STACKED_STAGE_WIDTH = 304;
const MIN_STACKED_HEIGHT = 720;
const STACKED_STAGE_HEADER_HEIGHT = 44;

const PORTRAIT_SIDE_BY_SIDE_WIDTH = 1100;
const MAX_PHONE_WIDTH = 1000;
const MIN_SIDE_BY_SIDE_HEIGHT = 400;
const MIN_STACKED_TARGET_PANE_WIDTH = 320;
const MIN_STACKED_EDITOR_HEIGHT = 340;
const DEFAULT_STACKED_STAGE_WIDTH_SHARE = 0.5;
const DEFAULT_STACKED_STAGE_HEIGHT_SHARE = 0.34;
const SMALL_STACKED_STAGE_WIDTH = 320;
export const COMPACT_SPRITE_INFO_WIDTH = 320;
const HIDE_STACKED_STAGE_DRAG_SLOP = 60;
const DEFAULT_ASPECT_RATIO = 4 / 3;

export interface EditorSpace {
    width: number;
    height: number;
}

export interface StackedStageBounds {
    minWidth: number;
    maxWidth: number;
}

const stageAspectRatio = (stage: ProjectStageSize | null | undefined): number => (
    stage && stage.width > 0 && stage.height > 0 ? stage.width / stage.height : DEFAULT_ASPECT_RATIO
);

export const chooseEditorArrangement = (
    {width, height}: EditorSpace,
    {canStack, chatDocked}: {canStack: boolean; chatDocked: boolean}
): EditorArrangement => {
    const fitsSideBySide = width >= minEditorPaneWidth(chatDocked) + STAGE_RESIZER_WIDTH + MIN_STAGE_PANEL_WIDTH;
    const fitsStacked = canStack && width >= MIN_STACKED_WIDTH && height >= MIN_STACKED_HEIGHT;
    if (fitsStacked && (!fitsSideBySide || (height > width && width < PORTRAIT_SIDE_BY_SIDE_WIDTH))) {
        return 'stacked';
    }
    const isLandscapePhone = height < MIN_SIDE_BY_SIDE_HEIGHT && width < MAX_PHONE_WIDTH;
    return fitsSideBySide && !isLandscapePhone ? 'side' : 'phone';
};

export const isEditorSpaceMeasurable = ({width, height}: EditorSpace): boolean => (
    Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
);

export const getStackedStageBounds = (
    {width, height}: EditorSpace,
    stage: ProjectStageSize | null | undefined
): StackedStageBounds => {
    const widthByHeight = (height - STACKED_STAGE_HEADER_HEIGHT - MIN_STACKED_EDITOR_HEIGHT) * stageAspectRatio(stage);
    const maxWidth = Math.max(0, Math.floor(Math.min(width - MIN_STACKED_TARGET_PANE_WIDTH, widthByHeight)));
    return {
        minWidth: Math.min(MIN_STACKED_STAGE_WIDTH, maxWidth),
        maxWidth
    };
};

export const getDefaultStackedStageWidth = (
    space: EditorSpace,
    stage: ProjectStageSize | null | undefined
): number => {
    const {minWidth, maxWidth} = getStackedStageBounds(space, stage);
    const preferred = Math.min(
        FIXED_WIDTH,
        space.width * DEFAULT_STACKED_STAGE_WIDTH_SHARE,
        space.height * DEFAULT_STACKED_STAGE_HEIGHT_SHARE * stageAspectRatio(stage)
    );
    return Math.floor(Math.min(maxWidth, Math.max(minWidth, preferred)));
};

export const clampStackedStageWidth = (
    width: number,
    space: EditorSpace,
    stage: ProjectStageSize | null | undefined
): number => {
    const {minWidth, maxWidth} = getStackedStageBounds(space, stage);
    return Math.round(Math.min(maxWidth, Math.max(minWidth, width)));
};

export const isSmallStackedStageWidth = (contentWidth: number): boolean => contentWidth < SMALL_STACKED_STAGE_WIDTH;

export const fitsCompactSpriteInfo = (panelContentWidth: number | null): boolean => (
    panelContentWidth !== null && panelContentWidth >= COMPACT_SPRITE_INFO_WIDTH
);

export const getStackedStageWidthForDrag = (
    startWidth: number,
    distance: number,
    stage: ProjectStageSize | null | undefined
): number => startWidth + (distance * stageAspectRatio(stage));

export const shouldHideStackedStageOnDrag = (
    width: number,
    minWidth: number,
    stage: ProjectStageSize | null | undefined
): boolean => width < minWidth - (HIDE_STACKED_STAGE_DRAG_SLOP * stageAspectRatio(stage));

export const getComfortableStagePanelWidth = (containerWidth: number, availableWidth: number): number => (
    Math.min(
        availableWidth,
        Math.max(MIN_STAGE_PANEL_WIDTH, containerWidth - COMFORTABLE_EDITOR_PANE_WIDTH - STAGE_RESIZER_WIDTH)
    )
);

export const FILLED_WINDOW_MAX_WIDTH = 720;

export const windowsFillScreen = (): boolean => window.innerWidth <= FILLED_WINDOW_MAX_WIDTH;
