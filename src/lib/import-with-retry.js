export const isChunkLoadError = error => Boolean(error && (
    error.name === 'ChunkLoadError' ||
    /Loading (?:CSS )?chunk [\w-]+ failed/i.test(error.message || '') ||
    /Failed to fetch dynamically imported module/i.test(error.message || '') ||
    /error loading dynamically imported module/i.test(error.message || '') ||
    /Importing a module script failed|Unable to preload CSS/i.test(error.message || '') ||
    /Cross-origin script load denied/i.test(error.message || '')
));

export const importWithRetry = async load => {
    try {
        return await load();
    } catch (error) {
        if (!isChunkLoadError(error)) throw error;
        await new Promise(resolve => setTimeout(resolve, 1000));
        return load();
    }
};
