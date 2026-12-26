import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';
import {createRenderPacer, onlyTargetDetailsChanged} from '../../../src/modules/render-pacing';

const sprite = {id: 'a', name: 'Sprite1', order: 0, currentCostume: 0, costumeCount: 2};
const stage = {id: 's', name: 'Stage', currentCostume: 0, costumeCount: 1};
const props = {title: 'project', stage, sprites: {a: sprite}};

describe('onlyTargetDetailsChanged', () => {
    test('accepts changes that keep every sprite outline', () => {
        const moved = {a: {...sprite, x: 10, y: 20}};
        expect(onlyTargetDetailsChanged(props, {...props, sprites: moved, stage: {...stage}})).toBe(true);
    });

    test.each([
        ['another prop', {title: 'renamed'}],
        ['a rename', {sprites: {a: {...sprite, name: 'Cat'}}}],
        ['a reorder', {sprites: {a: {...sprite, order: 1}}}],
        ['a costume switch', {sprites: {a: {...sprite, currentCostume: 1}}}],
        ['a new sprite', {sprites: {a: sprite, b: {...sprite, id: 'b'}}}],
        ['a deleted sprite', {sprites: {}}],
        ['a new backdrop', {stage: {...stage, costumeCount: 2}}]
    ])('rejects %s', (_name, change) => {
        expect(onlyTargetDetailsChanged(props, {...props, ...change})).toBe(false);
    });
});

describe('createRenderPacer', () => {
    let now = 0;

    beforeEach(() => {
        now = 1000;
        jest.useFakeTimers();
        jest.spyOn(Date, 'now').mockImplementation(() => now);
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    test('lets a lone change through and renders a burst once at the end of the interval', () => {
        const render = jest.fn();
        const pacer = createRenderPacer(250, render);
        expect(pacer.allow()).toBe(true);
        pacer.rendered();
        now += 16;
        expect(pacer.allow()).toBe(false);
        now += 16;
        expect(pacer.allow()).toBe(false);
        jest.advanceTimersByTime(250);
        expect(render).toHaveBeenCalledTimes(1);
        now += 300;
        expect(pacer.allow()).toBe(true);
    });

    test('drops the pending render once something else renders', () => {
        const render = jest.fn();
        const pacer = createRenderPacer(250, render);
        pacer.rendered();
        expect(pacer.allow()).toBe(false);
        pacer.rendered();
        jest.advanceTimersByTime(500);
        expect(render).not.toHaveBeenCalled();
    });
});
