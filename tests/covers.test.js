import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRoom, coverKey, coverOn, coverSpan, coverStays, curtainOn, keepCover, makeRoom, noteCovers, nowHere, startingDesign, tidy, troubles, unlock, veils, withCovers } from '../src/room/plan.js';
import { brief, choice, coversStay, dress, dye, lockedOut, lockedWords, LOOKS, OWN, ownAs, ownColors, ownCover, ownFrom, ownIn, ownKinds, ownWords, seenCurtains, seenSet, SLOTS } from '../src/room/style.js';
import { apart, paletteLooks, toLab } from '../src/room/colors.js';
import { fromLink, toLink } from '../src/room/keep.js';
import { build } from '../src/room/build.js';
import { shopping } from '../src/room/shopping.js';
import { ownCard, ownDye, planCard } from '../src/room/swatch.js';

const OPEN = [{ kind: 'window', wall: 3, at: 70, width: 44, bottom: 34, top: 78 }, { kind: 'blocked', wall: 3, at: 14, width: 32, bottom: 0, top: 80 }, { kind: 'door', wall: 1, at: 6, width: 30, bottom: 0, top: 80 }];
const room = (own = [], open = OPEN) => { const r = makeRoom({ size: { w: 160, d: 140, h: 96 }, openings: open, things: ['nightstand', 'nightstand', 'wide'], set: { floor: 'oak', wood: 'walnut', trim: 'white', ...LOOKS[0].set } }); own.forEach((id, n) => { if (id) r.set[coverKey(r.openings[n])] = id; }); return r; };

test('a wall is covered from end to end, or opening by opening', () => {
  const r = room(); assert.ok(curtainOn(r, 3)); assert.equal(veils(r, 3).length, 1); assert.equal(coverSpan(r, r.openings[0]), null);
  const one = room(['drapes-d6c3a4']); assert.equal(curtainOn(one, 3), null); assert.equal(veils(one, 3).length, 1);
  assert.equal(veils(room(['shade-d6c3a4', 'shoji-472c22-331d16']), 3).length, 2); assert.equal(veils(room(['bare', 'bare']), 3).length, 0);
});

test('a covering hides its opening, stays in the room and off the next one', () => {
  for (const at of [3, 14, 30]) for (const gap of [6, 9, 30]) for (const h of [84, 96, 120]) for (const k of OWN) if (k.c) {
    const open = [{ ...OPEN[0], at: at + 32 + gap }, { ...OPEN[1], at }, OPEN[2]], id = ownAs('bare', k.id), r = room([k.door ? 'shade-d6c3a4' : id, id], open); r.size.h = h; const [w, d] = r.openings.map((o) => coverSpan(r, o));
    for (const [o, s] of [[r.openings[0], w], [r.openings[1], d]]) { assert.ok(s.from >= 0 && s.to <= r.size.d && s.hi < h - 1 && s.lo >= 0, k.id); assert.ok(s.from <= o.at && s.to >= o.at + o.width && s.hi > o.top - 4 && s.lo <= Math.max(o.bottom, 1.5), k.id); }
    assert.ok(d.to <= w.from + 0.01, `${k.id} ${gap}: ${d.to} ${w.from}`);
    if (!k.door) assert.equal(w.hi, d.hi);
  }
});

test('every kind has colors, and its words, cards and shopping line', () => {
  const r = room();
  for (const o of r.openings.slice(0, 2)) for (const k of ownKinds(o)) {
    assert.ok(!ownCard(r, o, k).includes('undefined'), k.id); const list = ownColors(k); assert.equal(!list.length, k.id === 'bare'); assert.equal(new Set(list.map((q) => q.id)).size, list.length);
    for (const q of list) {
      const c = ownCover(q.id); assert.deepEqual([c.kind, c.c, c.c2 ?? null], [k, q.c, q.c2 ?? null], q.id); assert.ok(q.id.length <= 48 && ownDye(q).includes(q.c)); assert.equal(ownWords(q.id), `${k.name}: ${q.name}`);
      const one = room(o.kind === 'window' ? [q.id] : ['bare', q.id]), t = JSON.stringify(shopping(one)); assert.ok(t.includes(q.name) && !/NaN|undefined/.test(t), t); assert.ok(!planCard(one, one.items, one.set).includes('undefined'));
    }
  }
  assert.ok(!ownKinds(r.openings[0]).some((k) => k.door)); assert.equal(ownCover('nonsense').kind.id, 'bare');
});

test('another kind keeps the color, and any color works', () => {
  assert.equal(ownAs('drapes-2c3b59', 'shade'), 'shade-2c3b59'); assert.match(ownAs('shade-2c3b59', 'edge'), /^edge-2c3b59-[0-9a-f]{6}$/); assert.equal(ownAs('edge-2c3b59-e6dcc9', 'drapes'), 'drapes-2c3b59');
  assert.equal(ownIn('edge-d6c3a4-2c3b59', '#112233'), 'edge-112233-2c3b59'); assert.equal(ownCover(ownIn('shoji-472c22-331d16', '#112233')).c, '#112233');
  for (const q of SLOTS.curtains.list) assert.ok(ownCover(ownFrom(q.id)).c, q.id);
});

test('looks recolor cloth, keep the kind, and leave kept curtains alone', () => {
  const r = room(['shade-d6c3a4', 'shoji-472c22-331d16']), [w, d] = r.openings.map(coverKey); let recolored = 0;
  for (const l of LOOKS) {
    const s = dress(r, l.set), q = choice('curtains', l.set.curtains); assert.equal(ownCover(s[w]).kind.id, 'shade'); assert.equal(s[d], 'shoji-472c22-331d16');
    if (q.fabric !== 'wood') { assert.equal(ownCover(s[w]).c, q.c); recolored++; }
  }
  assert.equal(recolored, LOOKS.length);
  const kept = { ...r, keep: ['curtains'], now: { curtains: r.set.curtains, [w]: r.set[w] } }; for (const l of LOOKS) { const s = dress(kept, l.set); assert.equal(s[w], 'shade-d6c3a4'); assert.ok(!(d in s)); }
  assert.equal(seenCurtains(room(['drapes-2c3b59'])).c, '#2c3b59'); assert.equal(seenCurtains(room()).c, choice('curtains', room().set.curtains).c);
});

test('a look colors a covering whatever curtains the room had, border and stripes too', () => {
  const near = (a, b) => apart(toLab(a), toLab(b)) < 0.05, green = '#3b4a45', camel = '#a16c35', looks = paletteLooks([green, camel, '#e1e1e1']);
  for (const id of ['edge-2c3b59-e6dcc9', 'weave-2f3f5c-e2d3b5-b9623c']) for (const l of [...looks, ...LOOKS]) for (const curtains of [l.set.curtains, 'shoji-472c22-331d16', 'navy']) {
    const r = room([id, id]), [w, d] = r.openings.map(coverKey); r.set.curtains = curtains; const s = dress(r, l.set), q = ownCover(s[w]); assert.equal(q.kind, ownCover(id).kind); assert.equal(s[d], s[w]); assert.equal(q.c, choice('curtains', l.set.curtains).c, l.name);
    assert.ok(apart(toLab(q.c), toLab(q.c2)) > 0.1, `${l.name} ${s[w]}`); if (q.c3) assert.ok(!near(q.c3, q.c2) && !near(q.c3, q.c), `${l.name} ${s[w]}`); assert.deepEqual(dress({ ...r, set: s }, l.set), s, 'the same look twice changes nothing');
  }
  const r = room(['edge-2c3b59-e6dcc9', 'shoji-472c22-331d16']), k = coverKey(r.openings[0]), q = ownCover(dress(r, looks[0].set)[k]); assert.ok([green, camel].some((c) => near(q.c2, c)), q.c2);
  assert.equal(dress(r, r.set)[k], r.set[k]); assert.equal(ownCover(dress(r, { ...LOOKS[0].set, curtains: 'shoji' })[k]).c, '#d6c3a4'); dye(r, r.set, camel, [green]); assert.equal(r.set[k], 'edge-a16c35-3b4a45');
});

test('each covering has its own Keep', () => {
  const make = () => { const r = room(['edge-2c3b59-e6dcc9', 'weave-2f3f5c-e2d3b5-b9623c']); r.now = {}; r.keep = []; return r; }, look = LOOKS.find((l) => l.id === 'forest').set;
  let r = make(); const [win, door] = r.openings, w = coverKey(win), d = coverKey(door);
  keepCover(r, door); assert.deepEqual([coverStays(r, win), coverStays(r, door), coversStay(r)], [false, true, false]); let s = dress(r, look); assert.equal(s[d], r.set[d]); assert.notEqual(s[w], r.set[w]);
  assert.deepEqual(checkRoom(structuredClone(r)).keep, [d]); assert.equal(brief({ about: '', keep: r.keep, now: '' }).includes('stay exactly'), false); keepCover(r, win); assert.ok(coversStay(r)); keepCover(r, door); assert.deepEqual(r.keep, [w]); assert.ok(!(d in r.now));
  // Rooms from before kept all of them with one switch. Turning one off leaves the other kept.
  const old = make(), [a, b] = old.openings; old.keep = ['walls', 'curtains']; old.now = withCovers({ curtains: old.set.curtains }, old.set); assert.ok(coverStays(old, a) && coverStays(old, b)); s = dress(old, look); assert.equal(s[coverKey(a)], old.set[coverKey(a)]);
  keepCover(old, a); assert.deepEqual(old.keep, ['walls', coverKey(b)]); s = dress(old, look); assert.notEqual(s[coverKey(a)], old.set[coverKey(a)]); assert.equal(s[coverKey(b)], old.set[coverKey(b)]);
  // Another layout has coverings of its own. A lock takes nothing there, and is still on when this one comes back.
  const bare = withCovers(old.set, {}), plain = startingDesign({ ...old, base: { set: bare, items: old.items, hung: [] } }); assert.deepEqual(plain.set, bare);
  const there = { ...old, set: bare, saved: [{ set: old.set }] }; there.now = nowHere(there); assert.ok(!(coverKey(b) in there.now)); noteCovers(there); assert.ok(there.keep.includes(coverKey(b))); assert.equal(nowHere({ ...there, set: old.set })[coverKey(b)], old.set[coverKey(b)]);
  r = room(['shade-2c3b59', 'bare']); r.set.curtains = 'shoji'; assert.equal(seenSet(r).curtains, 'linen-2c3b59'); assert.equal(seenSet(room()).curtains, 'linen');
});

test('what a lock held back is named, and nothing else', () => {
  const r = room(['edge-2c3b59-e6dcc9', 'shoji-472c22-331d16']), [w, d] = r.openings.map(coverKey), look = LOOKS.find((l) => l.id === 'forest').set; r.keep = ['walls', 'floor', 'curtains']; r.now = withCovers({ walls: 'cream' }, r.set);
  assert.deepEqual(lockedOut(r, look), [w]); assert.equal(lockedWords(r, [w]), 'Your blind is locked, so it didn’t change'); assert.deepEqual(r.keep, ['walls', 'floor', 'curtains']);
  r.keep.push('rug'); r.now.rug = r.set.rug; assert.equal(lockedWords(r, lockedOut(r, look)), 'Your rug and blind are locked, so they didn’t change'); unlock(r, [w]); assert.deepEqual(r.keep, ['walls', 'floor', 'rug', d]); assert.deepEqual(lockedOut(r, look), ['rug']);
  const wide = room(); wide.keep = ['curtains']; assert.equal(lockedWords(wide, lockedOut(wide, look)), 'Your curtains are locked, so they didn’t change'); assert.deepEqual(lockedOut(wide, wide.set), []); assert.equal(lockedWords(room(['shade-d6c3a4', 'shade-d6c3a4']), [w, w]).length > 0, true);
});

test('they come along in links and checks, and old rooms stay as they were', async () => {
  const r = room(['edge-d6c3a4-2c3b59', 'weave-dccbaa-2c3b59-a4583a']); assert.deepEqual(checkRoom(structuredClone(r)).set, r.set);
  const got = (await fromLink(await toLink(r))).room; assert.deepEqual(got.openings.map((o) => coverOn(got, o)), r.openings.map((o) => coverOn(r, o)));
  assert.ok(!Object.keys(room().set).some((k) => k.startsWith('on_'))); assert.deepEqual(withCovers({ a: 1, on_x: 'bare' }, { on_y: 'bare', b: 2 }), { a: 1, on_y: 'bare' });
});

test('furniture is right with single coverings, and after going back to the whole wall', () => {
  for (const id of ['drapes-d6c3a4', 'shade-d6c3a4', 'shoji-472c22-331d16']) {
    const r = room([id, id]); r.items = tidy(r)?.items ?? r.items; assert.deepEqual(troubles(r).filter((t) => t.kind !== 'tight'), [], id); for (const o of r.openings) delete r.set[coverKey(o)];
    r.items = tidy(r)?.items ?? r.items; assert.deepEqual(troubles(r).filter((t) => t.kind !== 'tight'), [], id);
  }
});

test('what is drawn stays within the place it was given', () => {
  for (const k of OWN.filter((q) => q.c)) for (const day of [false, true]) {
    const id = ownAs('bare', k.id), r = room([k.door ? 'bare' : id, id]); r.items = []; r.day = day; const spans = r.openings.map((o) => coverSpan(r, o)).filter(Boolean), { shape: { pos: P, tag: T } } = build(r); let n = 0;
    for (let v = 0; v < P.length / 3; v++) { const [x, y, z] = P.slice(v * 3, v * 3 + 3); if (T[v * 4 + 1] !== 3 || x < 3.4) continue; n++; assert.ok(x < 7.75 && spans.some((s) => 140 - y > s.from - 2.5 && 140 - y < s.to + 2.5 || y > s.from - 2.5 && y < s.to + 2.5) && z < 96 && z >= -0.01, `${id} ${[x, y, z]}`); }
    assert.ok(n > 100, id);
  }
});
