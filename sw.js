const CACHE = 'vohla-v9';
const WARTEN = 2500; // ms: antwortet das Netz dann noch nicht, startet die App aus dem Speicher
// Bibliotheken tragen die Version im Namen und ändern sich nie → direkt aus dem Speicher
const FEST = ['./react-18.3.1.js','./react-dom-18.3.1.js','./chart-4.4.1.js','./jszip-3.10.1.js','./xlsx-0.18.5.js','./zxing.js','./zxing.wasm'];
const APP = ['./','./i18n-en.js?v=9.32','./app.js?v=9.32','./manifest.json','./icon-192.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll([...APP.map(a => new Request(a, { cache: 'reload' })), ...FEST])).then(() => self.skipWaiting())
));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(namen => Promise.all(namen.filter(n => n !== CACHE).map(n => caches.delete(n))))
    // app.js und i18n früherer Versionen wegräumen, sonst wächst der Speicher mit jedem Update
    .then(() => caches.open(CACHE))
    .then(c => {
      const gueltig = APP.map(a => new URL(a, self.location).href);
      return c.keys().then(alle => Promise.all(alle.filter(r => r.url.includes('.js?v=') && !gueltig.includes(r.url)).map(r => c.delete(r))));
    })
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  // chrome-extension:// und andere nicht-http(s) Schemes überspringen
  if (e.request.method !== 'GET' || !e.request.url.startsWith('http')) return;
  const speichern = res => {
    if (res.ok) { const kopie = res.clone(); caches.open(CACHE).then(c => c.put(e.request, kopie)); }
    return res;
  };
  // Dateien mit ?v= ändern sich unter ihrem Namen nie, Bibliotheken auch nicht
  if (e.request.url.includes('.js?v=') || FEST.some(f => e.request.url === new URL(f, self.location).href)) {
    e.respondWith(caches.match(e.request).then(treffer => treffer || fetch(e.request).then(speichern)));
    return;
  }
  // Sonst: zuerst Netz (immer aktuelle Version). Ohne oder bei sehr langsamem Netz aus dem Speicher.
  const ausSpeicher = () => caches.match(e.request).then(t => t || (e.request.mode === 'navigate' ? caches.match('./') : t));
  e.respondWith(new Promise((ok, fehler) => {
    let fertig = false;
    const antworte = r => { fertig = true; ok(r); };
    const uhr = setTimeout(() => ausSpeicher().then(t => { if (t && !fertig) antworte(t); }), WARTEN);
    fetch(e.request).then(res => {
      clearTimeout(uhr);
      // Kommt die Antwort zu spät, wird sie nicht gespeichert: Updates holt der neue Service Worker am Stück
      if (!fertig) antworte(speichern(res));
    }).catch(err => {
      clearTimeout(uhr);
      if (!fertig) ausSpeicher().then(t => { if (t) antworte(t); else fehler(err); });
    });
  }));
});
