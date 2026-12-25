const PIXELS_PER_ZOOM_STEP = 50;
const DEFAULT_SCALE_SPEED = 1.2;
const PALETTE_SELECTOR = '.blocklyFlyout, .blocklyToolboxDiv, .blocklyFlyoutScrollbar';

export interface PinchPoint {
    x: number;
    y: number;
}

export interface PinchState {
    center: PinchPoint;
    distance: number;
}

export interface WheelDeltas {
    panX: number;
    panY: number;
    zoom: number;
}

export interface PinchableWorkspace {
    getParentSvg: () => Element | null;
    currentGesture_?: {isDraggingBlock_?: boolean} | null;
    options?: {zoomOptions?: {scaleSpeed?: number}};
}

const readPinch = (first: Touch, second: Touch): PinchState => ({
    center: {
        x: (first.clientX + second.clientX) / 2,
        y: (first.clientY + second.clientY) / 2
    },
    distance: Math.max(1, Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY))
});

export const getPinchWheelDeltas = (
    previous: PinchState,
    next: PinchState,
    scaleSpeed: number = DEFAULT_SCALE_SPEED
): WheelDeltas => {
    const speed = scaleSpeed > 1 ? scaleSpeed : DEFAULT_SCALE_SPEED;
    const steps = Math.log(next.distance / previous.distance) / Math.log(speed);
    return {
        panX: previous.center.x - next.center.x,
        panY: previous.center.y - next.center.y,
        zoom: -steps * PIXELS_PER_ZOOM_STEP
    };
};

const isDraggingBlock = (workspace: PinchableWorkspace): boolean => Boolean(
    workspace.currentGesture_?.isDraggingBlock_
);

const startsInPalette = (touches: Touch[]): boolean => touches.some(({target}) => (
    target instanceof Element && target.closest(PALETTE_SELECTOR) !== null
));

export const attachWorkspacePinch = (workspace: PinchableWorkspace): (() => void) => {
    const svg = workspace.getParentSvg();
    const wheelTarget = svg?.querySelector('.blocklyWorkspace') ?? svg;
    if (!svg || !wheelTarget) return () => undefined;

    let pinch: PinchState | null = null;
    let isHoldingTouches = false;

    const sendWheel = (center: PinchPoint, init: WheelEventInit): void => {
        wheelTarget.dispatchEvent(new WheelEvent('wheel', {
            bubbles: true,
            cancelable: true,
            clientX: center.x,
            clientY: center.y,
            ...init
        }));
    };

    const getWorkspaceTouches = (event: TouchEvent): Touch[] => Array.from(event.touches).filter(({target}) => (
        target instanceof Node && svg.contains(target)
    ));

    const claim = (event: TouchEvent): void => {
        event.stopPropagation();
        if (event.cancelable) event.preventDefault();
    };

    const handleStart = (event: TouchEvent): void => {
        const touches = getWorkspaceTouches(event);
        if (touches.length === 1) {
            isHoldingTouches = false;
            pinch = null;
        }
        if (isHoldingTouches) {
            claim(event);
            return;
        }
        const [first, second] = touches;
        if (touches.length !== 2 || !first || !second) return;
        if (isDraggingBlock(workspace) || startsInPalette(touches)) return;
        claim(event);
        isHoldingTouches = true;
        pinch = readPinch(first, second);
        sendWheel(pinch.center, {deltaX: 0, deltaY: 0});
    };

    const handleMove = (event: TouchEvent): void => {
        if (!isHoldingTouches) return;
        claim(event);
        const [first, second] = getWorkspaceTouches(event);
        if (!pinch || !first || !second) return;
        const next = readPinch(first, second);
        const {panX, panY, zoom} = getPinchWheelDeltas(pinch, next, workspace.options?.zoomOptions?.scaleSpeed);
        pinch = next;
        if (panX !== 0 || panY !== 0) sendWheel(next.center, {deltaX: panX, deltaY: panY});
        if (zoom !== 0) sendWheel(next.center, {deltaY: zoom, ctrlKey: true});
    };

    const handleEnd = (event: TouchEvent): void => {
        if (!isHoldingTouches) return;
        claim(event);
        const remaining = getWorkspaceTouches(event).length;
        if (remaining < 2) pinch = null;
        if (remaining === 0) isHoldingTouches = false;
    };

    const options = {capture: true, passive: false};
    svg.addEventListener('touchstart', handleStart as EventListener, options);
    svg.addEventListener('touchmove', handleMove as EventListener, options);
    svg.addEventListener('touchend', handleEnd as EventListener, options);
    svg.addEventListener('touchcancel', handleEnd as EventListener, options);
    return () => {
        svg.removeEventListener('touchstart', handleStart as EventListener, options);
        svg.removeEventListener('touchmove', handleMove as EventListener, options);
        svg.removeEventListener('touchend', handleEnd as EventListener, options);
        svg.removeEventListener('touchcancel', handleEnd as EventListener, options);
    };
};
