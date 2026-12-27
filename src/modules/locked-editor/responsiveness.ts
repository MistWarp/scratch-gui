const CHECK_EVERY_MS = 5000;
const MISSED_CHECKS = 3;

interface EditorMonitor {
    answered: () => void;
    stop: () => void;
}

export const watchEditor = (
    page: Document, check: () => void, stalled: (value: boolean) => void
): EditorMonitor => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let missed = 0;
    const answered = () => {
        const wasStalled = missed === MISSED_CHECKS;
        missed = 0;
        if (wasStalled) stalled(false);
    };
    const tick = () => {
        if (missed === MISSED_CHECKS) return;
        if (missed === 0) check();
        missed++;
        if (missed === MISSED_CHECKS) stalled(true);
    };
    const visibility = () => {
        clearInterval(timer);
        if (missed < MISSED_CHECKS) missed = 0;
        if (!page.hidden) timer = setInterval(tick, CHECK_EVERY_MS);
    };
    page.addEventListener('visibilitychange', visibility);
    visibility();
    return {
        answered,
        stop: () => {
            page.removeEventListener('visibilitychange', visibility);
            clearInterval(timer);
        }
    };
};
