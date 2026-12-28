import {describe, expect, test} from '@jest/globals';
import {
    MIN_EDITOR_PANE_WIDTH,
    MIN_EDITOR_PANE_WIDTH_WITH_CHAT,
    MIN_STAGE_PANEL_WIDTH,
    chooseEditorArrangement,
    clampStackedStageWidth,
    canFitStagePanel,
    fitsCompactSpriteInfo,
    getComfortableStagePanelWidth,
    getDefaultStackedStageWidth,
    getKeyboardStagePanelWidth,
    getMinEditorHeight,
    getMobileStageWidth,
    getPageMinHeight,
    getPlayerStageWidth,
    getStackedStageBounds,
    getStackedStageWidthForDrag,
    getStageContentWidthForMode,
    getStageDragBounds,
    getStagePanelStyle,
    getUnconstrainedEditorWidth,
    isEditorSpaceMeasurable,
    isSmallStackedStageWidth,
    isSmallStageWidth,
    maxStagePanelWidth,
    minEditorPaneWidth,
    shouldHideStackedStageOnDrag,
    shouldHideStageOnDrag,
    stageContentWidthForPanel,
    stageInnerWidth,
    stagePanelOuterWidth
} from '../../../src/modules/editor-layout';

const chrome = {paddingLeft: 8, paddingRight: 8, borderExtra: 2};

describe('editor page layout', () => {
    test('the editor asks for a usable height without exceeding the window', () => {
        expect(getMinEditorHeight(900)).toBe(640);
        expect(getMinEditorHeight(560)).toBe(560);
        expect(getMinEditorHeight(300)).toBe(480);
        expect(getMinEditorHeight(0)).toBe(640);
    });

    test('the editor pane can be narrower beside the chat dock', () => {
        expect(minEditorPaneWidth(false)).toBe(MIN_EDITOR_PANE_WIDTH);
        expect(minEditorPaneWidth(true)).toBe(MIN_EDITOR_PANE_WIDTH_WITH_CHAT);
    });

    test('only the side by side layout asks for a minimum height', () => {
        expect(getPageMinHeight('phone', 800)).toBe(0);
        expect(getPageMinHeight('stacked', 800)).toBe(0);
        expect(getPageMinHeight('side', 800)).toBe(640);
        expect(getPageMinHeight('side', 500)).toBe(500);
    });

    test('the unconstrained breakpoint grows with wide project stages', () => {
        expect(getUnconstrainedEditorWidth(480)).toBe(1096);
        expect(getUnconstrainedEditorWidth(640)).toBe(1256);
        expect(getUnconstrainedEditorWidth(320)).toBe(1096);
    });
});

describe('stage panel sizing', () => {
    test('the stage panel never takes the editor pane minimum', () => {
        expect(maxStagePanelWidth(1280, false)).toBe(1280 - 598 - 6);
        expect(maxStagePanelWidth(1280, true, 10)).toBe(1280 - 460 - 10);
        expect(canFitStagePanel(MIN_STAGE_PANEL_WIDTH)).toBe(true);
        expect(canFitStagePanel(MIN_STAGE_PANEL_WIDTH - 1)).toBe(false);
    });

    test('panel widths convert between outer and content widths', () => {
        expect(stageInnerWidth(500, chrome)).toBe(482);
        expect(stageInnerWidth(10, chrome)).toBe(0);
        expect(stageContentWidthForPanel(500, chrome)).toBe(480);
        expect(stagePanelOuterWidth(480, chrome)).toBe(500);
    });

    test('fixed stage modes map to content widths', () => {
        expect(getStageContentWidthForMode('small')).toBe(240);
        expect(getStageContentWidthForMode('large')).toBe(480);
        expect(getStageContentWidthForMode('full')).toBeNull();
    });

    test('a stage narrower than the project switches to small mode', () => {
        expect(isSmallStageWidth(479, 0)).toBe(true);
        expect(isSmallStageWidth(480, 480)).toBe(false);
        expect(isSmallStageWidth(300, 320)).toBe(true);
        expect(isSmallStageWidth(320, 320)).toBe(false);
    });

    test('keyboard resizing steps and never goes below the minimum', () => {
        expect(getKeyboardStagePanelWidth(400, 1, false)).toEqual({panelWidth: 424, containerWidth: 406});
        expect(getKeyboardStagePanelWidth(400, -1, true)).toEqual({panelWidth: 320, containerWidth: 302});
        expect(getKeyboardStagePanelWidth(260, -1, true).panelWidth).toBe(MIN_STAGE_PANEL_WIDTH);
    });

    test('a drag into compact sprite controls leaves space for their third row', () => {
        const {clampWidth} = getStageDragBounds({
            chrome,
            containerWidth: 1160,
            chatDocked: false,
            resizerWidth: 6,
            panelHeight: 600,
            stageOverheadHeight: 44,
            projectStageSize: {width: 480, height: 360}
        });
        expect(clampWidth(500)).toBe(500);
        expect(clampWidth(494)).toBeCloseTo(((600 - 230 - 44) * (4 / 3)) + 20);
        expect(clampWidth(360)).toBe(360);
    });

    test('drag bounds respect the editor width and the target pane height', () => {
        const bounds = getStageDragBounds({
            chrome,
            containerWidth: 1280,
            chatDocked: false,
            resizerWidth: 6,
            panelHeight: 700,
            stageOverheadHeight: 88,
            projectStageSize: {width: 480, height: 360}
        });
        expect(bounds.minWidth).toBe(258);
        expect(bounds.maxWidth).toBe(Math.min(1280 - 598 - 6, ((700 - 196 - 88) * (4 / 3)) + 2 + 18));
        expect(shouldHideStageOnDrag(bounds.minWidth - 81, bounds.minWidth)).toBe(true);
        expect(shouldHideStageOnDrag(bounds.minWidth - 80, bounds.minWidth)).toBe(false);
    });

    test('panel style collapses when the stage is hidden', () => {
        expect(getStagePanelStyle(400, true)).toEqual({width: 'auto', flexBasis: 'auto', flexGrow: 0, flexShrink: 0});
        expect(getStagePanelStyle(null, false)).toBeNull();
        expect(getStagePanelStyle(400, false)).toEqual({width: '400px', flexBasis: '400px', flexShrink: 0});
    });

    test('the player stage fits the screen whatever the stage size', () => {
        const reserved = 124;
        // The usual stage, and no stage size yet, show at 480 wide.
        expect(getPlayerStageWidth(1280, 800, {width: 480, height: 360}, reserved)).toBe(482);
        expect(getPlayerStageWidth(1280, 800, {width: 0, height: 0}, reserved)).toBe(482);
        // A small stage is scaled up to the usual width rather than shown tiny.
        expect(getPlayerStageWidth(1280, 800, {width: 248, height: 192}, reserved)).toBe(482);
        // A large stage keeps its own width when it fits...
        expect(getPlayerStageWidth(1920, 1080, {width: 960, height: 720}, reserved)).toBe(962);
        // ...and shrinks so all of it fits below the menu bar and stage controls.
        const fitted = (windowHeight: number, width: number, height: number) => (
            Math.floor((windowHeight - reserved - 2) * width / height) + 2
        );
        expect(getPlayerStageWidth(1280, 800, {width: 960, height: 720}, reserved)).toBe(fitted(800, 960, 720));
        expect(getPlayerStageWidth(1280, 400, {width: 248, height: 192}, reserved)).toBe(fitted(400, 248, 192));
        // A tall stage is limited by the height, a narrow window by its width.
        expect(getPlayerStageWidth(1280, 800, {width: 360, height: 640}, reserved)).toBe(fitted(800, 360, 640));
        expect(getPlayerStageWidth(300, 800, {width: 480, height: 360}, reserved)).toBe(300);
    });

    test('phone stages fit the width and leave room for the gamepad below', () => {
        const stage = {width: 480, height: 360};
        expect(getMobileStageWidth(374, 610, stage)).toBe(374);
        expect(getMobileStageWidth(660, 900, stage)).toBe(642);
        expect(getMobileStageWidth(374, 520, stage)).toBe(Math.floor((520 - 44 - 210) * 4 / 3));
        expect(getMobileStageWidth(374, 610, {width: 360, height: 480})).toBe(Math.floor((610 - 44 - 210) * 0.75));
        expect(getMobileStageWidth(300, 610, null)).toBe(300);
    });

    test('phone stages fit the height in landscape', () => {
        const stage = {width: 480, height: 360};
        expect(getMobileStageWidth(828, 340, stage)).toBe(Math.floor((340 - 44) * 4 / 3));
        expect(getMobileStageWidth(828, 160, stage)).toBe(240);
        expect(getMobileStageWidth(500, 410, stage)).toBe(300);
    });
});

describe('editor arrangement', () => {
    const editor = {canStack: true, chatDocked: false};

    test.each([
        ['iPad portrait', 820, 1132, 'stacked'],
        ['iPad mini portrait', 744, 1085, 'stacked'],
        ['iPad Pro portrait', 1024, 1318, 'stacked'],
        ['Android tablet portrait', 800, 1180, 'stacked'],
        ['iPad landscape', 1180, 740, 'side'],
        ['iPad mini landscape', 1133, 650, 'side'],
        ['older iPad landscape', 1024, 640, 'side'],
        ['laptop', 1440, 800, 'side'],
        ['short laptop window', 1280, 380, 'side'],
        ['portrait monitor', 1200, 1870, 'side'],
        ['iPad half split view', 507, 1000, 'phone'],
        ['phone portrait', 390, 750, 'phone'],
        ['phone landscape', 932, 380, 'phone'],
        ['small landscape window', 800, 552, 'phone']
    ])('%s uses the right layout', (_name, width, height, expected) => {
        expect(chooseEditorArrangement({width, height}, editor)).toBe(expected);
    });

    test('code mode never stacks', () => {
        expect(chooseEditorArrangement({width: 820, height: 1132}, {canStack: false, chatDocked: false})).toBe('phone');
        expect(chooseEditorArrangement({width: 1024, height: 1318}, {canStack: false, chatDocked: false})).toBe('side');
    });

    test('a docked chat lowers the width the side by side layout needs', () => {
        expect(chooseEditorArrangement({width: 740, height: 640}, editor)).toBe('phone');
        expect(chooseEditorArrangement({width: 740, height: 640}, {canStack: true, chatDocked: true})).toBe('side');
    });

    test('space has to be measured before it is used', () => {
        expect(isEditorSpaceMeasurable({width: 820, height: 0})).toBe(false);
        expect(isEditorSpaceMeasurable({width: Number.NaN, height: 900})).toBe(false);
        expect(isEditorSpaceMeasurable({width: 820, height: 900})).toBe(true);
    });
});

describe('stacked stage sizing', () => {
    const space = {width: 820, height: 1132};
    const stage = {width: 480, height: 360};

    test('the stage starts at half the width and stays within the space', () => {
        expect(getDefaultStackedStageWidth(space, stage)).toBe(410);
        expect(getDefaultStackedStageWidth({width: 1080, height: 1800}, stage)).toBe(480);
        expect(getDefaultStackedStageWidth({width: 640, height: 720}, stage)).toBe(320);
    });

    test('the stage leaves room for the sprites beside it and the scripts below it', () => {
        expect(getStackedStageBounds(space, stage)).toEqual({minWidth: 304, maxWidth: 500});
        expect(getStackedStageBounds({width: 1080, height: 740}, stage).maxWidth)
            .toBe(Math.floor((740 - 44 - 340) * 4 / 3));
        expect(clampStackedStageWidth(900, space, stage)).toBe(500);
        expect(clampStackedStageWidth(100, space, stage)).toBe(304);
    });

    test('tall stages are limited by their height', () => {
        const tall = {width: 360, height: 640};
        const {maxWidth} = getStackedStageBounds(space, tall);
        expect(maxWidth).toBe(Math.floor((1132 - 44 - 340) * 360 / 640));
        expect(getDefaultStackedStageWidth(space, tall)).toBeLessThan(maxWidth);
    });

    test('dragging down changes the width by the stage ratio and hides the stage well below its minimum', () => {
        expect(getStackedStageWidthForDrag(400, 30, stage)).toBe(440);
        expect(getStackedStageWidthForDrag(400, -30, null)).toBe(360);
        expect(shouldHideStackedStageOnDrag(230, 304, stage)).toBe(false);
        expect(shouldHideStackedStageOnDrag(220, 304, stage)).toBe(true);
    });

    test('small stages and compact sprite details have their own thresholds', () => {
        expect(isSmallStackedStageWidth(304)).toBe(true);
        expect(isSmallStackedStageWidth(400)).toBe(false);
        expect(fitsCompactSpriteInfo(null)).toBe(false);
        expect(fitsCompactSpriteInfo(300)).toBe(false);
        expect(fitsCompactSpriteInfo(340)).toBe(true);
    });

    test('an untouched stage panel gives way before the workspace does', () => {
        expect(getComfortableStagePanelWidth(1024, 420)).toBe(358);
        expect(getComfortableStagePanelWidth(1440, 836)).toBe(774);
        expect(getComfortableStagePanelWidth(900, 296)).toBe(MIN_STAGE_PANEL_WIDTH);
    });
});
