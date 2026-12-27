import {expect, jest, test} from '@jest/globals';
import {createPromptQueue, type Prompt} from '../../../src/modules/prompt-queue';

const setup = () => {
    const state: {shown: Prompt | null; time: number} = {shown: null, time: 1000};
    const queue = createPromptQueue(prompt => {
        state.shown = prompt;
    }, () => state.time);
    const prompt = (type: string, key?: string) => ({
        type, key, data: type, onAllow: jest.fn(), onDeny: jest.fn(), onBlock: jest.fn()
    });
    return {state, queue, prompt};
};

test('prompts are shown one at a time in the order they were asked', () => {
    const {state, queue, prompt} = setup();
    const [first, second] = [prompt('first'), prompt('second')];
    queue.open(first);
    queue.open(second);
    expect(state.shown?.type).toBe('first');
    state.shown?.onAllow?.();
    expect(first.onAllow).toHaveBeenCalledTimes(1);
    expect(second.onAllow).not.toHaveBeenCalled();
    expect(state.shown?.type).toBe('second');
});

test('a double-click does not answer the prompt that follows', () => {
    const {state, queue, prompt} = setup();
    const second = prompt('second');
    queue.open(prompt('first'));
    queue.open(second);
    state.shown?.onAllow?.();
    state.shown?.onAllow?.();
    expect(second.onAllow).not.toHaveBeenCalled();
    state.time += 700;
    state.shown?.onAllow?.();
    expect(second.onAllow).toHaveBeenCalledTimes(1);
    expect(state.shown).toBe(null);
});

test('a prompt that needs reading can not be answered right away, even when it is the first', () => {
    const {state, queue, prompt} = setup();
    const [first, second] = [prompt('camera'), prompt('microphone')];
    for (const question of [first, second]) queue.open({...question, needsReading: true});
    state.shown?.onAllow?.();
    state.shown?.onDeny?.();
    expect(state.shown?.type).toBe('camera');
    state.time += 700;
    state.shown?.onAllow?.();
    state.shown?.onAllow?.();
    expect(first.onAllow).toHaveBeenCalledTimes(1);
    expect(second.onAllow).not.toHaveBeenCalled();
    state.time += 700;
    state.shown?.onAllow?.();
    expect(second.onAllow).toHaveBeenCalledTimes(1);
});

test('the same question is asked once and answers everyone who asked', () => {
    const {state, queue, prompt} = setup();
    const asked = [prompt('share', 's'), prompt('share', 's'), prompt('share', 's')];
    asked.forEach(queue.open);
    state.shown?.onAllow?.();
    for (const {onAllow} of asked) expect(onAllow).toHaveBeenCalledTimes(1);
    expect(state.shown).toBe(null);
});

test('blocking the project answers everything that waits', () => {
    const {state, queue, prompt} = setup();
    const waiting = [prompt('a'), prompt('b')];
    waiting.forEach(queue.open);
    state.shown?.onBlock();
    for (const {onBlock} of waiting) expect(onBlock).toHaveBeenCalledTimes(1);
    expect(state.shown).toBe(null);
});

test('a flood of requests is refused', () => {
    const {queue, prompt} = setup();
    const asked = Array.from({length: 25}, (_, index) => prompt(`p${String(index)}`));
    asked.forEach(queue.open);
    expect(asked.filter(({onDeny}) => onDeny.mock.calls.length)).toHaveLength(5);
});
