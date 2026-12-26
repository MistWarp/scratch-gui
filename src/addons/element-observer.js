const RESCAN_INTERVAL_MS = 100;
const MAX_ADDED_ELEMENTS_TO_CHECK = 32;

let observer = null;
let waiters = [];
let lastRescan = -Infinity;
let rescanTimeout = null;

const addedElements = records => {
    const elements = [];
    for (const record of records) {
        for (const node of record.addedNodes) {
            if (node.nodeType !== Node.ELEMENT_NODE) continue;
            if (elements.length === MAX_ADDED_ELEMENTS_TO_CHECK) return null;
            elements.push(node);
        }
    }
    return elements;
};

const containsMatch = (elements, selector) => elements.some(
    element => element.matches(selector) || element.querySelector(selector) !== null
);

const checkWaiters = added => {
    for (const waiter of waiters) {
        if (!waiter.isReady()) {
            waiter.needsFullQuery = true;
            continue;
        }
        if (added && !waiter.needsFullQuery && !containsMatch(added, waiter.selector)) continue;
        waiter.needsFullQuery = false;
        waiter.query();
    }
};

const rescan = () => {
    clearTimeout(rescanTimeout);
    rescanTimeout = null;
    lastRescan = performance.now();
    checkWaiters(null);
};

const handleMutations = records => {
    const elapsed = performance.now() - lastRescan;
    if (elapsed >= RESCAN_INTERVAL_MS) {
        rescan();
        return;
    }
    if (rescanTimeout === null) {
        rescanTimeout = setTimeout(rescan, RESCAN_INTERVAL_MS - elapsed);
    }
    checkWaiters(addedElements(records));
};

const watchForElement = ({selector, isReady, query, alreadyQueried}) => {
    if (!observer) {
        observer = new MutationObserver(handleMutations);
        observer.observe(document.documentElement, {
            attributes: false,
            childList: true,
            subtree: true
        });
    }
    const waiter = {selector, isReady, query, needsFullQuery: !alreadyQueried};
    waiters = [...waiters, waiter];
    return () => {
        waiters = waiters.filter(other => other !== waiter);
    };
};

export {
    watchForElement,
    RESCAN_INTERVAL_MS
};
