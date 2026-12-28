// Moving furniture in a real browser, on a pretend phone: over the plan with its strip, and in the room itself.
const path = require('path'), assert = require('assert/strict');
const { start, server, out, PHONE } = require('./phone.cjs');

(async () => {
  const { base, browser } = await start(), errors = [], context = await browser.newContext({ viewport: { width: 412, height: 860 }, hasTouch: true, userAgent: PHONE }), page = await context.newPage(); page.setDefaultTimeout(25000);
  await page.addInitScript(() => { localStorage.roomQuality = '0.12'; localStorage.noAR = '1'; window.buzzed = 0; navigator.vibrate = () => { window.buzzed++; return true; }; });
  page.on('pageerror', (e) => errors.push(e.stack)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = (n) => page.screenshot({ path: path.join(out, `move-${n}.png`) }), wait = (ms) => page.waitForTimeout(ms), text = (s) => page.textContent(s);
  const saved = async () => { await wait(300); const [r] = await page.evaluate(async () => (await import('/src/room/keep.js')).listRooms()); return { ...r, of: (k) => r.items.find((i) => i.kind === k), off: (r.aside ?? []).map((i) => i.kind).sort() }; };
  const at = (s) => page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, s), cdp = await context.newCDPSession(page);
  const touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
  /** Drags with a finger, and tells what `look` finds just before it is lifted. */
  const drag = async (a, b, look = () => text('#fits')) => { await touch('touchStart', a); for (let k = 1; k <= 6; k++) await touch('touchMove', a.map((v, i) => v + (b[i] - v) * k / 6)); await wait(400); const got = await look(); await touch('touchEnd'); await wait(400); return got; };
  try {
    await page.goto(base); await page.waitForSelector('html[data-ready]', { state: 'attached' }); await page.click('[data-do=sample]'); await page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await wait(700);
    const first = await saved(), tag = (k) => `[data-item="${first.of(k).id}"]`;
    // ---- the plan: the bed goes where the dresser is, which waits in the strip meanwhile ----
    await page.click('[data-do=move]'); assert.match(await text('#aside'), /Drag pieces here/); const dresser = await at(tag('wide')), bed = await at(tag('bed')), strip = await at('#aside'), side = [dresser[0], await page.evaluate(() => { const r = document.querySelector('#floor .floor').getBoundingClientRect(); return r.y + r.height * 0.61; })];
    assert.match(await drag(dresser, bed), /same spot/); assert.match(await text('#fits'), /It went back/); const back = await at(tag('wide')); assert.ok(Math.hypot(back[0] - dresser[0], back[1] - dresser[1]) < 3, 'back where it was'); assert.ok(await page.evaluate(() => window.buzzed) > 0);
    await drag(dresser, strip); assert.equal(await page.locator(tag('wide')).count(), 0); assert.match(await text('#aside'), /Wide dresser/);
    assert.match(await drag(bed, side, async () => { await shot('picture'); return `${await text('#fits')} ${await page.locator('#floor .hung.wrong').count()}`; }), /pictures? will get smaller here [12]|No room for the pictures? here.* [12]/); assert.match(await text('#aside'), /Nightstand/, 'one no longer fits beside the bed');
    const off = await at('#aside button'); await drag(off, [off[0], off[1] - 45]); assert.equal(await page.locator('#aside button').count(), 2, 'let go before the floor, it stays in the strip');
    const free = await page.evaluate(() => { const r = document.querySelector('#floor .floor').getBoundingClientRect(); return [r.x + r.width * 0.2, r.y + r.height * 0.6]; }); await drag(off, free, async () => { await shot('back-in'); return text('#fits'); }); assert.equal(await page.locator(tag('wide')).count(), 1, await text('#fits')); await shot('rearranged');
    await page.click('[data-do=planDone]'); let now = await saved(); assert.equal(now.of('bed').turn, 1); assert.deepEqual(now.off, ['nightstand']); assert.equal(now.items.length, first.items.length - 1);
    // Back from the strip by button; and all of it is one step to undo.
    await page.click('[data-do=undo]'); now = await saved(); assert.deepEqual([now.off, now.items], [[], first.items]);
    await page.click('[data-do=move]'); await page.click(tag('plant')); await page.click('[data-do=setAside]'); await page.click('[data-do=putBack]'); assert.equal(await page.locator(tag('plant')).count(), 1); await page.click('[data-do=setAside]'); await page.click('[data-do=planDone]'); now = await saved(); assert.deepEqual(now.off, ['plant']);
    await page.click('[data-do=save]'); await wait(500); await page.click('[data-do=undo]'); await page.click('[data-do=ideas]'); await page.click('[data-idea]'); now = await saved(); assert.deepEqual(now.off, ['plant'], 'a version remembers what it leaves out'); await page.click('[data-do=undo]');
    // ---- the room itself: a drag turns the view, until something is tapped; then dragging that moves it ----
    await wait(1200); await page.touchscreen.tap(200, 450); await page.waitForSelector('[data-do=closeSlot]'); await wait(1200); const tip = async () => { await shot('held'); return text('#tip'); };
    assert.match(await drag([200, 400], [110, 430], tip), /same spot|drawers/); assert.match(await text('#tip'), /It went back/); now = await saved(); assert.deepEqual(now.items, first.items); assert.ok(await page.isVisible('#panel'), 'the view stayed'); await wait(900);
    await drag([200, 400], [260, 380], tip); now = await saved(); assert.ok(now.of('bed').x < first.of('bed').x - 10 && now.of('bed').turn === 0, `${now.of('bed').x}`); await wait(900); await shot('moved');
    await page.click('[data-do=undo]'); assert.deepEqual((await saved()).items, first.items); await wait(1200);
    await touch('touchStart', [200, 400]); await touch('touchMove', [230, 390]); await wait(200); await touch('touchStart', [230, 390], [300, 390]); await touch('touchMove', [220, 390], [320, 390]); await touch('touchEnd'); assert.deepEqual((await saved()).items, first.items, 'two fingers look, they move nothing');
    // ---- or by its Move button: then a tap says where it goes. Looking round in between is fine. ----
    if (await page.isVisible('#bringBack')) await page.click('#bringBack'); await wait(700); assert.match(await text('#panel'), /Move/); await page.click('[data-do=moveIt]'); await page.waitForSelector('#panel', { state: 'hidden' }); await wait(500); assert.match(await text('#tip'), /Tap a free spot/); await shot('move-1');
    await page.click('#bringBack'); await page.waitForSelector('#panel'); await page.waitForSelector('#studio:not(.free)'); await page.click('[data-do=moveIt]'); await page.waitForSelector('#panel', { state: 'hidden' }); await wait(500);
    await drag([300, 150], [330, 160], tip); assert.match(await text('#bringBack'), /Cancel move/); await page.touchscreen.tap(330, 480); await wait(700); now = await saved(); await shot('move-2'); assert.notDeepEqual(now.items, first.items, 'it went there'); await page.waitForSelector('#panel'); assert.match(await text('#panel'), /Move(?! )/);
    await page.click('[data-do=undo]'); assert.deepEqual((await saved()).items, first.items);
    assert.deepEqual(errors, []); console.log('Moving works.');
  } catch (e) { await shot('failed').catch(() => {}); console.error(e, errors); process.exitCode = 1; } finally { await browser.close(); server.close(); }
})();
