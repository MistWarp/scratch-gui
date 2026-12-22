const LONGEST_TASK_MS = 8;

const nextTask = (): Promise<void> => new Promise(resolve => {
    if (typeof MessageChannel !== 'function') {
        setTimeout(resolve, 0);
        return;
    }
    const {port1, port2} = new MessageChannel();
    port1.onmessage = () => {
        port1.close();
        resolve();
    };
    port2.postMessage(null);
});

export const createYielder = (): (() => Promise<void> | null) => {
    let started = performance.now();
    return () => {
        if (performance.now() - started < LONGEST_TASK_MS) return null;
        return nextTask().then(() => {
            started = performance.now();
        });
    };
};
