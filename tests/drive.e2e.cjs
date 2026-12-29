// Google Drive against a made-up Google: setting up, a phone and a computer with the same rooms, changes in both, deleting.
const assert = require('assert/strict');
const { start, server, out } = require('./phone.cjs'), path = require('path');
const ID = '123-abc.apps.googleusercontent.com';

(async () => {
  const { base, browser } = await start(), errors = [], drive = new Map(); let n = 0, person = 'someone@example.com', down = false, refuse = false; const hash = (s) => require('crypto').createHash('md5').update(s).digest('hex');
  const gone = (f) => f.trashed || (f.parents && gone(drive.get(f.parents[0])));
  const meta = (f) => ({ id: f.id, name: f.name, md5Checksum: f.md5, modifiedTime: new Date(f.at).toISOString(), appProperties: f.appProperties });
  const put = (f, body) => { f.body = body; f.md5 = hash(body); f.at = Date.now() + n++; return f; };
  async function device(width) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }), page = await context.newPage(); page.setDefaultTimeout(20000);
    page.on('pageerror', (e) => errors.push(e.stack)); await context.addInitScript(() => { localStorage.roomQuality ??= '0.06'; });
    await context.route('https://console.cloud.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: 'Google' })); await context.route('https://accounts.google.com/**', (r) => { const q = new URL(r.request().url()).searchParams; assert.equal(q.get('client_id'), ID); assert.equal(q.get('redirect_uri'), base); assert.equal(q.get('scope'), 'https://www.googleapis.com/auth/drive.file');
      r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${base}#${refuse ? 'error=access_denied' : `access_token=${person}&token_type=Bearer&expires_in=3600&scope=https://www.googleapis.com/auth/drive.file`}&state=${q.get('state')}`)})</script>` }); });
    await context.route(/^https:\/\/\w+\.googleapis\.com/, (r) => {
      const q = r.request(), u = new URL(q.url()), id = u.pathname.split('/files/')[1], send = (j, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: typeof j === 'string' ? j : JSON.stringify(j) });
      if (down) return r.abort(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': '*' } }); if (/revoke/.test(u.pathname)) return send({}); const who = q.headers().authorization.slice(7); assert.match(who, /@example.com$/);
      if (/about/.test(u.pathname)) return send({ user: { emailAddress: who } });
      if (/upload/.test(u.pathname)) { const old = drive.get(id)?.appProperties, parts = q.postDataBuffer().toString().split(/\r\n--room-ideas[^\r]*|--room-ideas[^\r]*\r\n/).filter((p) => p.trim()).map((p) => p.slice(p.indexOf('\r\n\r\n') + 4)), about = JSON.parse(parts[0]), f = id ? drive.get(id) : { id: `f${++n}`, who }; Object.assign(f, about, { appProperties: { ...old, ...about.appProperties } }); put(f, parts[1]); drive.set(f.id, f); return send(meta(f)); }
      if (q.method() === 'POST') { const f = { id: `d${++n}`, who, at: 1, ...q.postDataJSON() }; drive.set(f.id, f); return send(meta(f)); }
      if (q.method() === 'PATCH') { Object.assign(drive.get(id), q.postDataJSON()); return send({ id }); }
      if (id) return send(drive.get(id).body);
      assert.match(u.searchParams.get('q'), /value='room-ideas'/); return send({ files: [...drive.values()].filter((f) => f.who === who && !gone(f)).sort((a, b) => b.at - a.at).map(meta) });
    });
    await page.goto(base); await page.waitForSelector('html[data-ready]');
    const d = { page, click: (s) => page.click(s), text: (s) => page.textContent(s), shot: (name) => page.screenshot({ path: path.join(out, `drive-${name}.png`) }), rooms: () => page.evaluate(async () => (await import('/src/room/keep.js')).listRooms()),
      edit: (id, name) => page.evaluate(async ([i, v]) => { const k = await import('/src/room/keep.js'), r = (await k.listRooms()).find((q) => q.id === i); r.name = v; await k.saveRoom(r); }, [id, name]),
      again: async () => { await page.goto(base); await page.reload(); await page.waitForSelector('html[data-ready]'); await page.waitForFunction(() => !/Checking/.test(document.querySelector('#cloud').textContent)); } };
    return d;
  }
  const files = (who = person) => [...drive.values()].filter((f) => f.who === who && f.appProperties.kind === 'room' && !gone(f)).map((f) => ({ ...f, name: drive.get(f.parents[0]).name })), at = (f) => (f.parents ? `${at(drive.get(f.parents[0]))}/` : '') + f.name, tree = () => [...drive.values()].filter((f) => !gone(f)).map(at).sort(), saved = (d) => d.page.waitForFunction(() => /Saved in Google Drive/.test(document.querySelector('#cloud').textContent));

  // ---- the phone: two rooms with pictures, then the guide, which ends connected ----
  const phone = await device(412);
  await phone.page.evaluate(async () => { const k = await import('/src/room/keep.js'), { makeRoom } = await import('/src/room/plan.js'), { LOOKS } = await import('/src/room/style.js'), c = new OffscreenCanvas(40, 30); c.getContext('2d').fillStyle = '#b09a80', c.getContext('2d').fillRect(0, 0, 40, 30); const jpg = await c.convertToBlob({ type: 'image/jpeg' });
    const r = makeRoom({ name: 'Den', size: { w: 170, d: 150, h: 96 }, things: ['low'], openings: [], set: { walls: 'cream', floor: 'oak', wood: 'walnut', trim: 'white', ...LOOKS[0].set } }); r.inspo = [{ id: 'ins1', of: 'room', by: 'both', photo: true, palette: ['#aabbcc'], url: '' }]; r.saved = [{ id: 'ver1', name: 'Blue', set: r.set }]; await k.saveRoom(r); for (const i of [r.id, 'ins1', 'ver1']) await k.savePicture(i, jpg); });
  await phone.again(); await phone.click('[data-room]'); await phone.page.waitForSelector('#studio:not([hidden])'); await phone.page.waitForTimeout(2500); // its first opening settles its starting design
  await phone.again(); await phone.click('[data-do=saveRooms]'); await phone.page.waitForSelector('dialog[open] .place'); await phone.shot('save'); await phone.click('[data-do=placeGo]'); await phone.page.waitForSelector('[data-do=setupNext]'); await phone.shot('step1');
  const clip = () => phone.page.evaluate(() => navigator.clipboard.readText()), opens = async () => { await phone.page.check('#setupRead'); const [tab] = await Promise.all([phone.page.context().waitForEvent('page'), phone.click('[data-do=setupOpen]')]); const u = tab.url(); await tab.close(); await phone.page.bringToFront(); return u; };
  assert.equal(await phone.page.locator('[data-do=setupReuse]').count(), 0); // only for whom Google stopped
  await phone.page.click('[data-do=setupOpen]', { force: true }); assert.match(await phone.text('#toast'), /Read the steps first/); assert.equal(phone.page.context().pages().length, 1); // not before they say they have read it
  await opens(); assert.equal(await clip(), 'Room Ideas'); await phone.shot('step1b');
  // No more projects allowed: on with one they have, and back again.
  await phone.click('[data-do=setupReuse]'); assert.match(await phone.text('#sheet'), /Step 1 of 3/); assert.equal(await opens(), 'https://console.cloud.google.com/projectselector2/apis/library/drive.googleapis.com'); await phone.shot('reuse1');
  // Only looked at, it isn't where they start next time.
  await phone.again(); await phone.click('[data-do=saveRooms]'); await phone.page.waitForSelector('dialog[open] .place'); await phone.click('[data-do=placeGo]'); await phone.page.waitForSelector('[data-do=setupNext]'); assert.match(await phone.text('#sheet'), /Step 1 of 5/); await opens(); await phone.click('[data-do=setupReuse]');
  await phone.click('[data-do=setupNext]'); await phone.shot('reuse2'); await phone.click('[data-do=setupNext]'); assert.match(await phone.text('#sheet'), /Step 3 of 3.*Get the ID/s); await phone.again(); await phone.click('[data-do=saveRooms]'); await phone.page.waitForSelector('dialog[open] .place'); await phone.click('[data-do=placeGo]'); await phone.page.waitForSelector('[data-do=setupCheck]'); await phone.shot('reuse3');
  for (let i = 0; i < 3; i++) await phone.click('[data-do=setupBack]'); assert.match(await phone.text('#sheet'), /Step 1 of 5/);
  for (let i = 2; i <= 5; i++) { await phone.click('[data-do=setupNext]'); assert.match(await phone.text('#sheet'), new RegExp(`Step ${i} of 5`)); }
  assert.ok((await phone.text('#sheet')).includes(`address: ${base} `)); await opens(); assert.equal(await clip(), base); await phone.shot('step5');
  await phone.again(); await phone.click('[data-do=saveRooms]'); await phone.page.waitForSelector('dialog[open] .place'); await phone.click('[data-do=placeGo]'); await phone.page.waitForSelector('[data-do=setupCheck]'); assert.match(await phone.text('#sheet'), /Step 5 of 5/); // it remembers where they were
  await phone.click('[data-do=setupCheck]'); await phone.page.waitForSelector('#driveId'); await phone.shot('typing'); // what was copied last is not an ID
  await phone.page.fill('#driveId', 'nope'); await phone.click('[data-do=setupCheck]'); assert.match(await phone.text('#toast'), /isn’t a Client ID/);
  refuse = true; await phone.click('[data-do=closeSheet]'); await phone.click('[data-do=saveRooms]'); await phone.page.waitForSelector('dialog[open] .place'); await phone.click('[data-do=placeGo]'); await phone.page.waitForSelector('[data-do=setupCheck]'); await phone.page.evaluate((v) => navigator.clipboard.writeText(v), `Client ID ${ID} `); await phone.click('[data-do=setupCheck]'); await phone.page.waitForFunction(() => /wasn’t connected/.test(document.querySelector('#toast').textContent)); refuse = false;
  await phone.click('[data-do=saveRooms]'); await phone.page.waitForSelector('dialog[open] .place'); await phone.click('[data-do=placeGo]'); await phone.page.waitForSelector('#sheet [data-do=copyId]'); await phone.page.waitForTimeout(700); await phone.shot('done'); assert.ok(!phone.page.url().includes('access')); await phone.click('[data-do=closeSheet]'); await saved(phone);
  assert.equal(files().length, 1); assert.equal(files()[0].name, 'Den');
  assert.deepEqual(tree(), ['Room Ideas', 'Room Ideas/Den', 'Room Ideas/Den/Inspiration', 'Room Ideas/Den/Inspiration/The whole room.jpg', 'Room Ideas/Den/Load in Room Ideas.json', 'Room Ideas/Den/My versions', 'Room Ideas/Den/My versions/Blue.jpg', 'Room Ideas/Den/Picture.jpg', 'Room Ideas/Den/Shopping list.txt']); assert.equal(Object.keys(JSON.parse(files()[0].body).photos).length, 3); const id = files()[0].appProperties.room; await phone.shot('phone');

  // ---- the computer: connecting is all it takes, and the pictures come along ----
  const mac = await device(1280); await mac.page.evaluate((v) => localStorage.setItem('room-ideas-drive', JSON.stringify({ id: v })), ID); await mac.again();
  await mac.click('#start [data-do=loadRooms]'); await mac.page.waitForSelector('[data-do=placeGo]'); await mac.shot('load'); await mac.click('[data-do=placeGo]'); await mac.page.waitForSelector('.room'); await saved(mac); await mac.shot('mac');
  assert.equal((await mac.rooms())[0].name, 'Den'); assert.equal(await mac.page.evaluate(async (i) => { const k = await import('/src/room/keep.js'); return (await Promise.all([i, 'ins1', 'ver1'].map(k.getPicture))).filter((p) => p?.size > 100).length; }, id), 3);
  // Only opening and closing a room changes nothing there.
  let md5 = files()[0].md5; await mac.click('[data-room]'); await mac.page.waitForSelector('#studio:not([hidden])'); await mac.page.waitForTimeout(2500); await mac.again(); await saved(mac); assert.equal(files()[0].md5, md5); await phone.again(); await saved(phone);

  // ---- changed on the computer: saved by itself, and offered on the phone ----
  await mac.edit(id, 'Big den'); await mac.page.waitForTimeout(6800); assert.equal(files()[0].name, 'Big den');
  await phone.again(); await phone.page.waitForSelector('[data-newer]:not([hidden])'); await phone.click('[data-room]'); await phone.page.waitForSelector('[data-settle=theirs]'); await phone.shot('newer'); assert.match(await phone.text('#sheet'), /newer Den/); await phone.click('[data-settle=theirs]'); await phone.page.waitForFunction(() => /newest/.test(document.querySelector('#toast').textContent)); await saved(phone);
  assert.deepEqual((await phone.rooms()).map((r) => r.name), ['Big den']);
  // Renamed in Drive, then in the app: the other follows. A deleted version's picture goes.
  [...drive.values()].find((f) => f.appProperties.kind === 'space').name = 'Den in Drive'; await phone.again(); await saved(phone); assert.equal((await phone.rooms())[0].name, 'Den in Drive'); assert.match(await phone.text('.room'), /Den in Drive/);
  await phone.click('.pen'); await phone.page.fill('#newName', 'Our den'); await phone.click('[data-do=named]'); await phone.page.waitForFunction(() => /Our den/.test(document.querySelector('.room').textContent)); await saved(phone); assert.equal(files()[0].name, 'Our den'); await phone.shot('renamed');
  await phone.page.evaluate(async (i) => { const k = await import('/src/room/keep.js'), r = (await k.listRooms()).find((q) => q.id === i); r.saved = []; await k.saveRoom(r); }, id); await phone.again(); await saved(phone); assert.ok(!tree().some((f) => /Blue/.test(f)));
  await mac.again(); await mac.page.waitForSelector('[data-newer]:not([hidden])'); await mac.click('[data-room]'); await mac.click('[data-settle=theirs]'); await mac.page.waitForFunction(() => /newest/.test(document.querySelector('#toast').textContent)); await saved(mac); assert.equal((await mac.rooms())[0].name, 'Our den');
  // Changed in both: nothing is replaced until they say so, and both can be kept.
  await mac.edit(id, 'From the computer'); await mac.again(); await saved(mac); await phone.edit(id, 'From the phone'); await phone.again(); assert.equal(files()[0].name, 'From the computer');
  await phone.click('[data-room]'); await phone.page.waitForSelector('[data-settle=both]'); assert.match(await phone.text('#sheet'), /two places/); await phone.shot('both'); await phone.click('[data-settle=both]'); await phone.page.waitForFunction(() => /both now/.test(document.querySelector('#toast').textContent)); await saved(phone);
  assert.deepEqual((await phone.rooms()).map((r) => r.name).sort(), ['From the computer', 'From the phone (this device)']); assert.equal(files().length, 2); await mac.again(); await saved(mac); assert.equal((await mac.rooms()).length, 2);
  await mac.edit(id, 'A'); await mac.again(); await saved(mac); await phone.edit(id, 'B'); await phone.again(); await phone.click(`[data-room="${id}"]`); await phone.click('[data-settle=mine]'); await phone.page.waitForFunction(() => /Kept/.test(document.querySelector('#toast').textContent)); await saved(phone); assert.ok(files().some((f) => f.name === 'B'));

  // ---- deleting: only here, or everywhere ----
  await phone.click(`[data-delete="${id}"]`); await phone.click('[data-really]:not([data-everywhere])'); await phone.page.waitForSelector(`[data-room="${id}"]`, { state: 'detached' }); await phone.again(); await saved(phone); assert.equal((await phone.rooms()).length, 1); assert.equal(files().length, 2);
  await phone.click('.bin'); await phone.click('[data-everywhere]'); await phone.page.waitForSelector('.hero'); await phone.again(); await saved(phone); assert.equal(files().length, 1); assert.equal((await phone.rooms()).length, 0);
  await phone.click('#start [data-do=loadRooms]'); await phone.page.waitForSelector('.place.on em'); await phone.click('[data-do=placeGo]'); await phone.page.waitForSelector('.room'); assert.equal((await phone.rooms())[0].name, 'B');

  // ---- no signal, a sign-in that ran out, and disconnecting ----
  down = true; await phone.again(); assert.match(await phone.text('#cloud'), /Couldn’t reach Google Drive.*safe/); down = false; await phone.click('[data-do=syncNow]'); await saved(phone);
  await phone.page.evaluate(() => { const k = 'room-ideas-drive', d = JSON.parse(localStorage[k]); d.accounts['someone@example.com'].until = 1; localStorage[k] = JSON.stringify(d); }); await phone.again(); await phone.shot('again'); await phone.click('[data-do=driveOn]'); await saved(phone);
  // Another account: its own rooms, and only the main one is kept up to date by itself.
  person = 'other@example.com'; await phone.click('[data-do=saveRooms]'); await phone.page.waitForSelector('dialog[open] .place'); await phone.click('[data-place="drive|"]'); assert.equal(await phone.page.getAttribute('[data-do=always]', 'aria-checked'), 'false'); await phone.shot('accounts'); await phone.click('[data-do=placeGo]'); await phone.page.waitForFunction(() => /Saved to Google Drive/.test(document.querySelector('#toast')?.textContent));
  assert.equal(files().length, 1); assert.equal(files('someone@example.com').length, 1); assert.equal(await phone.page.evaluate(() => JSON.parse(localStorage['room-ideas-main']).who), 'someone@example.com'); person = 'someone@example.com'; await phone.again(); await saved(phone);
  await phone.click('[data-do=saveRooms]'); await phone.page.waitForSelector('dialog[open] .place'); assert.equal(await phone.page.locator('.place').count(), 4); assert.match(await phone.text('.place.on'), /someone@example.com/); await phone.click('[data-do=forget]'); await phone.page.waitForSelector('#cloud', { state: 'hidden' }); await phone.click('[data-do=closeSheet]'); assert.equal((await phone.rooms()).length, 1); assert.equal(files().length, 1);
  // Someone else's answer in the address is not taken.
  await phone.page.goto(`${base}?x#access_token=evil&state=1`); await phone.page.waitForSelector('html[data-ready]'); assert.ok(!(await phone.page.evaluate(() => localStorage['room-ideas-drive'])).includes('evil'));
  assert.deepEqual(errors, []); await browser.close(); server.close(); console.log('ok: Google Drive');
})().catch((e) => { console.error(e); process.exit(1); });
