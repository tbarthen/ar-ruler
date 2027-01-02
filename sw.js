// Each visit asks one question first: is this file, with its CACHE name, still the newest? If so, everything comes straight from the
// cache. If not, everything comes from the network, so updates arrive at once. So: a new CACHE name with every change to the app.
// Without signal, or with too little of it, the cache is used as well.
const CACHE = 'ar-ruler-v95';
const FILES = ['./', 'ruler.html', 'css/app.css', 'css/room.css', 'css/photo.css', 'assets/duvet.bin', 'assets/hero.jpg', ...['linen', 'burlap', 'velvet', 'teddy', 'plaster', 'pile', 'wood', 'boards', 'planks', 'garden'].map((n) => `assets/${n}.webp`), 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['app', 'ar', 'accuracy', 'flat', 'math', 'pane', 'path', 'photo', 'renderer', 'ruler', 'stereo', 'stereo-worker', 'still', 'store', 'surface', 'units'].map((n) => `src/${n}.js`),
  ...['app', 'build', 'claude', 'colors', 'cutout', 'drive', 'floor', 'harmony', 'images', 'inspire', 'keep', 'layouts', 'light', 'look', 'measure', 'mine', 'moving', 'own', 'plan', 'remove', 'scan', 'shapes', 'shopping', 'sight', 'sizes', 'studio', 'style', 'swatch', 'textures', 'textures-worker', 'tips', 'wallart', 'walls', 'warm'].map((n) => `src/room/${n}.js`)];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => { // the first time, the page is fetching the same files right now, so those are shared; an update must not take old ones from the browser's own cache
    const cache = (await caches.keys()).some((k) => k.startsWith('ar-ruler-')) ? 'no-cache' : 'default';
    await (await caches.open(CACHE)).addAll(FILES.map((f) => new Request(f, { cache })));
  })());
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
const CHANGED = 'changed-without-a-new-name'; // kept in the cache once that was noticed: from then on everything comes from the network
let weak = 0; // until when the signal is taken to be poor, so that not every visit waits for it
let newest = null; // the answer to this visit's question
const ask = () => {
  const answer = fetch('sw.js', { cache: 'no-cache' }).then(async (r) => !r.ok || (await r.text()).includes(`'${CACHE}'`) && !await (await caches.open(CACHE)).match(CHANGED)).catch(() => true);
  return Promise.race([answer, new Promise((done) => { const t = setTimeout(() => { weak = Date.now() + 60000; done(true); }, Date.now() < weak ? 150 : 4000); answer.then(() => clearTimeout(t)); })]);
};
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'POST' && new URL(e.request.url).href === new URL('./share', self.location.href).href) { e.respondWith(receive(e.request)); return; }
  const url = new URL(e.request.url); if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const visit = e.request.mode === 'navigate'; if (visit || !newest) newest = ask();
  const known = newest;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), find = () => cache.match(e.request, { ignoreSearch: true });
    const live = () => { const got = fetch(e.request, { cache: 'no-cache' }).then(async (response) => { if (response.ok) await cache.put(url.origin + url.pathname, response.clone()); return response; }); e.waitUntil(got.catch(() => {})); return got; };
    if (await known) {
      const hit = await find();
      if (hit) { // still looked up afterwards, in case a change was published without a new name
        const tag = hit.headers.get('etag'); e.waitUntil(fetch(e.request, { cache: 'no-cache' }).then((now) => { if (now.ok && tag && now.headers.get('etag') !== tag) return cache.put(CHANGED, new Response('')); }).catch(() => {}));
        return hit;
      }
    }
    try { return await live(); } catch (error) { const hit = await find(); if (hit) return hit; throw error; }
  })());
});
