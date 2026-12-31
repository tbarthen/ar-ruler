// Network first so updates arrive at once; the cache is for when there is no signal, or too little of it.
const CACHE = 'ar-ruler-v81';
const FILES = ['./', 'ruler.html', 'css/app.css', 'css/room.css', 'css/photo.css', 'assets/duvet.bin', 'assets/hero.jpg', ...['linen', 'burlap', 'velvet', 'teddy', 'plaster', 'pile', 'wood', 'boards', 'planks', 'garden'].map((n) => `assets/${n}.webp`), 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'ar', 'accuracy', 'flat', 'math', 'pane', 'path', 'photo', 'renderer', 'ruler', 'stereo', 'stereo-worker', 'still', 'store', 'surface', 'units'].map((n) => `src/${n}.js`),
  ...['app', 'build', 'claude', 'colors', 'cutout', 'drive', 'floor', 'harmony', 'images', 'inspire', 'keep', 'layouts', 'light', 'look', 'measure', 'mine', 'moving', 'own', 'plan', 'scan', 'shapes', 'shopping', 'sight', 'sizes', 'studio', 'style', 'swatch', 'textures', 'tips', 'wallart', 'walls'].map((n) => `src/room/${n}.js`)];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ar-ruler-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
/** Something was sent here from another app's Share menu. It waits in the inbox (src/room/inspire.js) while the app opens. */
async function receive(request) {
  try {
    const form = await request.formData(), box = await caches.open('room-ideas-inbox'), text = ['title', 'text', 'url'].map((k) => form.get(k)).filter((v) => typeof v === 'string' && v).join('\n');
    for (const key of await box.keys()) await box.delete(key);
    await box.put('inbox/text', new Response(text));
    for (const [i, f] of form.getAll('photo').filter((v) => v instanceof File && v.size).slice(0, 6).entries()) await box.put(`inbox/photo${i}`, new Response(f, { headers: { 'content-type': f.type || 'image/jpeg' } }));
  } catch (error) { console.error(error); }
  return Response.redirect(new URL('./?shared', self.location.href).href, 303);
}
let weak = 0; // until when the signal is taken to be poor, so that not every file waits for it
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'POST' && new URL(e.request.url).href === new URL('./share', self.location.href).href) { e.respondWith(receive(e.request)); return; }
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const live = fetch(e.request, { cache: 'no-cache' }).then((response) => { if (response.ok) e.waitUntil(cache.put(e.request, response.clone())); return response; });
    e.waitUntil(live.catch(() => {}));
    try {
      const slow = new Promise((done) => { setTimeout(async () => { const hit = await cache.match(e.request, { ignoreSearch: true }); if (hit) weak = Date.now() + 60000; done(hit); }, Date.now() < weak ? 150 : 4000); });
      return (await Promise.race([live, slow])) ?? await live;
    } catch (error) {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw error;
    }
  })());
});
