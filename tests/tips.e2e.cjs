// Tapping a thing must never open its tips by itself: they wait behind one line in its panel.
const { start, server, out, PHONE, fakePhone } = require('./phone.cjs'), assert = require('assert'), path = require('path');
(async () => {
  const { base, browser } = await start(), page = await (await browser.newContext({ viewport: { width: 412, height: 915 }, userAgent: PHONE, hasTouch: true, isMobile: true, serviceWorkers: 'block' })).newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); await page.addInitScript(fakePhone);
  const shot = (n) => page.screenshot({ path: path.join(out, `tips-${n}.png`) });
  await page.goto(base); await page.click('[data-do=sample]'); await page.waitForSelector('#cover.gone', { state: 'attached', timeout: 60000 }); await page.waitForTimeout(1500);
  assert.ok(await page.locator('#madeUp').isVisible(), 'the sample room says that it is one');
  const box = await page.locator('#stage, canvas').first().boundingBox(), seen = new Set();
  for (let y = 0.92; y > 0.15; y -= 0.13) for (let x = 0.08; x < 1; x += 0.21) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y); await page.waitForTimeout(250);
    assert.equal(await page.locator('dialog[open]').count(), 0, 'a tap opened a sheet');
    const line = page.locator('#panel .tips'); if (await line.count()) seen.add(await line.innerText());
    if (await line.count() && /this rug/.test(await line.innerText()) && !seen.done) {
      seen.done = true; await shot('panel'); await line.click(); await page.waitForSelector('dialog[open] .advice li'); await shot('sheet');
      const text = await page.locator('.advice').innerText(); assert.match(text, /′ × \d+′ rug/);
      const show = page.locator('.advice button').first(); if (await show.count()) { await show.click(); await page.waitForTimeout(1500); assert.equal(await page.locator('dialog[open]').count(), 0); await shot('shown'); }
      else { await page.keyboard.press('Escape'); await page.waitForTimeout(500); }
    }
  }
  for (const [x, y] of [[250, 345], [262, 330], [240, 322], [255, 358], [247, 335]]) { await page.mouse.click(x, y); await page.waitForTimeout(400); if (/Plant/.test(await page.locator('#panel').innerText())) break; }
  await shot('plant'); assert.match(await page.locator('#panel').innerText(), /Plant[\s\S]*Tips for this plant[\s\S]*Measure the real one[\s\S]*Move it/);
  await page.click('#panel .tips'); assert.ok(await page.locator('.advice li').count()); await shot('plant-tips'); await page.keyboard.press('Escape');
  // The picture in the list shows the room as it first opens, wherever the view was left.
  const leave = async () => { await page.click('.top [data-do=leave]'); await page.waitForSelector('#studio', { state: 'hidden' }); return page.evaluate(async () => { const k = await import('/src/room/keep.js'), b = await createImageBitmap(await k.getPicture((await k.listRooms())[0].id)), c = new OffscreenCanvas(48, 33).getContext('2d'); c.drawImage(b, 0, 0, 48, 33); return [...c.getImageData(0, 0, 48, 33).data]; }); };
  const before = await leave(); await page.goForward().catch(() => {}); if (await page.isHidden('#studio')) await page.click('#rooms [data-room]'); await page.waitForSelector('#cover.gone', { state: 'attached' }); await page.waitForTimeout(2500);
  await page.mouse.move(200, 300); await page.mouse.wheel(0, 3000); await page.mouse.down(); await page.mouse.move(320, 300, { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(400);
  const after = await leave(), off = before.reduce((t, v, k) => t + Math.abs(v - after[k]), 0) / before.length; assert.ok(off < 8, `the picture changed by ${off}`); console.log('picture differs by', off.toFixed(2));
  console.log([...seen].join(' | ')); assert.ok(seen.done, 'the rug was never tapped'); assert.ok(seen.size > 3); assert.deepEqual(errors, []);
  await browser.close(); server.close(); console.log('ok: tips');
})().catch((e) => { console.error(e); process.exit(1); });
