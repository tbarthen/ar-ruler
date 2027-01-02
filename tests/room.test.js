import test from 'node:test';
import assert from 'node:assert/strict';
import { arrange, checkRoom, fitIn, makeItem, curtainOn, footprint, keepClear, makeRoom, overlap, troubles, rugPlace, giveSize, bedSize } from '../src/room/plan.js';
import { fitRoom, heightAbove, INCH, onLevel, onWalls, opening, steady, toRoom, toWorld, bedFrom } from '../src/room/measure.js';
import { problem, readAnswer, readFinds } from '../src/room/claude.js';
import { askText, choice, dress, LOOKS, ORDER, readIdeas, SLOTS, surprise, writeIdea } from '../src/room/style.js';
import { fromLink, toLink } from '../src/room/keep.js';
import { colorName, paletteLooks, paletteOf, readPalette, tint, toLab } from '../src/room/colors.js';
import { tipsFor } from '../src/room/tips.js';
import { PILLOWS } from '../src/room/build.js';
import { fitFacts, shopping } from '../src/room/shopping.js';
import { lookCard, swatch } from '../src/room/swatch.js';

const NOW = { walls: 'cream', floor: 'oak', wood: 'walnut', trim: 'white' };
const OPEN = [{ kind: 'window', wall: 3, at: 48, width: 54, bottom: 36, top: 82 }, { kind: 'door', wall: 2, at: 6, width: 32, bottom: 0, top: 80 }, { kind: 'closet', wall: 2, at: 78, width: 60, bottom: 0, top: 80 }];
const room = (more) => makeRoom({ size: { w: 156, d: 144, h: 96 }, openings: OPEN, things: ['nightstand', 'nightstand', 'wide', 'petbed'], set: { ...NOW, ...LOOKS[0].set }, now: NOW, ...more });

test('furniture is placed clear of doors, closets and other furniture', () => {
  for (const things of [['nightstand', 'nightstand', 'low'], ['nightstand', 'tall', 'low', 'petbed', 'petbed'], ['desk', 'shelf']]) for (const bed of ['twin', 'full', 'queen', 'king']) {
    const r = room({ things, bed }), clear = keepClear(r);
    assert.ok(r.items.some((i) => i.kind === 'bed'));
    for (const i of r.items) {
      const f = footprint(i);
      assert.ok(f.x0 > -1 && f.y0 > -1 && f.x1 < 157 && f.y1 < 145, `${i.kind} is inside`);
      for (const c of clear) assert.ok(!overlap(f, c), `${i.kind} blocks a ${c.opening.kind}`);
      for (const j of r.items) if (j !== i) assert.ok(!overlap(f, footprint(j)), `${i.kind} is on ${j.kind}`);
    }
    if (bed !== 'king') assert.deepEqual(troubles(r).filter((t) => t.kind !== 'tight'), []);
  }
});
test('a tight way past the bed is pointed out', () => {
  const r = room({ things: ['bench'] }), bed = r.items.find((i) => i.kind === 'bed'), bench = r.items.find((i) => i.kind === 'bench');
  bed.turn = 0; bed.x = 78; bed.y = 1; Object.assign(bench, { turn: 0, x: 78, y: footprint(bed).y1 + 14 });
  assert.match(troubles(r)[0].text, /There’s 14″ to walk between the bed and the bench\. 24″ is comfortable/);
});
test('other layouts each use another wall', () => { const l = arrange(room()); assert.ok(l.length > 1); assert.equal(new Set(l.map((o) => o.wall)).size, l.length); assert.ok(l[0].score >= l[1].score); });
test('one more thing goes where there is room', () => {
  const r = room({ things: ['nightstand', 'nightstand', 'low'] });
  for (const kind of ['plant', 'petbed', 'lamp', 'tv']) { const p = fitIn(r, makeItem(kind)); assert.ok(p, kind); r.items.push(p); }
  assert.deepEqual(troubles(r).filter((t) => t.kind !== 'tight'), []);
});
test('curtains stop at a door in use', () => {
  const r = room({ openings: [{ kind: 'window', wall: 0, at: 80, width: 40, bottom: 36, top: 80 }, { kind: 'door', wall: 0, at: 10, width: 32, bottom: 0, top: 80 }] });
  assert.deepEqual(curtainOn(r, 0), { from: 45, to: 155 }); assert.equal(curtainOn(r, 1), null);
});

// A pretend room, turned 25 degrees, measured from where a person stands in it.
const T = 25 * Math.PI / 180, W = 3.9, D = 3.4, H = 2.44, FLOOR = -1.45;
const world = (x, y, up) => [Math.cos(T) * (x - 1.8) - Math.sin(T) * (y - 1.5), FLOOR + up, -(Math.sin(T) * (x - 1.8) + Math.cos(T) * (y - 1.5))];
const aim = (p, from = [0, 0, 0]) => { const d = p.map((v, i) => v - from[i]), l = Math.hypot(...d); return { from, dir: d.map((v) => v / l) }; };
test('a room comes out right from where the phone was aimed', () => {
  const foot = onLevel(aim(world(2, D, 0)), FLOOR); assert.ok(Math.abs(heightAbove(aim(world(2, D, H)), foot) - H) < 1e-6);
  for (const order of [[[0, D], [W, D], [W, 0], [0, 0]], [[W, 0], [W, D], [0, D], [0, 0]]]) {
    const fit = fitRoom(order.map(([x, y]) => onLevel(aim(world(x, y, H)), FLOOR + H)));
    assert.ok(fit.off < 1e-6); assert.deepEqual([fit.w, fit.d].map((v) => v.toFixed(3)).sort(), ['3.400', '3.900']);
    const p = toRoom(fit, toWorld(fit, 1.2, 0.7, 0)); assert.ok(Math.abs(p[0] - 1.2) < 1e-9 && Math.abs(p[1] - 0.7) < 1e-9);
    const a = onWalls(aim(world(1, D, 2.03)), fit, FLOOR), b = onWalls(aim(world(1.8, D, 2.03)), fit, FLOOR, a.wall), o = opening('door', a, b, fit);
    assert.ok(Math.abs(o.width - 0.8 / INCH) <= 1 && Math.abs(o.top - 2.03 / INCH) <= 1 && o.bottom === 0, JSON.stringify(o));
  }
});
test('corners that make no room are noticed, small slips are not', () => {
  const at = (list) => fitRoom(list.map(([x, y]) => [x, 0, -y])).off;
  assert.ok(at([[0, 3.4], [3.9, 3.5], [3.95, 0], [0, 0.05]]) < 0.1); assert.ok(at([[0, 3.4], [3.9, 3.4], [2, 0], [0, 0]]) > 0.16);
});
test('the jolt of a tap is ignored', () => {
  const rays = [250, 200, 150, 100].map((ago) => ({ from: [0, 0, 0], dir: [0, 0, -1], time: 1000 - ago })); rays.push({ from: [0, 0, 0], dir: [0.3, 0, -0.95], time: 990 });
  assert.deepEqual(steady(rays, 1000).dir.map((v) => Math.round(v * 1e6) / 1e6 + 0), [0, 0, -1]);
});

test('walls that are not repainted keep their color, and a look may still use the wall behind the bed', () => {
  const r = room({ keep: ['walls', 'floor', 'wood'] });
  for (const l of [...LOOKS, ...Array.from({ length: 40 }, () => ({ id: 'any', set: surprise(r.set, ['floor', 'wood']) }))]) { const s = dress(r, l.set); assert.equal(s.walls, 'cream', l.id); assert.equal(s.floor, 'oak'); assert.equal(s.wood, 'walnut'); assert.equal(s.trim, 'white'); }
  const all = { ...LOOKS[0].set, walls: 'rose', feature: 'same' }; // a look that wants every wall painted
  assert.equal(dress(r, all).feature, 'limerose');
  assert.equal(dress(r, LOOKS.find((l) => l.id === 'vine').set).feature, LOOKS.find((l) => l.id === 'vine').set.feature);
  assert.deepEqual([dress({ ...r, keep: [] }, all).walls, dress({ ...r, keep: [] }, all).feature], ['rose', 'same']);
});
test('ideas from an AI come back as a link', () => {
  const set = { ...NOW, ...LOOKS[1].set, trim: 'white' }, link = `Here you go: https://x.io/#ideas=${writeIdea({ name: 'Sea mist', set })}/${writeIdea({ name: 'Two', set: { ...set, curtains: 'linen-a4b0b8' } })}). Enjoy!`, got = readIdeas(link, NOW);
  assert.deepEqual(got.map((i) => i.name), ['Sea mist', 'Two']); for (const k of Object.keys(set)) assert.equal(got[0].set[k], set[k]);
  assert.equal(choice('curtains', got[1].set.curtains).c, '#a4b0b8');
  assert.equal(readIdeas('#ideas=Bad:what.is.this', NOW).length, 0); assert.equal(readIdeas('#ideas=Part:cream.nonsense.linen.navy.navyedge', NOW).length <= 1, true);
  const ask = askText({ wish: 'cozy', set, keep: ['walls'], about: '', address: 'https://x.io/' }); for (const s of ['walls', 'feature', 'bedding']) for (const o of SLOTS[s].list) assert.ok(ask.includes(o.id)); assert.match(ask, /don’t want to paint the whole room/);
});
test('a room survives being a link, and nonsense is refused', async () => {
  const r = room({ keep: ['walls'] }), { kind, room: back } = await fromLink(await toLink(r)); assert.equal(kind, 'room');
  assert.deepEqual([back.size, back.set, back.keep, back.now, back.items.length, back.openings.length], [r.size, r.set, r.keep, r.now, r.items.length, 3]);
  assert.throws(() => checkRoom({ size: { w: 'x' } })); await assert.rejects(fromLink('#room=abcd')); assert.equal(await fromLink('#other'), null);
  assert.equal(checkRoom({ size: { w: 100, d: 100, h: 96 }, items: [{ kind: '<b>' }, { kind: 'bed', bed: 'huge', x: 1e9 }] }).items.length, 1);
});
test('the shopping list leaves out what is kept', () => {
  const all = shopping({ ...room(), now: { walls: 'clay' } }).map((l) => l.what).join(); assert.match(all, /Wall paint/); assert.match(all, /Curtains/);
  const less = shopping({ ...room(), keep: ['walls', 'curtains'] }).map((l) => l.what).join(); assert.doesNotMatch(less, /Wall paint|Curtain/); assert.match(less, /Rug/);
});
test('every look and choice can be drawn', () => { for (const l of LOOKS) assert.doesNotMatch(lookCard({ ...NOW, ...l.set }), /undefined|NaN/, l.id); for (const [k, s] of Object.entries(SLOTS)) for (const o of s.list) assert.doesNotMatch(swatch(k, o), /undefined|NaN/, `${k} ${o.id}`); });
const near = (a, b) => { const [p, q] = [toLab(a), toLab(b)]; return Math.hypot(...p.map((v, i) => v - q[i])); };
test('a palette is read from a picture and from color codes', () => {
  const swatches = ['#264653', '#2a9d8f', '#e9c46a', '#e76f51', '#f4e9da'], w = 100, h = 40, data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const c = swatches[Math.floor((i % w) / 20)], j = ((i * 7919) % 9) - 4; [1, 3, 5].forEach((k, n) => { data[i * 4 + n] = parseInt(c.slice(k, k + 2), 16) + j; }); data[i * 4 + 3] = 255; }
  const got = paletteOf(data, w, h); assert.equal(got.length, 5); for (const s of swatches) assert.ok(got.some((g) => near(g, s) < 0.03), `${s} is not in ${got}`);
  // A blue lamp on a shop's white page is about the blue.
  for (let i = 0; i < w * h; i++) { const inside = i % w > 35 && i % w < 65 && i / w > 8 && i / w < 32; data.set(inside ? [44, 60, 96, 255] : [250, 250, 249, 255], i * 4); }
  assert.ok(near(paletteOf(data, w, h)[0], '#2c3c60') < 0.03);
  assert.deepEqual(readPalette('https://coolors.co/palette/264653-2a9d8f-e9c46a'), ['#264653', '#2a9d8f', '#e9c46a']); assert.deepEqual(readPalette('#abc and #112233.'), ['#aabbcc', '#112233']); assert.deepEqual(readPalette('https://shop.com/a#123456'), []);
  assert.deepEqual(['#26344f', '#a4ac92', '#e6d8c0', '#b9785a'].map(colorName), ['Navy', 'Sage', 'Cream', 'Terracotta']);
});
test('a palette goes over the room, and leaves what stays', () => {
  const p = ['#264653', '#2a9d8f', '#e9c46a', '#e76f51', '#f4e9da'];
  for (const list of [p, ['#808080'], ['#101010', '#202020']]) for (const l of paletteLooks(list)) for (const [k, id] of Object.entries(l.set)) { assert.ok(id.length <= 48 && SLOTS[k].list.some((o) => o.id === id.split('-')[0]) && !/NaN|undefined/.test(id), `${k} ${id}`); assert.ok(choice(k, id).name); }
  const r = room({ keep: ['walls'] }); for (const l of paletteLooks(p)) assert.equal(dress(r, l.set).walls, NOW.walls);
  assert.equal(tint('curtains', choice('curtains', 'navy'), p, SLOTS.curtains.list[0]), 'navy-264653'); assert.equal(choice('curtains', 'navy-264653').name.split(' ').at(-1), 'velvet');
  assert.match(tint('lamps', choice('lamps', 'none'), p, SLOTS.lamps.list[0]), /^tablecream-/); assert.equal(tint('feature', choice('feature', 'planks'), p), 'same-264653');
  for (const k of Object.keys(SLOTS)) if (k !== 'trim') for (const o of SLOTS[k].list) { const id = tint(k, o, p, SLOTS[k].list[0]); assert.ok(!/NaN|undefined/.test(JSON.stringify(choice(k, id)) + swatch(k, choice(k, id))), id); }
});
test('inspiration is told to the AI and survives a backup, and bad links do not', () => {
  const r = checkRoom({ ...room(), inspo: [{ id: 'a', of: 'bedding', by: 'color', photo: true, palette: ['#112233', 'red'], url: 'https://a.b/c' }, { of: 'room', by: 'feel', url: 'javascript:alert(1)' }, { of: 'roof' }] });
  assert.deepEqual(r.inspo.map((i) => [i.of, i.by, i.url, i.palette]), [['bedding', 'color', 'https://a.b/c', ['#112233']], ['room', 'feel', '', []]]);
  const t = askText({ set: r.set, about: '', address: 'https://x/', inspo: [r.inspo[0], { of: 'room', by: 'feel', url: 'https://pin.it/1', palette: [] }] });
  assert.match(t, /Photo 1, for the bedding: use only its colors, not its style \(#112233\)/); assert.match(t, /This page, for the whole room: follow its look and feel/);
});
test('pillows lie flat or lean back, and never forward', () => {
  for (const [k, p] of Object.entries(PILLOWS)) assert.ok(p.tilt === 0 || (p.tilt > Math.PI / 2 && p.tilt < 2.4), k);
  assert.ok(PILLOWS.back.y - PILLOWS.back.h / 2 > 3.8 && PILLOWS.back.y + PILLOWS.back.h / 2 < 24, 'between the headboard and the duvet');
});

const every = (r) => [...Object.keys(SLOTS).filter((k) => !['wood', 'trim'].includes(k)).flatMap((k) => tipsFor(r, k).map((t) => [k, t])), ...r.items.flatMap((i) => tipsFor(r, 'wood', i).map((t) => [i.kind, t]))];
test('tips come from the room, and what they offer exists', () => {
  const things = ['nightstand', 'nightstand', 'tall', 'low', 'desk', 'chair', 'tv', 'lamp', 'plant', 'petbed'], sizes = [[141, 138, 96, 'queen'], [120, 110, 90, 'twin'], [200, 180, 108, 'king']];
  for (const [w, d, h, bed] of sizes) for (const look of LOOKS) {
    const r = makeRoom({ size: { w, d, h }, bed, things, openings: [{ kind: 'window', wall: 3, at: 30, width: 48, bottom: 36, top: 80 }, { kind: 'door', wall: 1, at: 5, width: 32, bottom: 0, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...look.set } });
    const all = every(r); assert.ok(all.length > 12, look.id);
    for (const [k, t] of all) {
      assert.ok(!/undefined|NaN|null|Infinity|-\d/.test(t.text), `${look.id} ${k}: ${t.text}`);
      for (const [slot, id] of Object.entries(t.set ?? {})) { assert.equal(String(choice(slot, id).id), id, `${k}: ${slot} ${id}`); assert.notEqual(r.set[slot], id, `${look.id} ${k} offers what is there: ${t.text}`); }
    }
  }
});
test('tips never advise changing what stays', () => {
  const r = makeRoom({ size: { w: 141, d: 138, h: 96 }, set: { floor: 'oak', wood: 'walnut', ...LOOKS[4].set } }); r.keep = Object.keys(SLOTS).filter((k) => k !== 'rug');
  for (const [k, t] of every(r)) for (const slot of Object.keys(t.set ?? {})) assert.ok(!r.keep.includes(slot), `${k}: ${t.text}`);
});
test('the rug is a size sold in shops, fits the room and grows with it', () => {
  const small = rugPlace(makeRoom({ size: { w: 130, d: 130, h: 96 }, things: ['nightstand', 'nightstand'] })), large = rugPlace(makeRoom({ size: { w: 220, d: 200, h: 96 }, bed: 'king', things: ['nightstand', 'nightstand'] }));
  assert.ok(small.fits && large.fits && large.w > small.w && large.name === '9′ × 12′');
  for (const r of [small, large]) assert.ok(r.y1 > r.foot && r.along - r.w / 2 >= 6 - 1e-6);
});
test('no thick rug is offered where a door could catch on it', () => {
  const r = makeRoom({ size: { w: 141, d: 138, h: 96 }, things: ['nightstand', 'nightstand'], openings: [{ kind: 'door', wall: 1, at: 80, width: 33, bottom: 0, top: 80 }], set: { ...LOOKS[0].set, rug: 'cream', floor: 'oak', wood: 'walnut' } }), all = tipsFor(r, 'rug');
  assert.ok(all.some((t) => /door swings/.test(t.text))); assert.ok(!all.some((t) => t.set?.rug === 'oat'));
});

test('real sizes fit in without moving the bed to another wall', () => {
  const r = makeRoom({ size: { w: 156, d: 150, h: 96 }, things: ['nightstand', 'nightstand', 'tall', 'low'], openings: [{ kind: 'window', wall: 3, at: 30, width: 48, bottom: 36, top: 80 }] }), one = (items, k) => items.find((i) => i.kind === k);
  const tall = giveSize(r, one(r.items, 'tall').id, { w: 48, d: 22, h: 60 }), t = one(tall.items, 'tall'); assert.deepEqual([t.w, t.d, t.h, t.real], [48, 22, 60, true]);
  assert.ok(!troubles(r, tall.items).some((q) => q.kind !== 'tight'), JSON.stringify(tall.how)); assert.equal(one(r.items, 'tall').w, 42, 'the room itself is left alone');
  const bed = giveSize(r, one(r.items, 'bed').id, { w: 80, d: 88, h: 50, top: 29 }), b = one(bed.items, 'bed'); assert.equal(b.bed, 'king'); assert.equal(b.turn, one(r.items, 'bed').turn); assert.equal(b.top, 29);
  for (const n of bed.items.filter((i) => i.kind === 'nightstand' && i.turn === b.turn)) assert.ok(!overlap(footprint(n), footprint(b)));
  const wide = giveSize(r, one(r.items, 'nightstand').id, { w: 26, d: 18, h: 27 }).items.filter((i) => i.kind === 'nightstand'); assert.deepEqual(wide.map((i) => i.w), [26, 26], 'both, and never slimmed');
  const huge = giveSize(r, one(r.items, 'tall').id, { w: 118, d: 90, h: 60 }); assert.equal(huge.how, 'tight'); assert.ok(huge.trouble);
  const back = checkRoom(JSON.parse(JSON.stringify({ ...r, items: bed.items, edited: 5 }))); assert.deepEqual([one(back.items, 'bed').top, one(back.items, 'bed').real, back.edited], [29, true, 5]);
});
test('a bed is measured from its foot', () => {
  assert.deepEqual(bedFrom([0, 0, 0], [1.6764, 0, 0], 0.7112, [1.7, 0, -2.1844], 1.2192), { w: 66, d: 86, h: 48, top: 28 }); assert.equal(bedSize(66), 'queen'); assert.equal(bedSize(43), 'twin');
});
test('Claude’s answer becomes ideas the app can show, whatever it says', () => {
  const full = (more) => ({ name: 'Harbor', why: 'Because.', layout: 'same', ...Object.fromEntries(ORDER.map((k) => [k, { id: LOOKS[0].set[k], colors: [] }])), ...more });
  const { reply, ideas } = readAnswer({ reply: ' Yes. ', ideas: [
    full({ layout: 'layout2', curtains: { id: 'linen', colors: ['#8FA3B8', 'blue', '#112233'] }, bedding: { id: 'white', colors: ['aabbcc', '#ddeeff'] }, light: { id: 'none', colors: ['#112233'] }, trim: { id: 'match', colors: ['#112233'] } }),
    full({ layout: 'layout9', feature: { id: 'vineblue', colors: [] }, art: { id: 'sea', colors: [] }, rug: { id: 'toString', colors: [] } }), { name: 'Nothing in it' }, null] }, [{ id: 'layout2', key: 'start' }]);
  assert.equal(reply, 'Yes.'); assert.equal(ideas.length, 2); const [a, b] = ideas;
  assert.deepEqual([a.layout, a.set.curtains, a.set.bedding, a.set.light, a.set.trim], ['start', 'linen-8fa3b8', 'white-aabbcc-ddeeff', 'none', 'match']);
  assert.ok(!('layout' in b), 'only layouts that were offered'); assert.equal(b.set.art, 'none', 'a patterned wall is its own picture'); assert.ok(!('rug' in b.set));
  for (const i of ideas) assert.doesNotMatch(lookCard({ ...NOW, ...LOOKS[0].set, ...i.set }), /undefined|NaN/); assert.deepEqual(readAnswer(null), { reply: '', ideas: [] });
});
test('only things to buy that the search really found are shown', () => {
  const hit = (url) => ({ type: 'web_search_tool_result', content: [{ type: 'web_search_result', url, title: 'x' }] }), f = (url, more) => ({ name: ' A  stand ', store: 'Shop', price: '$1', size: '', why: 'Fits.', url, ...more });
  const content = [{ type: 'text', text: 'https://made.example/up' }, { type: 'server_tool_use', input: { query: 'https://made.example/up' } }, hit('https://shop.example/a?x=1&y=2'), hit('http://plain.example/b'), { type: 'code_execution_tool_result', content: { stdout: 'found\nhttps://shop.example/c\n' } }];
  const { finds, lost } = readFinds({ finds: [f('https://shop.example/a?x=1&y=2'), f('https://shop.example/a?x=1&y=2'), f('https://shop.example/c'), f('https://made.example/up'), f('http://plain.example/b'), f('javascript:alert(1)'), f('https://shop.example/a', { name: '' }), null] }, content);
  assert.deepEqual(finds.map((i) => i.url), ['https://shop.example/a?x=1&y=2', 'https://shop.example/c']); assert.equal(finds[0].name, 'A stand'); assert.ok(lost); assert.deepEqual(readFinds(null), { finds: [], lost: false });
  // What it has to fit into: every piece with its size and the floor round it. Here the bed has 37 inches on one side.
  const r = makeRoom({ size: { w: 140, d: 150, h: 96 }, things: ['nightstand', 'nightstand', 'low'], openings: [{ kind: 'window', wall: 3, at: 40, width: 48, bottom: 36, top: 80 }], set: { ...NOW, ...LOOKS[0].set } }), said = fitFacts(r);
  assert.match(said, /Window: 48 wide, 44 high, 36 above the floor/); assert.match(said, /- Bed \(Queen mattress/); assert.match(said, /as if the nightstands weren’t there/); assert.doesNotMatch(said, /undefined|NaN|\[object/); assert.equal(said.match(/free floor to its left/g).length, r.items.length);
});
test('what goes wrong with Claude is told apart', () => {
  const kind = (status, message, error_code) => problem(status, { error: { message, ...(error_code ? { details: { error_code } } : {}) } }).kind;
  assert.equal(kind(401, 'invalid x-api-key'), 'key'); assert.equal(kind(400, 'Your credit balance is too low to access the Anthropic API.'), 'credit'); assert.equal(kind(402, ''), 'credit'); assert.equal(kind(429, 'You have reached your API usage limits', 'enforced_spend_limit_reached'), 'limit');
  assert.equal(kind(429, 'rate'), 'busy'); assert.equal(kind(529, ''), 'busy'); assert.equal(kind(400, 'bad'), 'other'); assert.equal(problem(500, null).kind, 'busy');
});

test('each kind is shown once in one color, and comes in colors of its own that last', async () => {
  const { KINDS, kindAs, kindColors, kindOf, kindSample } = await import('../src/room/style.js');
  for (const [slot, kinds] of Object.entries(KINDS)) {
    for (const o of SLOTS[slot].list) assert.ok(kindOf(slot, o.id), `${slot} ${o.id} is of some kind`);
    assert.equal(new Set(kinds.map((k) => kindSample(slot, k)).filter((o) => !o.none && o.kind !== 'plain').map((o) => o.c)).size, 1, `${slot} in one color`);
    for (const k of kinds) {
      const list = kindColors(slot, k); assert.equal(new Set(list.map((q) => q.id)).size, list.length);
      for (const q of list) {
        const c = choice(slot, q.id); assert.ok(q.id.length <= 48 && kindOf(slot, q.id) === k, q.id); assert.equal(c.c, q.c); if (q.front) assert.equal(c.front, q.front); assert.ok(!/undefined|NaN/.test(JSON.stringify(c)));
        for (const to of kinds) assert.equal(kindOf(slot, kindAs(slot, q.id, to.id)), to);
      }
    }
  }
  assert.equal(kindAs('curtains', 'navy', 'cornice'), 'cornice-2c3b59'); assert.equal(kindAs('curtains', 'shoji-472c22-331d16', 'rod'), 'linen');
});

test('shopping notes stay with the room, and out of links', async () => {
  const { stamp } = await import('../src/room/keep.js'), { linksIn, wordsIn } = await import('../src/room/inspire.js'), r = room({}), before = stamp(r);
  r.notes = []; assert.equal(stamp(r), before, 'rooms without notes are not saved anew'); r.notes = [{ id: 'n1', text: 'Rug https://shop.example/rug?a=1&b=2.' }]; assert.notEqual(stamp(r), before);
  assert.deepEqual(checkRoom(JSON.parse(JSON.stringify(r))).notes, r.notes); assert.equal((await fromLink(await toLink(r))).room.notes, undefined);
  assert.equal(checkRoom({ ...r, notes: [{ text: 5 }, null, { text: ' ' }] }).notes, undefined);
  assert.deepEqual(linksIn('A https://a.example/x, and http://b.example/y'), ['https://a.example/x', 'http://b.example/y']); assert.equal(wordsIn('Blue rug\nhttps://a.example/x'), 'Blue rug'); assert.equal(wordsIn('https://a.example/x'), '');
});
