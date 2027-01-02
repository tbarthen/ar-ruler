// Anything that can be tapped can be removed on its own page: furniture and small things from every layout or only this one, the rest from this one. Undo brings it back.
const { start, server, out, PHONE } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
(async () => {
  const { base, browser } = await start(), errors = [];
  const go = async (on, o, part) => {
    const name = `${on}-${part}`;
    const c = await browser.newContext({ serviceWorkers: 'block', ...o }), p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', (e) => errors.push(`${name}: ${e.stack}`)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
    await p.addInitScript(() => { try { localStorage.roomQuality = '0.06'; } catch { /* a blank page */ } });
    await p.route('**/src/room/studio.js', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace('this.canvas = canvas;', 'window.studio = this; this.canvas = canvas;') }); });
    const wait = (ms) => p.waitForTimeout(ms), click = async (s) => { await p.locator(s).first().click(); await wait(300); }, now = () => p.evaluate(async () => (await (await import('/src/room/keep.js')).listRooms())[0]);
    const cards = '#panel .look[data-layout]', found = () => p.waitForFunction((c) => document.querySelectorAll(c).length > 1 && !document.querySelector('.finding'), cards, { timeout: 60000 }), ready = async () => { await p.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await found(); };
    const link = await (async () => { await p.goto(base); await p.waitForSelector('html[data-ready]'); return p.evaluate(async () => {
      const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js'), set = { floor: 'oak', wood: 'walnut', ...LOOKS[0].set }, pet = { w: 24, d: 24, h: 7, real: true };
      return toLink(makeRoom({ name: 'Test', size: { w: 180, d: 168, h: 96 }, things: ['nightstand', 'nightstand', 'wide', 'petbed', 'petbed'], sizes: { petbed: pet }, openings: [{ kind: 'window', wall: 3, at: 60, width: 48, bottom: 36, top: 80 }, { kind: 'door', wall: 2, at: 8, width: 32, bottom: 0, top: 80 }], set, now: { walls: set.walls, floor: 'oak', wood: 'walnut' }, keep: ['walls', 'floor', 'wood'] }));
    }); })(); await p.goto(`${base}?own${link}`); await ready();
    const tap = async (o) => { await p.evaluate((o) => { studio.on.onTap(o); }, o); await wait(300); }, shot = (n) => p.screenshot({ path: path.join(out, `remove-${name}-${n}.png`) }), pets = (r) => r.items.filter((i) => i.kind === 'petbed'), everywhere = (r, id) => JSON.stringify([r.items, r.aside, r.base, r.saved]).includes(id), undo = () => click('[data-do=undo]'), other = () => p.locator(`${cards}:not(.on)`).first().click().then(() => wait(300));
    const kept = async () => { await p.waitForFunction(() => document.querySelector('#sheet[open] [data-offer]') || (!document.querySelector('#toast').hidden && /^Saved/.test(document.querySelector('#toast').innerText))); if (await p.locator('#sheet[open] [data-offer]').count()) await click('#sheet [data-do=closeSheet]'); };
    const first = await now(); assert.equal(pets(first).length, 2); const [a, b] = pets(first);
    let r; try {
    if (part === 'pets') {
    // A layout saved with another rug. Taking a pet bed away for good reaches it too, and it goes on being saved.
    await tap({ slot: 'rug' }); await click('[data-kindof=rug]:not(.on)'); await click('[data-do=closeSlot]'); await click('[data-do=pageSave]'); await kept(); assert.equal((await now()).saved.length, 1);
    await tap({ item: a }); await wait(300); await shot('page'); await click('[data-do=removeIt]'); assert.match(await p.innerText('#sheet'), /Your other pet bed stays/); await wait(300); await shot('ask'); await click('[data-do=removeAll]');
    r = await now(); assert.equal(everywhere(r, a.id), false); assert.equal(pets(r).length, 1); assert.equal(r.saved.length, 1); assert.equal(await p.locator('[data-do=saveNew]').count(), 0, 'nothing left to save'); assert.match(await p.innerText('#toast'), /gone from every layout/); await shot('gone'); await found();
    await other(); assert.equal(everywhere(await now(), a.id), false); await undo();
    // Undo, then again, and it is still gone after the app is opened anew.
    await undo(); r = await now(); assert.equal(pets(r).length, 2); assert.ok(JSON.stringify(r.base).includes(a.id) && JSON.stringify(r.saved).includes(a.id)); await found();
    await tap({ item: a }); await click('[data-do=removeIt]'); await click('[data-do=removeAll]'); await found(); await p.reload(); await p.waitForSelector('html[data-ready]'); await click('[data-room]'); await ready(); r = await now(); assert.equal(everywhere(r, a.id), false); assert.deepEqual(pets(r).map((i) => i.id), [b.id]);
    // Only from this layout: the others keep it, the cards stay, and it can be saved.
    const count = await p.locator(cards).count(); await tap({ item: b }); await click('[data-do=removeIt]'); await click('[data-do=removeHere]'); r = await now(); assert.equal(pets(r).length, 0); assert.ok(r.aside.some((i) => i.id === b.id)); assert.equal(await p.locator('.finding').count(), 0); assert.equal(await p.locator(cards).count(), count);
    await click('[data-do=save]'); await kept(); r = await now(); assert.equal(r.saved.length, 1, 'the same layout, not another one'); await other(); assert.equal(pets(await now()).length, 1); await p.reload(); await p.waitForSelector('html[data-ready]'); await click('[data-room]'); await ready(); assert.equal(pets(await now()).length, 0); await other(); assert.equal(pets(await now()).length, 1);
    // A dresser, only here, is still this layout too.
    const key = (await now()).layout; await tap({ item: (await now()).items.find((i) => i.kind === 'wide') }); await click('[data-do=removeIt]'); await click('[data-do=removeHere]'); assert.equal((await now()).layout, key); await undo();
    }
    if (part === 'rest') {
    // Small things, from every layout, and back from the nightstand they stood on.
    await tap({ slot: 'vase' }); await shot('vase'); await click('[data-do=removeIt]'); await click('[data-do=removeAll]'); r = await now(); assert.ok([r, r.base, ...r.saved].every((d) => d.set.no_vase === '1')); await other(); assert.equal((await now()).set.no_vase, '1');
    await tap({ item: (await now()).items.find((i) => i.kind === 'nightstand') }); await shot('nightstand'); await click('[data-back=vase]'); assert.equal((await now()).set.no_vase, '0'); await undo(); await click('[data-do=closeSlot]');
    // What each layout chooses for itself.
    for (const [slot, on] of [['rug', 'floor'], ['light', 'trim'], ['lamps'], ['art']]) { if (/none/.test((await now()).set[slot])) continue; await tap({ slot }); await click('[data-do=removeIt]'); assert.equal((await now()).set[slot], 'none'); assert.equal(await p.locator('[data-do=removeIt]').count(), 0); await click('[data-do=closeSlot]'); await click('[data-do=pageSave]'); await kept(); if (on) { await tap({ slot: on }); await click(`[data-back=${slot}]`); assert.notEqual((await now()).set[slot], 'none'); await undo(); await click('[data-do=closeSlot]'); } }
    const win = (await now()).openings.find((q) => q.kind === 'window'); await tap({ slot: 'curtains', at: { wall: win.wall, along: win.at + 10 } }); await click('[data-do=removeIt]'); assert.equal((await now()).set[`on_${win.id}`], 'bare'); await shot('bare-window'); await click('[data-do=closeSlot]'); await click('[data-do=pageDrop]');
    }
    if (part === 'all') {
    // The bed, and then everything: the app goes on working, and undo brings it all back.
    const all = (await now()).items.length; await tap({ slot: 'bedding' }); await click('[data-do=removeIt]'); assert.match(await p.innerText('#sheet h2'), /Remove the bed/); await click('[data-do=removeAll]'); assert.ok(!(await now()).items.some((i) => i.kind === 'bed')); await shot('no-bed');
    let n = 1; for (let i; (i = (await now()).items[0]); n++) { await tap({ item: i }); await click('[data-do=removeIt]'); if (await p.evaluate(() => document.querySelector('#sheet').open)) await click('[data-do=removeAll]'); } await shot('empty'); for (; n; n--) await undo(); assert.equal((await now()).items.length, all); await found();
    // Delete in the strip under Rearrange is for good as well.
    const wide = (await now()).items.find((i) => i.kind === 'wide'); await click('[data-do=move]'); await p.click(`[data-item="${wide.id}"]`); await click('[data-do=setAside]'); await click('[data-do=bin]'); await click('[data-do=planDone]'); assert.equal(everywhere(await now(), wide.id), false); await undo(); r = await now(); assert.ok(JSON.stringify(r.base).includes(wide.id) && r.items.some((i) => i.id === wide.id));
    }
    await c.close();
    } catch (e) { await shot('failed').catch(() => {}); throw e; }
  };
  const phone = { viewport: { width: 412, height: 860 }, userAgent: PHONE, hasTouch: true }, desk = { viewport: { width: 1200, height: 760 } }, only = process.argv.slice(2), runs = [['phone', phone, 'pets'], ['phone', phone, 'rest'], ['phone', phone, 'all'], ['desk', desk, 'pets'], ['desk', desk, 'rest'], ['desk', desk, 'all']];
  await Promise.all(runs.filter((r) => only.every((w) => r.includes(w))).map((r) => go(...r)));
  if (errors.length) throw new Error(errors.join('\n')); console.log('remove ok'); await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
