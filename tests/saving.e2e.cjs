// Every save goes to where the room is kept; a room that is only in this browser is offered another place, once.
const assert = require('assert/strict'), path = require('path');
const { start, server, out } = require('./phone.cjs');
const ID = '123-abc.apps.googleusercontent.com', ME = 'someone@example.com';

(async () => {
  const { base, browser } = await start(), errors = [], drive = new Map(); let n = 0, down = false, signIns = 0; const hash = (s) => require('crypto').createHash('md5').update(s).digest('hex');
  const meta = (f) => ({ id: f.id, name: f.name, md5Checksum: f.md5, modifiedTime: new Date(f.at).toISOString(), appProperties: f.appProperties }), put = (f, body) => { f.body = body; f.md5 = hash(body); f.at = Date.now() + n++; };
  const context = await browser.newContext({ viewport: { width: 412, height: 860 } }), page = await context.newPage(); page.setDefaultTimeout(20000); page.on('pageerror', (e) => errors.push(e.stack));
  await context.addInitScript((id) => { localStorage.roomQuality ??= '0.06'; localStorage['room-ideas-drive'] ??= JSON.stringify({ id }); window.showDirectoryPicker = () => navigator.storage.getDirectory(); }, ID);
  await context.route('https://accounts.google.com/**', (r) => { signIns++; const q = new URL(r.request().url()).searchParams; r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${base}#access_token=${ME}&expires_in=3600&scope=https://www.googleapis.com/auth/drive.file&state=${q.get('state')}`)})</script>` }); });
  await context.route(/^https:\/\/\w+\.googleapis\.com/, (r) => {
    const q = r.request(), u = new URL(q.url()), id = u.pathname.split('/files/')[1], send = (j) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: typeof j === 'string' ? j : JSON.stringify(j) });
    if (down) return r.abort(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': '*' } });
    if (/about/.test(u.pathname)) return send({ user: { emailAddress: ME } });
    if (/upload/.test(u.pathname)) { const old = drive.get(id)?.appProperties, parts = q.postDataBuffer().toString().split(/\r\n--room-ideas[^\r]*|--room-ideas[^\r]*\r\n/).filter((p) => p.trim()).map((p) => p.slice(p.indexOf('\r\n\r\n') + 4)), about = JSON.parse(parts[0]), f = id ? drive.get(id) : { id: `f${++n}` }; Object.assign(f, about, { appProperties: { ...old, ...about.appProperties } }); put(f, parts[1]); drive.set(f.id, f); return send(meta(f)); }
    if (q.method() === 'POST') { const f = { id: `d${++n}`, at: 1, ...q.postDataJSON() }; drive.set(f.id, f); return send(meta(f)); }
    if (q.method() === 'PATCH') { Object.assign(drive.get(id), q.postDataJSON()); return send({ id }); }
    if (id) return send(drive.get(id).body); return send({ files: [...drive.values()].filter((f) => !f.trashed).sort((a, b) => b.at - a.at).map(meta) });
  });
  const click = (s) => page.click(s), text = (s) => page.textContent(s), shot = (name) => page.screenshot({ path: path.join(out, `saving-${name}.png`) }), said = (t) => page.waitForFunction((v) => { const e = document.querySelector('#toast'); return !e.hidden && e.textContent.includes(v); }, t), asks = (t) => page.waitForFunction((v) => { const e = document.querySelector('#sheet'); return e.open && e.textContent.includes(v); }, t);
  const again = async () => { await page.goto(base); await page.reload(); await page.waitForSelector('html[data-ready]'); }, inDrive = (name) => { const f = [...drive.values()].find((q) => q.appProperties.kind === 'room' && JSON.parse(q.body).rooms[0].name === name); return f && JSON.parse(f.body).rooms[0]; };
  const local = () => page.evaluate(async () => (await import('/src/room/keep.js')).listRooms()), expire = () => page.evaluate((w) => { const k = 'room-ideas-drive', d = JSON.parse(localStorage[k]); d.accounts[w].until = 1; localStorage[k] = JSON.stringify(d); }, ME);
  const enter = async (name) => { await page.click(`.room:has(b:text-is("${name}")) [data-room]`); await page.waitForSelector('#studio:not([hidden])'); await page.waitForSelector('#cover.gone', { state: 'attached' }); await page.waitForFunction(() => document.querySelectorAll('[data-layout]').length > 1); };
  const vary = async (k) => { await click('[data-tab=colors]'); await page.click(`[data-look] >> nth=${k}`); await page.waitForTimeout(300); };
  const add = (name) => page.evaluate(async (v) => { const k = await import('/src/room/keep.js'), { makeRoom } = await import('/src/room/plan.js'), { LOOKS } = await import('/src/room/style.js'); await k.saveRoom(makeRoom({ name: v, size: { w: 170, d: 150, h: 96 }, things: ['low', 'chair'], bed: 'queen', openings: [], set: { walls: 'cream', floor: 'oak', wood: 'walnut', trim: 'white', ...LOOKS[0].set } })); }, name);
  const save = async () => { await page.evaluate(() => { const t = document.querySelector('#toast'); t.textContent = ''; t.hidden = true; }); await click('[data-do=save]'); }; // no older message is taken for the new one
  const folder = (file) => page.evaluate(async (f) => { let d = await navigator.storage.getDirectory(); const parts = f.split('/'); for (const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p); return JSON.parse(await (await (await d.getFileHandle(parts.at(-1))).getFile()).text()); }, `Room Ideas/${file}`);
  try {
    await again(); await add('Den'); await add('Loft'); await add('Attic'); await again();

    // ---- only in this browser: offered, declined once, and not asked again ----
    await enter('Den'); await vary(2); await save(); await asks('Saved under My versions, but only on'); await shot('offer'); await click('[data-do=closeSheet]'); await said('only on this');
    await vary(3); await save(); await said('Saved under My versions, only on this'); assert.equal(await page.evaluate(() => document.querySelector('#sheet').open), false);

    // ---- another room, taken to Google Drive: only that one, back in the room as it was ----
    await again(); await enter('Loft'); await vary(2); const set = await page.evaluate(async () => (await (await import('/src/room/keep.js')).listRooms())[0].set); await save(); await asks('but only on'); await click('[data-offer="drive|"]'); await said('also in Google Drive'); await page.waitForSelector('#studio:not([hidden])'); await shot('back');
    assert.equal(inDrive('Loft').saved.length, 1); assert.ok(!inDrive('Den') && !inDrive('Attic')); assert.deepEqual((await local()).find((r) => r.name === 'Loft').set, set); assert.equal(await page.evaluate(() => localStorage['room-ideas-main'] ?? 'null'), 'null');
    // From now on every save goes there, whatever kind it is.
    await page.waitForFunction(() => document.querySelectorAll('[data-layout], [data-look]').length > 1); await vary(4); await save(); await said('Saved under My versions, also in Google Drive'); assert.equal(inDrive('Loft').saved.length, 2);
    await click('#panel [data-do=notes]'); await page.fill('#note', 'Wool rug'); await click('[data-do=closeSheet]'); await said('Notes saved, also in Google Drive'); assert.equal(inDrive('Loft').notes[0].text, 'Wool rug');
    await click('.top [data-do=share]'); await click('[data-do=rename]'); await page.fill('#newName', 'Big loft'); await click('[data-do=named]'); await said('Name saved, also in Google Drive'); assert.ok(inDrive('Big loft'));
    // A change without a save button follows by itself.
    await page.evaluate(async () => { const k = await import('/src/room/keep.js'), r = (await k.listRooms()).find((q) => q.name === 'Big loft'); r.keep = ['rug']; await k.saveRoom(r); }); await page.waitForTimeout(7500); assert.deepEqual(inDrive('Big loft').keep, ['rug']);

    // ---- no signal, and a sign-in that ran out: it says so ----
    await again(); await enter('Big loft'); down = true; await vary(5); await save(); await said('so it isn’t in Google Drive yet'); await shot('offline'); down = false;
    await expire(); await vary(6); await save(); await asks('but not yet in Google Drive'); await shot('signin'); const before = signIns; await click('[data-do=closeSheet]'); await said('only on this'); await vary(7); await save(); await said('but not yet in Google Drive'); assert.equal(signIns, before);
    await again(); await page.waitForSelector('[data-do=catchUp]'); await shot('behind'); await click('[data-do=catchUp]'); await said('up to date'); assert.equal(inDrive('Big loft').saved.length, (await local()).find((r) => r.name === 'Big loft').saved.length); await page.waitForSelector('[data-do=catchUp]', { state: 'detached' });
    await expire(); await again(); await enter('Big loft'); await vary(3); await save(); await asks('not yet in Google Drive'); await click('[data-offer]'); await said('also in Google Drive'); assert.equal(await page.isVisible('#studio'), true);

    // ---- changed on another device: nothing is written over ----
    const f = [...drive.values()].find((q) => q.appProperties.kind === 'room'), theirs = JSON.parse(f.body); theirs.rooms[0].name = 'From the laptop'; put(f, JSON.stringify(theirs));
    await click('[data-tab=colors]'); await vary(8); await save(); await asks('was changed in two places'); assert.ok(inDrive('From the laptop')); await shot('conflict'); await click('[data-settle=both]'); await said('both now'); assert.deepEqual((await local()).map((r) => r.name).sort(), ['Attic', 'Big loft (this device)', 'Den', 'From the laptop']); assert.ok(inDrive('From the laptop'));

    // ---- a folder: the room goes in, others don't, and saves follow ----
    await again(); await enter('Attic'); await vary(2); await save(); await asks('but only on'); await click('[data-offer="here|"]'); await said('also in your Room Ideas folder'); assert.deepEqual((await folder('Backup of all rooms.txt')).rooms.map((r) => r.name), ['Attic']);
    await vary(3); await save(); await said('also in your Room Ideas folder'); assert.equal((await folder('Attic/Load in Room Ideas.json')).rooms[0].saved.length, 2); assert.equal((await folder('Backup of all rooms.txt')).rooms[0].saved.length, 2);
    // Somebody else's room in it stays, and a newer copy isn't written over.
    await page.evaluate(async () => { const top = await (await navigator.storage.getDirectory()).getDirectoryHandle('Room Ideas'), edit = async (d, n, act) => { const h = await d.getFileHandle(n), j = JSON.parse(await (await h.getFile()).text()); act(j); const w = await h.createWritable(); await w.write(JSON.stringify(j)); await w.close(); };
      await edit(top, 'Backup of all rooms.txt', (j) => { j.rooms.push({ ...j.rooms[0], id: 'other1', name: 'Cabin' }); }); await edit(await top.getDirectoryHandle('Attic'), 'Load in Room Ideas.json', (j) => { j.rooms[0].name = 'Attic by the laptop'; }); });
    await vary(4); await save(); await asks('was changed in two places'); assert.match(await text('#sheet'), /The one in your folder/); assert.equal((await folder('Attic/Load in Room Ideas.json')).rooms[0].name, 'Attic by the laptop'); await click('[data-settle=mine]'); await said('Kept this one');
    assert.equal((await folder('Attic/Load in Room Ideas.json')).rooms[0].saved.length, 3); assert.deepEqual((await folder('Backup of all rooms.txt')).rooms.map((r) => r.name).sort(), ['Attic', 'Cabin']);

    // ---- Save on the first screen: each to its own place, then a choice for what is only here ----
    await page.evaluate(async () => { const k = await import('/src/room/keep.js'), r = (await k.listRooms()).find((q) => q.name === 'From the laptop'); r.name = 'Upstairs'; await k.saveRoom(r); }); await again(); await click('[data-do=saveRooms]'); await asks('are only on'); await shot('loose'); assert.ok(inDrive('Upstairs')); assert.ok(!inDrive('Den')); await click(`[data-place="drive|${ME}"]`); if (await page.getAttribute('[data-do=always]', 'aria-checked') === 'true') await click('[data-do=always]'); await click('[data-do=placeGo]'); await said('Saved to Google Drive'); assert.ok(inDrive('Den') && !inDrive('Attic'));
    await again(); await expire(); await click('[data-do=saveRooms]'); await asks('up to date here'); await shot('all'); assert.match(await text('#sheet'), /Google Drive.*3 rooms.*folder.*1 room|folder.*1 room.*Google Drive.*3 rooms/);
    assert.deepEqual(errors, []); console.log('ok: saving');
  } catch (e) { await shot('failed').catch(() => {}); console.error(errors.join('\n'), await text('#toast').catch(() => ''), await text('#sheet').catch(() => '')); throw e; } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
