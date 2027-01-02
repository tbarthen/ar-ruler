// The box at the bottom of a phone, its handle, the corner menu, and clearing the view of the room, in a real browser.
const path = require('path'), assert = require('assert/strict');
const { start, server, out, PHONE } = require('./phone.cjs');

(async () => {
  const { base, browser } = await start(), errors = []; let shot = async () => {};
  const open = async (name, options) => {
    const context = await browser.newContext(options), page = await context.newPage(); page.setDefaultTimeout(25000);
    await page.addInitScript(() => { localStorage.roomQuality = '0.06'; localStorage.noAR = '1'; localStorage.roomTip = '1'; });
    await page.route('**/src/room/studio.js', async (r) => { const got = await r.fetch(); await r.fulfill({ response: got, body: `${await got.text()}\nconst begin = Studio.prototype.start; Studio.prototype.start = function (...a) { window.view = this; return begin.apply(this, a); };` }); });
    page.on('pageerror', (e) => errors.push(e.stack)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    shot = (n) => page.screenshot({ path: path.join(out, `box-${name}-${n}.png`) });
    await page.goto(base); await page.waitForSelector('html[data-ready]', { state: 'attached' }); await page.click('[data-do=sample]'); await page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await page.waitForFunction(() => view.painter.settled);
    return { context, page, wait: (ms) => page.waitForTimeout(ms), seen: (s) => page.isVisible(s) };
  };
  try {
    for (const [name, viewport] of Object.entries({ phone: { width: 412, height: 860 }, small: { width: 360, height: 640 } }).filter(([k]) => !process.env.ONLY || k === process.env.ONLY)) {
      const { context, page, wait, seen } = await open(name, { viewport, hasTouch: true, userAgent: PHONE, deviceScaleFactor: +process.env.SCALE || 1 }), { width, height } = viewport;
      const cdp = await context.newCDPSession(page), touch = (type, ...p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
      const middle = (s) => page.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, s), top = () => page.evaluate(() => document.querySelector('#box').getBoundingClientRect().top);
      const still = async () => { await wait(150); await page.waitForFunction(() => { const s = document.querySelector('#studio').classList; return !document.querySelector('#box').getAnimations().length && !s.contains('pulling') && (s.contains('away') || !s.contains('free')); }); await wait(150); };
      const pull = async (by, during = () => {}, after = () => {}) => { const [x, y] = await middle('#grip'); await touch('touchStart', [x, y]); for (let k = 1; k <= 8; k++) { await touch('touchMove', [x, y + by * k / 8]); await wait(30); } await wait(150); await during(); await touch('touchEnd'); await after(); await still(); };
      const state = () => page.evaluate(() => JSON.stringify(view.room.items)), room = [width / 2, 200], tap = async () => { await page.touchscreen.tap(...room); await wait(300); await page.waitForFunction(() => !document.querySelector('#modes').getAnimations().length && !document.querySelector('.top').getAnimations().length); await wait(150); }, covered = async () => [await seen('.top [data-do=leave]'), await seen('#corner')];
      await page.waitForFunction(() => document.querySelectorAll('#panel [data-layout]').length > 1 && !document.querySelector('#panel .finding'), null, { timeout: 90000 }); await wait(400); const up = await top(), items = await state(); await shot('up'); assert.ok(await seen('#grip')); assert.deepEqual([await seen('#measuring'), await seen('#studio .zoom')], [false, false], 'nothing but the menu button');
      // Looking around leaves the box alone, and a tap still edits.
      await touch('touchStart', room); await touch('touchMove', [room[0] - 30, 200]); await touch('touchMove', [room[0] - 60, 200]); await touch('touchEnd'); await wait(500); assert.equal(await top(), up); await page.evaluate(() => view.stand()); await wait(300);
      await tap(); assert.ok(await seen('[data-do=closeSlot]'), 'up, a tap edits'); await page.click('[data-do=closeSlot]'); await wait(300); const full = await top();
      // The handle: the box follows the finger, a small pull springs back, a long one puts it away.
      await pull(25); assert.equal(await top(), full, 'sprang back'); assert.ok(await seen('#panel [data-tab=layouts]'));
      await pull(height - full - 120, async () => { await page.waitForFunction((y) => Math.abs(document.querySelector('#box').getBoundingClientRect().top - y) < 3, height - 120, { timeout: 4000 }).catch(async () => assert.fail(`not under the finger: ${await top()}, not ${height - 120}`)); await shot('pulling'); }, () => page.waitForSelector('#tip', { timeout: 4000 }));
      assert.ok(Math.abs(await top() - (height - 66)) < 2, `down: ${await top()}`); assert.ok(await page.isHidden('#panel')); assert.match(await page.textContent('#grip'), /Ideas/); assert.match(await page.textContent('#tip'), /Tap the room/); await shot('down');
      // Down: a tap clears the view, another brings it all back, and neither edits.
      await tap(); assert.deepEqual(await covered(), [false, false]); assert.ok(await page.isHidden('#tip') && await seen('#grip')); await shot('clear'); await tap(); assert.deepEqual(await covered(), [true, true]); assert.ok(await page.isHidden('#panel')); assert.ok(await page.isHidden('[data-do=closeSlot]'));
      // The menu: taps on it are its own, a tap beside it only closes it.
      await page.touchscreen.tap(...await middle('#corner')); await wait(300); await shot('menu'); for (const b of ['#turns', '#nearer', '#measuring', '#looking', '#moving', '#corner']) { assert.ok(await seen(b), b); assert.ok(await page.evaluate((q) => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && e.scrollWidth <= e.clientWidth + 1; }, b), `${b} fits`); }
      const yaw = await page.evaluate(() => view.yaw); await page.touchscreen.tap(...await middle('#turns [data-do=rotate]')); await wait(200); await page.waitForFunction(() => !view.turning); assert.ok(Math.abs(await page.evaluate(() => view.yaw) - yaw - Math.PI / 2) < 0.01); await page.touchscreen.tap(...await middle('#nearer [data-do=closer]')); await page.waitForFunction(() => view.zoom > 1.3); assert.ok(await seen('#turns'), 'it stays open for more');
      const [a, b] = await middle('#modes'); assert.ok(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y).closest('#modes'), [a, b]), 'between two buttons it is still the menu'); await tap(); assert.ok(await page.isHidden('#turns')); assert.deepEqual(await covered(), [true, true], 'it only closed the menu'); await page.evaluate(() => view.stand());
      // Measurements stay when the rest is gone. Move furniture is lit beside the menu, and then a tap does not clear the view.
      await page.click('#corner'); await page.click('#measuring'); await wait(600); await shot('measurements'); assert.ok(await seen('#measuring') && await page.isHidden('#moving')); await tap(); assert.ok(await seen('#sizes') && await page.isHidden('#measuring')); await shot('measurements-clear'); await tap(); await page.click('#measuring'); assert.ok(await page.isHidden('#sizes'));
      await page.click('#corner'); await page.click('#moving'); await wait(400); await shot('moving'); await tap(); assert.deepEqual(await covered(), [true, true]); assert.match(await page.textContent('#tip'), /Drag a piece/); assert.ok(await page.isHidden('#panel')); await page.click('#moving'); assert.ok(await page.isHidden('#moving'));
      // Pulled up while the view is clear, the box brings everything with it. A tap on the handle does the same as a pull.
      await tap(); assert.deepEqual(await covered(), [false, false]); await pull(-250); assert.equal(await top(), full); assert.deepEqual(await covered(), [true, true]); assert.ok(await seen('#panel'));
      await page.touchscreen.tap(...await middle('#grip')); await still(); assert.ok(await page.isHidden('#panel')); await page.touchscreen.tap(...await middle('#grip')); await still(); assert.ok(await seen('#panel'));
      await page.focus('#grip'); await page.keyboard.press('Enter'); await still(); assert.ok(await page.isHidden('#panel')); await page.keyboard.press('Enter'); await still(); assert.ok(await seen('#panel')); assert.equal(await state(), items);
      await page.click('#grip'); await still(); await tap(); await page.goBack(); await page.waitForSelector('#layouts:not([hidden])'); await page.click('#layoutList [data-layout]'); await wait(600); assert.deepEqual(await covered(), [true, true], 'a room opens with everything there'); assert.ok(await seen('#panel'));
      assert.ok(await page.isHidden('#full'), 'full screen is for computers');
      await context.close();
    }
    for (const [name, options] of Object.entries({ sideways: { viewport: { width: 860, height: 412 }, hasTouch: true, userAgent: PHONE, deviceScaleFactor: +process.env.SCALE || 1 }, computer: { viewport: { width: 1280, height: 800 } } }).filter(([k]) => !process.env.ONLY || k === process.env.ONLY)) {
      const { context, page, wait, seen } = await open(name, options); await shot('room'); assert.ok(await seen('#panel') && await seen('#grip'));
      if (name === 'computer') {
        const on = () => page.evaluate(() => !!document.fullscreenElement), until = (v) => page.waitForFunction((w) => !!document.fullscreenElement === w && document.querySelector('#full').getAttribute('aria-label') === (w ? 'Leave full screen' : 'Full screen'), v);
        await page.click('#full'); await until(true); await wait(300); await shot('full'); await page.click('.top [data-do=share]'); assert.ok(await seen('#sheet'), 'dialogs show in full screen'); await page.click('#sheet [data-do=closeSheet]'); await page.click('#full'); await until(false);
        await page.click('#full'); await until(true); await page.click('[data-do=move]'); await wait(300); assert.ok(await on(), 'it stays while rearranging'); await page.click('[data-do=planDone]'); await page.click('.top [data-do=leave]'); await until(false); await page.click('#layoutList [data-layout]'); await wait(600);
      }
      if (name === 'computer') { for (const b of ['#turns', '#measuring', '#moving', '#studio .zoom']) assert.ok(await seen(b), b); assert.ok(await page.isHidden('#corner') && await page.isHidden('#nearer')); }
      else { await page.click('#corner'); await wait(200); await shot('menu'); assert.ok(await seen('#moving')); await page.click('#corner'); }
      
      // Beside the room the box goes off to the right, by a click or a pull, and the room gets all of the screen.
      const { width, height } = options.viewport, at = () => page.evaluate(() => document.querySelector('#box').getBoundingClientRect().left), wide = () => page.evaluate(() => view.canvas.clientWidth), still = async () => { await wait(150); await page.waitForFunction(() => { const s = document.querySelector('#studio').classList; return !document.querySelector('#box').getAnimations().length && !s.contains('pulling') && (s.contains('away') || !s.contains('free')); }); await wait(200); }, { mouse } = page;
      const pull = async (by, during = () => {}) => { const r = await page.locator('#grip').boundingBox(), x = r.x + r.width / 2, y = r.y + r.height / 2; await mouse.move(x, y); await mouse.down(); await mouse.move(x + by, y, { steps: 8 }); await wait(200); await during(); await mouse.up(); await still(); };
      const first = await at(), room = await wide(), back = async () => { assert.ok(Math.abs(await at() - first) < 1); assert.ok(await seen('#panel')); assert.equal(await wide(), room); }, clicked = async () => { await mouse.click(300, 200); await wait(300); await page.waitForFunction(() => ['.top', '#modes', '#studio .zoom'].every((q) => !document.querySelector(q).getAnimations().length)); await wait(200); };
      await page.click('#grip'); await still(); assert.ok(Math.abs(await at() - width) < 1, `off the screen: ${await at()}`); assert.ok(await page.isHidden('#panel')); assert.ok(await wide() >= width, 'the room has it all'); assert.match(await page.textContent('#grip'), /Ideas/); assert.match(await page.textContent('#tip'), /the room to hide/); await shot('away');
      const tab = await page.locator('#grip').boundingBox(); assert.ok(tab.x >= 0 && tab.x + tab.width <= width + 1 && tab.height < height / 2, 'the handle stays'); for (const b of ['share']) { const r = await page.locator(`.top [data-do=${b}]`).boundingBox(); assert.ok(r.x + r.width <= width, `${b} is on the screen`); }
      await clicked(); assert.ok(await page.isHidden('.top [data-do=leave]') && await page.isHidden('#moving') && await page.isHidden('#studio .zoom') && await seen('#grip')); await shot('clear'); await clicked(); assert.ok(await seen('.top [data-do=leave]')); assert.ok(await page.isHidden('#panel'));
      await page.click('#grip'); await still(); await back(); await pull(30); await back();
      await pull(200, async () => { await shot('pulling'); assert.ok(Math.abs(await at() - first - 200) < 3, `under the mouse: ${await at()}`); }); assert.ok(await page.isHidden('#panel')); await pull(-250); await back();
      if (name === 'computer') { await page.click('#measuring'); await wait(400); assert.ok(await seen('#panel'), 'it goes only by hand'); await page.click('#grip'); await still(); await shot('measurements'); await page.click('#grip'); await still(); await page.click('#measuring'); }
      await page.focus('#grip'); await page.keyboard.press('Enter'); await still(); assert.ok(await page.isHidden('#panel')); await page.setViewportSize({ width: 412, height: 860 }); await wait(400); assert.ok(await seen('#panel'), 'turned upright it is back'); await page.setViewportSize(options.viewport); await wait(600); await back();
      await clicked(); assert.ok(await seen('[data-do=closeSlot]'), 'with the box there, a click edits'); await context.close();
    }
    assert.deepEqual(errors, []); console.log('The box and the clear view work.');
  } catch (e) { await shot('failed').catch(() => {}); console.error(e, errors); process.exitCode = 1; } finally { await browser.close(); server.close(); }
})();
