// Tap furniture in the room, measure the real one, and the room is fitted to it; then the other device catches up.
const { start, server, out, PHONE, fakePhone } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
(async () => {
  const { base, browser } = await start(), errors = [];
  const device = async (phone) => {
    const c = await browser.newContext(phone ? { viewport: { width: 412, height: 860 }, userAgent: PHONE, hasTouch: true, serviceWorkers: 'block' } : { viewport: { width: 1200, height: 760 }, serviceWorkers: 'block' });
    if (!phone) await c.addInitScript(() => { try { localStorage.noAR = '1'; } catch { /* a blank page */ } }); await c.addInitScript(fakePhone);
    const p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(e.stack)); return p;
  };
  const open = async (p, url) => { await p.goto('about:blank'); await p.goto(url); await p.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await p.waitForTimeout(900); };
  const items = (p) => p.evaluate(async () => (await (await import('/src/room/keep.js')).listRooms())[0].items), shot = (p, n) => p.screenshot({ path: path.join(out, `size-${n}.png`) });
  const find = async (p, words, spots) => { for (const [x, y] of spots) { if (await p.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#looking'), [x, y])) continue; await p.mouse.click(x, y); await p.waitForTimeout(350); if (words.test(await p.locator('#panel').innerText())) return; } throw new Error(`${words} not found`); };
  const grid = (x0, x1, y0, y1, s) => { const l = []; for (let y = y1; y >= y0; y -= s) for (let x = x0; x <= x1; x += s) l.push([x, y]); return l; };
  const phone = await device(true), pc = await device(false); await phone.goto(base);
  const link = await phone.evaluate(async () => {
    const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js');
    return toLink(makeRoom({ name: 'Test', size: { w: 170, d: 160, h: 96 }, things: ['nightstand', 'nightstand', 'tall', 'low'], openings: [{ kind: 'window', wall: 3, at: 40, width: 48, bottom: 36, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } }));
  });
  await Promise.all([open(phone, `${base}?own${link}`), open(pc, `${base}?own${link}`)]);
  const mark = async (x, y, up) => { await phone.evaluate((p) => sim.aim(...p), [x, y, up]); await phone.waitForTimeout(700); await phone.mouse.click(206, 500); await phone.waitForTimeout(60); }, hint = () => phone.textContent('.hint');
  const low = () => phone.evaluate(() => sim.aim(2, 2.4, 0)), begin = async () => { await low(); await phone.click('[data-do=realSize]'); await phone.click('.step [data-do=ok]'); await phone.waitForFunction(() => /Now the/.test(document.querySelector('.step h2').textContent)); };

  // The bed, 1.68 m wide, 2.18 long, 71 cm up to the bedding and 1.22 to the top of its headboard.
  await find(phone, /Bedding/, grid(150, 260, 330, 420, 40)); await shot(phone, 'bed-panel'); assert.match(await phone.locator('#panel').innerText(), /Measure the real bed\s+Now a guess: 66 × 86/);
  await begin(); await shot(phone, 'bed-step'); await phone.click('.step [data-do=ok]');
  await mark(1, 2.3, 0); await mark(2.68, 2.3, 0); assert.match(await hint(), /top of the bedding/); await mark(2.68, 2.3, 0.71); assert.match(await hint(), /on top/); await mark(2.68, 4.48, 0.71); assert.match(await hint(), /top of the headboard/);
  await phone.evaluate(() => sim.aim(2.68, 4.48, 1.22)); await phone.waitForTimeout(250); await shot(phone, 'bed-mark'); await mark(2.68, 4.48, 1.22);
  await phone.waitForSelector('dialog [data-do=useSize]'); await phone.waitForTimeout(200); await shot(phone, 'bed-check'); await phone.click('[data-more="real.w"]'); await phone.click('[data-do=useSize]'); await phone.waitForTimeout(700);
  const bed = (await items(phone)).find((i) => i.kind === 'bed'); for (const [k, v] of [['w', 67], ['d', 86], ['h', 48], ['top', 28]]) assert.ok(Math.abs(bed[k] - v) <= 1, `${k} is ${bed[k]}`); assert.equal(bed.real, true);
  await phone.waitForTimeout(2500); await shot(phone, 'bed-done'); assert.match(await phone.locator('#panel').innerText(), /Real size: 6/); await phone.click('[data-do=closeSlot]');

  // A dresser, from another place in the room; leaving the camera brings up its size to type.
  let found; for (let n = 0; n < 3 && !found; n++) { await phone.click('[data-do=rotate]'); await phone.waitForTimeout(1200); await shot(phone, `turn-${n}`); found = await find(phone, /Tall dresser/, grid(30, 390, 210, 380, 60)).then(() => true, () => false); if (!found) await phone.locator('#panel [data-do=closeSlot]').click({ timeout: 500 }).catch(() => {}); }
  assert.ok(found, 'the dresser can be tapped'); await shot(phone, 'tall-panel'); await begin(); const x = await phone.locator('#scan [data-do=leave]').boundingBox(); assert.ok(x.y >= 56 && x.width >= 60); await phone.click('.step [data-do=ok]'); await shot(phone, 'scan'); await phone.mouse.click(x.x + x.width + 12, x.y + x.height + 10); await phone.waitForSelector('dialog [data-do=again]');
  await low(); await phone.click('[data-do=again]'); await phone.click('.step [data-do=ok]'); await phone.waitForFunction(() => /Now the tall/.test(document.querySelector('.step h2').textContent)); await phone.click('.step [data-do=ok]');
  await mark(0.6, 2.5, 0); await mark(1.82, 2.5, 0); await mark(1.82, 2.5, 1.4); await mark(1.82, 3.06, 0); await phone.click('[data-do=useSize]'); await phone.waitForTimeout(500);
  const tall = (await items(phone)).find((i) => i.kind === 'tall'); for (const [k, v] of [['w', 48], ['d', 22], ['h', 55]]) assert.ok(Math.abs(tall[k] - v) <= 1, `${k} is ${tall[k]}`); await phone.waitForTimeout(1500); await shot(phone, 'tall-done');
  await phone.click('.top [data-do=undo]'); await phone.waitForTimeout(300); assert.equal((await items(phone)).find((i) => i.kind === 'tall').w, 42); await phone.locator('#panel [data-do=closeSlot]').click().catch(() => {});

  // The computer has the same room with the old sizes: the link from the phone brings the new ones, and an old link does not take them away.
  await phone.click('.top [data-do=share]'); await phone.click('[data-do=sendMine]'); await phone.waitForTimeout(300); const fresh = await phone.evaluate(() => sent.at(-1).url);
  await open(pc, fresh); assert.equal((await items(pc)).find((i) => i.kind === 'bed').w, bed.w); await open(pc, `${base}?own${link}`); assert.equal((await items(pc)).find((i) => i.kind === 'bed').w, bed.w);
  await find(pc, /Bedding/, grid(300, 460, 420, 560, 50)); await shot(pc, 'pc-panel'); await pc.click('[data-do=realSize]'); assert.match(await pc.locator('dialog').innerText(), /open this room on your phone/); await shot(pc, 'pc-sheet');
  assert.deepEqual(errors, []); await browser.close(); server.close(); console.log('ok: real sizes');
})().catch((e) => { console.error(e); process.exit(1); });
