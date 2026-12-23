import {afterEach, beforeEach, describe, expect, jest, test} from '@jest/globals';
import {
    LIVE_DELAY,
    asksFirst,
    createLiveQueue,
    restartStopped,
    runningScripts,
    type LiveRuntime,
    type LiveTarget,
    type LiveThread
} from '../../../src/modules/live-code';

describe('createLiveQueue', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('runs once after typing stops', async () => {
        const run = jest.fn<(id: string) => Promise<void>>(() => Promise.resolve());
        const queue = createLiveQueue({run});
        queue.schedule('a');
        jest.advanceTimersByTime(LIVE_DELAY - 1);
        queue.schedule('a');
        jest.advanceTimersByTime(LIVE_DELAY - 1);
        expect(run).not.toHaveBeenCalled();
        expect(queue.isIdle()).toBe(false);
        jest.advanceTimersByTime(1);
        await queue.flush();
        expect(run.mock.calls).toEqual([['a']]);
        expect(queue.isIdle()).toBe(true);
    });

    test('flush runs waiting files at once, one after the other', async () => {
        const order: string[] = [];
        const queue = createLiveQueue({
            run: async id => {
                order.push(`start ${id}`);
                await Promise.resolve();
                order.push(`end ${id}`);
            }
        });
        queue.schedule('a');
        queue.schedule('b');
        await queue.flush();
        expect(order).toEqual(['start a', 'end a', 'start b', 'end b']);
        jest.runAllTimers();
        await queue.flush();
        expect(order).toHaveLength(4);
    });

    test('a failed run is reported and does not block the next one', async () => {
        const onError = jest.fn();
        const run = jest.fn((id: string) => (id === 'a' ? Promise.reject(new Error('no')) : Promise.resolve()));
        const queue = createLiveQueue({run, onError});
        queue.schedule('a');
        queue.schedule('b');
        await queue.flush();
        expect(onError).toHaveBeenCalledTimes(1);
        expect(run).toHaveBeenCalledTimes(2);
    });

    test('cancel drops one file or all of them', async () => {
        const run = jest.fn<(id: string) => Promise<void>>(() => Promise.resolve());
        const queue = createLiveQueue({run});
        queue.schedule('a');
        queue.schedule('b');
        queue.cancel('a');
        await queue.flush();
        expect(run.mock.calls).toEqual([['b']]);
        queue.schedule('a');
        queue.cancel();
        await queue.flush();
        expect(run).toHaveBeenCalledTimes(1);
    });
});

test('only big or unrecoverable deletions ask first', () => {
    expect(asksFirst([])).toBe(false);
    expect(asksFirst(['scriptRemoved', 'replaceValue', 'stdlib', 'shared'])).toBe(false);
    expect(asksFirst(['manyBlocks'])).toBe(true);
    expect(asksFirst(['cloud'])).toBe(true);
    expect(asksFirst(['scriptRemoved', 'values'])).toBe(true);
});

describe('scripts that were running when their code changed', () => {
    const makeTarget = (id: string, sprite: object, blocks: Record<string, string>): LiveTarget => ({
        id,
        sprite,
        blocks: {getBlock: key => (blocks[key] ? {opcode: blocks[key], topLevel: true} : null)}
    });

    const makeRuntime = (targets: LiveTarget[], threads: LiveThread[]) => {
        const pushed = jest.fn<(id: string, target: LiveTarget) => null>(() => null);
        const runtime: LiveRuntime = {
            _pushThread: pushed,
            getIsHat: opcode => opcode === 'hat',
            targets,
            threads
        };
        return {pushed, runtime};
    };

    test('stopped hat scripts start again on the sprite and its clones', () => {
        const sprite = {};
        const original = makeTarget('o', sprite, {top: 'hat', loose: 'move'});
        const clone = makeTarget('c', sprite, {top: 'hat'});
        const other = makeTarget('x', {}, {top: 'hat'});
        const threads: LiveThread[] = [
            {target: original, topBlock: 'top'},
            {target: clone, topBlock: 'top'},
            {target: original, topBlock: 'loose'},
            {target: original, topBlock: 'gone'},
            {target: original, topBlock: 'top', stackClick: true},
            {target: original, topBlock: 'top', updateMonitor: true},
            {target: other, topBlock: 'top'}
        ];
        const {pushed, runtime} = makeRuntime([original, clone, other], threads);
        const running = runningScripts(runtime, [original]);
        expect(running).toHaveLength(4);
        for (const thread of running) thread.isKilled = true;
        expect(restartStopped(runtime, running)).toBe(2);
        expect(pushed.mock.calls).toEqual([['top', original], ['top', clone]]);
    });

    test('scripts that kept running and deleted clones are left alone', () => {
        const sprite = {};
        const original = makeTarget('o', sprite, {top: 'hat'});
        const clone = makeTarget('c', sprite, {top: 'hat'});
        const {pushed, runtime} = makeRuntime([original], [
            {target: original, topBlock: 'top'},
            {target: clone, topBlock: 'top'}
        ]);
        const running = runningScripts(runtime, [original]);
        if (running[1]) running[1].isKilled = true;
        expect(restartStopped(runtime, running)).toBe(0);
        expect(pushed).not.toHaveBeenCalled();
    });
});
