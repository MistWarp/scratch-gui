import PropTypes from 'prop-types';
import React, {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {connect} from 'react-redux';
import {injectIntl, intlShape} from 'react-intl';

import Stage from '../../containers/stage.jsx';
import StageHeader from '../../containers/stage-header.jsx';
import {STAGE_SIZE_MODES} from '../../lib/constants/layout-constants.js';
import {isRendererSupported} from '../../lib/utils/tw-environment-support-prober.js';
import {
    cornersOf,
    directionTowards,
    handlePoint,
    sizeTowards,
    spriteShapeOf
} from '../../modules/scene-editing';
import messages from './messages.js';
import styles from './scene-view.css';

const BORDER = 2;
const PADDING = 16;
const HANDLE = 9;
const TURN_DISTANCE = 26;
const DRAG_SLOP = 3;
const BIG_STEP = 10;
const NUDGES = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1]};
const CORNER_CURSORS = ['nwse-resize', 'nesw-resize', 'nwse-resize', 'nesw-resize'];

const notifyResize = () => window.dispatchEvent(new Event('resize'));

const useFittedWidth = ({height, width}) => {
    const ref = useRef(null);
    const [fitted, setFitted] = useState(0);
    useLayoutEffect(() => {
        const node = ref.current;
        if (!node) return;
        const measure = () => {
            const across = node.clientWidth - (PADDING * 2) - BORDER;
            const down = node.clientHeight - PADDING - BORDER;
            setFitted(Math.max(0, Math.floor(Math.min(across, down * (width / height)))));
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        return () => observer.disconnect();
    }, [height, width]);
    useEffect(() => {
        const frame = requestAnimationFrame(notifyResize);
        return () => cancelAnimationFrame(frame);
    }, [fitted]);
    return [ref, fitted];
};

const shapeOnStage = (vm, target) => {
    const drawable = vm.renderer._allDrawables[target.drawableID];
    if (!drawable || !drawable.skin) return null;
    vm.renderer.getBounds(target.drawableID);
    const {rotationCenter, size} = drawable.skin;
    return spriteShapeOf(target, {rotationCenter, size, visiblePixels: drawable._convexHullPoints});
};

const useEditingShape = (vm, isRunning) => {
    const [state, setState] = useState(null);
    useEffect(() => {
        if (isRunning) {
            setState(null);
            return;
        }
        let frame = null;
        let known = '';
        const follow = () => {
            frame = requestAnimationFrame(follow);
            const target = vm.editingTarget;
            const shape = target && !target.isStage && target.visible ? shapeOnStage(vm, target) : null;
            const next = shape ? JSON.stringify([target.id, target.rotationStyle, shape]) : '';
            if (next === known) return;
            known = next;
            setState(shape ? {canTurn: target.rotationStyle === 'all around', shape} : null);
        };
        follow();
        return () => cancelAnimationFrame(frame);
    }, [isRunning, vm]);
    return state;
};

const trackPointer = (move, end) => {
    const stop = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
        if (end) end();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
};

const SceneView = ({customStageSize, intl, isRunning, vm}) => {
    const {height, width} = customStageSize;
    const [hostRef, stageWidth] = useFittedWidth(customStageSize);
    const frameRef = useRef(null);
    const editing = useEditingShape(vm, isRunning);
    const isReady = stageWidth > 0;
    const unit = stageWidth ? width / stageWidth : 1;

    const scenePoint = useCallback(event => {
        const rect = vm.renderer.canvas.getBoundingClientRect();
        return {
            x: (((event.clientX - rect.left) / rect.width) - 0.5) * width,
            y: (0.5 - ((event.clientY - rect.top) / rect.height)) * height
        };
    }, [height, vm, width]);

    const handlePointerDown = useCallback(event => {
        const {canvas} = vm.renderer;
        if (isRunning || event.button !== 0 || event.target !== canvas) return;
        const rect = canvas.getBoundingClientRect();
        const drawable = vm.renderer.pick(event.clientX - rect.left, event.clientY - rect.top);
        const targetId = drawable === -1 ? null : vm.getTargetIdForDrawableId(drawable);
        const target = targetId && vm.runtime.getTargetById(targetId);
        if (!target || !target.isOriginal) return;
        if (vm.editingTarget !== target) vm.setEditingTarget(targetId);
        frameRef.current.focus({preventScroll: true});
        const start = scenePoint(event);
        const offset = {x: target.x - start.x, y: target.y - start.y};
        let moving = false;
        trackPointer(moveEvent => {
            if (!moving) {
                moving = Math.hypot(moveEvent.clientX - event.clientX, moveEvent.clientY - event.clientY) > DRAG_SLOP;
                if (!moving) return;
            }
            const point = scenePoint(moveEvent);
            vm.postSpriteInfo({x: Math.round(point.x + offset.x), y: Math.round(point.y + offset.y)});
        });
    }, [isRunning, scenePoint, vm]);

    const handleKeyDown = useCallback(event => {
        const nudge = NUDGES[event.key];
        const target = vm.editingTarget;
        if (!nudge || isRunning || !target || target.isStage || event.target !== event.currentTarget) return;
        event.preventDefault();
        event.stopPropagation();
        const step = event.shiftKey ? BIG_STEP : 1;
        vm.postSpriteInfo({x: target.x + (nudge[0] * step), y: target.y + (nudge[1] * step)});
    }, [isRunning, vm]);

    useEffect(() => {
        const frame = frameRef.current;
        if (!frame || isRunning) return;
        const block = event => {
            if (event.target === vm.renderer.canvas && (event.type === 'touchstart' || event.button === 0)) {
                event.stopPropagation();
            }
        };
        frame.addEventListener('mousedown', block, true);
        frame.addEventListener('touchstart', block, true);
        return () => {
            frame.removeEventListener('mousedown', block, true);
            frame.removeEventListener('touchstart', block, true);
        };
    }, [isReady, isRunning, vm]);

    const startResize = useCallback(event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        frameRef.current.focus({preventScroll: true});
        const {size, x, y} = vm.editingTarget;
        const start = scenePoint(event);
        trackPointer(moveEvent => vm.postSpriteInfo({size: sizeTowards({x, y}, start, scenePoint(moveEvent), size)}));
    }, [scenePoint, vm]);

    const startTurn = useCallback(event => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        frameRef.current.focus({preventScroll: true});
        const {direction, x, y} = vm.editingTarget;
        const start = scenePoint(event);
        trackPointer(moveEvent => vm.postSpriteInfo({
            direction: directionTowards({x, y}, start, scenePoint(moveEvent), direction, moveEvent.shiftKey)
        }));
    }, [scenePoint, vm]);

    const corners = editing ? cornersOf(editing.shape) : [];
    const turn = editing && editing.canTurn ? handlePoint(editing.shape, TURN_DISTANCE * unit) : null;
    const top = editing ? handlePoint(editing.shape, 0) : null;
    const half = (HANDLE * unit) / 2;

    return (
        <div
            className={styles.scene}
            data-mw-region="scene"
        >
            <div
                className={styles.header}
                style={{width: stageWidth + BORDER}}
            >
                <StageHeader
                    hideSizeControls
                    stageContainerWidth={stageWidth}
                    stageSize={STAGE_SIZE_MODES.full}
                    vm={vm}
                />
            </div>
            <div
                className={styles.host}
                ref={hostRef}
            >
                {isReady && isRendererSupported() ? (
                    <div
                        aria-label={intl.formatMessage(messages.sceneHint)}
                        className={styles.frame}
                        ref={frameRef}
                        role="application"
                        tabIndex={0}
                        onKeyDown={handleKeyDown}
                        onPointerDown={handlePointerDown}
                    >
                        <Stage
                            stageContainerWidth={stageWidth}
                            stageSize={STAGE_SIZE_MODES.full}
                            vm={vm}
                        />
                        {editing ? (
                            <svg
                                className={styles.selection}
                                viewBox={`${-width / 2} ${-height / 2} ${width} ${height}`}
                            >
                                <polygon
                                    className={styles.outline}
                                    points={corners.map(({x, y}) => `${x},${-y}`).join(' ')}
                                />
                                {turn ? (
                                    <React.Fragment>
                                        <line
                                            className={styles.outline}
                                            x1={top.x}
                                            x2={turn.x}
                                            y1={-top.y}
                                            y2={-turn.y}
                                        />
                                        <circle
                                            className={styles.turnHandle}
                                            cx={turn.x}
                                            cy={-turn.y}
                                            r={half * 1.15}
                                            onPointerDown={startTurn}
                                        />
                                    </React.Fragment>
                                ) : null}
                                {corners.map(({x, y}, index) => (
                                    <rect
                                        className={styles.handle}
                                        height={half * 2}
                                        key={CORNER_CURSORS[index] + (index > 1 ? 'Bottom' : 'Top')}
                                        style={{cursor: CORNER_CURSORS[index]}}
                                        width={half * 2}
                                        x={x - half}
                                        y={-y - half}
                                        onPointerDown={startResize}
                                    />
                                ))}
                            </svg>
                        ) : null}
                    </div>
                ) : null}
            </div>
        </div>
    );
};

SceneView.propTypes = {
    customStageSize: PropTypes.shape({
        height: PropTypes.number.isRequired,
        width: PropTypes.number.isRequired
    }).isRequired,
    intl: intlShape,
    isRunning: PropTypes.bool,
    vm: PropTypes.object.isRequired
};

const mapStateToProps = state => ({
    customStageSize: state.scratchGui.customStageSize,
    isRunning: state.scratchGui.vmStatus.running
});

export default injectIntl(connect(mapStateToProps)(SceneView));
