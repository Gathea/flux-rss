const CACHE_NAME = 'rss-reader-v26';
const FILES_TO_CACHE = [
    './',
    './index.html',
    './presentation.html',
    './guide.html',
    './style.css',
    './script.js',
    './manifest.json',
    './icon.svg',
    './icon-192.png',
    './icon-512.png',
    './apple-touch-icon.png'
];

// 1. Installation
self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(FILES_TO_CACHE);
        })
    );
});

// 2. Activation et nettoyage des anciens caches
self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keyList) => {
            return Promise.all(keyList.map((key) => {
                if (key !== CACHE_NAME) {
                    return caches.delete(key);
                }
            }));
        })
    );
    self.clients.claim();
});

// 3. Interception Réseau
self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Ignorer les requêtes externes (CDN, flux) et les appels au proxy PHP (Network Only)
    if (
        url.origin !== location.origin ||
        url.pathname.endsWith('/proxy.php') ||
        url.href.includes('api.rss2json.com')
    ) {
        return;
    }

    // Pour les fichiers locaux de l'app shell, utiliser le cache avec repli réseau
    event.respondWith(
        caches.match(event.request).then((response) => {
            return response || fetch(event.request);
        })
    );
});
