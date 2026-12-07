// Network-first: always the latest app when online, the last-seen copy when not.
const CACHE = 'spatia-v2';
const SHELL = [
  './', 'app.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'vendor/three.module.min.js', 'vendor/OrbitControls.js',
  'src/app/main.js', 'src/app/store.js', 'src/app/ui.js', 'src/app/plan.js', 'src/app/roomView.js',
  'src/app/measure.js', 'src/app/designView.js', 'src/app/view3d.js', 'src/app/furniture3d.js', 'src/app/budgetView.js',
  'src/data/catalog.js',
  'src/core/units.js', 'src/core/matrix.js', 'src/core/homography.js', 'src/core/intrinsics.js', 'src/core/rectify.js',
  'src/core/polygon.js', 'src/core/layout.js', 'src/core/room.js', 'src/core/cost.js', 'src/core/exif.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('./')))
  );
});
