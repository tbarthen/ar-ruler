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
  const sim = window.sim = { x: 0, y: 0, noise: 0.001, scale: 1, tracking: true };
  const at = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
  const pose = (x, y, z) => ({ transform: { matrix: at(x, y, z), inverse: { matrix: at(-x, -y, -z) } } });
  const f = 1 / Math.tan(0.55), n = 0.01, r = 100;
  const projectionMatrix = [f / (W / H), 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0];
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
      s.requestHitTestSource = async (o) => ({ type: o.entityTypes[0] });
      s.updateRenderState = () => {};
      s.end = async () => { s.done = true; s.dispatchEvent(new Event('end')); };
      s.requestAnimationFrame = (cb) => requestAnimationFrame((t) => { if (!s.done) cb(t, {
        getViewerPose: () => sim.tracking ? { emulatedPosition: false, views: [{ projectionMatrix, transform: pose(sim.x, sim.y, 0).transform, camera: { width: scene.width, height: scene.height } }] } : null,
        getPose: (space) => space.pose,
        getHitTestResults: (src) => {
          if (src.type !== 'plane') return [];
          const j = () => (Math.random() - 0.5) * 2 * sim.noise;
          const p = at(sim.x + j(), sim.y + j(), WALL);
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
  const place = async (x, y) => {
    await page.evaluate(([a, b]) => { sim.x = a; sim.y = b; }, [x, y]);
    await page.waitForTimeout(100);
    await page.click('#place');
    await page.waitForFunction(() => document.getElementById('hint').textContent.startsWith('Hold'));
    await page.waitForFunction(() => !document.getElementById('hint').textContent.startsWith('Hold'));
  };
  const center = async () => { await page.evaluate(() => { sim.x = 0; sim.y = 0; }); await page.waitForTimeout(150); };

  await shot('home');
  await page.click('#start');
  await page.waitForSelector('body.in-ar', { state: 'attached' }).catch(async () => { throw new Error(`AR did not start: ${await text('support')} ${errors}`); });
  await place(-HALF, HALF);
  await page.evaluate(() => { sim.x = 0.1; });
  await page.waitForTimeout(150);
  await shot('aiming');
  await place(HALF, HALF);
  await center();
  assert.match(await text('reading'), /^(2′ 0″|1′ 11 7\/8″|2′ 0 1\/8″) /);
  assert.equal(await text('zero'), '0 at left');
  await page.click('#zero');
  await page.waitForTimeout(100);
  assert.equal(await text('zero'), '0 at right');
  await place(HALF, -HALF);
  await place(HALF, HALF);
  await center();
  await shot('two-rulers');
  assert.equal(await text('zero'), '0 at top');
  await page.click('#zero');
  await page.waitForTimeout(100);
  assert.equal(await text('zero'), '0 at bottom');
  await page.click('#units');
  await page.waitForTimeout(100);
  assert.match(await text('reading'), /^(60|61)\.\d cm/);
  await page.click('#photo');
  await page.waitForSelector('#preview:not([hidden])');
  await page.waitForTimeout(300);
  await shot('preview');
  const photo = await page.evaluate(async () => {
    const { listPhotos } = await import('/src/store.js');
    const [p] = await listPhotos();
    const bytes = async (b) => Array.from(new Uint8Array(await b.arrayBuffer()));
    const bmp = await createImageBitmap(p.image);
    const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d');
    c.drawImage(bmp, 0, 0);
    return { meta: p.meta, image: await bytes(p.image), clean: await bytes(p.clean), top: [...c.getImageData(bmp.width / 2, 10, 1, 1).data] };
  });
  fs.writeFileSync(path.join(out, 'photo.jpg'), Buffer.from(photo.image));
  fs.writeFileSync(path.join(out, 'clean.jpg'), Buffer.from(photo.clean));
  assert.ok(photo.top[0] > 180 && photo.top[1] < 90, 'photo is right way up');
  assert.equal(photo.meta.rulers.length, 2);
  assert.equal(photo.meta.camera.projectionMatrix.length, 16);
  await page.click('#previewClose');

  // Calibration against a known 24 inch edge that AR reads as 2% short.
  await page.click('#units');
  await page.click('#clear');
  await page.click('#openCalibrate');
  await shot('calibrate');
  await page.fill('#customLength', '24');
  await page.click('#customGo');
  await place(-HALF / 1.02, 0);
  await place(HALF / 1.02, 0);
  assert.match(await text('toast'), /^Calibrated: \+1\./);

  // Height mode: aim off to the side, the point stays on the vertical line.
  await place(0, -0.4);
  await page.click('#upright');
  await place(0.3, 0.3);
  assert.match(await text('reading'), /^2′ 3/);

  await page.evaluate(() => { sim.tracking = false; });
  await page.waitForTimeout(100);
  assert.match(await text('hint'), /Tracking lost/);
  await page.click('#exit');
  await page.waitForSelector('#gallery article');
  await shot('gallery');
  assert.deepEqual(errors, []);
  console.log('e2e passed; screenshots in', out);
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
