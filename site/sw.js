/* Service worker: lets the site open without internet after the first visit.
   Own files: network first (so updates show up), cached copy when offline.
   three.js and the font from their CDNs: cached on first use, then served from the cache. */
const CACHE = 'civil-calc-v13';
const CORE = ['./', 'index.html', 'css/style.css', 'js/config.js', 'js/i18n.js', 'js/geometry.js', 'js/autoplan.js', 'js/estimate.js', 'js/drawing.js', 'js/app.js', 'js/viewer3d.js',
              'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'og-image.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin){
    // 'no-cache' = always ask the server whether the file changed, so an update is seen on the next visit
    const net = req.mode === 'navigate' ? fetch(req.url, {cache: 'no-cache'}) : fetch(req, {cache: 'no-cache'});
    e.respondWith(net.then(res => {
      if (res.ok){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, {ignoreSearch: true}).then(r => r || caches.match('index.html'))));
  } else if (/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(url.host)){
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque'){ const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
