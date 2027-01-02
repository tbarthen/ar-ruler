// One card for each room, always opening with its starting design. Save changes the layout on show; only Save as new layout makes another.
const { start, server, out, PHONE } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
(async () => {
  const { base, browser } = await start(), errors = [], context = await browser.newContext({ viewport: { width: 412, height: 860 }, userAgent: PHONE, serviceWorkers: 'block' }), page = await context.newPage();
  await page.addInitScript(() => { try { localStorage.roomQuality = '0.12'; } catch { /* a blank page */ } }); page.setDefaultTimeout(20000); page.on('pageerror', (e) => errors.push(e.stack));
  const shot = (n) => page.screenshot({ path: path.join(out, `versions-${n}.png`) }), click = (s) => page.click(s), wait = (ms) => page.waitForTimeout(ms), count = (s) => page.locator(s).count();
  const ready = async () => { await page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await wait(900); }, rooms = () => page.evaluate(async () => (await import('/src/room/keep.js')).listRooms());
  const visit = async (hash) => { await page.goto('about:blank'); await page.goto(`${base}?own${hash}`); await ready(); }, home = async () => { await click('.top [data-do=leave]'); await page.waitForSelector('#layouts:not([hidden])'); await click('#layouts [data-do=leave]'); await page.waitForSelector('#home:not([hidden])'); await wait(300); };
  const look = (r) => [r.set.curtains, r.set.bedding, r.set.rug, r.items.map((i) => [i.id, i.x, i.y, i.turn]), r.hung.map((h) => [h.wall, h.id])];
  await page.goto(base);
  const [first, second, both] = await page.evaluate(async () => {
    const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js');
    const make = (id, name) => ({ ...makeRoom({ name, size: { w: 170, d: 160, h: 96 }, things: ['wide'], openings: [{ kind: 'window', wall: 3, at: 40, width: 48, bottom: 36, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } }), id });
    const a = make('roomone', 'Den, first way'), b = make('roomtwo', 'Den, second way');
    return Promise.all([toLink(a), toLink(b), toLink({ ...a, name: 'Den', aka: ['roomtwo'] })]);
  });

  // The sample is not one of the person's rooms.
  await click('[data-do=sample]'); await ready();
  // Its window wall: another way to cover it, then a color of that, and back again.
  const box = await page.locator('#view').boundingBox(), wallNow = async () => (await rooms())[0].set.curtains; for (const [x, y] of [[0.85, 0.4], [0.9, 0.5], [0.75, 0.45]]) { await page.mouse.click(box.x + box.width * x, box.y + box.height * y); await wait(400); if (await count('[data-kindof]')) break; }
  assert.equal(await count('[data-kindof]'), 10); const was = await wallNow(); await click('[data-kindof=curtains][data-to=slat]'); await wait(300); assert.equal(await wallNow(), 'slat'); assert.equal(await count('#panel [data-choice]'), 0, 'colors come after'); await click('[data-do=recolor]'); assert.equal(await count('[data-kindof]'), 0); await page.locator('[data-choice^="slat-"]').first().click(); await wait(300); assert.match(await wallNow(), /^slat-/);
  await click('[data-do=kinds]'); await click('[data-kindof=curtains][data-to=panel]'); await wait(300); assert.equal(await wallNow(), 'panel-d6c3a4'); await shot('window-wall'); for (let i = 0; i < 3; i++) { await click('[data-do=undo]'); await wait(250); } assert.equal(await wallNow(), was);
  await home(); assert.equal(await count('.room'), 0); assert.ok(await page.isVisible('.hero'));

  // Trying things out changes nothing for next time, and one undo brings it back.
  await visit(second); const begun = look((await rooms())[0]); assert.equal(await count('[data-do=ideas]'), 0); assert.ok(await page.isHidden('[data-do=undo]'));
  await click('[data-do=save]'); await wait(200); assert.equal((await rooms())[0].saved.length, 0, 'the starting design needs no saving');
  await click('[data-tab=colors]'); await click('[data-look="look.meadow"]'); await wait(400); const tried = look((await rooms())[0]); assert.notDeepEqual(tried, begun);
  await home(); await shot('home'); assert.doesNotMatch(await page.innerText('#home'), /version|saved/i); await click('[data-room]'); await ready(); assert.deepEqual(look((await rooms())[0]), begun); assert.equal(await count('[data-do=ideas]'), 0);
  await click('[data-do=undo]'); await wait(400); assert.deepEqual(look((await rooms())[0]), tried);

  // Several layouts to choose from, each with its own colors. What is picked in one leaves the others alone.
  await home(); await click('[data-room]'); await ready(); await page.waitForFunction(() => document.querySelectorAll('[data-layout]').length > 2); await shot('layouts'); const beds = (r) => JSON.stringify(r.items.filter((i) => i.kind !== 'nightstand')), one = (await rooms())[0], other = page.locator('[data-layout]').nth(1), its = await other.getAttribute('data-layout');
  await other.click(); await wait(500); const two = (await rooms())[0]; assert.notEqual(beds(two), beds(one), 'the furniture moved'); assert.deepEqual(two.set, one.set, 'in the same colors, to compare'); await shot('layout-two');
  await click('[data-tab=colors]'); await click('[data-look="look.meadow"]'); await wait(300); const green = (await rooms())[0].set; assert.notDeepEqual(green, one.set); await click('[data-tab=layouts]'); await click('[data-layout=start]'); await wait(400); assert.deepEqual(look((await rooms())[0]), begun, 'the first is as it was');
  await click(`[data-layout="${its}"]`); await wait(400); assert.deepEqual([(await rooms())[0].set, beds((await rooms())[0])], [green, beds(two)], 'and the second kept its colors'); await shot('layout-colors');
  await click('[data-do=undo]'); await wait(400); assert.deepEqual(look((await rooms())[0]), begun); assert.equal(await page.locator('.look.on').getAttribute('data-layout'), 'start');
  await click('[data-tab=colors]'); await click('[data-look="look.meadow"]'); await wait(300); await home(); await click('[data-room]'); await ready(); await click('[data-do=undo]'); await wait(400); assert.deepEqual(look((await rooms())[0]), tried);

  // One card for each place of the bed. All of them stay where they are, whichever is picked. The ways to set up the rest are in a row below.
  await home(); await click('[data-room]'); await ready(); await page.waitForFunction(() => document.querySelectorAll('#panel .look[data-layout]').length > 1 && document.querySelector('#panel .ways'));
  const cards = () => page.locator('#panel .look[data-layout]').evaluateAll((l) => l.map((b) => b.innerText)), tops = () => page.locator('#panel .look[data-layout]').evaluateAll((l) => l.map((b) => b.offsetTop)), plans = await cards(), high = await tops(), picks = page.locator('#panel .look[data-layout]'); assert.ok(plans.length > 1 && plans.length <= 4); let several = 0;
  for (const size of [{ width: 412, height: 860 }, { width: 1400, height: 900 }]) {
    await page.setViewportSize(size); await wait(400);
    for (let n = 0; n < plans.length; n++) {
      await picks.nth(n).click(); await wait(300); assert.deepEqual(await cards(), plans, 'every card is still there'); assert.match(await picks.nth(n).getAttribute('class'), /\bon\b/); if (size.width === 412) assert.deepEqual(await tops(), high);
      const row = page.locator('#panel .ways [data-layout]'), many = Number(/(\d) ways/.exec(plans[n])?.[1] ?? 0); assert.equal(await row.count(), many); if (!many) continue; several++;
      const second = await row.nth(1).getAttribute('data-layout'); await row.nth(1).click(); await wait(300); assert.equal((await rooms())[0].layout, second); assert.equal((await cards()).length, plans.length); await shot(`ways-${size.width}`);
      await picks.nth((n + 1) % plans.length).click(); await wait(300); assert.equal(await picks.nth(n).getAttribute('data-layout'), second, 'its card keeps the way that was picked'); await picks.nth(n).click(); await wait(300); await page.locator('#panel .ways [data-layout]').first().click(); await wait(300);
    }
  }
  assert.ok(several); await page.setViewportSize({ width: 412, height: 860 }); await wait(400);

  // Another layout is seen from the same angle and as close, from inside, zoomed in and from outside. Opening the room again starts afresh.
  await page.evaluate(async () => { const { Studio } = await import('/src/room/studio.js'), show = Studio.prototype.show; Studio.prototype.show = function (...a) { window.view = this; return show.apply(this, a); }; });
  for (const size of [{ width: 412, height: 860 }, { width: 1400, height: 900 }]) {
    await page.setViewportSize(size); await wait(400); await picks.nth(0).click(); await wait(300); await picks.nth(1).click(); await wait(300);
    for (const [name, turn, tilt, zoom] of [['close', 1.1, -0.2, 1.8], ['inside', -2, 0.1, 1], ['outside', 2.4, -0.3, 0.5]]) {
      const held = () => page.evaluate(() => [view.yaw, view.pitch, view.zoom]), before = await page.evaluate(([a, b, z]) => { view.turnBy(a, b); view.zoomBy(z / view.zoom); return [view.yaw, view.pitch, view.zoom]; }, [turn, tilt, zoom]);
      for (let n = 0; n < plans.length; n++) { await picks.nth(n).click(); await wait(500); assert.deepEqual(await held(), before, `${name}, layout ${n}`); await shot(`held-${name}-${size.width}-${n}`); }
      await click('[data-do=undo]'); await wait(300); assert.deepEqual(await held(), before, 'and after undo');
    }
  }
  await page.setViewportSize({ width: 412, height: 860 }); await wait(400); await home(); await click('[data-room]'); await ready(); assert.equal(await page.evaluate(() => view.zoom), 1);

  // A piece that has to stay: the layouts go around it, or the app says why it can't. One undo takes it back.
  await home(); await click('[data-room]'); await ready(); const view = await page.locator('#view').boundingBox(), now = async () => (await rooms())[0], bedOf = (r) => r.items.find((i) => i.kind === 'bed'), tapBed = async () => { for (const [x, y] of [[0.5, 0.45], [0.5, 0.55], [0.4, 0.5], [0.6, 0.5], [0.5, 0.65], [0.35, 0.6], [0.65, 0.6]]) { await page.mouse.click(view.x + view.width * x, view.y + view.height * y); await wait(400); if (await count('[data-do=pin]') && /bed/i.test(await page.innerText('#panel h3'))) return; } assert.fail('no bed under the finger'); };
  const from = bedOf(await now()).turn; await tapBed(); await click('[data-do=pin]'); await shot('pin'); assert.equal(await count('#sheet [data-pin]'), 5); const free = page.locator('#sheet [data-pin]:not([disabled])', { hasText: 'Move it there' }).first(), to = Number(await free.getAttribute('data-pin')); assert.notEqual(to, from);
  await free.click(); await page.waitForFunction(() => /stays/.test(document.querySelector('#toast').innerText)); await wait(500); assert.equal(bedOf(await now()).turn, to); assert.equal((await now()).pins.length, 1); await shot('pinned');
  for (const key of await page.locator('#panel .look[data-layout]').evaluateAll((l) => l.map((b) => b.dataset.layout))) { await click(`#panel .look[data-layout="${key}"]`); await wait(300); assert.equal(bedOf(await now()).turn, to, 'in every layout'); }
  await click('[data-do=unpin]'); await wait(300); assert.equal((await now()).pins.length, 0); await page.waitForFunction(() => document.querySelectorAll('#panel [data-layout]').length > 1);
  await home(); await click('[data-room]'); await ready(); assert.deepEqual(look(await now()), begun, 'it opens as it always did'); await tapBed(); await click('[data-do=pin]'); await click('[data-pin=here]'); await page.waitForFunction(() => /stays/.test(document.querySelector('#toast').innerText)); assert.deepEqual(look(await now()), begun, 'and staying put moves nothing'); assert.equal((await now()).pins[0].how, 'here');
  await click('[data-do=undo]'); await wait(300); assert.equal((await now()).pins.length, 0); await click('[data-tab=colors]'); await click('[data-look="look.meadow"]'); await wait(300);

  // Back goes one step at a time: the layout, the list of this room's layouts, the rooms. The arrow and the phone's own back button agree.
  const on = (id) => page.waitForSelector(`#${id}:not([hidden])`), panned = async () => { await page.mouse.move(200, 250); await page.mouse.down(); await page.mouse.move(260, 250, { steps: 4 }); await page.mouse.up(); await wait(600); };
  for (const back of [() => page.locator('.screen:not([hidden]) [data-do=leave]').click(), () => page.goBack()]) for (let n = 0; n < 2; n++) {
    await panned(); await back(); await on('layouts'); await page.waitForFunction(() => document.querySelectorAll('#layoutList [data-layout]').length > 1); assert.equal(await count('#layoutList .on'), 1); await shot('list-of-layouts');
    await page.locator('#layoutList [data-layout]').nth(1).click(); await on('studio'); await wait(500); assert.equal(await page.locator('#panel .look.on').getAttribute('data-layout'), (await rooms())[0].layout); await back(); await on('layouts');
    await page.locator('#layoutList .on').click(); await on('studio'); await wait(300); assert.ok(await page.isVisible('#panel')); await back(); await on('layouts'); await back(); await on('home'); await click('[data-room]'); await ready();
  }
  await click('[data-do=undo]'); await wait(300); assert.notDeepEqual(look((await rooms())[0]), begun); await home(); await click('[data-room]'); await ready(); await click('[data-tab=colors]'); await click('[data-look="look.meadow"]'); await wait(300);

  // Saved: the layout is from now on as it was changed. The first one is still there, inside the room.
  await click('[data-do=save]'); await page.waitForSelector('[data-offer]'); await click('[data-do=closeSheet]'); assert.equal(await count('[data-do=ideas]'), 0); await wait(300); await shot('saved'); await home(); assert.doesNotMatch(await page.innerText('#home'), /version|saved/i);
  await click('[data-room]'); await ready(); assert.deepEqual(look((await rooms())[0]), tried); await page.waitForSelector('#panel [data-layout=first]'); await shot('list'); await click('#panel [data-layout=first]'); await wait(400); assert.deepEqual(look((await rooms())[0]), begun);
  assert.equal(await page.locator('#panel .look.on').getAttribute('data-layout'), 'first'); await click('#panel [data-layout=start]'); await wait(400); assert.deepEqual(look((await rooms())[0]), tried);

  // However often it is saved, it stays one. A new one is made only when asked for: it has a name and a card of its own, and the one it came from stays.
  const lay = async () => (await rooms())[0], choices = '#panel [data-of=layouts] .look[data-layout]', colors = async (n) => { await click('[data-tab=colors]'); await page.locator('[data-look]').nth(n).click(); await wait(300); }, layouts = async () => { await click('[data-tab=layouts]'); await page.waitForFunction(() => document.querySelectorAll('#panel [data-of=layouts] .look[data-layout]').length > 1); }, save = async () => { await click('[data-do=save]'); await wait(700); };
  assert.equal(await count('[data-do=saveNew]'), 0, 'nothing changed'); for (const n of [2, 3]) { await colors(n); await save(); } assert.equal((await lay()).saved.length, 1); const orig = look(await lay()); assert.deepEqual((await lay()).saved[0].set, (await lay()).set);
  await layouts(); const before = await count(choices); await colors(4); await layouts(); await shot('changed'); await click('[data-do=saveNew]'); await shot('name'); await page.fill('#newName', 'Movie night'); await click('[data-do=layoutNamed]'); await wait(900); const movie = look(await lay()); assert.deepEqual((await lay()).saved.map((i) => i.layout ?? i.name), ['Movie night', 'start']);
  assert.equal(await count(choices), before + 1); assert.match(await page.innerText(`${choices}.on`), /^Movie night$/); await shot('new-layout'); await click(`${choices}[data-layout=start]`); await wait(500); assert.deepEqual(look(await lay()), orig, 'the one it came from stayed');
  await page.locator(choices, { hasText: 'Movie night' }).click(); await wait(500); assert.deepEqual(look(await lay()), movie); await colors(5); await save(); assert.equal((await lay()).saved.length, 2, 'a change to the new one is a change to that one'); const later = look(await lay()); assert.notDeepEqual(later, movie);
  // Undone after it was saved, it is still that one.
  await click('[data-do=undo]'); await wait(300); await save(); assert.equal((await lay()).saved.length, 2); assert.deepEqual(look(await lay()), movie);
  await home(); await click('[data-room]'); await ready(); assert.deepEqual(look(await lay()), orig); await layouts(); await page.locator(choices, { hasText: 'Movie night' }).click(); await wait(500); assert.deepEqual(look(await lay()), movie, 'both are there next time');
  // One of the app's other layouts, changed and saved, is so next time too.
  const third = await page.locator(choices).evaluateAll((l) => l.map((b) => b.dataset.layout).find((k) => !/^(start|first|v\.)/.test(k))); await click(`${choices}[data-layout="${third}"]`); await wait(500); const plain = look(await lay()); assert.equal(await count('[data-do=saveNew]'), 0); await colors(6); await save(); const mended = look(await lay()), key = (await lay()).layout; assert.notDeepEqual(mended, plain); assert.equal((await lay()).saved.length, 3); await home(); await click('[data-room]'); await ready(); await layouts(); const total = await count(choices); assert.equal(total, before + 1);
  await click(`${choices}[data-layout="${key}"]`); await wait(500); assert.equal((await lay()).layout, key); assert.deepEqual(look(await lay()), mended);
  // Renaming and deleting.
  await page.locator(choices, { hasText: 'Movie night' }).click(); await wait(400); await click('.ways [data-retitle]'); await page.fill('#newName', 'Film night'); await click('[data-do=layoutNamed]'); await page.waitForFunction(() => /Film night/.test(document.querySelector('#panel .look.on').innerText)); await shot('all');
  // Tried and not wanted: back to how it was saved.
  const film = look(await lay()); await colors(7); await layouts(); assert.notDeepEqual(look(await lay()), film); await click('.ways [data-idea]'); await wait(400); assert.deepEqual(look(await lay()), film); assert.equal(await count('.ways [data-idea]'), 0);
  for (const left of [2, 1]) { await click('.ways [data-forget]'); await wait(500); assert.equal((await lay()).saved.length, left); if (left > 1) { await click(`#panel [data-layout="${key}"]`); await wait(500); } } await home();

  // The one on show can be renamed and deleted from its own view, and undo brings it back.
  await click('[data-room]'); await ready(); await colors(4); await click('[data-do=saveNew]'); await page.fill('#newName', 'Twice'); await click('[data-do=layoutNamed]'); await wait(900); await layouts(); const twice = look(await lay()), kept = (await lay()).saved.length; await shot('delete');
  await click('.ways [data-retitle]'); await page.fill('#newName', 'Once'); await click('[data-do=layoutNamed]'); await wait(900); assert.equal(await page.evaluate(() => document.querySelector('#sheet').open), false); assert.equal(await page.innerText(`${choices}.on`), 'Once');
  await click('.ways [data-forget]'); await wait(500); assert.equal((await lay()).saved.length, kept - 1); assert.equal((await lay()).layout, 'start'); assert.doesNotMatch(await page.innerText('#panel'), /Once/); await shot('deleted');
  await click('[data-do=undo]'); await wait(500); assert.equal((await lay()).saved.length, kept); assert.deepEqual(look(await lay()), twice); assert.equal(await page.innerText(`${choices}.on`), 'Once'); await click('.ways [data-forget]'); await wait(500);
  // One of the app's own goes back to how it was made.
  assert.equal((await lay()).saved[0].layout, 'start'); await page.click('.ways [data-forget]'); await wait(500); assert.deepEqual(look(await lay()), begun); assert.equal((await lay()).saved.length, kept - 2); assert.equal(await count('.ways [data-forget]'), 0); await click('[data-do=undo]'); await wait(400); assert.equal((await lay()).saved.length, kept - 1); await home();

  // The same room made twice becomes one, and what was saved in either stays.
  await visit(first); await home(); assert.equal(await count('.room'), 2); await visit(both); let all = (await rooms()).filter((r) => r.name !== 'Sample room'); assert.deepEqual(all.map((r) => [r.id, r.name, r.saved.length]), [['roomone', 'Den', 1]]);
  await page.waitForSelector('#panel [data-layout=first]'); await home(); assert.equal(await count('.room'), 1); await visit(both); await home(); assert.equal(await count('.room'), 1); await shot('one');
  if (errors.length) throw new Error(errors.join('\n')); console.log('versions ok'); await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
