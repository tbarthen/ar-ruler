// Network first so updates arrive at once; the cache is for offline use.
const CACHE = 'ar-ruler-v8';
const FILES = ['./', 'ruler.html', 'css/app.css', 'css/room.css', 'assets/duvet.bin', 'assets/hero.jpg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'ar', 'accuracy', 'math', 'path', 'renderer', 'ruler', 'stereo', 'stereo-worker', 'still', 'store', 'surface', 'units'].map((n) => `src/${n}.js`),
  ...['app', 'build', 'floor', 'keep', 'light', 'measure', 'plan', 'scan', 'shapes', 'shopping', 'studio', 'style', 'swatch', 'textures'].map((n) => `src/room/${n}.js`)];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ar-ruler-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(e.request, { cache: 'no-cache' });
      if (response.ok) e.waitUntil(cache.put(e.request, response.clone()));
      return response;
    } catch (error) {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw error;
    }
  })());
});
