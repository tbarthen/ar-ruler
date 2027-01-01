// Moving furniture in the room itself, in a real browser: on a pretend phone with a finger, and on a computer with a mouse.
const path = require('path'), assert = require('assert/strict');
const { tool, start, server, out, PHONE } = require('./phone.cjs');

(async () => {
  const { base, browser } = await start(), errors = []; let shot = async () => {};
  /** The sample room, open, with what the tests need to know of it. */
  const open = async (name, options) => {
    const context = await browser.newContext(options), page = await context.newPage(); page.setDefaultTimeout(25000);
    await page.addInitScript(() => { localStorage.roomQuality = '0.12'; localStorage.noAR = '1'; localStorage.roomTip = '1'; });
    // The app keeps the view to itself, so it is caught on the way.
    await page.route('**/src/room/studio.js', async (r) => { const got = await r.fetch(); await r.fulfill({ response: got, body: `${await got.text()}\nconst begin = Studio.prototype.start; Studio.prototype.start = function (...a) { window.view = this; return begin.apply(this, a); };` }); });
    page.on('pageerror', (e) => errors.push(e.stack)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    shot = (n) => page.screenshot({ path: path.join(out, `moving-${name}-${n}.png`) });
    await page.goto(base); await page.waitForSelector('html[data-ready]', { state: 'attached' }); await page.click('[data-do=sample]'); await page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await page.waitForFunction(() => view.painter.settled);
    const wait = (ms) => page.waitForTimeout(ms), text = (s) => page.textContent(s), look = () => page.evaluate(() => [view.yaw, view.pitch]);
    const saved = async () => { await wait(300); const [r] = await page.evaluate(async () => (await import('/src/room/keep.js')).listRooms()); return { ...r, of: (k) => r.items.find((i) => i.kind === k) }; };
    /** A spot on the screen where this piece shows, and nothing is over it: the middle of all of them. */
    const on = (kind) => page.evaluate((k) => {
      const c = view.canvas, r = c.getBoundingClientRect(), n = view.room.items.findIndex((i) => i.kind === k), hits = [];
      for (let y = 0.1; y < 0.95; y += 0.03) for (let x = 0.03; x < 1; x += 0.03) if (document.elementFromPoint(r.x + x * r.width, r.y + y * r.height) === c && view.pieceOf(view.painter.find(view.camera(), x, y)) === n) hits.push([r.x + x * r.width, r.y + y * r.height]);
      const m = [0, 1].map((i) => hits.reduce((t, h) => t + h[i], 0) / hits.length); return hits.sort((a, b) => Math.hypot(a[0] - m[0], a[1] - m[1]) - Math.hypot(b[0] - m[0], b[1] - m[1]))[0];
    }, kind);
    return { context, page, wait, text, look, saved, on };
  };
  try {
    // ---- a finger ----
    const { context, page, wait, text, look, saved, on } = await open('phone', { viewport: { width: 412, height: 860 }, hasTouch: true, userAgent: PHONE });
    const cdp = await context.newCDPSession(page), touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
    /** Drags with a finger, and tells what `see` finds just before it is lifted. */
    const drag = async (a, b, see = () => text('#tip'), hold = 400) => { await touch('touchStart', a); for (let k = 1; k <= 6; k++) await touch('touchMove', a.map((v, i) => v + (b[i] - v) * k / 6)); await wait(hold); const got = await see(); await touch('touchEnd'); await wait(500); await page.waitForFunction(() => !view.gliding); await wait(300); return got; };
    const first = await saved(), pressed = () => page.getAttribute('#moving', 'aria-pressed'); await shot('off');
    assert.equal((await text('#moving')).trim(), 'Move furniture'); assert.equal(await pressed(), 'false');
    // Not lit: a drag looks around, even one that starts on the bed after the bed was tapped.
    let bed = await on('bed'); await page.touchscreen.tap(...bed); await page.waitForSelector('[data-do=closeSlot]'); assert.doesNotMatch(await text('#panel'), /Move/); await wait(900);
    let was = await look(); bed = await on('bed'); await drag(bed, [bed[0] - 90, bed[1] + 20], () => ''); assert.deepEqual((await saved()).items, first.items); assert.ok(Math.abs((await look())[0] - was[0]) > 0.1, 'it looked around');
    await page.evaluate(() => view.stand()); // the first spot again
    // Lit: the panel makes room, and the bed goes along with the finger at once.
    assert.ok(await page.isVisible('#panel'), 'and the box stayed'); await page.click('[data-do=closeSlot]'); await tool(page, '#moving'); await wait(900); assert.equal(await pressed(), 'true'); assert.match(await text('#tip'), /Drag a piece to move it/); assert.ok(await page.isHidden('#panel')); await shot('on');
    was = await look(); bed = await on('bed'); assert.match(await drag(bed, [bed[0] - 90, bed[1] + 30], async () => { await shot('no'); return text('#tip'); }), /same spot|drawers|bed/); assert.match(await text('#tip'), /It went back/); assert.deepEqual((await saved()).items, first.items); assert.deepEqual(await look(), was, 'and the view stayed');
    bed = await on('bed'); await drag(bed, [bed[0] + 50, bed[1] - 10]); let now = await saved(); assert.notDeepEqual(now.items, first.items, 'it moved'); assert.equal(await pressed(), 'true', 'more can be moved'); await shot('moved');
    await page.click('[data-do=undo]'); assert.deepEqual((await saved()).items, first.items); await wait(900);
    // Two fingers only look, a tap changes nothing and says what to do, and the walls still turn the view.
    bed = await on('bed'); const [x, y] = bed; await touch('touchStart', [x, y]); await touch('touchMove', [x + 30, y]); await wait(200); await touch('touchStart', [x + 30, y], [x + 90, y]); await touch('touchMove', [x, y], [x + 110, y]); await touch('touchEnd'); await wait(700); assert.deepEqual((await saved()).items, first.items, 'two fingers move nothing');
    await page.evaluate(() => view.stand()); await wait(400); await page.touchscreen.tap(...await on('bed')); await wait(500); assert.match(await text('#tip'), /Drag a piece/); assert.equal(await pressed(), 'true'); assert.ok(await page.isHidden('#panel') && await page.isVisible('#corner'));
    was = await look(); const wall = await page.evaluate(() => { const c = view.canvas, r = c.getBoundingClientRect(); for (let y = 0.2; y < 0.6; y += 0.04) for (let x = 0.3; x < 0.8; x += 0.05) if (document.elementFromPoint(r.x + x * r.width, r.y + y * r.height) === c && !view.painter.find(view.camera(), x, y).group) return [r.x + x * r.width, r.y + y * r.height]; }); await drag(wall, [wall[0] - 100, wall[1]], () => ''); assert.ok(Math.abs((await look())[0] - was[0]) > 0.1); assert.deepEqual((await saved()).items, first.items);
    // Held at the edge, the room turns, so a piece gets to where it could not be seen from. Let go where it can't stand, it goes back and so does the view.
    for (const [side, to] of [['left', 6], ['right', 406]]) {
      await page.evaluate(() => { view.stand(); }); await wait(600); was = await look(); const plant = await on('plant') ?? await on('bed');
      const seen = await drag(plant, [to, plant[1]], async () => { await shot(`edge-${side}`); return look(); }, 2500), by = seen[0] - was[0]; assert.ok(side === 'left' ? by > 0.5 : by < -0.5, `${side}: turned ${by}`);
      now = await saved(); if (JSON.stringify(now.items) === JSON.stringify(first.items)) { const back = await look(); assert.ok(Math.hypot(back[0] - was[0], back[1] - was[1]) < 0.02, `the view went back too: ${back} ${was}`); } else { await page.click('[data-do=undo]'); await wait(600); }
    }
    // Rotate: a quarter clockwise each time, also while furniture can be moved, and all the way out. Four times is all the way round.
    const rotated = () => page.waitForFunction(() => !view.turning), sees = () => page.evaluate(() => { const c = view.camera(); return [...c.eye, ...c.dir]; }), near = (a, b, why) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-3, `${why}: ${a} ${b}`)), quarter = Math.PI / 2;
    for (const out of [false, true]) {
      await page.evaluate((o) => { view.stand(); if (o) view.zoomBy(0.01); }, out); was = await look(); const start = await sees(), zoom = await page.evaluate(() => view.zoom);
      for (let i = 1; i <= 4; i++) {
        await tool(page, '[data-do=rotate]'); await rotated(); near(await look(), [was[0] + i * quarter, was[1]], 'a quarter'); assert.equal(await page.evaluate(() => view.zoom), zoom, 'as close as before'); await wait(500); await shot(`rotate-${out ? 'out' : 'in'}-${i}`);
        // From above, what is straight ahead goes to the right, which is clockwise.
        const [side, dir] = await page.evaluate((y) => { const now = view.yaw; view.yaw = y; const { right } = view.lens(); view.yaw = now; return [right, view.camera().dir]; }, was[0] + (i - 1) * quarter); assert.ok(side[0] * dir[0] + side[1] * dir[1] < -0.5, 'it looks to the left, so the room goes clockwise');
      }
      near(await sees(), start, 'back at the start');
      // The other arrow goes the other way, so one tap on each is back where it was.
      was = await look(); await tool(page, '[data-do=rotateLeft]'); await rotated(); near(await look(), [was[0] - quarter, was[1]], 'a quarter the other way'); await tool(page, '[data-do=rotate]'); await rotated(); near(await look(), was, 'and back');
    }
    // Quick taps add up. A tap on the room lets it turn on, and a drag takes over.
    await page.evaluate(() => { view.stand(); }); was = await look(); await page.evaluate(() => { for (let i = 0; i < 3; i++) document.querySelector('[data-do=rotate]').click(); }); await rotated(); near(await look(), [was[0] + 3 * quarter, was[1]], 'three quarters');
    was = await look(); await page.evaluate(() => { for (const b of ['rotate', 'rotateLeft', 'rotateLeft']) document.querySelector(`[data-do=${b}]`).click(); }); await rotated(); near(await look(), [was[0] - quarter, was[1]], 'changed its mind halfway');
    const during = await page.evaluate(() => { const c = view.canvas; c.setPointerCapture = () => {}; view.arranging = false; view.stand(); view.rotate(); view.down({ pointerId: 99, clientX: 200, clientY: 300 }); const tapped = !!view.turning; view.move({ pointerId: 99, clientX: 240, clientY: 300 }); const dragged = !!view.turning; view.fingers.clear(); view.tap = null; view.arranging = true; view.stand(); delete c.setPointerCapture; return [tapped, dragged]; }); assert.deepEqual(during, [true, false]);
    // Leaving the room puts it out, and so does a second tap.
    await tool(page, '#moving'); assert.equal(await pressed(), 'false'); await tool(page, '#moving'); await page.click('#studio [data-do=leave]'); await page.waitForSelector('#layouts:not([hidden])'); assert.equal(await pressed(), 'false'); await context.close();

    // ---- a mouse ----
    const pc = await open('computer', { viewport: { width: 1280, height: 800 } }), { mouse } = pc.page, cursor = () => pc.page.evaluate(() => view.canvas.style.cursor), begin = await pc.saved();
    bed = await pc.on('bed'); await mouse.move(...bed); assert.equal(await cursor(), ''); await tool(pc.page, '#moving'); await pc.wait(600); await shot('on'); assert.ok(await pc.page.isVisible('#panel'), 'beside the room it can stay');
    await mouse.move(...bed); assert.equal(await cursor(), 'move'); await mouse.down(); await mouse.move(bed[0] + 40, bed[1] - 5, { steps: 5 }); await pc.wait(300); await shot('drag'); await mouse.move(bed[0] + 90, bed[1] - 10, { steps: 5 }); await pc.wait(300); await mouse.up(); await pc.wait(900); assert.notDeepEqual((await pc.saved()).items, begin.items); await pc.page.click('[data-do=undo]'); await pc.wait(600);
    // Pulled over the panel, it is past the edge: the room turns.
    was = await pc.look(); bed = await pc.on('bed'); await mouse.move(...bed); await mouse.down(); await mouse.move(1200, bed[1], { steps: 8 }); await pc.wait(1500); assert.ok((await pc.look())[0] < was[0] - 0.4); await mouse.up(); await pc.wait(1500);
    await pc.page.keyboard.press('Escape'); assert.equal(await pc.page.getAttribute('#moving', 'aria-pressed'), 'false'); await mouse.move(...bed); assert.equal(await cursor(), '');
    assert.deepEqual(errors, []); console.log('Moving in the room works.');
  } catch (e) { await shot('failed').catch(() => {}); console.error(e, errors); process.exitCode = 1; } finally { await browser.close(); server.close(); }
})();
