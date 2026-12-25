import {afterEach, beforeEach, describe, expect, test} from '@jest/globals';
import {attachWorkspacePinch, getPinchWheelDeltas, type PinchableWorkspace} from '../../../src/modules/workspace-pinch';

const SVG = 'http://www.w3.org/2000/svg';

describe('pinch deltas', () => {
    const start = {center: {x: 100, y: 100}, distance: 100};

    test('spreading by one zoom step sends one step of wheel zoom', () => {
        const {zoom, panX, panY} = getPinchWheelDeltas(start, {center: {x: 100, y: 100}, distance: 120}, 1.2);
        expect(zoom).toBeCloseTo(-50);
        expect(panX).toBe(0);
        expect(panY).toBe(0);
    });

    test('moving both fingers pans against the movement', () => {
        expect(getPinchWheelDeltas(start, {center: {x: 130, y: 80}, distance: 100}, 1.2))
            .toMatchObject({panX: -30, panY: 20});
    });

    test('an unusable zoom speed falls back to the default', () => {
        expect(getPinchWheelDeltas(start, {center: start.center, distance: 120}, 1).zoom).toBeCloseTo(-50);
    });
});

describe('attachWorkspacePinch', () => {
    let svg: SVGSVGElement;
    let canvas: Element;
    let palette: Element;
    let workspace: PinchableWorkspace;
    let wheels: WheelEvent[];
    let seen: string[];
    let detach: () => void;

    const touch = (type: string, points: {x: number; y: number; on?: Element}[], target = canvas): Event => {
        const event = new Event(type, {bubbles: true, cancelable: true});
        const touches = points.map(({x, y, on = target}) => ({clientX: x, clientY: y, target: on}));
        Object.assign(event, {touches});
        target.dispatchEvent(event);
        return event;
    };

    beforeEach(() => {
        svg = document.createElementNS(SVG, 'svg');
        canvas = document.createElementNS(SVG, 'g');
        canvas.setAttribute('class', 'blocklyWorkspace');
        palette = document.createElementNS(SVG, 'g');
        palette.setAttribute('class', 'blocklyFlyout');
        svg.append(canvas, palette);
        document.body.append(svg);
        wheels = [];
        seen = [];
        canvas.addEventListener('wheel', event => wheels.push(event as WheelEvent));
        canvas.addEventListener('touchmove', () => seen.push('touchmove'));
        workspace = {getParentSvg: () => svg, options: {zoomOptions: {scaleSpeed: 1.2}}};
        detach = attachWorkspacePinch(workspace);
    });

    afterEach(() => {
        detach();
        svg.remove();
    });

    test('two fingers zoom around the point between them and keep the event from the workspace', () => {
        touch('touchstart', [{x: 100, y: 200}, {x: 200, y: 200}]);
        const move = touch('touchmove', [{x: 90, y: 200}, {x: 210, y: 200}]);
        const zoom = wheels.at(-1);
        expect(zoom).toMatchObject({ctrlKey: true, clientX: 150, clientY: 200});
        expect(zoom?.deltaY).toBeCloseTo(-50);
        expect(move.defaultPrevented).toBe(true);
        expect(seen).toEqual([]);
    });

    test('one finger is left to the workspace', () => {
        touch('touchstart', [{x: 100, y: 200}]);
        touch('touchmove', [{x: 120, y: 200}]);
        expect(wheels).toEqual([]);
        expect(seen).toEqual(['touchmove']);
    });

    test('the finger left behind after a pinch does nothing until it lifts', () => {
        touch('touchstart', [{x: 100, y: 200}, {x: 200, y: 200}]);
        touch('touchend', [{x: 100, y: 200}]);
        const sent = wheels.length;
        touch('touchmove', [{x: 300, y: 200}]);
        expect(wheels).toHaveLength(sent);
        expect(seen).toEqual([]);
        touch('touchend', []);
        touch('touchstart', [{x: 100, y: 200}]);
        touch('touchmove', [{x: 120, y: 200}]);
        expect(seen).toEqual(['touchmove']);
    });

    test('a finger resting outside the workspace is not part of the gesture', () => {
        const thumb = {x: 5, y: 5, on: document.body};
        touch('touchstart', [thumb, {x: 100, y: 200}]);
        touch('touchmove', [thumb, {x: 120, y: 200}]);
        expect(wheels).toEqual([]);
        expect(seen).toEqual(['touchmove']);

        touch('touchstart', [thumb, {x: 100, y: 200}, {x: 200, y: 200}]);
        touch('touchmove', [thumb, {x: 90, y: 200}, {x: 210, y: 200}]);
        expect(wheels.at(-1)).toMatchObject({ctrlKey: true, clientX: 150, clientY: 200});

        touch('touchend', [thumb]);
        touch('touchstart', [thumb, {x: 100, y: 200}]);
        touch('touchmove', [thumb, {x: 120, y: 200}]);
        expect(seen).toEqual(['touchmove', 'touchmove']);
    });

    test('a new finger works even when the end of the last pinch was missed', () => {
        touch('touchstart', [{x: 100, y: 200}, {x: 200, y: 200}]);
        touch('touchstart', [{x: 100, y: 200}]);
        touch('touchmove', [{x: 120, y: 200}]);
        expect(seen).toEqual(['touchmove']);
    });

    test('a second finger does not interrupt a block being dragged', () => {
        workspace.currentGesture_ = {isDraggingBlock_: true};
        touch('touchstart', [{x: 100, y: 200}, {x: 200, y: 200}]);
        touch('touchmove', [{x: 90, y: 200}, {x: 210, y: 200}]);
        expect(wheels).toEqual([]);
    });

    test('pinches that start in the palette are ignored', () => {
        touch('touchstart', [{x: 100, y: 200}, {x: 200, y: 200}], palette);
        expect(wheels).toEqual([]);
    });

    test('detaching stops the gesture', () => {
        detach();
        touch('touchstart', [{x: 100, y: 200}, {x: 200, y: 200}]);
        expect(wheels).toEqual([]);
    });

    test('a workspace without an svg has nothing to attach to', () => {
        const detachNothing = attachWorkspacePinch({getParentSvg: () => null});
        expect(detachNothing).not.toThrow();
    });
});
