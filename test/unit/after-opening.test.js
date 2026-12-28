const load = () => {
    jest.resetModules();
    return require('../../src/lib/after-opening.js');
};

const settle = () => jest.advanceTimersByTimeAsync(0);

beforeEach(() => {
    jest.useFakeTimers();
    window.requestIdleCallback = jest.fn(callback => setTimeout(callback, 0));
});

afterEach(() => {
    delete window.requestIdleCallback;
    jest.useRealTimers();
});

test('background downloads wait until the project is open and the browser is idle', async () => {
    const {afterOpening, markOpened} = load();
    const start = jest.fn();
    afterOpening().then(start);
    await jest.advanceTimersByTimeAsync(20000);
    expect(start).not.toHaveBeenCalled();
    markOpened();
    await settle();
    await settle();
    expect(start).toHaveBeenCalledTimes(1);
    afterOpening().then(start);
    await settle();
    await settle();
    expect(start).toHaveBeenCalledTimes(2);
});

test('they still start when a project never opens', async () => {
    const {afterOpening} = load();
    const start = jest.fn();
    afterOpening().then(start);
    await jest.advanceTimersByTimeAsync(30001);
    expect(start).toHaveBeenCalledTimes(1);
});

test('they start without idle callbacks too', async () => {
    delete window.requestIdleCallback;
    const {afterOpening, markOpened} = load();
    const start = jest.fn();
    markOpened();
    afterOpening().then(start);
    await jest.advanceTimersByTimeAsync(1001);
    expect(start).toHaveBeenCalledTimes(1);
});
