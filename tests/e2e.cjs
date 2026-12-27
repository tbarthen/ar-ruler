// Runs the real app in Chromium against a simulated AR phone looking at a wall 2 m away.
// It cannot test ARCore itself: tracking, camera image orientation and real accuracy need a phone.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const out = process.env.SHOTS || fs.mkdtempSync(path.join(require('os').tmpdir(), 'ar-ruler-'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => {
  const f = path.join(root, new URL(q.url, 'http://x').pathname.replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'text/plain' });
  r.end(fs.readFileSync(f));
});

function fakePhone() {
  const W = innerWidth, H = innerHeight, WALL = -2;
  const sim = window.sim = { x: 0, y: 0, noise: 0.001, surface: true, depth: true, scale: 1, tracking: true };
  const at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const pose = (x, y, z) => ({ transform: { matrix: at(x, y, z), inverse: { matrix: at(-x, -y, -z) } } });
  const f = 1 / Math.tan(0.55), n = 0.01, r = 100;
  const projectionMatrix = [f / (W / H), 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0];
  window.XRRay = class { constructor(origin, direction) { this.direction = direction; } };
  const touching = {};
  addEventListener('pointerdown', (e) => Object.assign(touching, { on: true, x: e.clientX, y: e.clientY }), true);
  addEventListener('pointermove', (e) => Object.assign(touching, { x: e.clientX, y: e.clientY }), true);
  addEventListener('pointerup', () => { touching.on = false; }, true);
  // Screen position of a point on the wall, for the test to tap.
  sim.pixel = (x, y) => [(1 + (x - sim.x) * projectionMatrix[0] / -WALL) * W / 2, (1 - (y - sim.y) * f / -WALL) * H / 2];
  // A camera picture with a clear up/down and left/right, stored bottom row first as GL does.
  const scene = document.createElement('canvas');
  scene.width = 540; scene.height = Math.round(540 * H / W);
  let layer, tex;
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  Object.defineProperty(navigator, 'xr', { value: {
    isSessionSupported: async () => true,
    requestSession: async (mode, init) => {
      const s = new EventTarget();
      s.requestReferenceSpace = async (t) => ({ t });
      s.requestHitTestSource = async (o) => ({ type: o.entityTypes[0], ray: o.offsetRay?.direction, cancel() {} });
      s.requestHitTestSourceForTransientInput = async (o) => ({ type: o.entityTypes[0], finger: true });
      s.depthUsage = 'cpu-optimized';
      s.updateRenderState = () => {};
      s.end = async () => { s.done = true; s.dispatchEvent(new Event('end')); };
      s.requestAnimationFrame = (cb) => requestAnimationFrame((t) => { if (!s.done) cb(t, {
        getViewerPose: () => sim.tracking ? { emulatedPosition: false, views: [{ projectionMatrix, transform: pose(sim.x, sim.y, 0).transform, camera: { width: scene.width, height: scene.height } }] } : null,
        getPose: (space) => space.pose,
        getDepthInformation: () => sim.depth ? { getDepthInMeters: () => -WALL } : null,
        getHitTestResultsForTransientInput(src) { return touching.on ? [{ results: this.getHitTestResults(src) }] : []; },
        getHitTestResults: (src) => {
          if (src.type !== 'plane' || !sim.surface) return [];
          const j = () => (Math.random() - 0.5) * 2 * sim.noise;
          // Noise is along the view, as when a plane is fitted slightly too near or far.
          const r = src.finger
            ? { x: (touching.x / W * 2 - 1) / projectionMatrix[0], y: (1 - touching.y / H * 2) / f, z: -1 }
            : src.ray ?? { x: 0, y: 0, z: -1 };
          // With `behind`, the wall is only the 24 inch box and everything around it is a metre further.
          const off = (v, c) => Math.abs(c + v / r.z * WALL) > 0.3048;
          const z = (sim.behind && (off(r.x, sim.x) || off(r.y, sim.y)) ? WALL - 1 : WALL) + j(), k = z / r.z;
          const p = at(sim.x + r.x * k, sim.y + r.y * k, z);
          p.splice(4, 7, 0, 0, 1, 0, 0, -1, 0); // y axis = wall normal, +z
          const po = { transform: { matrix: p } };
          return [{ getPose: () => po, createAnchor: async () => ({ anchorSpace: { pose: po }, delete() {} }) }];
        },
      }); });
      return s;
    } } });
  window.XRWebGLLayer = class {
    constructor(s, gl) { layer = this; gl.canvas.width = W; gl.canvas.height = H; gl.canvas.style.cssText = 'position:fixed;inset:0;z-index:-1';
      document.body.append(gl.canvas); this.framebuffer = null; }
    getViewport() { return { x: 0, y: 0, width: W, height: H }; }
  };
  window.XRWebGLBinding = class {
    constructor(s, gl) { this.gl = gl; }
    getCameraImage() {
      const c = scene.getContext('2d'), w = scene.width, h = scene.height;
      c.fillStyle = '#6d8296'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#d33'; c.fillRect(0, 0, w, 40); // red strip along the top
      // A 24 x 24 inch box on the wall centred at (0, 0).
      const k = h / 2 * f / 2, px = w / 2 - sim.x * k, py = h / 2 + sim.y * k, half = 12 * 0.0254 * k;
      c.fillStyle = '#e9e2d0'; c.fillRect(px - half, py - half, 2 * half, 2 * half);
      const gl = this.gl;
      tex ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      return tex;
    }
  };
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(fakePhone);
  await page.goto(`http://localhost:${server.address().port}/`);
  const shot = (n) => page.screenshot({ path: path.join(out, `${n}.png`) });
  const text = (id) => page.textContent(`#${id}`);
  const HALF = 12 * 0.0254;
  const settle = () => page.waitForTimeout(150);
  const placed = (n) => page.waitForSelector(`#overlay[data-placed="${n}"]`, { state: 'attached' });
  const pixel = (x, y) => page.evaluate(([a, b]) => sim.pixel(a, b), [x, y]);
  const tap = async (x, y) => page.mouse.click(...await pixel(x, y));
  const measure = async (x1, y1, x2, y2) => {
    await tap(x1, y1);
    await placed(1);
    await tap(x2, y2);
    await placed(2);
    await settle();
  };

  await shot('home');
  await page.click('#start');
  await page.waitForSelector('body.in-ar', { state: 'attached' }).catch(async () => { throw new Error(`AR did not start: ${await text('support')} ${errors}`); });
  await settle();
  assert.equal(await text('hint'), 'Tap one end of the object');
  await shot('first');
  await tap(-HALF, HALF);
  await placed(1);
  assert.equal(await text('hint'), 'Tap the other end');
  // Hold, slide to the corner, let go.
  await page.mouse.move(...await pixel(HALF - 0.1, HALF - 0.1));
  await page.mouse.down();
  // The point floats 0.18 half screens (82 px) above the finger.
  const corner = await pixel(HALF, HALF);
  await page.mouse.move(corner[0], corner[1] + 82);
  await settle();
  await shot('second');
  await page.mouse.up();
  await placed(2);
  await settle();
  assert.match(await text('length'), /^(2′ 0″|1′ 11 7\/8″|2′ 0 1\/8″)$/);
  await shot('done');
  // Drag that end down to the other corner and back.
  const drag = async (from, to) => {
    // Grab beside the ring, as a finger would; the end moves 0.35 as far as the finger.
    const [p, q] = [await pixel(...from), await pixel(...to)];
    await page.mouse.move(p[0] + 25, p[1] + 25);
    await page.mouse.down();
    await page.mouse.move(p[0] + 25 + (q[0] - p[0]) / 0.35, p[1] + 25 + (q[1] - p[1]) / 0.35);
    await settle();
    await shot('drag');
    assert.match(await text('length'), to[0] ? /^(2′ 0|1′ 11 7\/8|2′ 0 1\/8)″$/ : /^(1′ 0|1′ 0 1\/8|11 7\/8)″$/);
    await page.mouse.up();
    await page.waitForTimeout(900);
  };
  await drag([HALF, HALF], [0, HALF]);
  assert.match(await text('length'), /^(1′ 0|1′ 0 1\/8|11 7\/8)″$/);
  await drag([0, HALF], [HALF, HALF]);
  await page.click('#flip');
  await page.click('#units');
  await settle();
  assert.match(await text('length'), /^(60|61)\.\d cm$/);
  // Taking a photo is one tap: it is stored, downloaded and offered for sharing.
  const downloading = page.waitForEvent('download');
  await page.click('#photo');
  assert.match((await downloading).suggestedFilename(), /^ruler-.*\.jpg$/);
  await page.waitForSelector('#saved:not([hidden])');
  await shot('saved');
  const photo = await page.evaluate(async () => {
    const { listPhotos } = await import('/src/store.js');
    const [p] = await listPhotos();
    const bytes = async (b) => Array.from(new Uint8Array(await b.arrayBuffer()));
    const bmp = await createImageBitmap(p.image);
    const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d');
    c.drawImage(bmp, 0, 0);
    return { meta: p.meta, image: await bytes(p.image), top: [...c.getImageData(bmp.width / 2, 10, 1, 1).data] };
  });
  fs.writeFileSync(path.join(out, 'photo.jpg'), Buffer.from(photo.image));
  assert.ok(photo.top[0] > 180 && photo.top[1] < 90, 'photo is right way up');
  assert.equal(photo.meta.rulers.length, 1);
  assert.equal(photo.meta.rulers[0].reversed, true);
  assert.equal(photo.meta.camera.projectionMatrix.length, 16);

  // Typing the true length fixes this ruler exactly and carries over to the next one.
  await page.click('#units');
  await page.click('#redo');
  await placed(0);
  await measure(-HALF / 1.03, 0, HALF / 1.03, 0);
  await page.click('#reading');
  await shot('correct');
  await page.fill('#feet', '2');
  await page.click('#correct .primary');
  await settle();
  assert.equal(await text('length'), '2′ 0″');
  assert.equal(await text('tolerance'), '');
  await page.click('#redo');
  await placed(0);
  await measure(-HALF / 1.03, 0, HALF / 1.03, 0);
  assert.match(await text('length'), /^1′ 11 (5|3|7)\/(8|4)″$/);

  // Taps just off the box's edges still measure the box, and hold when seen from elsewhere.
  await page.click('#redo');
  await placed(0);
  await page.evaluate(() => { sim.behind = true; });
  await measure(-HALF - 0.01, 0, HALF + 0.01, 0);
  const z = await page.evaluate(async () => {
    document.getElementById('photo').click();
    await new Promise((r) => setTimeout(r, 700));
    const { listPhotos } = await import('/src/store.js');
    return (await listPhotos())[0].meta.rulers[0];
  });
  assert.ok(Math.abs(z.a[2] + 2) < 0.02 && Math.abs(z.b[2] + 2) < 0.02, `ends on the box, not behind it: ${z.a} ${z.b}`);
  await page.evaluate(() => { sim.behind = false; });

  // No detected surface: the depth map takes over, with a wider tolerance.
  await page.click('#redo');
  await placed(0);
  await page.evaluate(() => { sim.surface = false; });
  await page.waitForTimeout(100);
  await measure(-HALF, 0, HALF, 0);
  assert.match(await text('tolerance'), /^±2 /);
  await page.click('#redo');
  await placed(0);

  // Nothing at all: say what to do, then what is missing.
  await page.evaluate(() => { sim.depth = false; });
  await page.waitForFunction(() => document.getElementById('status').textContent, null, { timeout: 13000 });
  assert.match(await text('hint'), /more light/);
  assert.match(await text('status'), /surface no · points no · depth on · camera yes/);
  await shot('stuck');

  await page.evaluate(() => { sim.tracking = false; });
  await page.waitForTimeout(100);
  assert.match(await text('hint'), /Move slowly/);
  await page.click('#exit');
  await page.waitForSelector('#gallery article');
  await shot('gallery');
  assert.deepEqual(errors, []);
  console.log('e2e passed; screenshots in', out);
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
