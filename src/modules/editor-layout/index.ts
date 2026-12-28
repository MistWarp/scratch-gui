export {
    FILLED_WINDOW_MAX_WIDTH,
    chooseEditorArrangement,
    clampStackedStageWidth,
    fitsCompactSpriteInfo,
    getComfortableStagePanelWidth,
    getDefaultStackedStageWidth,
    getStackedStageBounds,
    getStackedStageWidthForDrag,
    isEditorSpaceMeasurable,
    isSmallStackedStageWidth,
    shouldHideStackedStageOnDrag,
    windowsFillScreen,
    type EditorArrangement,
    type EditorSpace,
    type StackedStageBounds
} from './arrangement';
export {
    MIN_EDITOR_PANE_WIDTH,
    MIN_EDITOR_PANE_WIDTH_WITH_CHAT,
    MIN_STAGE_PANEL_WIDTH,
    PREFERRED_MIN_EDITOR_HEIGHT,
    STAGE_RESIZER_WIDTH,
    getMinEditorHeight,
    getPageMinHeight,
    getUnconstrainedEditorWidth,
    minEditorPaneWidth
} from './page';
export {
    canFitStagePanel,
    getKeyboardStagePanelWidth,
    getMobileStageWidth,
    getPlayerStageWidth,
    getStageContentWidthForMode,
    getStageDragBounds,
    getStagePanelStyle,
    isSmallStageWidth,
    maxStagePanelWidth,
    shouldHideStageOnDrag,
    stageContentWidthForPanel,
    stageInnerWidth,
    stagePanelOuterWidth,
    type PanelChrome,
    type ProjectStageSize,
    type StageDragBounds,
    type StageDragMeasurements,
    type StagePanelStyle,
    type StageSizeMode
} from './stage-panel';
