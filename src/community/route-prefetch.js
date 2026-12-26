const INTENT_EVENTS = ['pointerover', 'focusin', 'touchstart'];

export const linkedPath = (target, origin) => {
    const link = target && target.closest ? target.closest('a[href]') : null;
    if (!link || link.hasAttribute('download')) return null;
    const url = new URL(link.href, origin);
    return url.origin === origin ? url.pathname : null;
};

const prefetchOnIntent = (routes, {
    target = document, origin = window.location.origin, connection = window.navigator.connection
} = {}) => {
    if (connection && connection.saveData) return () => {};
    const requested = new Set();
    const onIntent = event => {
        const path = linkedPath(event.target, origin);
        if (!path) return;
        const match = routes.find(([pattern]) => pattern.test(path));
        if (!match || requested.has(match[1])) return;
        requested.add(match[1]);
        match[1].preload();
    };
    INTENT_EVENTS.forEach(type => target.addEventListener(type, onIntent, {passive: true}));
    return () => INTENT_EVENTS.forEach(type => target.removeEventListener(type, onIntent));
};

export default prefetchOnIntent;
