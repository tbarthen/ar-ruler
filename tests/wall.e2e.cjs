// Tap a wall, see what could hang there, pick, recolor, take back, and find it again after a reload and on another device.
const { start, server, out, PHONE } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
(async () => {
  const { base, browser } = await start(), errors = [];
  const device = async (o) => { const c = await browser.newContext({ serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'], ...o }), p = await c.newPage(); await p.addInitScript(() => { try { localStorage.roomQuality = '0.12'; } catch { /* a blank page */ } }); p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(e.stack)); return p; };
  const ready = async (p) => { await p.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await p.waitForTimeout(800); };
  const hung = (p) => p.evaluate(async () => (await (await import('/src/room/keep.js')).listRooms())[0].hung), panel = (p) => p.locator('#panel').innerText(), shot = (p, n) => p.screenshot({ path: path.join(out, `wall-${n}.png`) });
  const find = async (p, words, spots) => { for (const [x, y] of spots) { await p.mouse.click(x, y); await p.waitForTimeout(250); if (words.test(await panel(p))) return; } throw new Error(`${words} not found`); };
  const phone = await device({ viewport: { width: 412, height: 860 }, userAgent: PHONE, hasTouch: true }), pc = await device({ viewport: { width: 1000, height: 640 } }); await phone.goto(base);
  const link = () => phone.evaluate(async () => {
    const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js');
    return toLink(makeRoom({ name: 'Test', size: { w: 170, d: 160, h: 96 }, things: ['nightstand', 'nightstand', 'wide'], openings: [{ kind: 'window', wall: 3, at: 40, width: 48, bottom: 36, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } }));
  });
  const room = await link(); await Promise.all([phone.goto(base + '?own' + room).then(() => ready(phone)), pc.goto(base + '?own' + room).then(() => ready(pc))]);

  // A room starts with one calm piece on its emptiest wall.
  const begun = (await hung(phone)).length; assert.equal(begun, 1); await shot(phone, 'start');

  // The picture over the bed: a tap shows the usual choices, and one quiet line leads to what suits this wall.
  const wall = [[100, 170], [130, 200], [160, 220], [200, 200], [250, 200], [300, 200]];
  await find(phone, /What to hang on this wall/, wall); assert.equal(await phone.locator('#sheet[open]').count(), 0); await phone.click('[data-do=hang]'); await phone.waitForTimeout(900);
  const first = await panel(phone); assert.match(first, /″ × \d+″/); assert.match(first, /off the floor/); assert.match(first, /Matches the room/); await shot(phone, 'first'); assert.equal((await hung(phone)).length, begun + 1);
  await phone.click('[data-scheme=bold]'); await phone.waitForTimeout(500); assert.equal((await hung(phone)).at(-1).colors, 'bold');
  await phone.click('[data-do=whyHang]'); assert.match(await phone.locator('#sheet').innerText(), /only an example/); await phone.click('#sheet [data-do=closeSheet]'); await phone.waitForTimeout(200);
  await phone.click('[data-do=undo]'); await phone.waitForTimeout(400); assert.equal((await hung(phone)).at(-1).colors, 'match');
  await phone.click('[data-do=undo]'); await phone.waitForTimeout(400); assert.equal((await hung(phone)).length, begun);
  await phone.locator('[data-hang]').nth(1).click(); await phone.waitForTimeout(600); const kept = await hung(phone); assert.equal(kept.length, begun + 1);
  await phone.click('[data-do=closeSlot]'); await phone.click('[data-do=save]'); await phone.waitForSelector('[data-do=ideas]'); await phone.reload(); await phone.waitForSelector('html[data-ready]'); await phone.click('[data-room]'); await ready(phone); assert.deepEqual(await hung(phone), kept, 'it opens with its starting design, as it was saved'); await phone.click('[data-do=ideas]'); await phone.click('[data-do=restart]'); await phone.waitForTimeout(400); assert.equal((await hung(phone)).length, begun); await phone.click('[data-do=ideas]'); await phone.click('[data-idea]'); await phone.waitForTimeout(400); assert.deepEqual(await hung(phone), kept);

  // On the computer: every wall gets an answer, zoomed out so that two show at once.
  await pc.mouse.move(400, 300); await pc.mouse.wheel(0, 3000); await pc.waitForTimeout(400); const seen = new Set();
  for (let turn = 0; turn < 3; turn++) {
    for (const [x, y] of [[280, 230], [330, 270], [480, 230], [530, 270]]) {
      await pc.mouse.click(x, y); await pc.waitForTimeout(120); if (!await pc.locator('[data-do=hang]').count()) continue;
      await pc.click('[data-do=hang]'); await pc.waitForTimeout(250); const t = await panel(pc); assert.ok(/off the floor|left bare|Bare is best/.test(t), t); seen.add(t.split('\n')[0]);
    }
    await pc.mouse.move(400, 500); await pc.mouse.down(); await pc.mouse.move(650, 500, { steps: 5 }); await pc.mouse.up(); await pc.waitForTimeout(200);
  }
  await shot(pc, 'out'); assert.ok(seen.size > 1, [...seen].join()); assert.ok((await hung(pc)).length > 1);
  if (errors.length) throw new Error(errors.join('\n')); console.log('wall ok', [...seen].join(', ')); await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
