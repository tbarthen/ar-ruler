// The layout worked on last comes first, in the list of layouts and in the room. Looking at one moves nothing.
const { start, server, out, PHONE } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
(async () => {
  const { base, browser } = await start(), errors = [], context = await browser.newContext({ viewport: { width: 412, height: 860 }, userAgent: PHONE, serviceWorkers: 'block' }), page = await context.newPage();
  await page.addInitScript(() => { try { localStorage.roomQuality = '0.06'; } catch { /* a blank page */ } }); page.setDefaultTimeout(20000); page.on('pageerror', (e) => errors.push(e.stack));
  const wait = (ms) => page.waitForTimeout(ms), click = async (s) => { await page.locator(s).first().click(); await wait(350); }, shot = (n) => page.screenshot({ path: path.join(out, `latest-${n}.png`) });
  const cards = '#panel [data-of=layouts] .look[data-layout]', found = () => page.waitForFunction((c) => document.querySelectorAll(c).length > 2 && !document.querySelector('.finding'), cards, { timeout: 90000 });
  const keys = (s = cards) => page.locator(s).evaluateAll((l) => l.map((b) => b.dataset.layout)), pick = (key) => click(`#panel .look[data-layout="${key}"]`), on = () => page.locator(`${cards}.on`).getAttribute('data-layout');
  const color = async (id) => { await click('[data-tab=colors]'); await click(`[data-look="look.${id}"]`); await click('[data-tab=layouts]'); }, closeOffer = async () => { await wait(900); if (await page.locator('#sheet[open] [data-do=closeSheet]').count()) await click('#sheet [data-do=closeSheet]'); }, save = async () => { await click('[data-do=save]'); await closeOffer(); };
  await page.route('**/src/room/studio.js', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace('this.canvas = canvas;', 'window.studio = this; this.canvas = canvas;') }); });
  await page.goto(base); await page.waitForSelector('html[data-ready]');
  const link = await page.evaluate(async () => { const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js'); window.ids = LOOKS.map((l) => l.id); return toLink(makeRoom({ name: 'Test', size: { w: 170, d: 160, h: 96 }, things: ['wide', 'chair'], openings: [{ kind: 'window', wall: 3, at: 40, width: 48, bottom: 36, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } })); }), ids = await page.evaluate(() => window.ids);
  await page.goto(`${base}?own${link}`); await page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await found(); const begun = await keys(); assert.equal(begun[0], 'start');
  // Looking around keeps the order.
  for (const k of [...begun, 'start']) { await pick(k); assert.deepEqual(await keys(), begun); }
  // Changed, it comes first, saved or not; and it is on the screen.
  const last = begun.at(-1), second = begun[1], rest = (...l) => [...l, ...begun.filter((k) => !l.includes(k))]; await pick(last); await color(ids[3]); assert.deepEqual(await keys(), rest(last)); await pick('start'); assert.deepEqual(await keys(), rest(last));
  await pick(last); await save(); assert.deepEqual(await keys(), rest(last)); await pick(second); await color(ids[4]); assert.deepEqual(await keys(), rest(second, last)); await save(); assert.equal(await page.locator(`${cards}.on`).evaluate((b) => b.getBoundingClientRect().left >= 0 && b.getBoundingClientRect().right <= innerWidth), true); await shot('room');
  // The list of layouts, and the room opened again, say the same.
  await click('.top [data-do=leave]'); await page.waitForSelector('#layouts:not([hidden])'); assert.deepEqual(await keys('#layoutList [data-layout]'), rest(second, last)); await shot('list');
  await page.reload(); await page.waitForSelector('html[data-ready]'); if (await page.locator('[data-room]').first().isVisible()) await click('[data-room]'); await page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await found(); assert.deepEqual(await keys(), rest(second, last)); assert.equal(await page.locator('#panel [data-of=layouts]').evaluate((e) => e.scrollLeft), 0);
  // A new one comes first; the one it came from goes back to its place. Deleting leaves the others as they were.
  await pick('start'); await color(ids[5]); await click('[data-do=saveNew]'); await page.fill('#newName', 'Movie night'); await click('[data-do=layoutNamed]'); await closeOffer(); const own = await on(); assert.match(own, /^v\./); assert.deepEqual(await keys(), rest(own, second, last));
  await pick(last); await color(ids[6]); await save(); assert.deepEqual(await keys(), rest(last, own, second)); await click('.ways [data-forget]'); assert.deepEqual(await keys(), rest(own, second));
  // What was tried on the page of one thing and not saved was no change.
  await pick('start'); await page.evaluate(() => studio.on.onTap({ slot: 'rug' })); await click('[data-kindof=rug]:not(.on)'); await click('[data-do=closeSlot]'); await click('[data-do=pageDrop]'); assert.deepEqual(await keys(), rest(own, second)); await shot('end');
  if (errors.length) throw new Error(errors.join('\n')); console.log('latest ok'); await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
