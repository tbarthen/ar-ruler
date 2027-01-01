// Measuring in photos of the room: the app finds where a drawn photo was taken, lays the tape, and the room takes the sizes.
const { tool, start, server, out, PHONE } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
/** In the page: a photo of a wall with a door (32), 28 inches of bare wall, a closet (50) and a dresser of 38 × 20 × 34. */
async function draw() {
  const { camera, cornersOf, feetOf } = await import('/src/room/sight.js'), W = 1800, H = 1350, real = { size: { w: 140, d: 150, h: 96 }, openings: [] }, t = 2.6;
  const cam = camera({ x: 66, y: 30, z: 62, yaw: 0.05, pitch: -0.2, roll: 0.01, f: 1290, w: W, h: H }), c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d');
  const poly = (pts, color) => { g.fillStyle = color; g.beginPath(); for (const p of pts) { const q = cam.see(p); if (!q) return; g.lineTo(...q); } g.fill(); }, wall = (a, b, z0, z1, color) => poly([[a, 150, z1], [b, 150, z1], [b, 150, z0], [a, 150, z0]], color);
  g.fillStyle = '#b98d5f'; g.fillRect(0, 0, W, H); wall(0, 140, 0, 96, '#ded6c8'); poly([[0, 150, 0], [0, 150, 96], [0, 45, 96], [0, 45, 0]], '#cfc6b6'); poly([[140, 150, 0], [140, 150, 96], [140, 45, 96], [140, 45, 0]], '#d5ccbd'); poly([[0, 150, 96], [140, 150, 96], [140, 60, 96], [0, 60, 96]], '#f3f0ea');
  const door = { wall: 2, at: 10, width: 32, bottom: 0, top: 80 }, closet = { wall: 2, at: 10 + 32 + 2 * t + 28, width: 50, bottom: 0, top: 80 };
  for (const [o, color] of [[door, '#a98d6d'], [closet, '#7e8f9c']]) { wall(o.at - t, o.at + o.width + t, 0, o.top + t, '#ffffff'); wall(o.at, o.at + o.width, 0, o.top, color); }
  const box = { x: 62, y: 149, turn: 2, w: 38, d: 20, h: 34 }, f = feetOf(box), at = (i, z) => [...f[i], z]; poly([0, 1, 2, 3].map((i) => at(i, 34)), '#6b4a3a'); poly([at(1, 0), at(2, 0), at(2, 34), at(1, 34)], '#33211a'); poly([at(3, 0), at(0, 0), at(0, 34), at(3, 34)], '#33211a'); poly([at(0, 0), at(1, 0), at(1, 34), at(0, 34)], '#4a3026');
  const unit = (p) => { const [x, y] = cam.see(p); return [x / W, y / H]; }, blob = await new Promise((done) => { c.toBlob(done, 'image/jpeg', 0.92); });
  const x = f.flatMap((q) => [unit([...q, 0]), unit([...q, 34])]), all = [0, 1].map((k) => x.map((q) => q[k]));
  return { bytes: [...new Uint8Array(await blob.arrayBuffer())], door: unit([26, 150, 45]), closet: unit([95, 150, 50]), bare: unit([58, 150, 65]), dresser: unit([62, 129, 18]), feet: [unit(at(0, 0)), unit(at(1, 0))], box: [Math.min(...all[0]), Math.min(...all[1]), Math.max(...all[0]), Math.max(...all[1])] };
}
const errors = [];
(async () => {
  const { base, browser } = await start();
  await Promise.all([['phone', { viewport: { width: 412, height: 860 }, userAgent: PHONE, hasTouch: true }], ['pc', { viewport: { width: 1200, height: 760 } }]].map(async ([name, options]) => {
    const c = await browser.newContext({ ...options, serviceWorkers: 'block' }), p = await c.newPage(), shot = (n) => p.screenshot({ path: path.join(out, `look-${name}-${n}.png`) }); p.setDefaultTimeout(15000); p.on('pageerror', (e) => errors.push(e.stack));
    await p.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.roomQuality = '0.06'; localStorage.noAR = '1'; localStorage.roomTip = '1'; });
    const saved = async () => (await p.evaluate(async () => (await import('/src/room/keep.js')).listRooms()))[0], near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${name}, ${m}: ${a} is not ${b}`), inches = async () => Number((await p.textContent('.ip-length b')).match(/^~(\d+)″$/)[1]);
    const place = (q) => p.evaluate(([x, y]) => { const r = document.querySelector('.ip-pic').getBoundingClientRect(); return [r.x + x * r.width, r.y + y * r.height]; }, q), tap = async (q) => p.mouse.click(...await place(q)), pick = (text) => p.locator('.ip-foot button', { hasText: text }).first().click();
    await p.goto(base); const photo = await p.evaluate(draw), file = { name: 'room.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(photo.bytes) };
    const link = await p.evaluate(async () => {
      const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js');
      return toLink(makeRoom({ name: 'Test', size: { w: 140, d: 150, h: 96 }, things: ['nightstand', 'low'], openings: [{ kind: 'door', wall: 2, at: 10, width: 32, bottom: 0, top: 80 }, { kind: 'closet', wall: 2, at: 79, width: 48, bottom: 0, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } }));
    });
    await p.goto('about:blank'); await p.goto(`${base}?own${link}`); await p.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); const before = await saved();

    // The app finds the door by itself; its width is typed once, and stays the person's own.
    await tool(p, '#looking'); await p.waitForSelector('[data-a=pick]'); assert.equal(await p.locator('[data-a=take]').count(), name === 'phone' ? 1 : 0); await shot('choose'); await p.setInputFiles('#lookPick', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no') }); await p.waitForFunction(() => /can’t be opened/.test(document.querySelector('.ip-oops').textContent));
    await p.setInputFiles('#lookPick', file); await p.waitForSelector('.in-room[data-stage=door]'); await tap(photo.door); await p.waitForSelector('.in-room[data-stage=place]'); await shot('place'); assert.match(await p.textContent('.ip-head p'), /fit the door/);
    await p.fill('.ip-width input', '32.5'); await p.locator('.ip-width input').blur(); assert.match(await p.textContent('.ip-foot'), /You measured this width/); await p.fill('.ip-width input', '32'); await p.click('[data-a=fits]'); await p.waitForSelector('.in-room[data-stage=browse]'); assert.equal((await saved()).openings[0].taped, 32);

    // A dresser: the tape is laid by the app, one end is dragged away and back, one side is skipped.
    await tap(photo.dresser); await shot('what'); await pick('Low dresser'); await p.waitForSelector('.in-room[data-stage=tape]'); await shot('tape'); near(await inches(), 38, 3, 'the app’s own guess of the width');
    const drag = async (i, to) => { for (let n = 0; n < 8; n++) { const goal = await place(to), [grip, mark] = await p.evaluate((k) => { const g = document.querySelectorAll('.ip-grip')[k].getBoundingClientRect(), a = document.querySelector('.ip-area').getBoundingClientRect(), d = document.querySelectorAll('.ip-lines .ip-thin')[k].getAttribute('d').match(/-?[\d.]+/g).map(Number); return [[g.x + g.width / 2, g.y + g.height / 2], [a.x + d[0], a.y + d[1]]]; }, i), by = [goal[0] - mark[0], goal[1] - mark[1]]; if (Math.hypot(...by) < 0.8) return; await p.mouse.move(...grip); await p.mouse.down(); await p.mouse.move(grip[0] + by[0], grip[1] + by[1]); await p.mouse.up(); } };
    const [l, r] = photo.feet; await drag(1, [r[0] + 0.06, r[1]]); assert.ok(await inches() > 42, 'it follows the finger'); await drag(1, r); await drag(0, l); await shot('dragged'); near(await inches(), 38, 1, 'with both ends on its edges'); const w = await inches();
    await p.click('[data-a=right]'); near(await inches(), 34, 3, 'height'); await p.click('[data-a=back]'); assert.equal(await inches(), w, 'back to the width'); await p.click('[data-a=right]'); const h = await inches(); await p.click('[data-a=right]'); await shot('deep'); await p.click('[data-a=skip]'); assert.match(await p.textContent('.ip-foot'), /Saved the low dresser/); await shot('saved');
    let now = await saved(); const low = now.items.concat(now.aside ?? []).find((i) => i.kind === 'low'); assert.deepEqual([low.w, low.h, low.d, low.real, low.hand], [w, h, 18, true, []], 'what was skipped keeps its estimate');

    // The bare wall and the closet, by tapping them.
    await tap(photo.bare); await pick('bare wall'); await shot('bare'); near(await inches(), 28, 1.5, 'bare wall'); await p.click('[data-a=right]'); await tap(photo.closet); await pick('The closet'); near(await inches(), 50, 2, 'closet'); await p.click('[data-a=right]'); await p.click('[data-a=skip]'); now = await saved(); near(now.openings[1].width, 50, 2, 'closet in the room'); assert.equal(now.openings[1].taped, undefined, 'still an estimate');
    await shot('all'); await p.click('[data-a=done]'); await p.waitForFunction(() => !document.querySelector('.in-room')); assert.match(await p.textContent('#toast'), /3 things measured/); await p.waitForTimeout(400); await tool(p, '#measuring'); assert.match(await p.getAttribute('#sizes', 'aria-label'), new RegExp(`Low dresser width ~${w}″`)); await tool(p, '#measuring');

    // The photo is there again, on this device only: not in a link. Undo brings the old sizes back.
    await tool(p, '#looking'); await p.waitForSelector('.ip-saved img'); await p.click('.ip-saved button'); await p.waitForSelector('.in-room[data-stage=browse]'); await p.waitForTimeout(150); await shot('again'); await p.click('[data-a=back]'); await p.click('[data-a=back]'); await p.waitForFunction(() => !document.querySelector('.in-room'));
    assert.ok(await p.evaluate(async () => { const k = await import('/src/room/keep.js'), [r] = await k.listRooms(); return (await k.getLooks(r)).length === 1 && !JSON.stringify(await k.fromLink(await k.toLink(r))).includes('corners'); }));
    await p.click('.top [data-do=undo]'); await p.waitForTimeout(200); now = await saved(); assert.deepEqual([now.openings[0].taped, now.openings[1].width, now.items.find((i) => i.kind === 'low').w], [undefined, before.openings[1].width, 34]);

    // With a key, Claude says what is where, and the app sizes it. A pretend Claude, which gets the photo and nothing else about the person.
    let asked = null; await p.route('https://api.anthropic.com/**', (q) => { asked = q.request().postDataJSON(); const [x0, y0, x1, y1] = photo.box.map((v) => Math.round(v * 1000)); return q.fulfill({ json: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ furniture: [{ kind: 'low', left: x0, top: y0, right: x1, bottom: y1 }] }) }] } }); });
    await p.evaluate(() => { localStorage['room-ideas-claude-key'] = 'sk-ant-pretend-0000000000000000000000'; }); await tool(p, '#looking'); await p.click('.ip-saved button'); await p.waitForSelector('.in-room[data-stage=browse]'); await p.evaluate(() => {}); const find = p.locator('[data-a=find]');
    if (!await find.count()) { await p.click('[data-a=another]'); await p.setInputFiles('#lookPick', file); await p.waitForSelector('.in-room[data-stage=door]'); await tap(photo.door); await p.click('[data-a=fits]'); }
    await find.click(); await p.waitForSelector('[data-a=useAll]'); await shot('claude'); assert.equal(asked.messages[0].content[0].type, 'image'); await p.click('[data-a=useAll]'); now = await saved(); near(now.items.find((i) => i.kind === 'low').w, 38, 3, 'width by Claude’s box'); await p.click('[data-a=done]');
    await p.evaluate(async () => { const k = await import('/src/room/keep.js'), [r] = await k.listRooms(); await k.deleteRoom(r); window.left = await k.getLooks(r); }); assert.equal(await p.evaluate(() => left.length), 0, 'the photos go with the room'); await c.close();
  }));
  assert.deepEqual(errors, []); await browser.close(); server.close(); console.log('ok: measuring the room in photos');
})().catch((e) => { console.error(e, errors); process.exit(1); });
