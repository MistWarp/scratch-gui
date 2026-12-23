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
        let frame = null;
        const measure = () => {
            const across = node.clientWidth - (PADDING * 2) - BORDER;
            const down = node.clientHeight - PADDING - BORDER;
            setFitted(Math.max(0, Math.floor(Math.min(across, down * (width / height)))));
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(notifyResize);
        };
        measure();
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
        if (observer) observer.observe(node);
        return () => {
            cancelAnimationFrame(frame);
            if (observer) observer.disconnect();
        };
    }, [height, width]);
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

const finishDrag = (vm, targetId) => {
    if (vm.runtime.getTargetById(targetId)) {
        vm.stopDrag(targetId);
    } else if (vm._dragTarget && vm._dragTarget.id === targetId) {
        vm._dragTarget = null;
    }
};

const useSpriteDrag = (vm, isIdle) => {
    const stopRef = useRef(null);
    const nudgedRef = useRef(null);
    const stop = useCallback(() => {
        if (stopRef.current) stopRef.current();
    }, []);
    const start = useCallback((event, targetId, infoAt) => {
        stop();
        let moving = false;
        const move = moveEvent => {
            if (moveEvent.pointerId !== event.pointerId) return;
            if (!vm.runtime.getTargetById(targetId)) {
                stop();
                return;
            }
            if (!moving) {
                const distance = Math.hypot(moveEvent.clientX - event.clientX, moveEvent.clientY - event.clientY);
                if (distance <= DRAG_SLOP) return;
                moving = true;
                vm.startDrag(targetId);
            }
            vm.postSpriteInfo(infoAt(moveEvent));
        };
        const end = endEvent => {
            if (endEvent.pointerId === event.pointerId) stop();
        };
        stopRef.current = () => {
            stopRef.current = null;
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', end);
            if (moving) finishDrag(vm, targetId);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
    }, [stop, vm]);
    const nudge = useCallback((target, across, up) => {
        if (stopRef.current && nudgedRef.current !== target.id) return;
        if (!stopRef.current) {
            nudgedRef.current = target.id;
            stopRef.current = () => {
                stopRef.current = null;
                nudgedRef.current = null;
                finishDrag(vm, target.id);
            };
            vm.startDrag(target.id);
        }
        vm.postSpriteInfo({force: true, x: target.x + across, y: target.y + up});
    }, [vm]);
    const endNudge = useCallback(() => {
        if (nudgedRef.current) stop();
    }, [stop]);
    useEffect(() => stop, [isIdle, stop]);
    return {endNudge, nudge, start};
};

const isOnStage = (point, {height, width}) => Math.abs(point.x) < width / 2 && Math.abs(point.y) < height / 2;

const turnLine = (shape, distance, stageSize) => {
    const above = handlePoint(shape, distance);
    const below = handlePoint(shape, shape.bottom - shape.top - distance);
    return !isOnStage(above, stageSize) && isOnStage(below, stageSize) ?
        {from: handlePoint(shape, shape.bottom - shape.top), to: below} :
        {from: handlePoint(shape, 0), to: above};
};

const SceneView = ({customStageSize, intl, isColorPicking, isRunning, vm}) => {
    const isIdle = !isRunning && !isColorPicking;
    const {height, width} = customStageSize;
    const [hostRef, stageWidth] = useFittedWidth(customStageSize);
    const frameRef = useRef(null);
    const editing = useEditingShape(vm, isRunning);
    const {endNudge, nudge, start: startDrag} = useSpriteDrag(vm, isIdle);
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
        if (!isIdle || !event.isPrimary || event.button !== 0 || event.target !== canvas) return;
        const rect = canvas.getBoundingClientRect();
        const drawable = vm.renderer.pick(event.clientX - rect.left, event.clientY - rect.top);
        const targetId = drawable === -1 ? null : vm.getTargetIdForDrawableId(drawable);
        const target = targetId && vm.runtime.getTargetById(targetId);
        if (!target || !target.isOriginal) return;
        frameRef.current.focus({preventScroll: true});
        if (vm.editingTarget !== target) vm.setEditingTarget(targetId);
        const from = scenePoint(event);
        const offset = {x: target.x - from.x, y: target.y - from.y};
        startDrag({clientX: event.clientX, clientY: event.clientY, pointerId: event.pointerId}, targetId, at => {
            const point = scenePoint(at);
            return {force: true, x: Math.round(point.x + offset.x), y: Math.round(point.y + offset.y)};
        });
    }, [isIdle, scenePoint, startDrag, vm]);

    const handleKeyDown = useCallback(event => {
        const direction = NUDGES[event.key];
        const target = vm.editingTarget;
        if (!direction || !isIdle || !target || target.isStage || event.target !== event.currentTarget) return;
        event.preventDefault();
        event.stopPropagation();
        const step = event.shiftKey ? BIG_STEP : 1;
        nudge(target, direction[0] * step, direction[1] * step);
    }, [isIdle, nudge, vm]);

    useEffect(() => {
        const frame = frameRef.current;
        if (isRunning && frame && document.activeElement === frame) frame.blur();
    }, [isRunning]);

    useEffect(() => {
        const frame = frameRef.current;
        if (!frame || !isIdle) return;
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
    }, [isIdle, isReady, vm]);

    const startHandle = useCallback((event, infoFrom) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        frameRef.current.focus({preventScroll: true});
        const target = vm.editingTarget;
        const from = scenePoint(event);
        const {direction, size, x, y} = target;
        startDrag(
            {clientX: event.clientX, clientY: event.clientY, pointerId: event.pointerId},
            target.id,
            at => infoFrom({direction, origin: {x, y}, size}, from, scenePoint(at), at.shiftKey)
        );
    }, [scenePoint, startDrag, vm]);

    const startResize = useCallback(event => startHandle(event, ({origin, size}, from, point) => (
        {size: sizeTowards(origin, from, point, size)})), [startHandle]);

    const startTurn = useCallback(event => startHandle(event, ({direction, origin}, from, point, snap) => (
        {direction: directionTowards(origin, from, point, direction, snap)})), [startHandle]);

    const corners = editing ? cornersOf(editing.shape) : [];
    const turn = editing && editing.canTurn ? turnLine(editing.shape, TURN_DISTANCE * unit, customStageSize) : null;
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
                        tabIndex={isRunning ? null : 0}
                        onBlur={endNudge}
                        onKeyDown={handleKeyDown}
                        onKeyUp={endNudge}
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
                                            x1={turn.from.x}
                                            x2={turn.to.x}
                                            y1={-turn.from.y}
                                            y2={-turn.to.y}
                                        />
                                        <circle
                                            className={styles.turnHandle}
                                            cx={turn.to.x}
                                            cy={-turn.to.y}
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
    isColorPicking: PropTypes.bool,
    isRunning: PropTypes.bool,
    vm: PropTypes.object.isRequired
};

const mapStateToProps = state => ({
    customStageSize: state.scratchGui.customStageSize,
    isColorPicking: state.scratchGui.colorPicker.active,
    isRunning: state.scratchGui.vmStatus.running
});

export default injectIntl(connect(mapStateToProps)(SceneView));
