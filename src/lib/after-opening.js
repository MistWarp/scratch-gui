const LONGEST_WAIT_MS = 30000;
const IDLE_TIMEOUT_MS = 5000;
const WITHOUT_IDLE_CALLBACK_MS = 1000;

const gate = {};
const opened = new Promise(resolve => {
    gate.open = resolve;
});

const markOpened = () => gate.open();

const whenOpened = () => opened;

const whenIdle = () => new Promise(resolve => {
    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => resolve(), {timeout: IDLE_TIMEOUT_MS});
    } else {
        setTimeout(resolve, WITHOUT_IDLE_CALLBACK_MS);
    }
});

const afterOpening = async () => {
    let timer;
    await Promise.race([
        opened,
        new Promise(resolve => {
            timer = setTimeout(resolve, LONGEST_WAIT_MS);
        })
    ]);
    clearTimeout(timer);
    await whenIdle();
};

export {afterOpening, markOpened, whenOpened};
