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
  // A 24 inch square box face 2 m away, with the room's back wall a metre behind it.
  const W = innerWidth, H = innerHeight, HALF = 12 * 0.0254, BOX = 2, WALL = 3;
  const sim = window.sim = { x: 0, y: 0, roll: 0, planes: true, points: true, through: false, depth: true, tracking: true, plain: false };
  const f = 1 / Math.tan(0.55), n = 0.01, r = 100;
  const P = [f / (W / H), 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0];
  const turned = () => {
    const c = Math.cos(sim.roll), s = Math.sin(sim.roll);
    return { matrix: [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, sim.x, sim.y, 0, 1],
      inverse: { matrix: [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, -c * sim.x - s * sim.y, s * sim.x - c * sim.y, 0, 1] } };
  };
  // Where a line of sight (camera space, one metre deep) ends up.
  const look = (dx, dy) => {
    const c = Math.cos(sim.roll), s = Math.sin(sim.roll);
    const x = c * dx - s * dy, y = s * dx + c * dy;
    const on = Math.abs(sim.x + x * BOX) <= HALF && Math.abs(sim.y + y * BOX) <= HALF;
    const d = on ? BOX : WALL;
    return { d, on, p: [sim.x + x * d, sim.y + y * d, -d] };
  };
  // Screen position of a point on the box.
  sim.pixel = (X, Y, D = BOX) => {
    const c = Math.cos(sim.roll), s = Math.sin(sim.roll), x = (X - sim.x) / D, y = (Y - sim.y) / D;
    return [(1 + (c * x + s * y) * P[0]) * W / 2, (1 - (c * y - s * x) * f) * H / 2];
  };
  const scene = document.createElement('canvas');
  scene.width = 540; scene.height = Math.round(540 * H / W);
  // Irregular blotches, so details can be told apart. Different on the box and the wall.
  const pattern = (seed, colour) => {
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = c.height = 1024;
    x.fillStyle = colour; x.fillRect(0, 0, 1024, 1024);
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 1500; i++) {
      x.fillStyle = `hsl(${random() * 360} 25% ${35 + random() * 50}%)`;
      x.fillRect(random() * 1024, random() * 1024, 8 + random() * 40, 8 + random() * 40);
    }
    return c;
  };
  const boxFace = pattern(5, '#e9e2d0'), wallFace = pattern(9, '#6d8296');
  let tex;
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  window.XRRay = class { constructor(origin, direction) { this.direction = direction; } };
  Object.defineProperty(navigator, 'xr', { value: {
    isSessionSupported: async () => true,
    requestSession: async () => {
      const s = new EventTarget();
      s.depthUsage = 'cpu-optimized';
      s.requestReferenceSpace = async (t) => ({ t });
      sim.open = 0;
      s.requestHitTestSource = async (o) => { sim.open++; return { type: o.entityTypes[0], ray: o.offsetRay.direction, cancel() { sim.open--; } }; };
      s.updateRenderState = () => {};
      s.end = async () => { s.done = true; s.dispatchEvent(new Event('end')); };
      s.requestAnimationFrame = (cb) => requestAnimationFrame((t) => { if (!s.done) cb(t, {
        getViewerPose: () => sim.tracking ? { views: [{ projectionMatrix: P, transform: turned(), camera: { width: scene.width, height: scene.height } }] } : null,
        getDepthInformation: () => sim.depth ? {
          getDepthInMeters: (u, v) => look((u * 2 - 1) / P[0], (1 - v * 2) / f).d * (1 + (Math.random() - 0.5) * 0.02),
        } : null,
        getHitTestResults: (src) => {
          if (!(src.type === 'plane' ? sim.planes : sim.points)) return [];
          const sight = [src.ray.x / -src.ray.z, src.ray.y / -src.ray.z];
          let { p } = look(...sight);
          // As ARCore does: the wall is reported straight through the box.
          if (src.type === 'plane' && sim.through) p = [sim.x + sight[0] * WALL, sim.y + sight[1] * WALL, -WALL];
          return [{ getPose: () => ({ transform: { matrix: [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, ...p, 1] } }) }];
        },
      }); });
      return s;
    } } });
  window.XRWebGLLayer = class {
    constructor(s, gl) { gl.canvas.width = W; gl.canvas.height = H; gl.canvas.style.cssText = 'position:fixed;inset:0;z-index:-1';
      document.body.append(gl.canvas); this.framebuffer = null; }
    getViewport() { return { x: 0, y: 0, width: W, height: H }; }
  };
  window.XRWebGLBinding = class {
    constructor(s, gl) { this.gl = gl; }
    getCameraImage() {
      const c = scene.getContext('2d'), k = scene.width / W;
      c.fillStyle = '#6d8296'; c.fillRect(0, 0, scene.width, scene.height);
      c.fillStyle = '#d33'; c.fillRect(0, 0, scene.width, 40); // red strip along the top of the screen
      c.fillStyle = '#e9e2d0'; c.beginPath();
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = sim.pixel(x * HALF, y * HALF); c.lineTo(p[0] * k, p[1] * k); }
      c.fill();
      if (!sim.plain) for (const [face, half, D] of [[wallFace, 2.5, WALL], [boxFace, HALF, BOX]]) {
        const [o, r, d] = [[-half, half], [half, half], [-half, -half]].map(([x, y]) => sim.pixel(x, y, D).map((v) => v * k));
        c.setTransform((r[0] - o[0]) / 1024, (r[1] - o[1]) / 1024, (d[0] - o[0]) / 1024, (d[1] - o[1]) / 1024, ...o);
        c.drawImage(face, 0, 0);
        c.resetTransform();
      }
      c.fillStyle = '#d33'; c.fillRect(0, 0, scene.width, 40);
      const gl = this.gl;
      if (tex?.gl !== gl) tex = Object.assign(gl.createTexture(), { gl }); // each session has its own context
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
  const TWO_FEET = /^(1′ 11 7\/8″|2′ 0″|2′ 1\/8″)$/;
  const set = async (v) => { await page.evaluate((o) => Object.assign(sim, o), v); await page.waitForTimeout(100); };
  const mode = (m) => page.waitForSelector(`#overlay[data-mode="${m}"]`, { state: 'attached' });
  const measured = (p) => p.waitForFunction(() => document.getElementById('length').textContent !== '…');
  const slide = async (p) => { for (const x of [-0.04, -0.08, -0.12, -0.16, -0.06, 0.04, 0.12, 0]) { await p.evaluate((x) => { sim.x = x; }, x); await p.waitForTimeout(60); } };
  const take = async () => { await slide(page); await page.click('#shoot'); await mode('still'); await measured(page); };
  const retake = async () => { await page.click('#retake'); await mode('live'); };
  const middle = (i) => page.evaluate((k) => { const r = document.getElementById(`knob${k}`).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, i);
  // Drag line i by its knob until its mark is at a point of the box.
  const drag = async (i, x, y) => {
    const [k, to, up] = [await middle(i), await page.evaluate(([a, b]) => sim.pixel(a, b), [x, y]), await page.getAttribute('#overlay', 'data-up')];
    const off = { top: [0, 120], right: [-120, 0], left: [120, 0] }[up];
    await page.mouse.move(...k);
    await page.mouse.down();
    await page.mouse.move(to[0] + off[0], to[1] + off[1], { steps: 3 });
    await page.mouse.up();
  };

  await shot('home');
  await page.click('#start');
  await page.waitForSelector('body.in-ar', { state: 'attached' }).catch(async () => { throw new Error(`AR did not start: ${await text('support')} ${errors}`); });
  await page.waitForFunction(() => /side to side/.test(document.getElementById('hint').textContent));
  assert.ok(await page.isDisabled('#shoot'), 'the phone must move first');
  await slide(page);
  assert.match(await text('hint'), /whole object/);
  await shot('live');
  await page.mouse.click(200, 400); // a tap anywhere takes the picture
  await mode('still');
  await measured(page);
  assert.equal(await page.evaluate(() => sim.open), 30, 'extra hit tests are closed');
  await shot('still');
  // While dragging, nothing covers the picture.
  const [kx, ky] = await middle(0);
  await page.mouse.move(kx, ky);
  await page.mouse.down();
  await page.waitForTimeout(250);
  await shot('dragging');
  const showing = () => page.evaluate(() => [...document.querySelectorAll('#overlay > button, #overlay > footer, #hint')].filter((e) => e.offsetWidth && getComputedStyle(e).opacity > 0).map((e) => e.id || e.tagName));
  assert.deepEqual(await showing(), []);
  await page.mouse.up();
  await page.waitForTimeout(250);
  assert.ok((await showing()).includes('reading'), 'the controls come back');
  // The phone can now go anywhere: only the picture counts.
  await set({ x: 0 });
  await drag(0, -HALF, 0);
  await shot('one');
  await drag(1, HALF, 0);
  assert.match(await text('length'), TWO_FEET);
  await shot('two');
  // A little past both edges, where the wall behind shows: still measured on the box.
  await drag(0, -HALF - 0.012, 0);
  await drag(1, HALF + 0.012, 0);
  assert.match(await text('length'), /^2′ (7\/8|1|1 1\/8)″$/);
  await drag(0, -HALF, 0);
  await drag(1, HALF, 0);
  await page.click('#flip');
  await page.click('#units');
  assert.match(await text('length'), /^(60|61)\.\d cm$/);
  const downloading = page.waitForEvent('download');
  await page.click('#save');
  assert.match((await downloading).suggestedFilename(), /^ruler-.*\.jpg$/);
  await page.waitForSelector('#saved:not([hidden])');
  await shot('saved');
  const latest = async (name) => {
    const p = await page.evaluate(async () => {
      const { listPhotos } = await import('/src/store.js');
      const [p] = await listPhotos();
      const b = await createImageBitmap(p.image);
      const c = document.createElement('canvas');
      c.width = b.width; c.height = b.height;
      const x = c.getContext('2d');
      x.drawImage(b, 0, 0);
      return { meta: p.meta, w: b.width, h: b.height, top: [...x.getImageData(b.width / 2, 10, 1, 1).data], url: c.toDataURL('image/png') };
    });
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(p.url.split(',')[1], 'base64'));
    return p;
  };
  const photo = await latest('photo');
  assert.ok(photo.top[0] > 180 && photo.top[1] < 90, 'photo is right way up');
  const raw = await page.evaluate(async () => { const { listPhotos } = await import('/src/store.js'); return Array.from(new Uint8Array(await (await listPhotos())[0].image.arrayBuffer()), (b) => String.fromCharCode(b)).join(''); });
  assert.ok(raw.slice(0, 40).includes('{"version"') && raw.includes('"evidence"'), 'measurement data travels in the photo');
  assert.equal(photo.meta.ruler.kind, 'sight');
  fs.writeFileSync(path.join(out, 'saved.jpg'), Buffer.from(raw, 'latin1'));
  assert.ok(photo.meta.pictures.length > 4 && raw.includes('ARR'), 'the pictures travel too');
  assert.equal(photo.meta.ruler.reversed, true);
  assert.equal(photo.meta.camera.projectionMatrix.length, 16);
  await page.click('#flip');
  await page.click('#units');

  // Typing the true length fixes this photo exactly.
  await page.click('#reading');
  await shot('correct');
  await page.fill('#feet', '2');
  await page.fill('#inches', '1');
  await page.click('#correct .primary');
  assert.equal(await text('length'), '2′ 1″');
  assert.ok(!(await text('tolerance')).includes('±'));

  // Only the wall is detected, through the box, and there is no depth map: feature points must save it.
  await retake();
  await set({ through: true, depth: false, plain: true });
  for (const x of [-0.1, -0.2, -0.1, 0, 0.1, 0.2, 0.1, 0]) await set({ x, y: x / 2 });
  await take();
  await drag(0, -HALF, 0);
  await drag(1, HALF, 0);
  assert.match(await text('length'), /^(1′ 11|2′)/);
  assert.match(await text('tolerance'), /6\.\d ft away/);

  // Without detail, surfaces or points, the depth map alone is not trusted.
  await retake();
  await set({ planes: false, points: false, through: false, depth: true, x: 9 }); // the jump clears what was remembered
  await take();
  assert.equal(await text('length'), 'Can’t tell');
  assert.match(await text('hint'), /Retake/);
  assert.ok(await page.isDisabled('#save'));
  await retake();
  await set({ planes: false, points: false, depth: false, plain: false }); // by sight alone from here on

  // Held sideways, either way round: left stays left, and the photo is saved wide.
  for (const [roll, up] of [[Math.PI / 2, 'right'], [-Math.PI / 2, 'left']]) {
    await set({ roll });
    await take();
    assert.equal(await page.getAttribute('#overlay', 'data-up'), up);
    await drag(0, -HALF, 0);
    await drag(1, HALF, 0);
    await shot(`sideways-${up}`);
    assert.match(await text('length'), /^2′ \d/);
    // Four turns come back round, each with the ruler level for that way of holding.
    for (let i = 0; i < 4; i++) {
      await page.click('#turn');
      const [p, q] = [await middle(0), await middle(1)];
      const now = await page.getAttribute('#overlay', 'data-up');
      if (now !== 'bottom') assert.equal(Math.abs(p[0] - q[0]) > Math.abs(p[1] - q[1]), now === 'top');
    }
    await drag(0, -HALF, 0);
    await drag(1, HALF, 0);
    await page.click('#save');
    await page.waitForSelector('#saved:not([hidden])');
    const wide = await latest(`wide-${up}`);
    assert.equal(wide.meta.ruler.kind, 'sight');
    assert.ok(wide.w > wide.h && wide.meta.ruler.a[0] < wide.meta.ruler.b[0], 'sideways photo is saved wide');
    await retake();
  }
  await set({ roll: 0 });

  // Nothing to measure on: say what to do.
  await set({ planes: false, points: false, depth: false, x: 9 });
  await page.waitForFunction(() => /side to side/.test(document.getElementById('hint').textContent));
  assert.ok(await page.isDisabled('#shoot'));
  await set({ tracking: false });
  assert.match(await text('hint'), /Move slowly/);
  await page.click('#exit');
  await page.waitForSelector('#gallery article');
  await shot('gallery');

  // A room: no ruler, each photo saves itself, and the next wall needs its own slide.
  await set({ tracking: true, planes: false, points: false, depth: false, plain: false, x: 0, roll: 0 });
  await page.click('#startRoom');
  await page.waitForFunction(() => /Face a wall/.test(document.getElementById('hint').textContent));
  assert.ok(await page.isHidden('#done'));
  for (let wall = 1; wall <= 2; wall++) {
    await slide(page);
    await set({ x: -0.1 });
    await page.waitForFunction(() => !document.getElementById('shoot').disabled);
    if (wall === 1) await shot('room-live');
    await page.click('#shoot');
    await page.waitForFunction((n) => document.getElementById('done').textContent === `Done · ${n}`, wall);
    await mode('live');
    await page.waitForFunction((n) => document.getElementById('hint').textContent === `Photo ${n} saved`, wall);
    await page.waitForFunction(() => /next wall/.test(document.getElementById('hint').textContent));
    assert.ok(await page.isDisabled('#shoot'), 'the next wall needs a new slide');
  }
  await shot('room-next');
  await page.click('#done');
  await page.waitForSelector('#gallery .room img');
  await shot('room-card');
  assert.match(await page.textContent('#gallery .room b'), /2 photos/);
  const walls = await page.evaluate(async () => { const { listPhotos } = await import('/src/store.js'); return (await listPhotos()).filter((p) => p.meta.room).map((p) => p.meta); });
  assert.equal(new Set(walls.map((w) => w.room.id)).size, 1);
  assert.deepEqual(walls.map((w) => w.room.wall), [2, 1]);
  assert.ok(walls.every((w) => !w.ruler && w.pictures.length > 4 && w.evidence.sightCount > 25), 'no ruler, but the measurement data');
  // Measuring one thing still has its ruler afterwards.
  await page.click('#start');
  await take();
  assert.ok(await page.isVisible('#reading'));
  await page.click('#exit');

  // Phones that turn the AR view itself: a wide screen, with everything level and within reach.
  const wide = await context.newPage();
  await wide.setViewportSize({ width: 915, height: 412 });
  await wide.addInitScript(fakePhone);
  await wide.goto(page.url());
  await wide.click('#start');
  await wide.waitForSelector('body.in-ar', { state: 'attached' });
  await slide(wide);
  await wide.click('#shoot');
  await wide.waitForSelector('#overlay[data-mode="still"][data-up="top"]', { state: 'attached' });
  await measured(wide);
  await wide.screenshot({ path: path.join(out, 'wide-view.png') });
  const reach = await wide.evaluate(() => ['knob0', 'knob1', 'retake', 'save', 'flip'].map((id) => {
    const r = document.getElementById(id).getBoundingClientRect();
    const seen = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2).filter((e) => e.id !== 'picture')[0];
    return r.top >= 0 && r.bottom <= innerHeight && seen.id === id;
  }));
  assert.ok(reach.every(Boolean), 'controls fit a wide screen');
  assert.deepEqual(errors, []);
  console.log('e2e passed; screenshots in', out);
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
