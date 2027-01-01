// A window, and a door nobody uses, each with a covering of its own: tap, pick the kind, then the color; undo, versions, reload, and back to the whole wall.
const { answer, start, server, out, PHONE } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
(async () => {
  const { base, browser } = await start(), errors = [];
  const device = async (o) => { const c = await browser.newContext({ serviceWorkers: 'block', ...o }), p = await c.newPage(); await p.addInitScript(() => { try { localStorage.roomQuality = '0.12'; } catch { /* a blank page */ } }); p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text())); return p; };
  const ready = async (p) => { await p.waitForSelector('#cover.gone', { state: 'attached', timeout: 90000 }); await p.waitForTimeout(800); };
  const saved = (p) => p.evaluate(async () => { const r = (await (await import('/src/room/keep.js')).listRooms())[0]; return Object.fromEntries(Object.entries(r.set).filter(([k]) => k.startsWith('on_')).map(([k, v]) => [r.openings.find((o) => `on_${o.id}` === k).kind, v])); });
  const panel = (p) => p.locator('#panel').innerText(), shot = (p, n) => p.screenshot({ path: path.join(out, `covers-${n}.png`) }), tap = async (p, s) => { await p.locator(s).first().click(); await p.waitForTimeout(500); };
  const find = async (p, words) => { const b = await p.locator('#view').boundingBox(); for (let turn = 0; turn < 9; turn++) { for (const [u, v] of [[0.5, 0.35], [0.35, 0.35], [0.65, 0.35], [0.2, 0.35], [0.8, 0.35], [0.5, 0.25]]) { await p.mouse.click(b.x + b.width * u, b.y + Math.min(b.height, 520) * v); await p.waitForTimeout(200); if (words.test(await panel(p))) return; } if (await p.locator('[data-do=closeSlot]').count()) await p.click('[data-do=closeSlot]'); await p.mouse.move(b.x + b.width * 0.7, b.y + 150); await p.mouse.down(); await p.mouse.move(b.x + b.width * 0.4, b.y + 150, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(500); if (await p.locator('#studio.away').count()) { await p.click('#bringBack'); await p.waitForTimeout(600); } } throw new Error(`${words} not found`); };
  const link = (p, openings) => p.evaluate(async (openings) => {
    const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js');
    return toLink(makeRoom({ name: 'Test', size: { w: 170, d: 160, h: 96 }, things: ['nightstand', 'nightstand', 'wide'], openings, set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } }));
  }, openings);
  const W = { kind: 'window', wall: 3, at: 88, width: 48, bottom: 36, top: 80 }, D = { kind: 'blocked', wall: 3, at: 26, width: 32, bottom: 0, top: 80 };
  const open = async (p, openings) => { await p.goto(base); await p.goto(`${base}?own${await link(p, openings)}`); await ready(p); };
  const phone = await device({ viewport: { width: 412, height: 860 }, userAgent: PHONE, hasTouch: true }), pc = await device({ viewport: { width: 1200, height: 760 } }), bare = await device({ viewport: { width: 1000, height: 640 } });

  await Promise.all([(async () => { // an ordinary window: nothing about doors anywhere
    await open(phone, [W]); await find(phone, /Window wall/); assert.match(await panel(phone), /Cover just the window/); assert.doesNotMatch(await panel(phone), /door/i); await shot(phone, 'whole');
    await tap(phone, '[data-do=split]'); let t = await panel(phone); assert.match(t, /^Window\n/); assert.doesNotMatch(t, /door|Woven/i); assert.match((await saved(phone)).window, /^drapes|^shade|^shoji/);
    await tap(phone, '[data-own^=shade]'); assert.match((await saved(phone)).window, /^shade/); await shot(phone, 'shade');
    await tap(phone, '[data-do=recolor]'); await shot(phone, 'colors'); await phone.locator('#panel .chip[data-own]').nth(3).click(); await phone.waitForTimeout(400); const was = (await saved(phone)).window; assert.match(was, /^shade-/);
    await phone.locator('[data-any=own]').evaluate((e) => { e.value = '#335577'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await phone.waitForTimeout(400); assert.equal((await saved(phone)).window, 'shade-335577');
    await tap(phone, '[data-do=undo]'); assert.equal((await saved(phone)).window, was); await tap(phone, '[data-do=kinds]'); await tap(phone, '[data-own^=edge]'); const edge = (await saved(phone)).window; assert.match(edge, /^edge-/);
    await tap(phone, '[data-do=closeSlot]'); await answer(phone, true); await phone.reload(); await phone.waitForSelector('html[data-ready]'); await phone.click('[data-room]'); await ready(phone); // a room opens with its starting design, as it was saved
    assert.equal((await saved(phone)).window, edge); await find(phone, /^Window\n/); await tap(phone, '[data-do=whole]'); assert.deepEqual(await saved(phone), {}); assert.match(await panel(phone), /Window wall/);
    await tap(phone, '[data-do=closeSlot]'); await answer(phone, false); assert.equal((await saved(phone)).window, edge); await shot(phone, 'back');
  })(), (async () => { // a window beside a door nobody uses
    await open(pc, [W, D]); await find(pc, /Window wall/); assert.match(await panel(pc), /Cover the window and the door separately/); await tap(pc, '[data-do=split]'); assert.equal(Object.keys(await saved(pc)).length, 2);
    if (/^Window\n/.test(await panel(pc))) { await tap(pc, '[data-do=ownNext]'); await answer(pc, true); } assert.match(await panel(pc), /^Unused door\n/); await tap(pc, '[data-own^=weave]'); assert.match((await saved(pc)).blocked, /^weave/); assert.match((await saved(pc)).window, /^drapes|^shade|^shoji/); await shot(pc, 'weave');
    for (const k of ['shoji', 'edge', 'shade', 'drapes']) { await tap(pc, `[data-own^=${k}]`); assert.match((await saved(pc)).blocked, new RegExp(`^${k}`)); }
    await tap(pc, '[data-do=closeSlot]'); await answer(pc, true); await tap(pc, '[data-tab=colors]'); await pc.locator('[data-look]').nth(3).click(); await pc.waitForTimeout(500); assert.match((await saved(pc)).blocked, /^drapes/); await tap(pc, '[data-tab=layouts]'); await pc.waitForFunction(() => document.querySelectorAll('[data-layout]').length > 1, null, { timeout: 90000 }); await pc.locator('[data-layout]').nth(1).click(); await pc.waitForTimeout(600); assert.deepEqual(await saved(pc), {}, 'another layout has nothing of it'); await pc.locator('[data-layout]').nth(0).click(); await pc.waitForTimeout(600); assert.match((await saved(pc)).blocked, /^drapes/); await tap(pc, '[data-do=day]'); await shot(pc, 'day');
  })(), (async () => { // a door nobody uses on a wall without windows: bare until it is tapped
    await open(bare, [{ ...W, wall: 1 }, D]); assert.deepEqual(await saved(bare), {}); await find(bare, /^Unused door\n/); assert.doesNotMatch(await panel(bare), /whole wall/); await tap(bare, '[data-own^=shoji]'); assert.deepEqual(Object.keys(await saved(bare)), ['blocked']); await shot(bare, 'door'); await tap(bare, '[data-own=bare]'); assert.deepEqual(await saved(bare), {});
  })()]);
  if (errors.length) throw new Error(errors.join('\n')); console.log('covers ok'); await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
