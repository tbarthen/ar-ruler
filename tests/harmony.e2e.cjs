// A palette on a room with a dark blind and a hanging beside it, in a real browser: the blind stays dark, trying the ideas changes none of them, and ideas from before the rules follow them once the room is opened again.
const path = require('path'), assert = require('assert/strict');
const { start, server, out, PHONE, fakePhone } = require('./phone.cjs');
(async () => {
  const { base, browser } = await start(), errors = [];
  try {
    const context = await browser.newContext({ serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 412, height: 860 }, hasTouch: true, userAgent: PHONE, deviceScaleFactor: 2 }); await context.addInitScript(() => { try { localStorage.roomQuality ??= '0.02'; localStorage.roomTip = '1'; } catch { /* about:blank */ } }); await context.addInitScript(fakePhone);
    const page = await context.newPage(); page.setDefaultTimeout(40000); page.on('pageerror', (e) => errors.push(e.stack));
    const ready = async () => { await page.waitForSelector('#cover.gone', { state: 'attached' }); await page.waitForTimeout(400); }, room = () => page.evaluate(async () => (await (await import('/src/room/keep.js')).listRooms())[0]), look = async (n) => { await page.locator(`[data-look="fresh.${n}"]`).click(); await page.waitForTimeout(500); const r = await room(); return r.set[`on_${r.openings[0].id}`]; };
    await page.goto(base); const link = await page.evaluate(async () => {
      const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js');
      const r = makeRoom({ name: 'Test', size: { w: 170, d: 160, h: 96 }, things: ['nightstand', 'nightstand', 'wide'], openings: [{ kind: 'window', wall: 3, at: 88, width: 48, bottom: 36, top: 80 }, { kind: 'blocked', wall: 3, at: 26, width: 32, bottom: 0, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } });
      r.set[`on_${r.openings[0].id}`] = 'edge-2c3b59-e6dcc9'; r.set[`on_${r.openings[1].id}`] = 'mine-a16c35-abc123-34x78-c'; r.keep = ['walls', 'floor', 'wood']; r.now = { walls: 'cream', floor: 'oak', wood: 'walnut' }; return toLink(r);
    });
    await page.goto(`${base}?own${link}`); await ready();
    await page.locator('[data-tab=colors]').click(); await page.locator('[data-do=inspo]').first().click(); await page.evaluate(() => navigator.clipboard.writeText('https://coolors.co/3b4a45-a16c35-e1e1e1')); await page.locator('[data-do=pasteInspo]').click(); await page.waitForSelector('.shown .colors'); await page.locator('[data-do=addInspo]').click(); await page.waitForTimeout(600);
    let r = await room(); const blind = r.set[`on_${r.openings[0].id}`]; assert.match(blind, /^edge-3b4a45-/, 'forest green, not oatmeal'); assert.equal(r.set[`on_${r.openings[1].id}`], 'mine-a16c35-abc123-34x78-c');
    await page.waitForTimeout(7000); await page.screenshot({ path: path.join(out, 'harmony-green.png') });
    const bold = await look(1); assert.match(bold, /^edge-3b4a45-/); await look(2); assert.equal(await look(0), blind); assert.equal(await look(1), bold); assert.match(await page.locator('[data-look="fresh.1"]').getAttribute('class'), / on/);
    // Ideas saved before the rules: the room opens with its starting design, and they follow the rules from there.
    await page.evaluate(async () => { const k = await import('/src/room/keep.js'), { paletteLooks } = await import('/src/room/colors.js'), q = (await k.listRooms())[0]; q.fresh = paletteLooks(['#3b4a45', '#a16c35', '#e1e1e1']); await k.saveRoom(q); });
    await page.goto('about:blank'); await page.goto(base); await page.locator('[data-room]').first().click(); await ready();
    // It opens on its layouts, also with ideas waiting under the colors, on a phone and on a computer. Only a link that brings ideas opens on those.
    const tab = () => page.locator('#panel [role=tab][aria-selected=true]').getAttribute('data-tab'); assert.equal(await tab(), 'layouts'); assert.ok(await page.locator('#panel [data-of=layouts]').isVisible()); await page.locator('[data-tab=colors]').click(); await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto('about:blank'); await page.goto(base); await page.locator('[data-room]').first().click(); await ready(); assert.equal(await tab(), 'layouts'); await page.setViewportSize({ width: 412, height: 860 });
    await page.goto('about:blank'); await page.goto(`${base}#ideas=Quiet_harbor:cream.vineblue.linen-8fa3b8.indigo.navyedge.paper.warm.none.white`); await ready(); assert.equal(await tab(), 'colors');
    await page.evaluate(async () => { const k = await import('/src/room/keep.js'), { paletteLooks } = await import('/src/room/colors.js'), q = (await k.listRooms())[0]; q.fresh = paletteLooks(['#3b4a45', '#a16c35', '#e1e1e1']); await k.saveRoom(q); });
    await page.goto('about:blank'); await page.goto(base); await page.locator('[data-room]').first().click(); await ready(); await page.locator('[data-tab=colors]').click(); assert.match(await look(0), /^edge-3b4a45-/);
    assert.deepEqual(errors, []); console.log('ok: color rules');
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
