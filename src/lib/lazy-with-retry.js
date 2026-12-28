import React, {lazy, useState} from 'react';
import {importWithRetry, isChunkLoadError} from './import-with-retry.js';

export {importWithRetry, isChunkLoadError};

export default load => lazy(() => importWithRetry(load));

export const retryableLazy = load => {
    let Lazy = null;
    let Loaded = null;
    const read = () => importWithRetry(load).then(module => {
        Loaded = module.default;
        return module;
    });
    const createLazy = () => lazy(() => read().catch(error => {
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

const ASK_AGAIN_AFTER_MS = 5000;

export const onDemandPart = (load, pick = module => module.default) => {
    let part = null;
    let reading = null;
    const read = () => {
        if (part) return part;
        if (!reading) {
            reading = importWithRetry(load).then(module => {
                part = pick(module);
                return part;
            });
            reading.catch(() => {
                setTimeout(() => {
                    reading = null;
                }, ASK_AGAIN_AFTER_MS);
            });
        }
        return reading;
    };
    return read;
};

export const laterPart = (load, pick) => {
    const read = onDemandPart(load, pick);
    later.push(async () => {
        try {
            return await read();
        } catch {
            return null;
        }
    });
    return read;
};

export const preloadLater = () => Promise.all(later.map(preload => preload()));
