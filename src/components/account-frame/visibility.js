const supportsVisibilityCheck = () => typeof IntersectionObserver !== 'undefined' &&
    typeof IntersectionObserverEntry !== 'undefined' &&
    'isVisible' in IntersectionObserverEntry.prototype;

export {supportsVisibilityCheck};
