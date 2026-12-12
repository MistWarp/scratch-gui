import {hasBridge} from './embed-bridge.js';

const listeners = new Set();
let available = false;
let fullscreen = false;
let started = false;

const notify = () => {
    for (const listener of listeners) listener({available, fullscreen});
};

const handleMessage = event => {
    if (event.source !== window.parent) return;
    const data = event.data;
    if (!data || data.type !== 'mw:fullscreen-state') return;
    available = data.available === true;
    fullscreen = data.fullscreen === true;
    notify();
};

const start = () => {
    if (started || !hasBridge()) return;
    started = true;
    window.addEventListener('message', handleMessage);
    window.parent.postMessage({type: 'mw:fullscreen', kind: 'hello'}, '*');
};

const subscribe = listener => {
    start();
    listeners.add(listener);
    return () => listeners.delete(listener);
};

const requestParentFullscreen = wanted => {
    if (!available || wanted === fullscreen) return;
    window.parent.postMessage({type: 'mw:fullscreen', kind: wanted ? 'enter' : 'exit'}, '*');
};

const parentFullscreenAvailable = () => available;

export {
    parentFullscreenAvailable,
    requestParentFullscreen,
    subscribe as subscribeToParentFullscreen
};
