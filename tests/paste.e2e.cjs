// A copied image, pasted for real (Ctrl + V), into Inspiration and Use my own image: where the browser hands it over, refuses, or never answers.
const path = require('path'), assert = require('assert/strict');
const { start, server, out, PHONE, fakePhone } = require('./phone.cjs');

(async () => {
  const { base, browser } = await start(), errors = [];
  try {
    for (const [name, options] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['phone', { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, userAgent: PHONE }]]) for (const how of ['given', 'refused', 'silent']) {
      const context = await browser.newContext({ serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'], ...options }); if (name === 'phone') await context.addInitScript(fakePhone);
      await context.addInitScript((h) => { try { localStorage.roomQuality ??= '0.02'; } catch { /* about:blank */ } if (h !== 'given') navigator.clipboard.read = () => (h === 'refused' ? Promise.reject(new DOMException('Read permission denied.', 'NotAllowedError')) : new Promise(() => {})); }, how);
      const page = await context.newPage(); page.setDefaultTimeout(30000); page.on('pageerror', (e) => errors.push(e.stack)); const click = (s) => page.click(s);
      const copy = () => page.evaluate(async () => { const c = new OffscreenCanvas(600, 450), g = c.getContext('2d'); g.fillStyle = '#fafafa'; g.fillRect(0, 0, 600, 450); g.fillStyle = '#1f6f6b'; g.fillRect(100, 80, 400, 290); await navigator.clipboard.write([new ClipboardItem({ 'image/png': await c.convertToBlob({ type: 'image/png' }) })]); });
      const paste = async (own) => { if (how === 'given') return; await page.waitForSelector('#pasted'); await page.screenshot({ path: path.join(out, `paste-${name}-${own ? 'own' : 'inspo'}.png`) }); await click('#pasted'); await page.keyboard.press('Control+V'); };
      await page.goto(base); await click('[data-do=sample]'); await page.waitForSelector('#cover.gone', { state: 'attached' });
      // ---- inspiration ----
      await click('[data-tab=colors]'); await copy(); await click('[data-do=inspo]'); await click('[data-do=pasteInspo]'); await paste(false); await page.waitForSelector('.shown img'); await click('[data-by=color]'); await click('[data-do=addInspo]');
      await page.waitForFunction(async () => (await (await import('/src/room/keep.js')).listRooms())[0].inspo?.[0]?.photo);
      if (how === 'refused') { // words, then a link, in the same box
        await click('[data-do=inspo]'); await click('[data-do=pasteInspo]'); await page.waitForSelector('#pasted'); await click('#pasted'); await page.keyboard.type('nothing'); await click('[data-do=usePasted]'); assert.match(await page.textContent('#toast'), /no picture, link/);
        await page.fill('#pasted', 'https://pin.it/abc'); await click('[data-do=usePasted]'); await page.waitForSelector('.shown .site'); await click('[data-do=closeSheet]');
      }
      // ---- a rug of one's own ----
      await page.evaluate(() => { const b = document.createElement('button'); b.dataset.mine = 'rug'; b.id = 'toMine'; document.body.append(b); b.click(); b.remove(); });
      await copy(); await page.waitForSelector('[data-do=pasteMine]'); await click('[data-do=pasteMine]'); await paste(true); await page.waitForSelector('.in-own [data-shape=box]'); // it goes to the rug, not to inspiration
      await context.close(); console.log('ok:', name, how);
    }
    assert.deepEqual(errors, []); console.log('ok: paste');
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
