import LineChart from '../../../src/components/tw-debugger/line-chart.js';

const makeContext = () => {
    const context = {
        measureText: text => ({width: text.length * 6}),
        fillText: jest.fn()
    };
    for (const name of [
        'setTransform', 'clearRect', 'beginPath', 'moveTo', 'lineTo', 'stroke', 'fill', 'save', 'restore', 'rect',
        'clip', 'arc', 'roundRect'
    ]) {
        context[name] = jest.fn();
    }
    return context;
};

describe('debugger line chart', () => {
    let context;
    let frames;
    let time;
    let resize;
    let curves;
    let charts;

    beforeEach(() => {
        context = makeContext();
        frames = new Map();
        time = 0;
        curves = [];
        charts = [];
        let nextFrame = 1;
        jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context);
        jest.spyOn(performance, 'now').mockImplementation(() => time);
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => {
            frames.set(nextFrame, callback);
            return nextFrame++;
        });
        jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => frames.delete(id));
        global.ResizeObserver = class {
            constructor (callback) {
                resize = callback;
            }
            observe () {}
            disconnect () {}
        };
        global.Path2D = class {
            constructor (copied) {
                if (!copied) curves = [];
            }
            moveTo () {}
            lineTo () {}
            bezierCurveTo (...values) {
                curves.push(values);
            }
        };
    });

    afterEach(() => {
        charts.forEach(chart => chart.destroy());
        jest.restoreAllMocks();
        delete global.ResizeObserver;
        delete global.Path2D;
    });

    const runFrames = () => {
        const callbacks = [...frames.values()];
        frames.clear();
        callbacks.forEach(callback => callback());
    };

    const makeChart = options => {
        const canvas = document.createElement('canvas');
        Object.defineProperty(canvas, 'clientWidth', {value: 300, configurable: true});
        Object.defineProperty(canvas, 'clientHeight', {value: 130, configurable: true});
        const chart = new LineChart(canvas, {
            points: 4, max: 30, unit: 'FPS', color: '#123456', fancy: false, ...options
        });
        charts.push(chart);
        resize();
        return chart;
    };

    const labels = () => context.fillText.mock.calls.map(([text]) => text);
    const lastY = () => curves[curves.length - 1][5];

    test.each([
        [30, ['0', '5', '10', '15', '20', '25', '30']],
        [60, ['0', '10', '20', '30', '40', '50', '60']],
        [300, ['0', '50', '100', '150', '200', '250', '300']],
        [1000, ['0', '200', '400', '600', '800', '1,000']],
        [1, ['0', '0.2', '0.4', '0.6', '0.8', '1']],
        [0.001, ['0', '0.0002', '0.0004', '0.0006', '0.0008', '0.001']]
    ])('labels a scale up to %s with round numbers', (max, expected) => {
        makeChart({max});
        expect(labels()).toEqual(expected);
    });

    test('makes room for a value above the expected highest value', () => {
        const chart = makeChart({max: 300});
        context.fillText.mockClear();
        chart.push(900);
        runFrames();
        expect(labels().pop()).toBe('1,000');
    });

    test('keeps a fixed number of values and clears them', () => {
        const chart = makeChart();
        [1, 2, 3, 4, 5].forEach(value => chart.push(value));
        expect(chart.values).toEqual([2, 3, 4, 5]);
        chart.clear();
        expect(chart.values).toEqual([null, null, null, null]);
    });

    test('moves to the new value over a second when animated', () => {
        const chart = makeChart({fancy: true});
        [0, 0, 0, 0].forEach(value => chart.push(value));
        runFrames();
        const start = lastY();
        chart.push(30);
        runFrames();
        expect(lastY()).toBeCloseTo(start);
        time = 200;
        runFrames();
        expect(lastY()).toBeLessThan(start);
        expect(lastY()).toBeGreaterThan(9);
        time = 1000;
        runFrames();
        expect(lastY()).toBeCloseTo(9);
        expect(frames.size).toBe(0);
    });

    test('draws no line before the first value and never goes below zero', () => {
        const chart = makeChart();
        expect(context.clip).not.toHaveBeenCalled();
        [0, 30, 0].forEach(value => chart.push(value));
        runFrames();
        expect(curves).toHaveLength(2);
        const bottom = 130 - 9;
        for (const [, y1, , y2, , y] of curves) {
            expect(Math.max(y1, y2, y)).toBeLessThanOrEqual(bottom);
        }
    });

    test('shows the value under the pointer', () => {
        const chart = makeChart();
        chart.push(30);
        runFrames();
        context.fillText.mockClear();
        chart.canvas.dispatchEvent(new MouseEvent('pointermove', {clientX: 299, clientY: 10}));
        runFrames();
        expect(labels()).toContain('30 FPS');
        context.fillText.mockClear();
        chart.canvas.dispatchEvent(new MouseEvent('pointerleave'));
        runFrames();
        expect(labels()).not.toContain('30 FPS');
    });

    test('keeps a tapped value visible until the next tap somewhere else', () => {
        const chart = makeChart();
        document.body.appendChild(chart.canvas);
        chart.push(30);
        const send = (target, type, options) => {
            const event = new MouseEvent(type, {bubbles: true, ...options});
            Object.defineProperty(event, 'pointerType', {value: 'touch'});
            context.fillText.mockClear();
            target.dispatchEvent(event);
            chart.requestDraw();
            runFrames();
        };
        send(chart.canvas, 'pointerdown', {clientX: 299, clientY: 10});
        send(chart.canvas, 'pointerleave');
        expect(labels()).toContain('30 FPS');
        send(document.body, 'pointerdown');
        expect(labels()).not.toContain('30 FPS');
        chart.destroy();
        chart.canvas.remove();
    });

    test('redraws at the new sharpness when the screen changes', () => {
        const chart = makeChart();
        const original = window.devicePixelRatio;
        window.devicePixelRatio = 2;
        window.dispatchEvent(new Event('resize'));
        runFrames();
        window.devicePixelRatio = original;
        expect(chart.canvas.width).toBe(600);
        chart.destroy();
        window.dispatchEvent(new Event('resize'));
        expect(frames.size).toBe(0);
    });

    test('draws nothing after it is destroyed', () => {
        const chart = makeChart();
        chart.push(1);
        chart.destroy();
        expect(frames.size).toBe(0);
    });
});
