// Shopping notes: written, changed, deleted, kept with the room, and left out of links. On a pretend phone and a computer.
const assert = require('assert/strict'), path = require('path');
const { start, server, out, PHONE, fakePhone } = require('./phone.cjs');

(async () => {
  const { base, browser } = await start(), errors = [];
  await Promise.all([['phone', { viewport: { width: 412, height: 860 }, hasTouch: true, userAgent: PHONE }], ['small', { viewport: { width: 360, height: 640 }, hasTouch: true, userAgent: PHONE }], ['computer', { viewport: { width: 1280, height: 800 } }]].map(async ([name, options]) => {
    const context = await browser.newContext({ ...options, deviceScaleFactor: 2 }); await context.addInitScript(fakePhone); const page = await context.newPage(); page.setDefaultTimeout(40000); page.on('pageerror', (e) => errors.push(e.stack));
    const click = (s) => page.click(s), text = (s) => page.textContent(s), shot = (n) => page.screenshot({ path: path.join(out, `notes-${name}-${n}.png`) }), notes = async () => (await page.evaluate(async () => (await import('/src/room/keep.js')).listRooms()))[0].notes ?? [];
    const has = (s, t) => page.waitForFunction(([q, w]) => document.querySelector(q)?.textContent.includes(w), [s, t]), ready = () => page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 });
    await page.goto(base); await page.waitForSelector('html[data-ready]', { state: 'attached' });
    const link = await page.evaluate(async () => { const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js'); return toLink(makeRoom({ name: 'Test', size: { w: 170, d: 160, h: 96 }, things: ['nightstand', 'nightstand', 'wide'], openings: [{ kind: 'window', wall: 3, at: 40, width: 48, bottom: 36, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } })); });
    await page.goto('about:blank'); await page.goto(`${base}?own${link}`); await ready(); await page.waitForTimeout(700); await shot('panel');

    await click('#panel [data-do=notes]'); await shot('empty'); await click('[data-do=addNote]'); assert.equal((await notes()).length, 0, 'nothing is not a note');
    await page.fill('#note', 'Striped <b>wool</b> rug, ask about sizes\nhttps://shop.example/rug?a=1&b=2'); await click('[data-do=addNote]'); await has('#sheet', 'Open shop.example');
    assert.equal(await page.getAttribute('.note a', 'href'), 'https://shop.example/rug?a=1&b=2'); assert.match(await text('.note p'), /<b>wool<\/b>/);
    await page.fill('#note', 'https://lamps.example/one'); await click('[data-do=addNote]'); await page.waitForFunction(() => document.querySelectorAll('.note').length === 2); await shot('two');
    // Typed but not added, then closed: kept. The panel says how many there are.
    await page.fill('#note', 'Curtain rod'); await click('[data-do=closeSheet]'); await has('#panel', 'Shopping notes (3)'); assert.equal((await notes())[0].text, 'Curtain rod'); await page.waitForSelector('[data-offer]'); assert.match(await text('#sheet'), /Notes saved, but only on/); await click('[data-do=closeSheet]');
    // Changed; and a change that is cancelled.
    await click('#panel [data-do=notes]'); await click('[data-note] >> nth=0'); await page.fill('#note', 'Black curtain rod'); await click('[data-do=addNote]'); await has('.note p', 'Black curtain rod');
    await click('[data-note] >> nth=0'); await page.fill('#note', 'Oops'); await click('[data-do=closeSheet]'); await page.waitForTimeout(300); assert.deepEqual((await notes()).map((i) => i.text.split('\n')[0]), ['Black curtain rod', 'https://lamps.example/one', 'Striped <b>wool</b> rug, ask about sizes']);
    await click('#panel [data-do=notes]'); await click('[data-unnote] >> nth=1'); await page.waitForFunction(() => document.querySelectorAll('.note').length === 2); assert.equal((await notes()).length, 2); await click('[data-do=closeSheet]');
    // In the shopping list, but in no link.
    await click('.top [data-do=share]'); assert.match(await text('#sheet'), /Shopping notes stay on this one/); await click('[data-do=shop]'); assert.match(await text('#sheet'), /My shopping notes.*Black curtain rod/s); await click('[data-do=closeSheet]');
    assert.ok(await page.evaluate(async () => { const k = await import('/src/room/keep.js'), [r] = await k.listRooms(); return !(await k.fromLink(await k.toLink(r))).room.notes && (await (await k.backup([r])).text()).includes('Black curtain rod'); }));
    // A link pasted into the room can go to the notes instead.
    await page.evaluate(() => { document.activeElement?.blur(); const d = new DataTransfer(); d.setData('text', 'Nice lamp https://lamps.example/two'); dispatchEvent(new ClipboardEvent('paste', { clipboardData: d })); }); await click('[data-do=noteIt]'); await has('.note p', 'Nice lamp'); await shot('three'); await click('[data-do=closeSheet]'); assert.equal((await notes()).length, 3);
    // Still there after closing the app, and among the layouts.
    await page.goto('about:blank'); await page.goto(base); await page.waitForSelector('html[data-ready]', { state: 'attached' }); await click('[data-room]'); await page.waitForSelector('[data-do=notes]:visible'); if (await page.isVisible('#studio')) { await ready(); await click('.top [data-do=leave]'); } await has('#layoutMore', 'Shopping notes (3)'); await shot('layouts');
    await click('#layoutMore [data-do=notes]'); await page.fill('#note', 'Fourth'); await click('[data-do=closeSheet]'); await has('#layoutMore', 'Shopping notes (4)'); await context.close();
  }));
  assert.deepEqual(errors, []); await browser.close(); server.close(); console.log('ok: shopping notes');
})().catch((e) => { console.error(e); process.exit(1); });
