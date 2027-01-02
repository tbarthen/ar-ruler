// A change stays in the layout it was made in, and leaving the page of one thing asks whether to save it. Not saved, all is as it was.
const { start, server, out, PHONE } = require('./phone.cjs'), assert = require('assert/strict'), path = require('path');
(async () => {
  const { base, browser } = await start(), errors = [];
  const device = async (name, o) => {
    const c = await browser.newContext({ serviceWorkers: 'block', ...o }), p = await c.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(`${name}: ${e.stack}`)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(`${name}: ${m.text()}`));
    await p.addInitScript(() => { try { localStorage.roomQuality = '0.06'; } catch { /* a blank page */ } });
    await p.route('**/src/room/studio.js', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: (await a.text()).replace('this.canvas = canvas;', 'window.studio = this; this.canvas = canvas;') }); });
    const wait = (ms) => p.waitForTimeout(ms), click = async (s) => { await p.locator(s).first().click(); await wait(350); }, now = () => p.evaluate(async () => (await (await import('/src/room/keep.js')).listRooms())[0]);
    const cards = '#panel .look[data-layout]', ready = async () => { await p.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await p.waitForFunction((c) => document.querySelectorAll(c).length > 2, cards, { timeout: 60000 }); };
    const link = await (async () => { await p.goto(base); await p.waitForSelector('html[data-ready]'); return p.evaluate(async () => {
      const { makeRoom } = await import('/src/room/plan.js'), { toLink } = await import('/src/room/keep.js'), { LOOKS } = await import('/src/room/style.js'), set = { floor: 'oak', wood: 'walnut', ...LOOKS[0].set };
      return toLink(makeRoom({ name: 'Test', size: { w: 170, d: 160, h: 96 }, things: ['wide'], openings: [{ kind: 'window', wall: 3, at: 88, width: 48, bottom: 36, top: 80 }, { kind: 'blocked', wall: 3, at: 26, width: 32, bottom: 0, top: 80 }], set, now: { walls: set.walls, floor: 'oak', wood: 'walnut' }, keep: ['walls', 'floor', 'wood'] }));
    }); })(); await p.goto(`${base}?own${link}`); await ready();
    const tap = async (o) => { await p.evaluate((o) => { studio.on.onTap(o); }, o); await wait(350); }, asks = () => p.evaluate(() => document.querySelector('#sheet').open && /Save your changes/.test(document.querySelector('#sheet').innerText)), shot = (n) => p.screenshot({ path: path.join(out, `apart-${name}-${n}.png`) });
    const save = async () => { await click('[data-do=pageSave]'); await p.waitForFunction(() => document.querySelector('#sheet[open] [data-offer]') || (!document.querySelector('#toast').hidden && /^Saved/.test(document.querySelector('#toast').innerText))); if (await p.locator('#sheet [data-offer]').count()) await click('#sheet [data-do=closeSheet]'); }, other = async (s) => { const id = await p.locator(`${s} [data-choice]:not(.on)`).first().getAttribute('data-choice'); await click(`${s} [data-choice="${id}"]`); return id; };
    return { p, wait, click, now, cards, ready, tap, asks, shot, save, other };
  };
  const look = (r) => [r.set, r.items.map((i) => [i.id, i.x, i.y, i.turn]), r.hung];
  const go = async (name, o) => {
    const { p, wait, click, now, cards, ready, tap, asks, shot, save, other } = await device(name, o), begun = look(await now()), order = await p.locator(cards).evaluateAll((l) => l.map((b) => b.dataset.layout)), nth = async (n) => { await p.locator(`#panel .look[data-layout="${order[n]}"]`).click(); await wait(350); }, rug = async () => { await tap({ slot: 'rug' }); };
    // Nothing changed: no question. A lock alone changes nothing that shows.
    await rug(); await click('#panel [data-keep=rug]'); await click('#panel [data-keep=rug]'); await click('[data-do=closeSlot]'); assert.equal(await asks(), false); assert.equal(await p.locator('#panel .tabs').count(), 1);
    // Not saved: back to how it was, and undo doesn't bring it back in pieces.
    await rug(); await click('[data-kindof=rug]:not(.on)'); await click('[data-do=recolor]'); await other('#panel'); assert.notDeepEqual(look(await now()), begun); await click('[data-do=closeSlot]'); assert.ok(await asks()); await wait(300); await shot('ask');
    await click('#sheet [data-do=closeSheet]'); assert.notDeepEqual(look(await now()), begun, 'still trying'); assert.ok(await p.locator('#panel [data-do=closeSlot]').count(), 'and still on its page');
    await click('[data-do=closeSlot]'); await click('[data-do=pageDrop]'); assert.deepEqual(look(await now()), begun); assert.equal(await p.locator('#panel .tabs').count(), 1); assert.equal((await now()).saved.length, 0);
    // A tap on something else leaves the page too; the same thing again doesn't. On a desk, Escape leaves as well.
    await rug(); await click('[data-kindof=rug]:not(.on)'); await rug(); assert.equal(await asks(), false); await tap({ slot: 'bedding' }); assert.ok(await asks()); await click('[data-do=pageDrop]'); assert.match(await p.innerText('#panel h3'), /Bed/); assert.deepEqual(look(await now()), begun);
    await click('#panel [data-kindof=bedding]:not(.on), #panel [data-choice]:not(.on)'); await p.keyboard.press('Escape'); assert.ok(await asks()); await click('[data-do=pageDrop]'); assert.deepEqual(look(await now()), begun);
    // Undone by hand, there is nothing to ask.
    await rug(); await click('[data-kindof=rug]:not(.on)'); await click('[data-do=undo]'); await click('[data-do=closeSlot]'); assert.equal(await asks(), false);
    // Saved, also for what is locked, such as the floor: in this layout alone. The others, seen before or not, keep their own.
    await nth(1); const second = look(await now()); await nth(0); await tap({ slot: 'floor' }); const floor = await other('#panel'); await click('[data-do=closeSlot]'); await save(); assert.equal((await now()).set.floor, floor); assert.equal((await now()).saved.length, 1);
    await nth(1); assert.deepEqual(look(await now()), second); await nth(2); assert.equal((await now()).set.floor, 'oak'); assert.equal((await now()).now.floor, 'oak'); await nth(0); assert.equal((await now()).set.floor, floor); assert.equal((await now()).now.floor, floor, 'the lock holds what this one has');
    // A covering for the unused door, locked, and a window that is always covered.
    await nth(1); await tap({ slot: 'curtains', at: { wall: 3, along: 110 } }); await click('[data-do=shut]'); await click('[data-do=split]'); if (/^Window\n/.test(await p.innerText('#panel'))) { await click('[data-do=ownNext]'); if (await asks()) await save(); } assert.match(await p.innerText('#panel'), /^Unused door/);
    await click('#panel [data-own^=weave]'); await click('#panel [data-keep=own]'); await click('[data-do=closeSlot]'); await save(); const door = await now(), covers = (r) => Object.keys(r.set).filter((k) => /^(on|shut)_/.test(k)); assert.ok(covers(door).length >= 2);
    await nth(0); assert.deepEqual(covers(await now()), []); await nth(2); assert.deepEqual(covers(await now()), []); await nth(1); assert.deepEqual((await now()).set, door.set); assert.deepEqual((await now()).keep, door.keep); await shot('door');
    // A look on another layout keeps to itself too.
    await click('[data-tab=colors]'); await click('[data-look="look.meadow"]'); await click('[data-tab=layouts]'); await nth(2); assert.equal((await now()).set.bedding, begun[0].bedding);
    // Back, by the arrow and by the phone's own button: it asks, then goes on to the list of layouts.
    const at = look(await now()); for (const [n, back] of [() => click('.top [data-do=leave]'), () => p.goBack()].entries()) {
      await rug(); await click('[data-kindof=rug]:not(.on)'); await back(); await wait(300); assert.ok(await asks(), `back ${n}`); await click('[data-do=pageDrop]'); await p.waitForSelector('#layouts:not([hidden])'); await p.waitForFunction(() => document.querySelector('#layoutList .on')); await click('#layoutList .on'); assert.deepEqual(look(await now()), at);
    }
    await rug(); await click('[data-kindof=rug]:not(.on)'); const kept = (await now()).set.rug; await click('.top [data-do=leave]'); await save(); await p.waitForSelector('#layouts:not([hidden])'); assert.equal(await p.evaluate(() => document.querySelector('#sheet').open), false); await click('#layouts [data-do=leave]'); await p.waitForSelector('#home:not([hidden])');
    await p.reload(); await p.waitForSelector('html[data-ready]'); await click('[data-room]'); await ready(); assert.equal((await now()).set.floor, floor); await nth(2); assert.equal((await now()).set.rug, kept); await nth(1); assert.deepEqual(covers(await now()), covers(door)); await nth(0); assert.notEqual((await now()).set.rug, kept);
    // A real size is a fact: it stays when the rest isn't saved.
    const bed = (await now()).items.find((i) => i.kind === 'wide'); await tap({ slot: 'wood', item: bed }); await other('#panel'); await click('[data-do=realSize]'); await click('#sheet [data-less="real.w"]'); await click('#sheet [data-do=useSize]'); const wood = (await now()).set.wood; await click('[data-do=closeSlot]'); assert.ok(await asks()); await click('[data-do=pageDrop]'); const last = await now(); assert.notEqual(last.set.wood, wood); assert.equal(last.items.find((i) => i.id === bed.id).w, Math.round(bed.w) - 1);
  };
  const only = process.argv[2]; await Promise.all([only !== 'desk' && go('phone', { viewport: { width: 412, height: 860 }, userAgent: PHONE, hasTouch: true }), only !== 'phone' && go('desk', { viewport: { width: 1200, height: 760 } })]);
  if (errors.length) throw new Error(errors.join('\n')); console.log('apart ok'); await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
