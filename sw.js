const CACHE = 'vohla-v9';
// Bibliotheken tragen die Version im Namen und ändern sich nie → direkt aus dem Speicher
const FEST = ['./react-18.3.1.js','./react-dom-18.3.1.js','./chart-4.4.1.js','./jszip-3.10.1.js','./xlsx-0.18.5.js','./zxing.js','./zxing.wasm'];
const APP = ['./','./i18n-en.js?v=9.10','./app.js?v=9.10','./manifest.json','./icon-192.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll([...APP, ...FEST])).then(() => self.skipWaiting())
));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(namen => Promise.all(namen.filter(n => n !== CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  // chrome-extension:// und andere nicht-http(s) Schemes überspringen
  if (e.request.method !== 'GET' || !e.request.url.startsWith('http')) return;
  const speichern = res => {
    if (res.ok) { const kopie = res.clone(); caches.open(CACHE).then(c => c.put(e.request, kopie)); }
    return res;
  };
  if (FEST.some(f => e.request.url === new URL(f, self.location).href)) {
    e.respondWith(caches.match(e.request).then(treffer => treffer || fetch(e.request).then(speichern)));
    return;
  }
  // Sonst: zuerst Netz (immer aktuelle Version), ohne Internet aus dem Speicher
  e.respondWith(fetch(e.request).then(speichern).catch(() => caches.match(e.request).then(t => t || (e.request.mode === 'navigate' ? caches.match('./') : t))));
});
