const CACHE_NAME = 'mw-project-content';
const TTL = 5 * 60 * 1000;
const CACHED_AT_HEADER = 'x-mw-cached-at';
const ETAG_HEADER = 'x-mw-etag';
const PRELOAD_TTL = 30 * 1000;

const inflight = new Map();
const preloaded = new Map();
const cacheWrites = new Map();
let cacheGeneration = 0;

const openCache = async () => {
    try {
        if (typeof caches === 'undefined') return null;
        return await caches.open(CACHE_NAME);
    } catch (e) {
        return null;
    }
};

const getHeader = (headers, name) => {
    if (!headers) return null;
    if (typeof headers.get === 'function') return headers.get(name);
    return headers[name] || headers[name.toLowerCase()] || null;
};

// Project endpoints sometimes receive a successful SPA fallback response from a
// proxy. Never cache that HTML as project bytes, including old polluted entries.
const isHtml = buffer => {
    const prefix = String.fromCharCode(...new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 256)));
    return /^\s*(?:<!doctype\s+html|<html[\s>])/i.test(prefix);
};

const readProjectResponse = async response => {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength === 0) {
        throw new Error('The project server returned an empty file. Please try loading the project again.');
    }
    if (isHtml(buffer)) {
        throw new Error('The project server returned a web page. Please try loading the project again.');
    }
    return buffer;
};

const fetchAndStore = async (url, immutable) => {
    const generation = cacheGeneration;
    const cache = await openCache();
    let cachedHit = null;
    let cachedBuffer;
    let storedEtag = null;
    if (cache) {
        try {
            const hit = await cache.match(url);
            if (hit) {
                const buffer = await hit.arrayBuffer();
                if (buffer.byteLength === 0 || isHtml(buffer)) {
                    await cache.delete(url);
                    throw new Error('Discarding cached HTML project response');
                }
                const at = Number(getHeader(hit.headers, CACHED_AT_HEADER));
                if (immutable || (at && Date.now() - at < TTL)) {
                    return buffer;
                }
                storedEtag = getHeader(hit.headers, ETAG_HEADER) || getHeader(hit.headers, 'etag');
                cachedHit = hit;
                cachedBuffer = buffer;
            }
        } catch (e) {
            // fall through to network
        }
    }

    const requestHeaders = {};
    if (storedEtag) {
        requestHeaders['If-None-Match'] = storedEtag;
    }

    let response;
    try {
        response = await fetch(url, Object.keys(requestHeaders).length ? {headers: requestHeaders} : {});
    } catch (err) {
        if (cachedHit) {
            return cachedBuffer;
        }
        throw err;
    }

    if (response.status === 304 && cachedHit) {
        const buffer = cachedBuffer;
        if (cache && generation === cacheGeneration) {
            const headers = {
                [CACHED_AT_HEADER]: String(Date.now()),
                ...(storedEtag ? {[ETAG_HEADER]: storedEtag} : {})
            };
            const write = cache.put(url, new Response(buffer, {headers})).catch(() => null);
            cacheWrites.set(url, write);
            write.finally(() => {
                if (cacheWrites.get(url) === write) cacheWrites.delete(url);
            });
        }
        return buffer;
    }

    if (!response.ok) {
        const error = new Error(`Request returned status ${response.status}`);
        error.status = response.status;
        throw error;
    }

    const etag = getHeader(response.headers, 'etag');
    let buffer;
    try {
        buffer = await readProjectResponse(response);
    } catch (error) {
        // Bypass intermediary caches once to recover from an HTML fallback.
        const retry = await fetch(url, {cache: 'reload'});
        if (!retry.ok) throw error;
        buffer = await readProjectResponse(retry);
    }
    if (cache && generation === cacheGeneration) {
        try {
            const headers = {
                [CACHED_AT_HEADER]: String(Date.now()),
                ...(etag ? {[ETAG_HEADER]: etag} : {})
            };
            const write = cache.put(
                url,
                new Response(buffer, {headers})
            ).catch(() => null);
            cacheWrites.set(url, write);
            write.finally(() => {
                if (cacheWrites.get(url) === write) cacheWrites.delete(url);
            });
        } catch (e) {
            // cache full or unavailable; the fetch still succeeded
        }
    }
    return buffer;
};

const fetchWithoutKeeping = async url => {
    const response = await fetch(url, {cache: 'no-store'});
    if (!response.ok) throw new Error(`Request returned status ${response.status}`);
    return readProjectResponse(response);
};

const sharedFetch = (url, immutable = false) => {
    let promise = inflight.get(url);
    if (!promise) {
        promise = fetchAndStore(url, immutable);
        inflight.set(url, promise);
        const remove = () => {
            if (inflight.get(url) === promise) inflight.delete(url);
        };
        promise.then(remove, remove);
    }
    return promise;
};

const cachedFetchBuffer = (url, {immutable = false} = {}) => {
    const warmed = preloaded.get(url);
    if (warmed && Date.now() - warmed.at < PRELOAD_TTL) {
        preloaded.delete(url);
        return Promise.resolve(warmed.buffer);
    }
    if (warmed) preloaded.delete(url);
    // Project consumers treat the downloaded bytes as immutable. Returning the
    // shared buffer avoids copying the entire project before JSZip reads it.
    return sharedFetch(url, immutable);
};

const CONTENT_ADDRESSED_FILE = /^[a-f0-9]{32}\.[a-z0-9]+$/i;

const isContentAddressedFile = file => typeof file === 'string' && CONTENT_ADDRESSED_FILE.test(file);

const cachedFetchJson = url => sharedFetch(url)
    .then(buffer => JSON.parse(new TextDecoder().decode(buffer)));

const preloadContent = url => sharedFetch(url).then(async buffer => {
    // A project page and its player/editor can run in separate JS realms, so
    // the persistent cache is the handoff between them. Wait for that handoff
    // here, but never make a direct editor load wait for a cache write.
    const cacheWrite = cacheWrites.get(url);
    if (cacheWrite) await cacheWrite;
    const entry = {buffer, at: Date.now()};
    preloaded.set(url, entry);
    setTimeout(() => {
        if (preloaded.get(url) === entry) preloaded.delete(url);
    }, PRELOAD_TTL);
    return buffer;
});

const clearContentCache = () => {
    cacheGeneration += 1;
    inflight.clear();
    preloaded.clear();
    cacheWrites.clear();
    try {
        if (typeof caches !== 'undefined') {
            caches.delete(CACHE_NAME).catch(() => null);
        }
    } catch (e) {
        // ignore
    }
};

export {
    cachedFetchBuffer, cachedFetchJson, clearContentCache, fetchWithoutKeeping, isContentAddressedFile, preloadContent
};
