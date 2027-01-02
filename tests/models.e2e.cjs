// A nightstand that is a model one can buy, and a color for one piece alone, in a real browser: on a pretend phone and on a computer.
const path = require('path'), assert = require('assert/strict');
const { start, server, out, PHONE } = require('./phone.cjs');

(async () => {
  const { base, browser } = await start(), errors = [], all = Object.entries({ phone: { viewport: { width: 412, height: 860 }, hasTouch: true, userAgent: PHONE }, computer: { viewport: { width: 1280, height: 800 } } }).filter(([k]) => !process.env.ONLY || k === process.env.ONLY);
  const run = async ([name, options]) => {
    const p = await (await browser.newContext(options)).newPage(); p.setDefaultTimeout(30000); p.on('pageerror', (e) => errors.push(e.stack)); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await p.addInitScript(() => { localStorage.roomQuality = '0.06'; localStorage.noAR = '1'; localStorage.roomTip = '1'; });
    await p.route('**/src/room/studio.js', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace('this.canvas = canvas;', 'window.studio = this; this.canvas = canvas;') }); });
    const wait = (ms) => p.waitForTimeout(ms), click = async (s) => { await p.locator(s).first().click(); await wait(300); }, now = () => p.evaluate(async () => (await (await import('/src/room/keep.js')).listRooms())[0]), shot = (n) => p.screenshot({ path: path.join(out, `models-${name}-${n}.png`) }), tap = async (o) => { await p.evaluate((o) => { studio.on.onTap(o); }, o); await wait(300); };
    await p.goto(base); await p.waitForSelector('html[data-ready]', { state: 'attached' });
    const link = await p.evaluate(async () => {
      const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js'), set = { floor: 'oak', wood: 'walnut', ...LOOKS[0].set };
      return toLink(makeRoom({ name: 'Test', size: { w: 180, d: 168, h: 96 }, things: ['nightstand', 'nightstand', 'wide'], openings: [{ kind: 'window', wall: 3, at: 60, width: 48, bottom: 36, top: 80 }, { kind: 'door', wall: 2, at: 8, width: 32, bottom: 0, top: 80 }], set, now: { walls: set.walls, floor: 'oak', wood: 'walnut' }, keep: ['walls', 'floor', 'wood'] }));
    });
    await p.goto(`${base}?own${link}`); await p.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 });
    const first = await now(), [a, b] = first.items.filter((i) => i.kind === 'nightstand'), wide = first.items.find((i) => i.kind === 'wide'), of = (r, id) => r.items.find((i) => i.id === id), at = (r, id) => { const bed = r.items.find((i) => i.kind === 'bed'); return [Math.sign(of(r, id).x - bed.x), Math.sign(of(r, id).y - bed.y)]; };
    // One side first, then both, then back.
    await tap({ slot: 'wood', item: a }); assert.equal(await p.locator('[data-model]').count(), 2); await shot('pick'); await click('[data-model=eugene]');
    let r = await now(); assert.deepEqual([of(r, a.id).style, of(r, a.id).w, of(r, b.id).style, of(r, b.id).w], ['eugene', 18.9, undefined, b.w]); assert.deepEqual(at(r, a.id), at(first, a.id));
    assert.match(await p.innerText('#panel'), /Winsome Eugene, espresso/); assert.equal(await p.locator('#panel [data-choice]').count(), 0, 'its color is its own'); assert.equal(await p.locator('#panel [data-do=realSize]').count(), 0, 'and so is its size'); await shot('picked');
    await click('#panel [data-do=drawers]'); assert.match(await p.innerText('#panel'), /The drawer slides out ~10″ and the door swings out ~15″/); assert.match(await p.innerText('#panel [data-do=drawers]'), /Close drawer and door/); await shot('open'); await click('#panel [data-do=drawers]');
    await click('[data-do=bothStands]'); r = await now(); assert.ok([a, b].every((i) => of(r, i.id).style === 'eugene')); assert.equal(await p.locator('[data-do=bothStands]').count(), 0);
    await click('[data-do=undo]'); assert.ok(!of(await now(), b.id).style); await click('#panel [data-model=""]'); r = await now(); assert.deepEqual([of(r, a.id).style, of(r, a.id).w], [undefined, a.w]); await click('[data-model=eugene]');
    // Leaving asks as for any other change, and it is still there when the app is opened again.
    await click('[data-do=closeSlot]'); await click('[data-do=pageSave]'); await p.waitForFunction(() => document.querySelector('#sheet[open] [data-offer]') || (!document.querySelector('#toast').hidden && /^Saved/.test(document.querySelector('#toast').innerText))); if (await p.locator('#sheet[open] [data-offer]').count()) await click('#sheet [data-do=closeSheet]');
    // Espresso for the dresser alone, then for everything.
    await tap({ slot: 'wood', item: wide }); assert.equal(await p.locator('[data-model]').count(), 0); await click('[data-scope=one]'); await click('#panel [data-choice=espresso]'); r = await now(); assert.equal(r.set[`wood_${wide.id}`], 'espresso'); assert.equal(r.set.wood, 'walnut'); assert.match(await p.innerText('#panel .head'), /Espresso/); await shot('one');
    await click('[data-scope=all]'); await click('#panel [data-choice=oak]'); r = await now(); assert.equal(r.set.wood, 'oak'); assert.ok(!Object.keys(r.set).some((k) => k.startsWith('wood_'))); assert.equal(of(r, a.id).style, 'eugene'); await shot('all');
    const wide2 = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth); assert.ok(wide2, 'nothing sticks out');
    // In the plan it can be moved, not made wider.
    await click('[data-do=closeSlot]'); await click('[data-do=pageSave]'); await wait(800); if (await p.locator('#sheet[open] [data-offer]').count()) await click('#sheet [data-do=closeSheet]');
    await p.reload(); await p.waitForSelector('html[data-ready]', { state: 'attached' }); r = await now(); assert.equal(r.saved.length, 1); assert.equal(of(r.saved[0], a.id).style, 'eugene'); assert.equal(r.saved[0].set.wood, 'oak');
  };
  try { await Promise.all(all.map(run)); assert.deepEqual(errors, []); console.log('models: all fine'); } catch (e) { console.error(e, errors); process.exitCode = 1; } finally { await browser.close(); server.close(); }
})();
