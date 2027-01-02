// Text boxes act like text boxes: no key or mouse move that belongs to one closes its dialog or does something in the room.
const assert = require('assert/strict'), { start, server } = require('./phone.cjs');
(async () => {
  const { base, browser } = await start(), errors = [], context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 720 } }); await context.addInitScript(() => { localStorage.roomQuality = '0.02'; localStorage['room-ideas-claude-key'] = 'sk-ant-api03-pretendpretendpretend'; });
  const page = await context.newPage(); page.setDefaultTimeout(30000); page.on('pageerror', (e) => errors.push(e.stack));
  const click = (s) => page.click(s), keys = async (...l) => { for (const k of l) await page.keyboard.press(k); await page.waitForTimeout(120); }, open = () => page.evaluate(() => document.querySelector('#sheet').open), here = () => page.evaluate(() => document.querySelector('#studio').hidden === false), at = () => page.evaluate(() => [document.activeElement.id, document.activeElement.value]);
  await page.goto(base); await click('[data-do=sample]'); await page.waitForSelector('#cover.gone', { state: 'attached' });
  // Every box in a dialog: letters, signs that are shortcuts elsewhere, and everything that erases.
  const box = async (way, id, way2) => {
    for (const s of way) await click(s); await page.waitForSelector(id); assert.equal(`#${(await at())[0]}`, id, 'the cursor is in the box'); await keys('Control+a', 'Backspace', 'Backspace', 'Delete'); await page.keyboard.type('a+b-c=d'); await keys('ArrowLeft', 'Delete', 'Backspace', 'Home', 'Delete', 'ArrowUp', 'ArrowDown');
    assert.ok(await open(), id); assert.equal(await page.inputValue(id), '+b-c'); await keys('Control+a', 'Delete', 'Delete', 'Backspace', 'Backspace'); assert.ok(await open(), id); assert.equal(await page.inputValue(id), ''); if (way2) await way2(); await click('[data-do=closeSheet]'); await page.waitForTimeout(150); if (await open()) await click('[data-do=closeSheet]'); };
  await box(['[data-do=ai]'], '#wish', async () => {
    // A ready-made idea, then erasing right away. Marking text with the mouse and letting go outside. A press on the dialog's own margin.
    await click('[data-word="Find a rug to buy"]'); await keys('Backspace', 'Backspace', 'Backspace'); assert.equal(await page.inputValue('#wish'), 'Find a rug to ');
    await page.focus('[data-word="Use navy"]'); await keys('Backspace'); assert.ok(await open()); assert.equal((await at())[0], 'wish', 'the keys go to the box'); await page.fill('#wish', 'mark me with the mouse');
    const b = await page.locator('#wish').boundingBox(), s = await page.locator('#sheet').boundingBox();
    for (const x of [s.x + 6, s.x - 60]) { await page.mouse.move(b.x + 180, b.y + 25); await page.mouse.down(); await page.mouse.move(x, b.y + 20, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(120); assert.ok(await open(), 'marking text'); }
    await keys('Delete'); assert.ok((await page.inputValue('#wish')).length < 15, 'what was marked is gone'); await page.mouse.click(s.x + 6, s.y + 200); assert.ok(await open(), 'its own margin');
    // A browser that goes back at Backspace changes nothing. What was typed is still there after the dialog was closed beside it.
    await page.fill('#wish', 'still here'); await page.focus('#wish'); await page.keyboard.press('Backspace'); await page.evaluate(() => history.back()); await page.waitForTimeout(200); assert.ok(await open() && await here());
    await page.mouse.click(s.x - 60, s.y + 100); await page.waitForTimeout(150); assert.ok(!await open(), 'a press beside it closes it'); await click('[data-do=ai]'); assert.equal(await page.inputValue('#wish'), 'still her'); await page.waitForTimeout(600); await page.evaluate(() => history.back()); await page.waitForTimeout(250); assert.ok(!await open() && await here(), 'going back closes only the dialog'); await click('[data-do=ai]'); });
  await box(['[data-do=notes]'], '#note'); await box(['[data-do=ai]', '[data-do=keySheet]', '[data-do=newKey]'], '#key');
  await keys('Backspace', 'Delete'); assert.ok(await here(), 'nor does it leave the room');
  assert.deepEqual(errors, []); console.log('ok: typing'); await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
