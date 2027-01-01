// A dresser between a closet and a door: the app says the wall there is a guess, takes the real size, and the room follows.
const { tool, start, server, out, PHONE } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
(async () => {
  const { base, browser } = await start(), errors = [];
  for (const [name, options] of [['phone', { viewport: { width: 412, height: 860 }, userAgent: PHONE, hasTouch: true }], ['pc', { viewport: { width: 1200, height: 760 } }]]) {
    const c = await browser.newContext({ ...options, serviceWorkers: 'block' }), p = await c.newPage(), shot = (n) => p.screenshot({ path: path.join(out, `walls-${name}-${n}.png`) }); p.setDefaultTimeout(25000); p.on('pageerror', (e) => errors.push(e.stack));
    await p.addInitScript(() => { if (location.protocol === 'about:') return; localStorage.roomQuality = '0.12'; localStorage.noAR = '1'; localStorage.roomTip = '1'; });
    await p.route('**/src/room/studio.js', async (r) => { const got = await r.fetch(); await r.fulfill({ response: got, body: `${await got.text()}\nconst begin = Studio.prototype.start; Studio.prototype.start = function (...a) { window.view = this; return begin.apply(this, a); };` }); });
    await p.goto(base); const link = await p.evaluate(async () => {
      const { makeRoom, makeItem } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js');
      const r = makeRoom({ name: 'Test', size: { w: 160, d: 150, h: 96 }, bed: null, things: [], openings: [{ kind: 'closet', wall: 2, at: 12, width: 48, bottom: 0, top: 80, plain: true }, { kind: 'door', wall: 2, at: 100, width: 32, bottom: 0, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } });
      r.items = [{ ...makeItem('low'), w: 32, x: 80, y: 149, turn: 2, real: true }]; return toLink(r);
    });
    await p.goto('about:blank'); await p.goto(`${base}?own${link}`); await p.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await p.waitForFunction(() => view.painter.settled);
    const room = async () => { await p.waitForTimeout(300); return (await p.evaluate(async () => (await import('/src/room/keep.js')).listRooms()))[0]; };
    const spot = () => p.evaluate(() => { const c = view.canvas, r = c.getBoundingClientRect(); for (let y = 0.9; y > 0.1; y -= 0.03) for (let x = 0.05; x < 1; x += 0.03) if (document.elementFromPoint(r.x + x * r.width, r.y + y * r.height) === c && view.pieceOf(view.painter.find(view.camera(), x, y)) === 0) return [r.x + x * r.width, r.y + y * r.height]; });
    let at; for (let n = 0; n < 4 && !(at = await spot()); n++) { await tool(p, '[data-do=rotate]'); await p.waitForFunction(() => !view.turning); }
    assert.ok(at, 'the dresser shows'); await shot('before'); await p.mouse.click(...at); await p.waitForSelector('[data-do=bare]'); await p.waitForTimeout(900); await shot('panel'); assert.match(await p.textContent('[data-do=bare]'), /guess: ~34¾″/);
    // Only the trim is known: the wall gets narrower with it, and is still called a guess.
    await p.click('[data-do=bare]'); for (let i = 0; i < 2; i++) await p.click('[data-more="bare.trim"]'); assert.match(await p.textContent('[data-do=useBare]'), /trim width/); await shot('trim'); await p.click('[data-do=useBare]');
    { const q = await room(); assert.equal(q.casing, 3); assert.ok(q.openings.every((o) => o.before === undefined && o.after === undefined)); } assert.match(await p.textContent('[data-do=bare]'), /guess: ~34¼″/); await p.click('.top [data-do=undo]'); await p.waitForTimeout(300);
    await p.click('[data-do=bare]'); assert.match(await p.textContent('dialog h2'), /between the closet and the door/); assert.match(await p.textContent('.sits'), /leaves/);
    for (let i = 0; i < 10; i++) await p.click('[data-less="bare.size"]'); for (let i = 0; i < 4; i++) await p.click('[data-more="bare.trim"]'); assert.match(await p.textContent('.sits'), /32″ low dresser covers some trim on both sides/); await shot('sheet');
    await p.click('[data-do=useBare]'); await p.waitForTimeout(2500); assert.equal(await p.locator('[data-do=bare]').count(), 0, 'no longer a guess'); await shot('after');
    let r = await room(), [a, b] = r.openings; assert.equal(r.casing, 3.5); assert.ok(Math.abs(b.at - a.at - a.width - 7 - 30) < 0.01, `${JSON.stringify(r.openings)}`); assert.equal(r.items[0].x, 80);
    await p.click('.top [data-do=undo]'); r = await room(); assert.equal(r.openings[0].at, 12); assert.ok(!r.casing);
    // The same from above, by tapping the door.
    await p.locator('#panel [data-do=closeSlot]').click().catch(() => {}); await p.click('[data-do=move]'); await p.locator('.opening.door .touch').click(); await p.waitForTimeout(300); await shot('plan'); assert.match(await p.locator('#tools .count').first().innerText(), /~32/); await p.click('[data-more="open.width"]'); await p.click('[data-less="open.width"]'); assert.doesNotMatch(await p.locator('#tools .count').first().innerText(), /~/); { const tall = p.locator('#tools .count').nth(1); assert.match(await tall.innerText(), /~80/); for (let i = 0; i < 3; i++) await p.click('[data-more="open.tall"]'); assert.match(await tall.innerText(), /Tall[^~]*81½/); await shot('plan-tall'); } assert.equal(await p.locator('[data-bare]').count(), 2); await p.locator('[data-bare]').first().click(); await p.click('[data-less="bare.size"]'); await p.click('[data-do=useBare]'); await p.waitForTimeout(200); assert.doesNotMatch(await p.locator('[data-bare]').first().innerText(), /~/); await shot('plan-done');
    await c.close();
  }
  assert.deepEqual(errors, []); await browser.close(); server.close(); console.log('ok: wall gaps and trim');
})().catch((e) => { console.error(e); process.exit(1); });
