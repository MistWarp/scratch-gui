import {useCallback, useEffect, useRef, useState} from 'react';
import ReactDOM from 'react-dom';

import {STAGE_SIZE_MODES} from '../../lib/constants/layout-constants';
import {
    canFitStagePanel,
    chooseEditorArrangement,
    clampStackedStageWidth,
    getComfortableStagePanelWidth,
    getDefaultStackedStageWidth,
    getKeyboardStagePanelWidth,
    getStackedStageWidthForDrag,
    getStageContentWidthForMode,
    getStageDragBounds,
    STAGE_RESIZER_WIDTH,
    isEditorSpaceMeasurable,
    isSmallStackedStageWidth,
    isSmallStageWidth,
    maxStagePanelWidth,
    MIN_STAGE_PANEL_WIDTH,
    stageContentWidthForPanel,
    stageInnerWidth,
    stagePanelOuterWidth
} from '../../modules/editor-layout';
import {
    getEditorContainer,
    hasChatDockAfter,
    measureStageOverheadHeight,
    readPanelChrome,
    readPanelChromeOrDefault
} from './stage-panel-measure.js';
import useStackedStageDrag from './use-stacked-stage-drag.js';
import useStagePanelDrag from './use-stage-panel-drag.js';

const MENU_BAR_HEIGHT = 48;
const STAGE_BORDER_WIDTH = 2;
const STACKED_KEYBOARD_STEP = 16;
const STACKED_KEYBOARD_LARGE_STEP = 64;

const measureEditorSpace = containerEl => {
    const rect = containerEl.getBoundingClientRect();
    return {width: Math.min(rect.width, window.innerWidth), height: Math.min(rect.height, window.innerHeight)};
};

const isTypingWithTouchKeyboard = () => {
    const element = document.activeElement;
    return Boolean(element && element.matches && element.matches('input, textarea, [contenteditable="true"]') &&
        window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
};

const chooseInitialArrangement = canStack => chooseEditorArrangement(
    {width: window.innerWidth, height: window.innerHeight - MENU_BAR_HEIGHT},
    {canStack, chatDocked: false}
);

const useWindowResizeOnStageWidthChange = stageContainerWidth => {
    const stageResizeRafRef = useRef(null);
    const lastResizeWidthRef = useRef(null);
    useEffect(() => {
        if (typeof stageContainerWidth !== 'number') return;

        const rounded = Math.round(stageContainerWidth);
        if (lastResizeWidthRef.current === rounded) return;

        lastResizeWidthRef.current = rounded;

        if (stageResizeRafRef.current) return;
        stageResizeRafRef.current = requestAnimationFrame(() => {
            stageResizeRafRef.current = null;
            window.dispatchEvent(new Event('resize'));
        });
        return () => {
            if (stageResizeRafRef.current) {
                cancelAnimationFrame(stageResizeRafRef.current);
                stageResizeRafRef.current = null;
            }
        };
    }, [stageContainerWidth]);
};

const useStagePanelLayout = ({
    customStageSize,
    isFullScreen,
    isStageElsewhere = false,
    onSetStageSize,
    stageSizeMode,
    stageSizeRequestId
}) => {
    const editorWrapperRef = useRef(null);
    const stageAndTargetWrapperRef = useRef(null);
    const measureRafRef = useRef(null);
    const syncingModeRef = useRef(false);
    const prevStageSizeModeRef = useRef(null);
    const prevCustomStageSizeRef = useRef(customStageSize);
    const lastSyncedWidthRef = useRef(null);
    const autoHiddenRef = useRef(false);
    const [stagePanelWidth, setStagePanelWidth] = useState(null);
    const [stageContainerWidth, setStageContainerWidth] = useState(null);
    const canStack = !isStageElsewhere;
    const [arrangement, setArrangement] = useState(() => chooseInitialArrangement(canStack));
    const arrangementRef = useRef(arrangement);
    const editorSpaceRef = useRef({width: 0, height: 0});
    const stackedStageWidthRef = useRef(null);
    const requestedStageModeRef = useRef(stageSizeMode);
    const hasChosenStageSizeRef = useRef(false);
    const naturalPanelWidthRef = useRef(0);
    const needsSideLayoutRef = useRef(false);
    const stagePanelWidthRef = useRef(stagePanelWidth);
    stagePanelWidthRef.current = stagePanelWidth;
    const fitRef = useRef(null);
    const customStageSizeRef = useRef(customStageSize);
    customStageSizeRef.current = customStageSize;

    const isStageHidden = stageSizeMode === STAGE_SIZE_MODES.hidden && !isFullScreen;
    const preferredPanelWidthRef = useRef(null);
    const isStageHiddenRef = useRef(isStageHidden);
    isStageHiddenRef.current = isStageHidden;
    const isStageElsewhereRef = useRef(isStageElsewhere);
    isStageElsewhereRef.current = isStageElsewhere;

    const layOutStackedStage = useCallback(() => {
        const space = editorSpaceRef.current;
        if (!isEditorSpaceMeasurable(space)) return;
        const stage = customStageSizeRef.current;
        const contentWidth = stackedStageWidthRef.current === null ?
            getDefaultStackedStageWidth(space, stage) :
            clampStackedStageWidth(stackedStageWidthRef.current, space, stage);
        setStagePanelWidth(null);
        setStageContainerWidth(contentWidth + STAGE_BORDER_WIDTH);
    }, []);

    const resizeStackedStage = useCallback(contentWidth => {
        stackedStageWidthRef.current = clampStackedStageWidth(
            contentWidth,
            editorSpaceRef.current,
            customStageSizeRef.current
        );
        layOutStackedStage();
    }, [layOutStackedStage]);

    const handleStagePanelResizeDoubleClick = useCallback(() => {
        preferredPanelWidthRef.current = null;
        stackedStageWidthRef.current = null;
        requestedStageModeRef.current = STAGE_SIZE_MODES.full;
        hasChosenStageSizeRef.current = false;
        if (arrangementRef.current === 'stacked') {
            layOutStackedStage();
        } else {
            setStagePanelWidth(null);
            setStageContainerWidth(null);
        }
        if (stageSizeMode !== STAGE_SIZE_MODES.full && typeof onSetStageSize === 'function') {
            syncingModeRef.current = true;
            onSetStageSize(STAGE_SIZE_MODES.full);
        }
    }, [layOutStackedStage, onSetStageSize, stageSizeMode]);

    const handleStagePanelResizeKeyDown = useCallback(event => {
        if (event.key === 'Home') {
            event.preventDefault();
            handleStagePanelResizeDoubleClick();
            return;
        }
        if (arrangementRef.current === 'stacked') {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            const step = event.shiftKey ? STACKED_KEYBOARD_LARGE_STEP : STACKED_KEYBOARD_STEP;
            resizeStackedStage(getStackedStageWidthForDrag(
                stageContainerWidth - STAGE_BORDER_WIDTH,
                event.key === 'ArrowUp' ? -step : step,
                customStageSizeRef.current
            ));
            if (isStageHiddenRef.current && typeof onSetStageSize === 'function') {
                lastSyncedWidthRef.current = null;
                syncingModeRef.current = true;
                onSetStageSize(STAGE_SIZE_MODES.small);
            }
            return;
        }
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const direction = event.key === 'ArrowLeft' ? -1 : 1;
        const currentWidth = stagePanelWidth || preferredPanelWidthRef.current || MIN_STAGE_PANEL_WIDTH;
        const next = getKeyboardStagePanelWidth(currentWidth, direction, event.shiftKey);
        preferredPanelWidthRef.current = next.panelWidth;
        setStagePanelWidth(next.panelWidth);
        setStageContainerWidth(next.containerWidth);
        if (isStageHiddenRef.current && typeof onSetStageSize === 'function') {
            onSetStageSize(STAGE_SIZE_MODES.small);
        }
    }, [
        handleStagePanelResizeDoubleClick,
        onSetStageSize,
        resizeStackedStage,
        stageContainerWidth,
        stagePanelWidth
    ]);

    const measureStageContainerWidth = useCallback(() => {
        if (measureRafRef.current) return;

        measureRafRef.current = requestAnimationFrame(() => {
            measureRafRef.current = null;

            const el = stageAndTargetWrapperRef.current;
            if (!el || isStageElsewhereRef.current || arrangementRef.current === 'stacked') return;

            const rect = el.getBoundingClientRect();
            if (!Number.isFinite(rect.width)) return;

            const innerWidth = stageInnerWidth(rect.width, readPanelChrome(el));

            setStageContainerWidth(prev => {
                if (typeof prev === 'number' && Math.abs(prev - innerWidth) < 2) {
                    return prev;
                }
                return innerWidth;
            });
        });
    }, []);

    useWindowResizeOnStageWidthChange(stageContainerWidth);

    useEffect(() => {
        if (!isStageElsewhere) return;
        return () => {
            requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
        };
    }, [isStageElsewhere]);

    const handleDragStart = useCallback(innerWidth => {
        setStageContainerWidth(Math.round(innerWidth));
    }, []);

    const handleDragHide = useCallback(() => {
        if (isStageHiddenRef.current) return;
        isStageHiddenRef.current = true;
        syncingModeRef.current = true;
        onSetStageSize(STAGE_SIZE_MODES.hidden);
    }, [onSetStageSize]);

    const handleDragShow = useCallback(() => {
        if (!isStageHiddenRef.current) return;
        isStageHiddenRef.current = false;
        autoHiddenRef.current = false;
        lastSyncedWidthRef.current = null;
        syncingModeRef.current = true;
        onSetStageSize(STAGE_SIZE_MODES.small);
    }, [onSetStageSize]);

    const handleDragResize = useCallback((panelWidth, innerWidth) => {
        preferredPanelWidthRef.current = panelWidth;
        ReactDOM.unstable_batchedUpdates(() => {
            setStagePanelWidth(panelWidth);
            setStageContainerWidth(prev => {
                if (typeof prev === 'number' && Math.abs(prev - innerWidth) < 0.5) {
                    return prev;
                }
                return innerWidth;
            });
        });
    }, []);

    const handleStagePanelResizePointerDown = useStagePanelDrag({
        canHideStage: typeof onSetStageSize === 'function',
        customStageSize,
        editorWrapperRef,
        stageAndTargetWrapperRef,
        onDragHide: handleDragHide,
        onDragResize: handleDragResize,
        onDragShow: handleDragShow,
        onDragStart: handleDragStart
    });

    const handleStackedStagePointerDown = useStackedStageDrag({
        canHideStage: typeof onSetStageSize === 'function',
        customStageSizeRef,
        editorSpaceRef,
        onDragHide: handleDragHide,
        onDragResize: resizeStackedStage,
        onDragShow: handleDragShow,
        stageAndTargetWrapperRef
    });

    const setStageWidth = useCallback(contentWidth => {
        if (contentWidth === null) {
            setStagePanelWidth(null);
            setStageContainerWidth(null);
            return;
        }

        let outerWidth = stagePanelOuterWidth(contentWidth, readPanelChromeOrDefault(stageAndTargetWrapperRef.current));

        const containerEl = getEditorContainer(editorWrapperRef.current);
        const containerWidth = containerEl ?
            containerEl.getBoundingClientRect().width :
            window.innerWidth;
        const maxOuterWidth = maxStagePanelWidth(containerWidth, hasChatDockAfter(containerEl));
        if (Number.isFinite(maxOuterWidth) && maxOuterWidth > 0) {
            outerWidth = Math.min(outerWidth, maxOuterWidth);
        }

        setStagePanelWidth(outerWidth);
        setStageContainerWidth(contentWidth + 2);
    }, []);

    useEffect(() => {
        if (prevStageSizeModeRef.current === null) {
            prevStageSizeModeRef.current = stageSizeRequestId;
            return;
        }
        if (prevStageSizeModeRef.current === stageSizeRequestId) return;
        prevStageSizeModeRef.current = stageSizeRequestId;

        if (isFullScreen) return;
        if (syncingModeRef.current) {
            syncingModeRef.current = false;
            return;
        }

        if (stageSizeMode === STAGE_SIZE_MODES.hidden) {
            return;
        }
        requestedStageModeRef.current = stageSizeMode;
        hasChosenStageSizeRef.current = true;
        preferredPanelWidthRef.current = null;
        const contentWidth = getStageContentWidthForMode(stageSizeMode);
        if (arrangementRef.current === 'stacked') {
            resizeStackedStage(contentWidth === null ? customStageSizeRef.current.width : contentWidth);
            return;
        }
        setStageWidth(contentWidth);
    }, [stageSizeMode, stageSizeRequestId, isFullScreen, resizeStackedStage, setStageWidth]);

    useEffect(() => {
        const previousSize = prevCustomStageSizeRef.current;
        prevCustomStageSizeRef.current = customStageSize;
        naturalPanelWidthRef.current = 0;

        if (previousSize.width === customStageSize.width &&
            previousSize.height === customStageSize.height) return;
        if (isFullScreen) return;
        if (arrangementRef.current === 'stacked') {
            layOutStackedStage();
            return;
        }
        if (stageSizeMode !== STAGE_SIZE_MODES.full) return;
        if (preferredPanelWidthRef.current !== null) return;

        setStageWidth(null);
    }, [
        customStageSize,
        isFullScreen,
        layOutStackedStage,
        stageSizeMode,
        setStageWidth
    ]);

    useEffect(() => {
        if (stageContainerWidth === lastSyncedWidthRef.current) return;
        lastSyncedWidthRef.current = stageContainerWidth;

        if (isFullScreen) return;
        if (stageSizeMode === STAGE_SIZE_MODES.hidden) return;
        if (typeof stageContainerWidth !== 'number') return;
        if (typeof onSetStageSize !== 'function') return;

        const isSmall = arrangementRef.current === 'stacked' ?
            isSmallStackedStageWidth(stageContainerWidth) :
            isSmallStageWidth(stageContainerWidth, customStageSize && customStageSize.width);

        if (isSmall && stageSizeMode !== STAGE_SIZE_MODES.small) {
            syncingModeRef.current = true;
            onSetStageSize(STAGE_SIZE_MODES.small);
        } else if (!isSmall && stageSizeMode === STAGE_SIZE_MODES.small) {
            syncingModeRef.current = true;
            onSetStageSize(STAGE_SIZE_MODES.full);
        }
    }, [
        stageContainerWidth,
        isFullScreen,
        onSetStageSize,
        stageSizeMode,
        customStageSize
    ]);

    useEffect(() => {
        const containerEl = getEditorContainer(editorWrapperRef.current);
        if (!containerEl || typeof ResizeObserver === 'undefined') return;

        const fit = () => {
            if (isFullScreen || typeof onSetStageSize !== 'function') return;

            const space = measureEditorSpace(containerEl);
            if (!isEditorSpaceMeasurable(space)) return;

            const chatDocked = hasChatDockAfter(containerEl);
            const keyboardResized = space.width === editorSpaceRef.current.width && isTypingWithTouchKeyboard();
            const nextArrangement = keyboardResized ?
                arrangementRef.current :
                chooseEditorArrangement(space, {canStack, chatDocked});
            if (!keyboardResized) editorSpaceRef.current = space;
            if (nextArrangement !== 'side') needsSideLayoutRef.current = true;
            arrangementRef.current = nextArrangement;
            setArrangement(nextArrangement);
            const available = maxStagePanelWidth(space.width, chatDocked);

            if (nextArrangement === 'phone') {
                if (!isStageHiddenRef.current) {
                    autoHiddenRef.current = true;
                    isStageHiddenRef.current = true;
                    syncingModeRef.current = true;
                    onSetStageSize(STAGE_SIZE_MODES.hidden);
                }
                return;
            }

            if (isStageHiddenRef.current) {
                if (!autoHiddenRef.current) return;
                autoHiddenRef.current = false;
                isStageHiddenRef.current = false;
                lastSyncedWidthRef.current = null;
                syncingModeRef.current = true;
                onSetStageSize(STAGE_SIZE_MODES.small);
            }

            if (nextArrangement === 'stacked') {
                layOutStackedStage();
                return;
            }

            const stageEl = stageAndTargetWrapperRef.current;
            if (!stageEl || isStageElsewhereRef.current || !canFitStagePanel(available)) return;

            const outerWidth = stageEl.getBoundingClientRect().width;
            if (!Number.isFinite(outerWidth) || outerWidth <= 0) return;

            const chrome = readPanelChrome(stageEl);
            const preferred = preferredPanelWidthRef.current;
            const hasPreferredWidth = typeof preferred === 'number';
            const {clampWidth} = getStageDragBounds({
                chrome,
                containerWidth: space.width,
                chatDocked,
                resizerWidth: STAGE_RESIZER_WIDTH,
                panelHeight: editorSpaceRef.current.height,
                stageOverheadHeight: measureStageOverheadHeight(stageEl),
                projectStageSize: customStageSizeRef.current
            });
            const widthLimit = hasPreferredWidth || hasChosenStageSizeRef.current ?
                available :
                getComfortableStagePanelWidth(space.width, available);
            const fitWidth = width => clampWidth(Math.min(width, widthLimit));
            const fixedContentWidth = getStageContentWidthForMode(requestedStageModeRef.current);
            const isNaturalWidth = stagePanelWidthRef.current === null && !needsSideLayoutRef.current;
            if (!hasPreferredWidth && fixedContentWidth === null && isNaturalWidth) {
                naturalPanelWidthRef.current = outerWidth;
                if (outerWidth <= fitWidth(outerWidth)) return;
            }
            const desired = hasPreferredWidth ?
                preferred :
                Math.max(
                    fixedContentWidth === null ? naturalPanelWidthRef.current : 0,
                    stagePanelOuterWidth(fixedContentWidth || customStageSizeRef.current.width, chrome)
                );
            const target = fitWidth(desired);
            if (!needsSideLayoutRef.current && Math.abs(outerWidth - target) <= 1) return;

            needsSideLayoutRef.current = false;
            setStageWidth(stageContentWidthForPanel(target, chrome));
        };

        fitRef.current = fit;
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(containerEl);
        window.addEventListener('resize', fit);
        return () => {
            observer.disconnect();
            window.removeEventListener('resize', fit);
        };
    }, [canStack, isFullScreen, layOutStackedStage, onSetStageSize, setStageWidth]);

    useEffect(() => {
        if (fitRef.current) fitRef.current();
    }, [arrangement, isStageHidden]);

    useEffect(() => {
        measureStageContainerWidth();
        const el = stageAndTargetWrapperRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => {
            measureStageContainerWidth();
        });
        observer.observe(el);
        return () => {
            observer.disconnect();
            if (measureRafRef.current) {
                cancelAnimationFrame(measureRafRef.current);
                measureRafRef.current = null;
            }
        };
    }, [measureStageContainerWidth]);

    return {
        arrangement,
        editorWrapperRef,
        handleStagePanelResizeDoubleClick,
        handleStagePanelResizeKeyDown,
        handleStagePanelResizePointerDown: arrangement === 'stacked' ?
            handleStackedStagePointerDown :
            handleStagePanelResizePointerDown,
        isStageHidden,
        stageAndTargetWrapperRef,
        stageContainerWidth,
        stagePanelWidth
    };
};

export default useStagePanelLayout;
