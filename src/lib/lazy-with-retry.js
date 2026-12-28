import React, {lazy, useState} from 'react';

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

export const laterPart = (load, pick = module => module.default) => {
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
