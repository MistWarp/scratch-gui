import {toggle} from '../../../src/addons/addons/paint-snap/state';
import {updateScaleTool} from '../../../src/addons/addons/paint-snap/updateScaleTool';
import manifests from '../../../src/addons/generated/addon-manifests';

class Guide {
    constructor () {
        this.firstSegment = {};
        this.lastSegment = {};
        this.remove = jest.fn();
        this.bringToFront = jest.fn();
        this.addChildren = jest.fn();
    }
}

class Point {
    constructor (x, y) {
        this.x = x;
        this.y = y;
    }
    subtract (other) {
        return new Point(this.x - other.x, this.y - other.y);
    }
}

test('snapping adjusts a resize without replacing native selection gestures', () => {
    expect(manifests['paint-skew']).toBeUndefined();
    class ScaleTool {
        onMouseDrag () {}
        onMouseUp () {}
    }
    const scale = new ScaleTool();
    const {onMouseDrag, onMouseUp} = scale;
    const guides = new Guide();
    guides.data = {isGuideLayer: true};
    const paper = {
        Point,
        Rectangle: class {},
        Color: class {},
        Path: {Line: Guide},
        Group: Guide,
        view: {zoom: 1, bounds: {unite: () => ({top: 0, bottom: 720})}},
        project: {layers: [guides, {data: {isPaintingLayer: true}, children: []}]}
    };
    const vm = {runtime: {stageWidth: 480, stageHeight: 360}, on: jest.fn()};
    updateScaleTool(paper, {boundingBoxTool: {_modeMap: {SCALE: scale}}}, vm);
    expect(scale.onMouseDrag).toBe(onMouseDrag);
    expect(scale.onMouseUp).toBe(onMouseUp);

    scale.pivot = new Point(400, 360);
    scale.corner = new Point(478, 360);
    scale.origSize = new Point(100, 0);
    scale.applyScale = jest.fn();
    const resize = () => scale.snapScale({modifiers: {}}, new Point(78, 0), 0.78, 1);
    expect(resize()).toBe(true);
    expect(scale.applyScale).toHaveBeenCalledWith(0.8, 1);
    const axis = guides.addChildren.mock.calls[0][0].find(item => item.visible);
    expect(axis.visible).toBe(true);
    scale.clearScaleGuides();
    expect(axis.visible).toBe(false);
    toggle(false);
    try {
        expect(resize()).toBe(false);
        expect(scale.applyScale).toHaveBeenCalledTimes(1);
    } finally {
        toggle(true);
    }
});
