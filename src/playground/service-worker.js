// Enhanced service worker for improved caching and performance
const CACHE_NAME = 'mistwarp-cache-v2';
const RUNTIME_CACHE = 'mistwarp-runtime-v3';
const LEGACY_CACHE = 'mistwarp-runtime-v2';

// Assets to cache immediately
const PRECACHE_URLS = [
    '/',
    '/embed.html',
    '/static/blocks-media/default/backdrop1.svg',
    '/static/blocks-media/default/costume1.svg',
    '/static/assets/icon-96x96.png'
];

// Install event - cache core assets
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                console.log('Precaching core assets');
                return cache.addAll(PRECACHE_URLS.filter(url => url !== '/'));
            })
            .then(() => self.skipWaiting())
            .catch(err => {
                console.log('Precache failed, continuing anyway:', err);
                self.skipWaiting();
            })
    );
});

const isExtensionData = url =>
    /\/(?:me|admin(?:\/store)?)\/extensions(?:\/|$)/.test(url.pathname) ||
    (/\/extensions(?:\/[^/]+)?\/?$/.test(url.pathname) &&
        (url.origin !== self.location.origin || /\/(?:api|v1)\//.test(url.pathname)));

const migratePages = async () => {
    const old = await caches.open(LEGACY_CACHE);
    const current = await caches.open(RUNTIME_CACHE);
    for (const request of await old.keys()) {
        if (new URL(request.url).origin !== self.location.origin || request.headers.has('Authorization')) continue;
        const response = await old.match(request);
        if (response?.headers.get('Content-Type')?.startsWith('text/html')) {
            await current.put(request, response);
        }
    }
};

// Activate event - clean old caches
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(cacheNames => Promise.all(
            cacheNames.map(async cacheName => {
                if (cacheName === LEGACY_CACHE) await migratePages().catch(() => {});
                if (cacheName.startsWith('mistwarp-') && ![CACHE_NAME, RUNTIME_CACHE].includes(cacheName)) {
                    console.log('Deleting old cache:', cacheName);
                    return caches.delete(cacheName);
                }
                return null;
            })
        ))
            .then(() => self.clients.claim())
    );
});

// Cache first strategy - good for static assets
const cacheFirst = async request => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    
    if (cached) {
        return cached;
    }

    try {
        const response = await fetch(request);
        if (response.status === 200) {
            cache.put(request, response.clone());
        }
        return response;
    } catch (error) {
        console.log('Cache first failed for:', request.url);
        throw error;
    }
};

// Network first strategy - good for dynamic content
const networkFirst = async (request, key = request) => {
    const cache = await caches.open(RUNTIME_CACHE);
    let response;
    try {
        response = await fetch(request);
    } catch (error) {
        const cached = await cache.match(key);
        if (cached) return cached;
        throw error;
    }
    if (response.status === 200 && !response.headers?.get('Cache-Control')?.includes('no-store')) {
        await cache.put(key, response.clone()).catch(() => {});
    } else if (response.status < 500) {
        await cache.delete(key).catch(() => {});
    }
    return response;
};

const sessionProject = async request => {
    const input = new TextEncoder().encode(JSON.stringify([request.url, request.headers.get('Authorization')]));
    const digest = await crypto.subtle.digest('SHA-256', input);
    const key = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    return networkFirst(request, `${self.location.origin}/.offline-project/${key}`);
};

// Stale while revalidate - good for frequently updated content
const staleWhileRevalidate = async request => {
    const cache = await caches.open(RUNTIME_CACHE);
    const cached = await cache.match(request);
    
    const fetchPromise = fetch(request).then(response => {
        if (response.status === 200) {
            cache.put(request, response.clone());
        }
        return response;
    })
        .catch(() => cached);

    return cached || fetchPromise;
};

const isCachedByPackager = url => url.origin === self.location.origin &&
    /^\/package(?:\/|$)/.test(url.pathname);

// Fetch event - implement caching strategies
self.addEventListener('fetch', event => {
    const {request} = event;
    const url = new URL(request.url);

    // Skip non-GET requests
    if (request.method !== 'GET') return;
    if (isExtensionData(url) || url.pathname.startsWith('/.offline-project/')) return;
    if (request.headers?.has('Authorization')) {
        if (/\/(?:v1|api)\/projects\/[^/]+\/editor$/.test(url.pathname)) {
            event.respondWith(sessionProject(request));
        }
        return;
    }

    // Skip Chrome extension requests
    if (url.protocol === 'chrome-extension:') return;

    // Never cache the deploy version check; the update toast must always
    // see the latest version.json from the network.
    if (url.pathname.endsWith('/version.json')) return;

    if (isCachedByPackager(url)) return;

    // Handle different types of requests with appropriate strategies
    if (request.mode === 'navigate') {
        // A stale page can reference chunks removed by a newer deployment.
        // Refresh the HTML online, retaining cached pages for offline use.
        event.respondWith(networkFirst(request));
    } else if (request.destination === 'script' || request.destination === 'style') {
        // Cache first for JS/CSS files
        event.respondWith(cacheFirst(request));
    } else if (request.destination === 'image') {
        // Cache first for images
        event.respondWith(cacheFirst(request));
    } else if (url.pathname.includes('/v1/') || url.pathname.includes('/api/') ||
        url.pathname.includes('/internalapi/')) {
        // Network first for API calls
        event.respondWith(networkFirst(request));
    } else if (url.pathname.endsWith('.sb3') || url.pathname.includes('projects')) {
        // Network first for project files, but cache for offline
        event.respondWith(networkFirst(request));
    } else {
        // Stale while revalidate for everything else
        event.respondWith(staleWhileRevalidate(request));
    }
});

const cleanupCache = async () => {
    const cache = await caches.open(RUNTIME_CACHE);
    const requests = await cache.keys();
    
    // Remove old entries (keep last 100)
    if (requests.length > 100) {
        const toDelete = requests.slice(0, requests.length - 100);
        await Promise.all(toDelete.map(request => cache.delete(request)));
    }
};

// Handle periodic cache cleanup
self.addEventListener('message', event => {
    if (event.data && event.data.type === 'CLEANUP_CACHE') {
        cleanupCache();
    }
});

// Cleanup cache every hour
setInterval(cleanupCache, 60 * 60 * 1000);
