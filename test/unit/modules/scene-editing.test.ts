import {expect, test} from '@jest/globals';

import {
    cornersOf,
    directionTowards,
    handlePoint,
    sizeTowards,
    spriteShapeOf,
    type SceneTarget,
    type SpriteShape
} from '../../../src/modules/scene-editing';

const costume = {rotationCenter: [20, 10], size: [60, 40]};

const sprite = (changes: Partial<SceneTarget> = {}): SceneTarget => ({
    direction: 90,
    rotationStyle: 'all around',
    size: 100,
    x: 10,
    y: 20,
    ...changes
});

const shapeOf = (target: SceneTarget): SpriteShape => {
    const shape = spriteShapeOf(target, costume);
    if (!shape) throw new Error('The sprite has no costume size');
    return shape;
};

const boxOf = (target: SceneTarget): number[][] => cornersOf(shapeOf(target))
    .map(({x, y}) => [Math.round(x), Math.round(y)]);

test('the box follows the costume, its center and the size', () => {
    expect(boxOf(sprite())).toEqual([[-10, 30], [50, 30], [50, -10], [-10, -10]]);
    expect(boxOf(sprite({size: 50}))).toEqual([[0, 25], [30, 25], [30, 5], [0, 5]]);
});

test('the box leaves out empty space around the costume', () => {
    const visiblePixels = [[10, 5], [39, 5], [20, 24]];
    const shape = spriteShapeOf(sprite(), {...costume, visiblePixels});
    expect([shape?.left, shape?.right, shape?.top, shape?.bottom]).toEqual([-10, 20, 5, -15]);
});

test('the box turns with the sprite, or flips when it only faces left and right', () => {
    expect(boxOf(sprite({direction: 180}))).toEqual([[20, 40], [20, -20], [-20, -20], [-20, 40]]);
    expect(boxOf(sprite({direction: -90, rotationStyle: 'left-right'})))
        .toEqual([[-30, 30], [30, 30], [30, -10], [-30, -10]]);
    expect(boxOf(sprite({direction: 180, rotationStyle: 'don\'t rotate'}))).toEqual(boxOf(sprite()));
});

test('the turning handle sits outside the top edge', () => {
    const point = handlePoint(shapeOf(sprite()), 15);
    expect([Math.round(point.x), Math.round(point.y)]).toEqual([20, 45]);
});

test('a costume that has not loaded has no box', () => {
    expect(spriteShapeOf(sprite(), {rotationCenter: [0, 0], size: [0, 0]})).toBeNull();
});

test('dragging a corner away from the center grows the sprite and never reaches zero', () => {
    const origin = {x: 0, y: 0};
    expect(sizeTowards(origin, {x: 10, y: 0}, {x: 0, y: 25}, 80)).toBe(200);
    expect(sizeTowards(origin, {x: 10, y: 0}, origin, 80)).toBe(1);
    expect(sizeTowards(origin, origin, {x: 50, y: 0}, 80)).toBe(80);
});

test('turning keeps the angle the drag started at, stays within -179 to 180 and can snap', () => {
    const origin = {x: 0, y: 0};
    const up = {x: 0, y: 10};
    expect(directionTowards(origin, up, {x: 10, y: 0}, 90, false)).toBe(180);
    expect(directionTowards(origin, up, {x: 10, y: -1}, 90, false)).toBe(-174);
    expect(directionTowards(origin, up, {x: 2, y: 10}, 90, true)).toBe(105);
});
