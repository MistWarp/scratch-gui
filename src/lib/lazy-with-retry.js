import React, {lazy, useState} from 'react';
import {BUILD_ID} from './build-version';
import {createStore} from '../modules/storage';

export const isChunkLoadError = error => Boolean(error && (
    error.name === 'ChunkLoadError' ||
    /Loading (?:CSS )?chunk [\w-]+ failed/i.test(error.message || '') ||
    /Failed to fetch dynamically imported module/i.test(error.message || '') ||
    /error loading dynamically imported module/i.test(error.message || '') ||
    /Importing a module script failed|Unable to preload CSS/i.test(error.message || '') ||
    /Cross-origin script load denied/i.test(error.message || '')
));

// Retry transport failures once. Execution errors must reach the error boundary.
// A browser-cached failure or an asset removed by deployment can still need a reload.
export const importWithRetry = async load => {
    try {
        return await load();
    } catch (error) {
        if (!isChunkLoadError(error)) throw error;
        await new Promise(resolve => setTimeout(resolve, 1000));
        return load();
    }
};

export default load => lazy(() => importWithRetry(load));

// Community page navigation can recover from assets removed by a deployment.
// Do not use this for editor imports, where a reload could discard project edits.
const RELOAD_COOLDOWN = 60 * 1000;

export const reloadStalePage = (error, browser = window) => {
    if (!isChunkLoadError(error)) return false;
    const reloads = createStore(() => browser.sessionStorage);
    const key = `mw:chunk-reload:${BUILD_ID}`;
    const now = Date.now();
    const last = Number(reloads.readString(key));
    if (last && now - last < RELOAD_COOLDOWN) return false;
    if (!reloads.writeString(key, String(now))) return false;
    try {
        browser.location.reload();
        return true;
    } catch (e) {
        return false;
    }
};

// React.lazy remembers a failed import forever, so an error boundary's "Try again" would rethrow it.
// This variant starts a fresh import the next time it renders after a failure. It only reloads the
// page when reloadStale is set.
export const retryableLazy = (load, {reloadStale = false} = {}) => {
    let Lazy = null;
    let Loaded = null;
    const read = () => importWithRetry(load).then(module => {
        Loaded = module.default;
        return module;
    });
    const createLazy = () => lazy(() => read().catch(error => {
        if (reloadStale && reloadStalePage(error)) return new Promise(() => {});
        Lazy = createLazy();
        throw error;
    }));
    Lazy = createLazy();
    const RetryableLazy = props => {
        const [Component] = useState(() => Loaded || Lazy);
        return React.createElement(Component, props);
    };
    RetryableLazy.preload = () => read().catch(() => {
        // Rendering retries the import and reports the error.
    });
    return RetryableLazy;
};

const later = [];

export const laterComponent = load => {
    const component = retryableLazy(load);
    later.push(component.preload);
    return component;
};

export const laterImport = load => {
    const read = () => importWithRetry(load);
    later.push(() => read().catch(() => null));
    return read;
};

export const preloadLater = () => Promise.all(later.map(preload => preload()));

export const lazyWithReload = load => retryableLazy(load, {reloadStale: true});
