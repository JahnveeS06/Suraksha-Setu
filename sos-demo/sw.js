const CACHE_NAME = "smart-tourist-sos-cache-v1";
const ASSETS_TO_CACHE = [
    "./",
    "./index.html",
    "./authority.html",
    "./styles.css",
    "./app.js",
    "./db.js",
    "./location.js",
    "./api.js",
    "./manifest.json"
];

// Install Event — Cache Application Shell Assets
self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            console.log("[ServiceWorker] Pre-caching application shell assets...");
            return cache.addAll(ASSETS_TO_CACHE);
        }).then(() => self.skipWaiting())
    );
});

// Activate Event — Clean up stale caches
self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keyList) => {
            return Promise.all(keyList.map((key) => {
                if (key !== CACHE_NAME) {
                    console.log("[ServiceWorker] Removing old cache:", key);
                    return caches.delete(key);
                }
            }));
        }).then(() => self.clients.claim())
    );
});

// Fetch Event — Stale-While-Revalidate Strategy for Application Shell
self.addEventListener("fetch", (event) => {
    // Only intercept GET requests
    if (event.request.method !== "GET") return;

    // Do not cache API network calls
    if (event.request.url.includes("/api/v1/")) return;

    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            const fetchPromise = fetch(event.request).then((networkResponse) => {
                if (networkResponse && networkResponse.status === 200) {
                    const responseClone = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseClone);
                    });
                }
                return networkResponse;
            }).catch(() => {
                // Network failed; return cached asset if present
                return cachedResponse;
            });

            return cachedResponse || fetchPromise;
        })
    );
});
