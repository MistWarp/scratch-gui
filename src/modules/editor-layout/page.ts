import {FIXED_WIDTH, UNCONSTRAINED_NON_STAGE_WIDTH} from '../../lib/constants/layout-constants';
import type {EditorArrangement} from './arrangement';

export const MIN_EDITOR_PANE_WIDTH = 598;
export const MIN_EDITOR_PANE_WIDTH_WITH_CHAT = 460;
export const MIN_TARGET_PANE_HEIGHT = 180;
export const HIDE_STAGE_DRAG_SLOP = 80;
export const PREFERRED_MIN_EDITOR_HEIGHT = 640;
export const MIN_EDITOR_HEIGHT = 480;
export const STAGE_RESIZER_WIDTH = 6;
export const SMALL_STAGE_WIDTH = FIXED_WIDTH * 0.5;
export const STAGE_PANEL_CHROME_WIDTH = 18;
export const MIN_STAGE_PANEL_WIDTH = SMALL_STAGE_WIDTH + STAGE_PANEL_CHROME_WIDTH;

export const getMinEditorHeight = (viewportHeight: number): number => Math.max(
    MIN_EDITOR_HEIGHT,
    Math.min(PREFERRED_MIN_EDITOR_HEIGHT, viewportHeight || PREFERRED_MIN_EDITOR_HEIGHT)
);

export const minEditorPaneWidth = (chatDocked: boolean): number => (
    chatDocked ? MIN_EDITOR_PANE_WIDTH_WITH_CHAT : MIN_EDITOR_PANE_WIDTH
);

export const getPageMinHeight = (arrangement: EditorArrangement, viewportHeight: number): number => (
    arrangement === 'side' ? getMinEditorHeight(viewportHeight) : 0
);

export const getUnconstrainedEditorWidth = (projectStageWidth: number): number => (
    UNCONSTRAINED_NON_STAGE_WIDTH +
    FIXED_WIDTH +
    Math.max(0, projectStageWidth - FIXED_WIDTH)
);
