const CACHE_NAME = 'xogmaal-pwa-v27';
const ASSETS = [
    '/index.html',
    '/mobile_portal.html',
    '/mobile_index.html',
    '/manifest.json',
    '/manifest-mobile.json',
    '/js/pwa-install.js',
    '/assets/icons/icon-192x192.png',
    '/assets/icons/icon-512x512.png',
    '/assets/branding/xogmaal_logo.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return Promise.allSettled(
                ASSETS.map((url) => cache.add(url).catch((err) => console.warn('SW cache skip:', url, err)))
            );
        })
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (key !== CACHE_NAME) return caches.delete(key);
                })
            );
        })
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (
        url.pathname.startsWith('/api/') ||
        url.pathname.startsWith('/mobile/') ||
        url.pathname.startsWith('/schools') ||
        url.pathname === '/system-settings'
    ) {
        return;
    }

    // Network-first so updates appear immediately, falling back to cache offline
    event.respondWith(
        fetch(req)
            .then((networkResponse) => {
                if (networkResponse && networkResponse.ok) {
                    const clone = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
                }
                return networkResponse;
            })
            .catch(() => caches.match(req))
    );
});
