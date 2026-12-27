// Room Ideas in a real browser, on a pretend phone: scan a room of known size, then design it, share it and bring it back.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '..'), out = process.env.SHOTS || path.join(require('os').tmpdir(), 'room-ideas-shots');
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => {
  let f = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (f === '/') f = '/index.html'; f = path.join(root, f);
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
});

const PHONE = 'Mozilla/5.0 (Linux; Android 15; Pixel) Chrome/150 Mobile';
function fakePhone() {
  // Stands 1.45 m above the floor of a turned room, 3.9 by 3.4 by 2.44 m.
  const T = 0.4, W = 3.9, D = 3.4, H = 2.44, EYE = 1.45;
  const world = (x, y, up) => [Math.cos(T) * (x - 1.8) - Math.sin(T) * (y - 1.5), up - EYE, -(Math.sin(T) * (x - 1.8) + Math.cos(T) * (y - 1.5))];
  const sim = window.sim = { dir: [0, -0.7, -0.7], W, D, H, tracking: true, aim: (x, y, up) => { const p = world(x, y, up), l = Math.hypot(...p); sim.dir = p.map((v) => v / l); } };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  const pose = () => { const z = sim.dir.map((v) => -v), x = unit(cross([0, 1, 0], z)), y = cross(z, x); return { matrix: [...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1], inverse: { matrix: [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, 0, 0, 0, 1] } }; };
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  window.XRWebGLLayer = class { constructor() { this.framebuffer = null; } };
  const f = 1 / Math.tan(0.6), P = [f * innerHeight / innerWidth, 0, 0, 0, 0, f, 0, 0, 0, 0, -1, -1, 0, 0, -0.02, 0];
  if (location.protocol === 'about:') return;
  if (!localStorage.noAR) Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => {
    const s = new EventTarget(); let done = false; s.renderState = {};
    s.updateRenderState = (r) => Object.assign(s.renderState, r); s.requestReferenceSpace = async (t) => ({ t }); s.requestHitTestSource = async () => ({});
    s.end = async () => { done = true; s.dispatchEvent(new Event('end')); };
    s.requestAnimationFrame = (cb) => requestAnimationFrame((t) => { if (!done) cb(t, {
      getViewerPose: () => (sim.tracking ? { views: [{ projectionMatrix: P, transform: pose() }] } : null),
      getHitTestResults: () => (sim.dir[1] < -0.2 ? [{ getPose: () => { const k = -EYE / sim.dir[1]; return { transform: { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...sim.dir.map((v) => v * k), 1] } }; } }] : []),
    }); });
    return s;
  } } });
  localStorage.roomQuality ??= '0.06';
  window.sent = []; navigator.canShare = () => true; navigator.share = async (d) => { sent.push({ ...d, files: d.files?.map((x) => ({ name: x.name, size: x.size, type: x.type })) }); if (d.files) window.lastFile = d.files[0]; };
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [], context = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, userAgent: PHONE, permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addInitScript(fakePhone);
  const page = await context.newPage(); page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => errors.push(e.stack)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = (n) => page.screenshot({ path: path.join(out, `room-${n}.png`) }), click = (s, o) => page.click(s, o), text = (s) => page.textContent(s), wait = (ms) => page.waitForTimeout(ms);
  const load = async (url = base) => { await page.goto('about:blank'); await page.goto(url); await page.waitForSelector('html[data-ready]', { state: 'attached' }); };
  const rooms = () => page.evaluate(async () => (await import('/src/room/keep.js')).listRooms());
  const ready = async () => { await page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await wait(700); };
  const mark = async (x, y, up) => { await page.evaluate((p) => sim.aim(...p), [x, y, up]); await wait(420); await page.mouse.click(206, 500); await wait(60); };
  const at = (s) => page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, s);

  try {
    // ---- scan ----
    await load(); assert.deepEqual(await rooms(), []); await shot('home');
    await click('[data-do=scan]'); await page.waitForSelector('#scan .step:not([hidden])'); await shot('scan-1'); await click('.step [data-do=ok]');
    await page.waitForFunction(() => /How high/.test(document.querySelector('.step h2').textContent)); await click('.step [data-do=ok]');
    const { W, D, H } = await page.evaluate(() => ({ W: sim.W, D: sim.D, H: sim.H }));
    await mark(2, D, H); assert.match(await text('.oops'), /Aim lower/, 'the ceiling is not the floor');
    await mark(2, D, 0); await mark(2, D, 1); assert.match(await text('.oops'), /Aim at the ceiling/);
    await page.evaluate((p) => sim.aim(...p), [2, D, H]); await wait(200); await shot('scan-height');
    await mark(2, D, H); await click('.step [data-do=ok]');
    await mark(0, D, H); await mark(0.1, D, H); assert.match(await text('.oops'), /same corner/); await mark(W, D, H); await page.evaluate((p) => sim.aim(...p), [W, 0.6, H]); await wait(200); await shot('scan-corner');
    await click('#scan .undo'); assert.match(await text('.hint'), /2 of 4/); await mark(W, D, H); await mark(W, 0, H); await mark(0, 0, H); await click('.step [data-do=ok]');
    await click('[data-kind=door]'); await mark(W, 0.3, 2.03); await mark(W, 1.1, 2.03);
    await click('[data-kind=window]'); await mark(0, 1, 2.1); await page.evaluate((p) => sim.aim(...p), [0, 2.1, 1]); await wait(200); await shot('scan-window'); await mark(0, 2.1, 1);
    assert.match(await text('.hint'), /2 marked/); await click('.kinds [data-do=done]');
    await page.waitForSelector('#plan:not([hidden])'); await shot('plan-check'); await click('[data-do=planDone]');
    // ---- questions ----
    await page.fill('#roomName', 'Our place: upstairs'); await click('#askNext'); await click('[data-bed=queen]'); await click('#askNext'); await click('[data-more="thing.tall"]'); await click('#askNext');
    // Measure the tall dresser, 1.06 m wide, 0.48 deep and 1.32 high: too high to look down on, so its back is marked at the floor.
    const measure = async (name, h, up) => { await click(`[data-measure=${name}]`); await click('.step [data-do=ok]'); await page.waitForFunction(() => /Now the/.test(document.querySelector('.step h2').textContent)); await shot(`piece-${name}`); await click('.step [data-do=ok]'); await mark(0.6, 2.5, 0); await mark(1.66, 2.5, 0); await mark(1.66, 2.5, h); assert.match(await text('.hint'), up ? /on top/ : /at the floor/); await page.evaluate((p) => sim.aim(...p), [1.66, 2.98, up ? h : 0]); await wait(250); await shot(`piece-${name}-2`); await mark(1.66, 2.98, up ? h : 0); await wait(200); };
    await measure("tall", 1.32, false); await measure("low", 0.76, true); await shot('sizes'); await click('[data-type=nightstand]'); await click('[data-less="piece.nightstand.w"]'); await click('#askNext'); await shot('now'); await click('#askNext'); await ready();
    let [room] = await rooms(); const near = (a, b, t = 1) => assert.ok(Math.abs(a - b) <= t, `${a} is not ${b}`);
    near(room.size.w, W / 0.0254); near(room.size.d, D / 0.0254); near(room.size.h, H / 0.0254);
    const [door, win] = room.openings; near(door.width, 0.8 / 0.0254); near(door.top, 2.03 / 0.0254); near(win.width, 1.1 / 0.0254); near(win.bottom, 1 / 0.0254); assert.equal(Math.abs(door.wall - win.wall), 2, 'they are on opposite walls');
    assert.deepEqual(room.keep, ['walls', 'floor', 'wood']); assert.equal(room.items.length, 5);
    const dims = (k) => { const i = room.items.find((q) => q.kind === k); return [i.w, i.d, i.h]; }; assert.deepEqual([dims('tall'), dims('low')], [[42, 19, 52], [42, 19, 30]]); assert.ok(dims('nightstand')[0] <= 21);
    // ---- design ----
    await page.waitForFunction(() => document.querySelectorAll('.look').length > 10); await shot('studio');
    await page.mouse.click(206, 380); await page.waitForSelector('[data-do=closeSlot]'); await shot('tapped'); const chosen = page.locator('#panel .chip[data-choice]').nth(4), id = await chosen.getAttribute('data-choice'), slot = await chosen.getAttribute('data-slot');
    await chosen.click(); await wait(300); [room] = await rooms(); assert.equal(room.set[slot], id); await click('[data-do=undo]'); await wait(200); [room] = await rooms(); assert.notEqual(room.set[slot], id); await click('[data-do=closeSlot]');
    await click('[data-look="look.cocoon"]'); await wait(300); [room] = await rooms(); assert.equal(room.set.walls, 'cream', 'the walls are not repainted');
    await click('#panel [data-keep=walls]'); await click('[data-look="look.cocoon"]'); await wait(300); [room] = await rooms(); assert.notEqual(room.set.walls, 'cream'); await click('#panel [data-keep=walls]'); await wait(300); [room] = await rooms(); assert.equal(room.set.walls, 'cream', 'and come back');
    await click('[data-do=surprise]'); await click('.top [data-do=day]'); await wait(1500); await shot('day'); await click('.top [data-do=day]'); await click('.top [data-do=stand]');
    await click('[data-do=ideas]'); await page.waitForFunction(() => /Saved \(1\)/.test(document.querySelector('#panel').textContent));
    // ---- moving things: the bed goes against another wall, and its nightstands go along ----
    await click('[data-do=move]'); const bed = (await rooms())[0].items.find((i) => i.kind === 'bed'), from = await at(`[data-item="${bed.id}"]`), to = await page.evaluate(() => { const r = document.querySelector('#floor .floor').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(to[0] + 5, to[1] + 5, { steps: 4 }); await shot('dragging'); await page.mouse.up(); await click('#tools [data-do=turn]'); await click('#floor', { position: { x: 5, y: 5 } }); await page.waitForSelector('[data-do=layout]', { timeout: 3000 }).catch(async (e) => { await shot('stuck'); throw new Error(`${await text('#tools')} ${e.message}`); }); await click('[data-do=layout]'); assert.match(await text('#fits'), /fits|walk/i);
    // Zooming in and out, by button, wheel and two fingers. A pinch that starts on a piece does not move it.
    const box = () => page.evaluate(() => document.querySelector('#floor').getAttribute('viewBox').split(' ').map(Number)), full = await box(), places = () => page.evaluate(() => [...document.querySelectorAll('#floor .item > rect:first-child')].map((r) => r.getAttribute('x') + r.getAttribute('y')).join()), stood = await places();
    await click('#plan [data-do=closer]'); near(full[2] / (await box())[2], 1.35, 0.01); await click('#plan [data-do=farther]'); assert.deepEqual(await box(), full);
    const [bx, by] = await at('#floor .item'), cdp = await context.newCDPSession(page), touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
    await touch('touchStart', [bx, by]); await touch('touchMove', [bx, by + 14]); await touch('touchStart', [bx, by + 14], [bx + 40, by + 14]); await touch('touchMove', [bx - 30, by + 14], [bx + 70, by + 14]); await touch('touchEnd'); await wait(100); const close = await box(); near(full[2] / close[2], 2.5, 0.05); assert.equal(await places(), stood); await shot('plan-close');
    await page.mouse.move(206, 400); await page.mouse.wheel(0, 900); await wait(100); assert.deepEqual(await box(), full);
    await click('[data-do=add]'); await click('[data-add=plant]'); await shot('added'); await click('[data-do=planDone]'); await wait(400); [room] = await rooms(); assert.equal(room.items.length, 6);
    // ---- ask Claude, and open its answer ----
    await click('[data-do=ai]'); await click('[data-word=Cozier]'); await wait(500); await click('[data-do=aiSend]'); await wait(200);
    const asked = await page.evaluate(() => sent.at(-1)); assert.equal(asked.files[0].type, 'image/jpeg'); assert.ok(asked.files[0].size > 5000); assert.match(asked.text, /Cozier/); assert.match(asked.text, /don’t want to paint the whole room/); assert.ok(!/keep\.|undefined/.test(asked.text)); fs.writeFileSync(path.join(out, 'question.txt'), asked.text);
    const answer = `${base}#ideas=Quiet_harbor:cream.vineblue.linen-8fa3b8.${room.set.bedding}.navyedge.${room.set.lamps}.${room.set.light}.none.white/Second_one:clay.same.linen.${room.set.bedding}.navyedge.${room.set.lamps}.${room.set.light}.none.white`;
    await page.evaluate((t) => navigator.clipboard.writeText(`Try these: ${t}`), answer); await click('dialog [data-do=paste]'); await wait(300); [room] = await rooms(); assert.equal(room.set.feature, 'vineblue'); assert.equal(room.set.curtains, 'linen-8fa3b8'); await click('[data-look="fresh.1"]'); await wait(200); [room] = await rooms(); assert.deepEqual([room.set.walls, room.set.feature], ['cream', 'limeclay']); await shot('ideas');
    // ---- sharing ----
    await click('.top [data-do=share]'); await click('[data-do=sendPicture]'); await click('[data-do=sendNow]'); await wait(200); assert.equal(await page.evaluate(() => sent.at(-1).files[0].name), 'my-room.jpg');
    fs.writeFileSync(path.join(out, 'sent.jpg'), Buffer.from(await page.evaluate(async () => { const b = new Uint8Array(await lastFile.arrayBuffer()); let s = ''; for (const c of b) s += String.fromCharCode(c); return btoa(s); }), 'base64'));
    await click('.top [data-do=share]'); await click('[data-do=shop]'); assert.match(await text('#sheet'), /Curtains/); assert.doesNotMatch(await text('#sheet'), /undefined|NaN/); await click('[data-do=closeSheet]');
    await click('.top [data-do=share]'); await click('[data-do=sendRoom]'); await wait(300); const link = await page.evaluate(() => sent.at(-1).url); assert.ok(link.length < 4000, `link is ${link.length} long`);
    // The other phone.
    const other = await browser.newContext({ viewport: { width: 412, height: 860 }, userAgent: PHONE }); await other.addInitScript(fakePhone); const two = await other.newPage(); two.on('pageerror', (e) => errors.push(e.stack)); await two.goto(link); await two.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); assert.equal(new URL(two.url()).hash, '');
    await two.click('[data-look="look.meadow"]'); await two.click('[data-do=ideas]'); await two.waitForTimeout(500); await two.click('[data-do=ideas]'); await two.click('dialog [data-do=sendRoom]'); await two.waitForTimeout(300); const picks = await two.evaluate(() => sent.at(-1).url); assert.match(picks, /#pick=/); await other.close();
    await load(picks); await ready(); assert.match(await text('#sheet'), /Loved/); await shot('picks'); [room] = await rooms(); assert.ok(room.saved.length >= 2); assert.equal(room.saved.filter((i) => i.loved).length, 1); await click('[data-do=closeSheet]');
    // ---- home, backup, delete, bring back ----
    await click('.top [data-do=leave]'); await page.waitForSelector('.room'); await shot('home-room'); await click('summary'); await click('[data-do=backup]'); await wait(200); const saved = await page.evaluate(() => lastFile.text());
    // A folder for the app, and one in it for each room.
    await page.evaluate(() => { window.showDirectoryPicker = () => navigator.storage.getDirectory(); }); await click('[data-do=folders]'); await page.waitForFunction(() => /Saved in your/.test(document.querySelector('#toast').textContent));
    const tree = await page.evaluate(async () => { const walk = async (d, at) => { const l = []; for await (const [n, h] of d.entries()) l.push(...(h.kind === 'file' ? [`${at}${n}`] : await walk(h, `${at}${n}/`))); return l; }; return walk(await navigator.storage.getDirectory(), ''); });
    assert.ok(tree.includes('Room Ideas/Backup of all rooms.txt') && tree.includes('Room Ideas/Our place upstairs/Shopping list.txt') && tree.some((f) => /^Room Ideas\/Our place upstairs\/Idea 1 - .*\.jpg$/.test(f)), tree.join());
    // It knows that folder from now on, and can bring the rooms back from it.
    await page.evaluate(() => { window.showDirectoryPicker = () => { throw new Error('asked again'); }; }); await click('[data-do=folders]'); await wait(400); assert.match(await text('[data-do=folders]'), /Up to date/);
    await click('.bin'); await click('[data-really]'); await page.waitForSelector('.hero'); await click('[data-do=restore]'); await click('[data-do=fromFolder]'); await page.waitForSelector('.room'); assert.equal((await rooms())[0].name, 'Our place: upstairs');
    await click('.bin'); await click('[data-really]'); await page.waitForSelector('.hero'); assert.deepEqual(await rooms(), []);
    await page.setInputFiles('#file', { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }); await wait(200); assert.match(await text('#toast'), /isn’t a Room Ideas backup/);
    await page.setInputFiles('#file', { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from(saved) }); await page.waitForSelector('.room'); assert.equal((await rooms())[0].saved.length, room.saved.length);
    // ---- Android's back button ----
    await click('.room > button'); await ready(); await click('[data-do=move]'); await page.goBack(); await page.waitForSelector('#studio:not([hidden])'); await page.goBack(); await page.waitForSelector('#home:not([hidden])');
    // ---- without AR ----
    await page.evaluate(() => { localStorage.noAR = 1; }); await load(); assert.equal(await page.locator('[data-do=scan]').count(), 0); await click('[data-do=type]'); await click('[data-more="size.w"]'); await click('#askNext'); await click('[data-do=planDone]'); await click('[data-name="Guest room"]'); for (let i = 0; i < 5; i++) await click('#askNext'); await ready(); assert.equal((await rooms()).length, 2);
    await page.setViewportSize({ width: 860, height: 412 }); await wait(700); await shot('sideways');
    // Every file the app needs is kept for use without a connection.
    const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'); for (const f of fs.readdirSync(path.join(root, 'src/room'))) assert.ok(sw.includes(`'${f.replace('.js', '')}'`), `${f} is missing from sw.js`);
    assert.deepEqual(errors, []); console.log('ok: room ideas');
  } catch (e) { await shot('failed').catch(() => {}); console.error(errors.join('\n')); throw e; } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
