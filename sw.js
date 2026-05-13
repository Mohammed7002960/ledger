const CACHE_NAME = 'ledger-v6';
const ASSETS = [
    'index.html',
    'style.css',
    'app.js',
    'manifest.json',
    'icon.png',
    'html2canvas.min.js'
];

self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(ASSETS);
        })
    );
});

self.addEventListener('fetch', (e) => {
    e.respondWith(
        caches.match(e.request).then((response) => {
            return response || fetch(e.request);
        })
    );
});
