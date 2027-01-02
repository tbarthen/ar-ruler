// Asking Claude from inside the app, in a real browser with a pretend Claude: the key, the question, the ideas, and everything that can go wrong.
const path = require('path'), assert = require('assert/strict');
const { start, server, out, PHONE, fakePhone } = require('./phone.cjs');
const KEY = `sk-ant-api03-${'pretend'.repeat(6)}-wxyz`;

(async () => {
  const { base, browser } = await start(), errors = [];
  const run = async (name, options) => {
    const context = await browser.newContext({ serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'], ...options }); await context.addInitScript(() => { try { localStorage.roomQuality ??= '0.02'; } catch { /* about:blank */ } }); await context.addInitScript(fakePhone);
    const page = await context.newPage(); page.setDefaultTimeout(30000); page.on('pageerror', (e) => errors.push(e.stack));
    const shot = (n) => page.screenshot({ path: path.join(out, `ask-${name}-${n}.png`) }), click = (s) => page.click(s), text = (s) => page.textContent(s), wait = (ms) => page.waitForTimeout(ms), rooms = () => page.evaluate(async () => (await import('/src/room/keep.js')).listRooms());
    const says = (r) => page.waitForFunction(([s, f]) => new RegExp(s, f).test(document.querySelector('#sheet').textContent), [r.source, r.flags]);
    const t0 = Date.now(), log = (m) => process.env.STEPS && console.log(name, m, Date.now() - t0), asked = []; let reply = null;
    await context.route('https://api.anthropic.com/**', async (route) => {
      const q = route.request(), json = (status, body, headers = {}) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', ...headers }, body: JSON.stringify(body) });
      if (q.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
      const h = q.headers(); assert.equal(h['anthropic-dangerous-direct-browser-access'], 'true'); assert.equal(h['anthropic-version'], '2023-06-01');
      if (h['x-api-key'] !== KEY) return json(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } });
      if (q.method() === 'GET') return json(200, { id: 'claude-opus-5-6', type: 'model' });
      asked.push(q.postDataJSON()); return reply(json, route);
    });
    const good = (answer, more = {}) => (json) => json(200, { type: 'message', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: JSON.stringify(answer) }], usage: { input_tokens: 6000, output_tokens: 3000 }, ...more });
    const parts = (set) => Object.fromEntries(Object.entries(set).map(([k, v]) => { const [id, ...colors] = v.split('-'); return [k, { id, colors: colors.map((c) => `#${c}`) }]; }));
    try {
      await page.goto(base); await click('[data-do=sample]'); await page.waitForSelector('#cover.gone', { state: 'attached' }); await page.waitForFunction(() => document.querySelectorAll('[data-layout]').length > 1);
      await click('[data-tab=colors]'); await click('#panel [data-keep=walls]'); await wait(300);
      // ---- without a key, the button says what it does ----
      assert.match(await text('.bar .ask'), /^Send to Claude$/); await click('[data-do=ai]'); assert.match(await text('#sheet'), /to your Claude app/); assert.match(await text('.starters'), /Optional/); await click('[data-word="Use navy"]'); assert.equal(await page.inputValue('#wish'), 'Use navy'); await page.fill('#wish', 'Is it dark?'); await click('[data-word="Use navy"]'); assert.equal(await page.inputValue('#wish'), 'Is it dark? Use navy'); await click('[data-word="Surprise us"]'); await wait(500); await shot('picked');
      const on = () => page.evaluate(() => [...document.querySelectorAll('[data-word][aria-pressed=true]')].map((b) => b.dataset.word)), top = () => page.evaluate(() => document.querySelector('#sheet').scrollTop); assert.deepEqual(await on(), ['Use navy', 'Surprise us']); assert.equal(await top(), 0, 'the box is in sight');
      await click('[data-word="Use navy"]'); assert.equal(await page.inputValue('#wish'), 'Is it dark? Surprise us', 'a second tap takes it out'); assert.deepEqual(await on(), ['Surprise us']); await page.fill('#wish', 'Use navy'); assert.deepEqual(await on(), []); await page.fill('#wish', 'Cozier <b>please</b>'); await shot('nokey'); await click('[data-do=keySheet]'); await shot('key');
      log('ready');
      // ---- the key ----
      await page.fill('#key', 'hello'); await click('[data-do=saveKey]'); await says(/doesn’t look like/); await page.fill('#key', `sk-ant-api03-${'wrong'.repeat(8)}`); await click('[data-do=saveKey]'); await says(/didn’t accept/); await shot('refused'); assert.equal(await page.evaluate(() => localStorage.getItem('room-ideas-claude-key')), null);
      await page.fill('#key', ` ${KEY}\n`); await click('[data-do=saveKey]'); await page.waitForSelector('[data-do=askHere]'); assert.match(await text('.bar .ask'), /^Ask Claude$/); assert.equal(await page.inputValue('#wish'), 'Cozier <b>please</b>', 'what was typed is still there'); await shot('ask');
      log('key');
      // ---- a question, and ideas to try ----
      const [before] = await rooms(), first = { walls: 'clay', feature: 'same', curtains: 'linen-8fa3b8', bedding: 'navy', rug: 'cream', lamps: 'globe', light: 'paper', art: 'sea', trim: 'white' }, second = { ...first, feature: 'vineblue', bedding: 'white-aabbcc' };
      let let_go; const held = new Promise((r) => { let_go = r; });
      reply = async (json) => { await held; return good({ reply: 'Yes. Warm <i>lamps</i> and softer cloth do most of it.', ideas: [{ name: 'Harbor dusk', why: 'Blue linen picks up the evening light from your window, and the globes keep it warm.', layout: 'same', ...parts(first) }, { name: 'Garden wall', why: 'The vines are the picture, so the rest stays quiet.', layout: 'layout2', ...parts(second) }] })(json); };
      await click('[data-do=askHere]'); await says(/looking at your room/); await wait(300); await shot('busy'); if (name === 'phone') { await page.mouse.click(200, 20); await wait(100); assert.ok(await page.evaluate(() => document.querySelector('#sheet').open), 'a stray tap does not stop it'); }
      let_go(); await page.waitForSelector('.answers button'); await wait(300); await shot('ideas'); assert.match(await text('#sheet'), /<i>lamps<\/i>/, 'text stays text'); assert.match(await text('#sheet'), /about 8¢/); assert.match(await text('.answers button:nth-child(2)'), /Moves the furniture too/); assert.doesNotMatch(await text('.answers button:nth-child(1)'), /Moves/);
      log('ideas'); const q = asked[0], said = q.messages[0].content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'); assert.equal(q.model, 'claude-opus-5-6'); assert.equal(q.output_config.format.type, 'json_schema'); assert.equal(q.messages[0].content.filter((c) => c.type === 'image').length, 1); assert.ok(q.messages[0].content[1].source.data.length > 5000);
      assert.match(said, /Cozier/); assert.match(said, /layout2: /); assert.match(said, /don’t want to paint the whole room/); assert.doesNotMatch(said + q.system[0].text, /undefined|NaN|\[object/); assert.ok(!JSON.stringify(q).includes(KEY));
      await click('.answers button:nth-child(1)'); await wait(400); let [room] = await rooms(); assert.deepEqual([room.set.walls, room.set.feature, room.set.curtains], ['cream', 'limeclay', 'linen-8fa3b8'], 'walls that stay keep their color'); assert.deepEqual(room.items, before.items); assert.match(await text('#panel'), /Blue linen picks up/); await shot('tried');
      await click('.top [data-do=undo]'); await wait(300); [room] = await rooms(); assert.deepEqual([room.set, room.items], [before.set, before.items], 'one undo takes it back');
      await click('[data-do=answer]'); await click('.answers button:nth-child(2)'); await wait(600); [room] = await rooms(); assert.equal(room.set.feature, 'vineblue'); assert.equal(room.set.art, 'none'); assert.notDeepEqual(room.items, before.items, 'the other layout'); await wait(800); await shot('layout');
      assert.deepEqual(await page.evaluate(async () => { const { troubles } = await import('/src/room/plan.js'), { cannot } = await import('/src/room/moving.js'), [r] = await (await import('/src/room/keep.js')).listRooms(); return troubles(r, r.items).filter((t) => cannot(t)).length; }), 0, 'nothing in the way');
      await click('.top [data-do=undo]'); await wait(300); [room] = await rooms(); assert.deepEqual([room.set, room.items], [before.set, before.items]);
      log('tried');
      // ---- the key is nowhere but in this browser's own drawer ----
      const spread = await page.evaluate(async () => { const k = await import('/src/room/keep.js'), all = await k.listRooms(); return [JSON.stringify(all), await (await k.backup(all)).text(), await k.toLink(all[0]), location.href, document.documentElement.outerHTML].join('\n'); }); assert.ok(!spread.includes(KEY) && !spread.includes('pretendpretend'));
      // ---- something to buy: only links the search found, each saved to the notes with one tap ----
      const hits = ['https://shop.example/stand?a=1&b=2', 'https://lamps.example/two'], find = (url, more) => ({ name: 'Oak <b>stand</b>, espresso', store: 'Shop', price: '$138 for two', size: '19″ wide, 15″ deep, 25″ high', why: 'It leaves two inches beside the bed and matches the dresser.', url, ...more }), from = asked.length;
      reply = (json) => (asked.length === from + 1 ? json(200, { stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'nightstand' } }, { type: 'web_search_tool_result', tool_use_id: 's1', content: hits.map((url) => ({ type: 'web_search_result', url, title: 'x' })) }], usage: { input_tokens: 10000, output_tokens: 500, server_tool_use: { web_search_requests: 2 } } }) : good({ reply: 'I would pick the first.', finds: [find(hits[0]), find(hits[1], { name: 'Lamp', price: '', size: '' }), find('https://made.example/up', { name: 'Made up' })], ideas: [] })(json));
      await click('#panel [data-do=notes]'); await click('[data-do=shopAsk]'); await click('[data-word="A rug"]'); await click('[data-word="Under $100"]'); assert.equal(await page.inputValue('#wish'), 'A rug, under $100'); await click('[data-word="Under $100"]'); assert.equal(await page.inputValue('#wish'), 'A rug'); await shot('shop'); await page.fill('#wish', 'Two dark nightstands'); await click('dialog [data-do=askHere]'); await page.waitForSelector('.find'); await wait(200); await shot('finds');
      assert.equal(asked.length, from + 2, 'it goes on after a pause'); assert.equal(asked[from].tools[0].name, 'web_search'); assert.equal(asked[from + 1].messages[1].role, 'assistant'); assert.match(asked[from].messages[0].content.at(-1).text, /Sizes in inches/);
      assert.equal(await page.locator('.find').count(), 2, 'no made-up link'); assert.match(await text('.find'), /<b>stand<\/b>/, 'text stays text'); assert.match(await text('.find:nth-of-type(2)'), /Size not shown/); assert.equal(await page.getAttribute('.find a', 'href'), hits[0]); assert.match(await text('#sheet'), /about 15¢/);
      await click('[data-find="0"]'); await page.waitForSelector('[data-find="0"]:disabled'); [room] = await rooms(); assert.equal(room.notes.length, 1); assert.match(room.notes[0].text, /espresso\nShop, \$138 for two on .+\n19″ wide.+\nhttps:\/\/shop\.example\/stand\?a=1&b=2$/);
      assert.equal(await page.locator('.answers').count(), 0); assert.ok(room.fresh.some((i) => i.name === 'Harbor dusk'), 'the ideas from before are still there');
      await shot('found'); assert.ok(!decodeURIComponent(await page.evaluate(async () => { const k = await import('/src/room/keep.js'), [r] = await k.listRooms(); return JSON.stringify((await k.fromLink(await k.toLink(r))).room); })).includes('shop.example'), 'not in a link to the room');
      await click('dialog [data-do=notes]'); assert.match(await text('.note'), /Open shop\.example/); await click('[data-do=closeSheet]'); await wait(300); if (await page.isVisible('dialog [data-do=closeSheet]')) await click('[data-do=closeSheet]'); assert.match(await text('#panel'), /Shopping notes \(1\)/);
      // An account with searching turned off still gets an answer.
      const at = asked.length; reply = (json) => (asked.length === at + 1 ? json(400, { error: { type: 'invalid_request_error', message: 'Web search is not enabled for this organization.' } }) : good({ reply: 'Searching stores isn’t turned on.', finds: [], ideas: [] })(json)); await click('[data-do=ai]'); await click('[data-do=askHere]'); await says(/isn’t turned on/); assert.ok(!asked[at + 1].tools); await click('[data-do=closeSheet]');
      if (name === 'desktop') return; // the rest is the same on any screen
      // ---- what can go wrong ----
      const fail = async (r, expected, n) => { reply = r; await click('[data-do=ai]'); await click('[data-do=askHere]'); await says(expected); if (n) await shot(n); }, shut = () => click('[data-do=closeSheet]');
      log(asked.length); await fail((json) => json(400, { error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' } }), /credit on this Claude account is used up/, 'credit'); await shut();
      log(asked.length); await fail((json) => json(200, { stop_reason: 'refusal', content: [], usage: {} }), /rather not/); await shut(); log(asked.length); await fail((json) => json(200, { stop_reason: 'schema_enforcement_failed', content: [], usage: {} }), /didn’t come through whole/); await shut();
      const n = asked.length; log(asked.length); await fail((json) => json(529, { error: { type: 'overloaded_error', message: 'Overloaded' } }), /Claude is busy/); assert.equal(asked.length, n + 2, 'it tries once more by itself'); await shut();
      log(asked.length); await fail((json, route) => route.abort(), /can’t be reached/); reply = good({ reply: 'Your rug is the right size.', ideas: [] }); await click('dialog [data-do=askHere]'); await says(/right size/); assert.equal(await page.locator('.answers').count(), 0); await shot('answer'); await shut();
      reply = () => {}; await click('[data-do=ai]'); await click('[data-do=askHere]'); await says(/looking at your room/); await wait(500); await click('dialog [data-do=closeSheet]'); await wait(300); assert.equal(await page.evaluate(() => document.querySelector('#sheet').open), false); reply = good({ reply: 'Still here.', ideas: [] }); await click('[data-do=ai]'); await click('[data-do=askHere]'); await says(/Still here/); await shut();
      log(asked.length); await fail((json) => json(401, { error: { message: 'invalid x-api-key' } }), /didn’t accept/); await shut();
      // ---- taking the key out ----
      await click('[data-do=ai]'); await click('[data-do=keySheet]'); await says(/ends in wxyz/); await shot('connected'); await click('[data-do=newKey]'); assert.ok(await page.isVisible('#key')); await shut(); await click('[data-do=ai]'); await click('[data-do=keySheet]'); await click('[data-do=removeKey]'); assert.match(await text('.bar .ask'), /^Send to Claude$/); assert.equal(await page.evaluate(() => localStorage.getItem('room-ideas-claude-key')), null);
    } catch (e) { console.error(name, e); await shot('failed').catch(() => {}); throw e; } finally { await context.close().catch(() => {}); }
  };
  try {
    const only = process.argv[2]; // one of them, to be quick
    if (only !== 'desktop') await run('phone', { viewport: { width: 412, height: 860 }, hasTouch: true, userAgent: PHONE }); if (only !== 'phone') await run('desktop', { viewport: { width: 1000, height: 640 } });
    assert.deepEqual(errors, []); console.log('ok: asking Claude');
  } catch (e) { console.error(errors.join('\n')); throw e; } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
