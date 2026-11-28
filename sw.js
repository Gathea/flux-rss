const CACHE_NAME = 'rss-reader-v3';
const FILES_TO_CACHE = [
    './',
    './index.html',
    './style.css',
    './script.js',
    './manifest.json' // Si vous avez un fichier manifest externe, sinon retirer
];

// 1. Installation
self.addEventListener('install', (event) => {
    self.skipWaiting(); // Force l'activation immédiate
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(FILES_TO_CACHE);
        })
    );
});

// 2. Activation et nettoyage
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

    // --- RÈGLE D'EXCLUSION (Anti-CORS) ---
    // On demande au Service Worker d'IGNORER les CDNs externes et les APIs.
    // Cela résout le problème de blocage Tailwind/Lucide et RSS.
    if (url.origin !== location.origin || url.href.includes('api.rss2json.com')) {
        return; // Le SW ne fait rien, le navigateur gère la requête normalement (Network Only)
    }

    // Pour les fichiers locaux (index.html, script.js...), on utilise le Cache
    event.respondWith(
        caches.match(event.request).then((response) => {
            return response || fetch(event.request);
        })
    );
});