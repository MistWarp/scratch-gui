import {useCallback, useEffect, useRef} from 'react';

import listenForStagePanelDrag from '../../lib/utils/stage-panel-drag.js';
import {beginLiveResize} from '../../lib/mw-live-resize.js';
import {
    getStackedStageBounds,
    getStackedStageWidthForDrag,
    shouldHideStackedStageOnDrag
} from '../../modules/editor-layout';
import {tryCapturePointer} from './stage-panel-measure.js';

const measureStageWidth = panelEl => {
    const stageEl = panelEl.querySelector('[class*="stage_stage"]');
    return stageEl ? stageEl.getBoundingClientRect().width : 0;
};

const useStackedStageDrag = ({
    canHideStage,
    customStageSizeRef,
    editorSpaceRef,
    onDragHide,
    onDragResize,
    onDragShow,
    stageAndTargetWrapperRef
}) => {
    const cancelDragRef = useRef(null);

    useEffect(() => () => {
        if (cancelDragRef.current) cancelDragRef.current();
    }, []);

    return useCallback(event => {
        if (typeof event.button !== 'undefined' && event.button !== 0) return;
        const panelEl = stageAndTargetWrapperRef.current;
        if (!panelEl) return;
        event.preventDefault();
        if (cancelDragRef.current) cancelDragRef.current();
        tryCapturePointer(event);

        const stage = customStageSizeRef.current;
        const startY = event.clientY;
        const startWidth = measureStageWidth(panelEl);
        const {minWidth} = getStackedStageBounds(editorSpaceRef.current, stage);
        const endLiveResize = beginLiveResize();
        let frame = null;
        let latestY = startY;

        const applyMove = () => {
            const width = getStackedStageWidthForDrag(startWidth, latestY - startY, stage);
            if (canHideStage) {
                if (shouldHideStackedStageOnDrag(width, minWidth, stage)) {
                    onDragHide();
                    return;
                }
                onDragShow();
            }
            onDragResize(width);
        };
        const cancelFrame = () => {
            if (frame === null) return false;
            cancelAnimationFrame(frame);
            frame = null;
            return true;
        };
        const handleMove = moveEvent => {
            latestY = moveEvent.clientY;
            if (frame !== null) return;
            frame = requestAnimationFrame(() => {
                frame = null;
                applyMove();
            });
        };
        const removeListeners = listenForStagePanelDrag(handleMove, () => {
            if (cancelFrame()) applyMove();
            endLiveResize();
            cancelDragRef.current = null;
        });
        cancelDragRef.current = () => {
            cancelFrame();
            endLiveResize();
            removeListeners();
            cancelDragRef.current = null;
        };
    }, [
        canHideStage,
        customStageSizeRef,
        editorSpaceRef,
        onDragHide,
        onDragResize,
        onDragShow,
        stageAndTargetWrapperRef
    ]);
};

export default useStackedStageDrag;
