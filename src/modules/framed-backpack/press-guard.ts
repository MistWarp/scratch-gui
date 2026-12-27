export interface PressGuardOptions {
    element: Pick<HTMLElement, 'addEventListener' | 'removeEventListener'>;
    now?: () => number;
    onPress?: () => void;
}

export interface PressGuard {
    dispose: () => void;
    hold: () => void;
}

const SETTLE_TIME = 700;
const LEAST_MOVEMENT = 8;
const PRESSES = [
    'pointerdown', 'mousedown', 'touchstart', 'click', 'dblclick', 'auxclick', 'contextmenu', 'keydown'
];

export const createPressGuard = (
    {element, now = () => Date.now(), onPress}: PressGuardOptions
): PressGuard => {
    let readyAt = 0;
    let hasMoved = true;
    let isMouse = false;
    let isDownIgnored = false;
    let from: {x: number; y: number} | null = null;

    const hold = () => {
        readyAt = now() + SETTLE_TIME;
        hasMoved = false;
        from = null;
    };

    const onMove = (event: Event) => {
        const {clientX: x, clientY: y, pointerType} = event as PointerEvent;
        isMouse = pointerType === 'mouse';
        if (hasMoved) return;
        from ??= {x, y};
        hasMoved = Math.hypot(x - from.x, y - from.y) >= LEAST_MOVEMENT;
    };

    const onAnyPress = (event: Event) => {
        if (event.type === 'pointerdown') isMouse = (event as PointerEvent).pointerType === 'mouse';
        if (event.type === 'keydown') isMouse = false;
        const isStart = event.type === 'pointerdown' || event.type === 'keydown';
        const isTooSoon = now() < readyAt || (isMouse && !hasMoved);
        if (isStart) isDownIgnored = isTooSoon;
        if (isTooSoon || isDownIgnored) {
            event.preventDefault();
            event.stopImmediatePropagation();
            readyAt = Math.max(readyAt, now() + SETTLE_TIME);
            return;
        }
        if (event.type === 'pointerdown') onPress?.();
    };

    const options = {capture: true, passive: false};
    element.addEventListener('pointermove', onMove, options);
    for (const type of PRESSES) element.addEventListener(type, onAnyPress, options);
    return {
        hold,
        dispose: () => {
            element.removeEventListener('pointermove', onMove, options);
            for (const type of PRESSES) element.removeEventListener(type, onAnyPress, options);
        }
    };
};
