/* Gym12 — オフライン用キャッシュ */
const CACHE = 'gym12-v6';
const ASSETS = ["./", "index.html", "styles.css", "data.js", "hiit.js", "engine.js", "hiitfig.js", "figure.js", "app.js", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "img/8475.jpg","img/8478.jpg","img/8479.jpg","img/8480.jpg","img/8481.jpg","img/8482.jpg","img/8483.jpg","img/8484.jpg","img/8485.jpg","img/8486.jpg","img/8487.jpg","img/8488.jpg","img/8489.jpg","img/8490.jpg","img/8491.jpg","img/8492.jpg","img/8493.jpg","img/8494.jpg","img/8495.jpg","img/8496.jpg","img/8497.jpg","img/8498.jpg","img/8499.jpg","img/8500.jpg","img/8501.jpg","img/8502.jpg","img/8503.jpg","img/8504.jpg","img/8505.jpg","img/8506.jpg","img/8507.jpg","img/8508.jpg","img/8509.jpg","img/8511.jpg"];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// ネットワーク優先（更新をすぐ反映）、通信がなければキャッシュで動く
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
