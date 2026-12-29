// Measuring in photos already taken: any photo with a door of known size in it, and one saved by the ruler.
// The photos are drawn by a made-up camera that looks at the wall from the side.
const { start, server, out, PHONE } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
/** In the page: a photo of a wall with a door (32 × 80), trim (3.5) and a closet, 30 inches of bare wall between them. */
async function wallPhoto() {
  const { norm, cross, dot, sub } = await import('/src/math.js'), IN = 0.0254, W = 1500, H = 2000;
  const eye = [0.7, 0.1, 3.2], z = norm(sub(eye, [0.1, 0, 0])), x = norm(cross([0, 1, 0], z)), y = cross(z, x), P = [2, 0, 0, 0, 0, 1.5, 0, 0, 0, 0, -1, -1, 0, 0, -0.02, 0];
  const see = (X, Y) => { const d = sub([X * IN, Y * IN, 0], eye), depth = -dot(z, d); return [P[0] * dot(x, d) / depth, P[5] * dot(y, d) / depth, depth]; };
  const at = (X, Y) => { const [a, b] = see(X, Y); return [(a + 1) / 2, (1 - b) / 2]; };
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d'); g.fillStyle = '#d8d2c6'; g.fillRect(0, 0, W, H);
  const box = (l, r, b, t, color) => { g.fillStyle = color; g.beginPath(); for (const p of [[l, b], [r, b], [r, t], [l, t]]) { const [u, v] = at(...p); g.lineTo(u * W, v * H); } g.fill(); };
  box(-22, 17 + 3.5 + 32 + 3.5, -60, -43, '#8a6a4a'); // floor line, for looks
  box(-60, -13, -43, 40.5, '#ffffff'); box(-60, -16.5, -43, 37, '#7a8b99'); // closet and its trim, up to -13
  box(17, 56, -43, 40.5, '#ffffff'); box(20.5, 52.5, -43, 37, '#9c7b5a'); // door 20.5..52.5 and its trim from 17
  const blob = await new Promise((done) => { c.toBlob(done, 'image/jpeg', 0.92); });
  const sight = []; for (let i = 0; i < 150; i++) { const X = i % 2 ? 17 + (i * 7) % 36 : -14 - (i * 5) % 25, Y = -40 + (i * 13) % 78, [a, b, d] = see(X, Y); if (Math.abs(a) < 0.98 && Math.abs(b) < 0.98) sight.push([a, b, d]); }
  const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
  const meta = { version: 2, takenAt: '2027-01-01T00:00:00.000Z', up: [0, 1], scale: 1, camera: { width: W, height: H, projectionMatrix: P, viewMatrix: view }, evidence: { sight, planes: [], positions: [[eye[0] + 0.2, eye[1], eye[2]]], anchor: 1 } };
  window.made = { blob, meta };
  return { bytes: [...new Uint8Array(await blob.arrayBuffer())], door: [at(20.5, 37), at(52.5, 37), at(52.5, -43), at(20.5, -43)], gap: [at(-13, 0), at(17, 0)], trim: [at(17, 0), at(20.5, 0)] };
}
const errors = [];
(async () => {
  const { base, browser } = await start();
  await Promise.all([['phone', { viewport: { width: 412, height: 860 }, userAgent: PHONE, hasTouch: true }], ['pc', { viewport: { width: 1200, height: 760 } }]].map(async ([name, options]) => {
    const c = await browser.newContext({ ...options, serviceWorkers: 'block' }), p = await c.newPage(), shot = (n) => p.screenshot({ path: path.join(out, `photo-${name}-${n}.png`) }); p.setDefaultTimeout(12000); p.on('pageerror', (e) => errors.push(e.stack));
    await p.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.roomQuality = '0.12'; localStorage.noAR = '1'; localStorage.roomTip = '1'; });
    const inches = async () => { const t = (await p.textContent('.ip-length b')).trim(), m = t.match(/^(?:(\d+)′ )?(?:(\d+)(?: |″|$))?(?:(\d+)\/(\d+)″)?$/); assert.ok(m, t); return 12 * (m[1] ?? 0) + Number(m[2] ?? 0) + (m[3] ? m[3] / m[4] : 0); };
    // Puts mark i on a place of the photo by dragging its grip.
    const put = async (i, [x, y]) => {
      for (let n = 0; n < 8; n++) { // like a person: look, and nudge it again
      const [grip, by] = await p.evaluate(([i, x, y]) => {
        const g = document.querySelectorAll('.ip-grip')[i].getBoundingClientRect(), pic = document.querySelector('.ip-pic').getBoundingClientRect(), d = document.querySelectorAll('.ip-lines .ip-thin')[i].getAttribute('d').match(/-?[\d.]+/g).map(Number), a = document.querySelector('.ip-area').getBoundingClientRect();
        return [[Math.round(g.x + g.width / 2), Math.round(g.y + g.height / 2)], [pic.x + x * pic.width - a.x - d[0], pic.y + y * pic.height - a.y - d[1]]];
      }, [i, x, y]);
      if (Math.hypot(...by) < 0.6) return; await p.mouse.move(...grip); await p.mouse.down(); await p.mouse.move(grip[0] + by[0] / 2, grip[1] + by[1] / 2); await p.mouse.move(grip[0] + by[0], grip[1] + by[1]); if (i === 1 && !n) await shot('dragging'); await p.mouse.up();
      }
    };
    // Off by no more than the app itself says it may be, and that is no more than `most`.
    const near = async (n, most) => { const v = await inches(), t = (await p.textContent('.ip-length small')).match(/^±(?:(\d+)′ )?(\d+)?(?: ?(\d)\/(\d))?″$/), off = Number(t[2] ?? 0) + (t[3] ? t[3] / t[4] : 0); console.log(`${name}: ${v} ± ${off} for ${n}`); assert.ok(Math.abs(v - n) <= off + 0.07 && off <= most && !t[1], `${name}: ${v} ± ${off} instead of ${n}`); };

    // On the ruler's page, with any photo: first the door, then the gap.
    await p.goto(`${base}ruler.html`); const made = await p.evaluate(wallPhoto), file = { name: 'wall.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(made.bytes) };
    await shot('home'); await p.click('#inPhoto'); await shot('choose'); await p.setInputFiles('.in-photo input[type=file]', file); await p.waitForSelector('.in-photo[data-stage=corners]'); await shot('corners');
    await p.click('[data-a=next]'); assert.match(await p.textContent('.ip-foot .ip-oops'), /width first/);
    for (const [i, at] of made.door.entries()) await put(i, at); await p.fill('.ip-size input', '32'); await shot('door'); await p.click('[data-a=next]'); await p.waitForSelector('.in-photo[data-stage=ends]');
    for (const [i, at] of made.gap.entries()) await put(i, at); await near(30, 2); await shot('gap');
    for (let n = 0; n < 3; n++) await p.click('[data-a=closer]'); for (const [i, at] of made.trim.entries()) await put(i, at); await near(3.5, 0.5); await shot('trim');
    const before = await inches(); await p.locator('.ip-grip').nth(1).focus(); for (let n = 0; n < 8; n++) await p.keyboard.press('ArrowRight'); assert.ok(await inches() > before, 'arrow keys move an end');
    await p.click('[data-a=use]'); assert.equal(await p.locator('.in-photo').count(), 0);

    // A photo saved by the ruler needs no corners. A file that is no picture is refused in words.
    await p.evaluate(async () => { const { savePhoto } = await import('/src/store.js'); await savePhoto({ id: made.meta.takenAt, image: made.blob, clean: made.blob, meta: made.meta }); });
    await p.reload(); await p.click('#photos summary'); await shot('gallery'); await p.click('#gallery .measure'); await p.waitForSelector('.in-photo[data-stage=ends]');
    for (const [i, at] of made.gap.entries()) await put(i, at); await near(30, 2); await shot('own');
    await p.click('[data-a=known]'); await p.waitForSelector('.in-photo[data-stage=corners]'); await p.click('[data-a=back]'); await near(30, 2); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.in-photo'));
    await p.click('#inPhoto'); await p.setInputFiles('.in-photo input[type=file]', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture') }); await p.waitForFunction(() => /can’t be opened/.test(document.querySelector('.ip-oops').textContent)); await p.click('[data-a=back]');

    // From a room: the number goes into the sheet, and the room follows once it is used.
    const link = await p.evaluate(async () => {
      const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js');
      return toLink(makeRoom({ name: 'Test', size: { w: 160, d: 150, h: 96 }, bed: null, things: [], openings: [{ kind: 'closet', wall: 2, at: 12, width: 48, bottom: 0, top: 80, plain: true }, { kind: 'door', wall: 2, at: 100, width: 32, bottom: 0, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } }));
    });
    await p.goto('about:blank'); await p.goto(`${base}?own${link}`); await p.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await p.click('[data-do=move]'); await p.locator('.opening.door .touch').click(); await p.waitForTimeout(300);
    const between = p.locator('[data-bare]'); for (let n = 0; n < await between.count(); n++) { await between.nth(n).click(); if (/between/.test(await p.textContent('#sheet h2'))) break; await p.click('[data-do=closeSheet]'); }
    await shot('sheet'); await p.click('[data-do=barePhoto]'); await p.waitForSelector('.ip-saved img'); await shot('saved'); await p.click('.ip-saved button'); await p.waitForSelector('.in-photo[data-stage=ends]');
    for (const [i, at] of made.gap.entries()) await put(i, at); await p.click('[data-a=use]'); assert.match(await p.locator('.count', { hasText: 'Bare wall' }).innerText(), /~(30½?|29½)″/);
    await p.click('[data-do=trimPhoto]'); await p.click('[data-a=same]'); await p.waitForSelector('.in-photo[data-stage=ends]'); await p.click('[data-a=closer]'); await p.click('[data-a=closer]'); for (const [i, at] of made.trim.entries()) await put(i, at); await p.click('[data-a=use]');
    assert.match(await p.locator('.count', { hasText: 'trim' }).innerText(), /~3(¼|½|¾)″/); await shot('filled'); await p.click('[data-do=useBare]'); await p.waitForTimeout(300); await p.click('[data-do=planDone]'); await p.waitForTimeout(600);
    const r = (await p.evaluate(async () => (await import('/src/room/keep.js')).listRooms()))[0], [a, b] = r.openings; assert.ok(a.trimPhoto && b.trimPhoto && a.afterPhoto && b.beforePhoto, 'kept as estimates'); assert.ok(Math.abs(r.casing - 3.5) <= 0.25); assert.ok(Math.abs(b.at - a.at - a.width - 2 * r.casing - 30) <= 0.5, JSON.stringify(r.openings));
    // A photo from elsewhere: the door's size is already known from the room.
    await p.click('[data-do=move]'); await p.locator('.opening.door .touch').click(); await p.waitForTimeout(300); await p.locator('[data-bare]').first().click(); await p.click('[data-do=barePhoto]'); await p.setInputFiles('.in-photo input[type=file]', file); await p.waitForSelector('.in-photo[data-stage=corners]'); assert.match(await p.inputValue('.ip-size input >> nth=0'), /32|48/); await shot('from-room');
    await p.click('[data-a=back]'); await p.click('[data-a=back]'); assert.ok(await p.isVisible('#sheet [data-do=useBare]')); await c.close();
  }));
  assert.deepEqual(errors, []); await browser.close(); server.close(); console.log('ok: measuring in photos');
})().catch((e) => { console.error(e, errors); process.exit(1); });
