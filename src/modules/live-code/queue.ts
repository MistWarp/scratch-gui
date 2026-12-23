const LIVE_DELAY = 400;

interface LiveQueueOptions {
    delay?: number;
    onError?: (error: unknown) => void;
    run: (id: string) => Promise<unknown>;
}

interface LiveQueue {
    cancel: (id?: string) => void;
    flush: () => Promise<void>;
    isIdle: () => boolean;
    schedule: (id: string) => void;
}

const createLiveQueue = ({delay = LIVE_DELAY, onError, run}: LiveQueueOptions): LiveQueue => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    let tail: Promise<void> = Promise.resolve();
    let running = 0;

    const start = (id: string) => {
        clearTimeout(timers.get(id));
        timers.delete(id);
        running++;
        tail = tail.then(async () => {
            try {
                await run(id);
            } catch (error) {
                if (onError) onError(error);
            } finally {
                running--;
            }
        });
        return tail;
    };

    const cancel = (id?: string) => {
        for (const key of typeof id === 'string' ? [id] : Array.from(timers.keys())) {
            clearTimeout(timers.get(key));
            timers.delete(key);
        }
    };

    const schedule = (id: string) => {
        clearTimeout(timers.get(id));
        timers.set(id, setTimeout(() => {
            void start(id);
        }, delay));
    };

    const flush = () => {
        for (const id of Array.from(timers.keys())) void start(id);
        return tail;
    };

    return {cancel, flush, isIdle: () => timers.size === 0 && running === 0, schedule};
};

export {createLiveQueue, LIVE_DELAY, type LiveQueue, type LiveQueueOptions};
