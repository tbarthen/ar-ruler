// The measurements over the room, in a real browser: on a pretend phone and on a computer.
const path = require('path'), assert = require('assert/strict');
const { tool, start, server, out, PHONE } = require('./phone.cjs');

(async () => {
  const { base, browser } = await start(), errors = [];
  try {
    for (const [name, options] of Object.entries({ phone: { viewport: { width: 412, height: 860 }, hasTouch: true, userAgent: PHONE, deviceScaleFactor: 2 }, small: { viewport: { width: 360, height: 640 }, hasTouch: true, userAgent: PHONE, deviceScaleFactor: 2 }, computer: { viewport: { width: 1280, height: 800 } } }).filter(([k]) => !process.env.ONLY || k === process.env.ONLY)) {
      const page = await (await browser.newContext(options)).newPage(); page.setDefaultTimeout(25000);
      await page.addInitScript(() => { localStorage.roomQuality = '0.12'; localStorage.noAR = '1'; localStorage.roomTip = '1'; });
      // The app keeps these to itself, so they are caught on the way.
      await page.route('**/src/room/studio.js', async (r) => { const got = await r.fetch(); await r.fulfill({ response: got, body: `${await got.text()}\nconst begin = Studio.prototype.start; Studio.prototype.start = function (...a) { window.view = this; return begin.apply(this, a); };` }); });
      await page.route('**/src/room/sizes.js', async (r) => { const got = await r.fetch(); await r.fulfill({ response: got, body: `${await got.text()}\nconst paint = Sizes.prototype.draw; Sizes.prototype.draw = function (...a) { window.over = this; const t = performance.now(); paint.apply(this, a); (window.took ??= []).push(performance.now() - t); };` }); });
      page.on('pageerror', (e) => errors.push(e.stack)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      const shot = (n) => page.screenshot({ path: path.join(out, `sizes-${name}-${n}.png`) }), wait = (ms) => page.waitForTimeout(ms), shown = () => page.evaluate(() => over.shown.map(({ id, kind, text, at, w, h }) => ({ id, kind, text, at, w, h })));
      await page.goto(base); await page.waitForSelector('html[data-ready]', { state: 'attached' }); await page.click('[data-do=sample]'); await page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await page.waitForFunction(() => view.painter.settled); await wait(300);
      await shot('off'); assert.equal((await page.textContent('#measuring')).trim(), 'Measurements'); assert.ok(await page.isHidden('#sizes'));
      await tool(page, '#measuring'); await wait(1200); assert.equal(await page.getAttribute('#measuring', 'aria-pressed'), 'true'); assert.match(await page.textContent('#tip'), /~ is an estimate\. Dashed lines show the window behind its covering/); await shot('on');
      const pieces = new Set([...await page.evaluate(() => view.room.items.map((i) => i.id)), 'room']), seen = new Set(), sound = async (where) => {
        const list = await shown(); assert.ok(list.length > 3, `${where}: ${list.length} shown`); for (const s of list) seen.add(s.id);
        const ui = await page.evaluate(() => { const c = view.canvas.getBoundingClientRect(); return [...document.querySelectorAll('.top button, #modes > *, #box, #studio .zoom button')].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left - c.left, r.top - c.top, r.right - c.left, r.bottom - c.top]); });
        const boxes = list.map((s) => [s.at[0] - s.w / 2, s.at[1] - s.h / 2, s.at[0] + s.w / 2, s.at[1] + s.h / 2]), meet = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
        boxes.forEach((b, n) => { for (const o of [...boxes.slice(n + 1), ...ui]) assert.ok(!meet(b, o), `${where}: ${list[n].text} is covered`); });
        for (const s of list) assert.match(s.text, /^((Door|Window|Closet)( width| height)? |Floor to (window|door|closet) )?~/, `${s.id} is an estimate`); for (const s of list.filter((q) => /\.(h|up)$/.test(q.id) && !pieces.has(q.id.split('.')[0]))) assert.match(s.text, /^(Door|Window|Closet|Floor)/, `${s.id} says what it is`); return list;
      };
      await sound('at first'); await page.waitForFunction(() => document.querySelector('#tip').hidden); for (let k = 1; k <= 4; k++) { await tool(page, '[data-do=rotate]'); await wait(1300); await sound(`turned ${k}`); await shot(`turned${k}`); }
      for (const what of [/^room\.w/, /^room\.d/, /\.w$/, /^bare/, ...(name === 'small' ? [] : [/^gap/])]) assert.ok([...seen].some((id) => what.test(id)), `${what} was seen while turning`);
      for (let k = 0; k < 5; k++) { await tool(page, name === 'computer' ? '#studio .zoom [data-do=farther]' : '#nearer [data-do=farther]'); await wait(400); } await sound('from outside'); await shot('outside');
      // A size someone enters loses its tilde.
      await page.evaluate(() => { view.room.items.find((i) => i.kind === 'wide').real = true; view.room.taped = ['w', 'd', 'h']; view.dirty = true; }); await wait(400);
      const now = await shown(); for (const s of now.filter((q) => q.id.startsWith('room'))) assert.doesNotMatch(s.text, /~/);
      console.log(name, 'ms to draw', await page.evaluate(() => { const t = took.sort((a, b) => a - b); return [t[t.length >> 1], t.at(-1)]; }));
      // Drawers open from the menu of the piece, with the floor they leave in words and in the measurements, and close again. Nothing about the room changes.
      { if (await page.isHidden('#panel')) { await page.click('#grip'); await page.waitForSelector('#studio:not(.free)'); } await page.evaluate(() => { view.stand(); }); await wait(500); const before = await page.evaluate(() => JSON.stringify(view.room.items)), on = await page.evaluate(() => {
          const c = view.canvas, r = c.getBoundingClientRect(), n = view.room.items.findIndex((i) => i.kind === 'wide'), hits = [];
          for (let turn = 0; turn < 8 && !hits.length; turn++) { if (turn) view.turnBy(Math.PI / 4, 0); for (let y = 0.1; y < 0.95; y += 0.03) for (let x = 0.03; x < 1; x += 0.03) if (document.elementFromPoint(r.x + x * r.width, r.y + y * r.height) === c && view.pieceOf(view.painter.find(view.camera(), x, y)) === n) hits.push([r.x + x * r.width, r.y + y * r.height]); if (hits.length < 6) hits.length = 0; }
          return hits[hits.length >> 1]; });
        await page.mouse.click(...on); await page.waitForSelector('#panel [data-do=drawers]'); await wait(700); await shot('menu'); assert.match(await page.textContent('[data-do=drawers]'), /Open drawers/); await page.click('[data-do=drawers]'); await page.waitForFunction(() => view.painter.settled); await wait(600); await shot('drawers');
        const says = await page.textContent('#panel [role=status]'), left = says.match(/come out ~15″\. That leaves (~\d+″) to the/)?.[1]; assert.ok(left, says); const label = await page.getAttribute('#sizes', 'aria-label'); assert.match(label, /open drawer ~15″/); assert.ok(label.includes(`${left}`), label);
        await wait(900); const now = (await shown()).filter((s) => /\.(pull|left)$/.test(s.id)).map((s) => s.text).join(', '); assert.match(now, /~15″/, 'both show at once'); assert.ok(now.includes(left), now); await shot('drawers turned');
        const found = new Set(); for (let k = 0; k < 12; k++) { await page.evaluate(() => view.turnBy(Math.PI / 6, 0)); await wait(250); for (const s of await shown()) if (/\.(pull|left)$/.test(s.id)) { if (!found.size) await shot('drawers measured'); found.add(s.id.split('.').pop()); } } assert.equal(found.size, 2, `seen while turning: ${[...found]}`);
        assert.equal(await page.evaluate(() => JSON.stringify(view.room.items)), before); await page.evaluate(() => document.querySelector('[data-do=drawers]').click()); await wait(300); assert.equal(await page.evaluate(() => view.open.size), 0); assert.equal(await page.locator('#panel [role=status]').count(), 0); await page.evaluate(() => document.querySelector('[data-do=closeSlot]').click()); }
      // The room's own size, confirmed by the person under Rearrange, while the measurements are on.
      if (name === 'computer') {
        await page.evaluate(() => { delete view.room.taped; }); await page.click('[data-do=move]'); await page.click('[data-do=add]'); await page.click('[data-do=roomSize]'); assert.match(await page.textContent('#sheet'), /~14′ 4″/); await page.click('[data-do=taped]'); await page.click('[data-do=planDone]'); await wait(800);
        const room = (await shown()).filter((q) => q.id.startsWith('room')); assert.ok(room.length && room.every((s) => !s.text.includes('~')), 'the room has no tilde now');
      }
      await tool(page, '#measuring'); assert.ok(await page.isHidden('#sizes')); await wait(300); await shot('again off'); await page.close();
    }
    assert.deepEqual(errors, []); console.log('sizes: ok');
  } catch (e) { console.error(e, errors); process.exitCode = 1; } finally { await browser.close(); server.close(); }
})();
