// Kâşif Pasaportu · offline cache
const V = 'kasif-21b6a2d37d';
const CORE = ["./", ".nojekyll", "README.md", "app.js", "apple-touch-icon.png", "core.js", "data/places.json", "data/sea.json", "data/world.json", "data/world110.json", "favicon-32.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "index.html", "lib/d3.min.js", "lib/maplibre-gl.css", "lib/maplibre-gl.js", "lib/mp4-muxer.js", "lib/three.min.js", "lib/topojson-client.min.js", "manifest.webmanifest", "render.js", "sat.js", "sea.js", "worker.js"];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin && !url.hostname.endsWith('fonts.googleapis.com') && !url.hostname.endsWith('fonts.gstatic.com')) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => { if (r.ok || r.type === 'opaque') { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match('./'))));
});
