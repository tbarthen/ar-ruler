// The color rules, on many made-up rooms and palettes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { coverKey, coverOn, keepCover, makeRoom, noteCovers } from '../src/room/plan.js';
import { choice, CLOTH, LOOKS, lockedOut, ORDER, ownCover, surprise } from '../src/room/style.js';
import { alike, hangings, ideasFor, looksFrom, notesWords, pick, renew, shownIn, standsOut, strong, wallColor, wear, weight, weights, worn } from '../src/room/harmony.js';
import { paletteLooks, toLab } from '../src/room/colors.js';
import { readAnswer, SCHEMA } from '../src/room/claude.js';

let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, any = (l) => l[Math.floor(rnd() * l.length)], color = () => `#${[0, 1, 2].map(() => Math.floor(rnd() * 256).toString(16).padStart(2, '0')).join('')}`;
const PALETTES = [['#3b4a45', '#a16c35', '#e1e1e1'], ['#264653', '#2a9d8f', '#e9c46a', '#e76f51', '#f4e9da'], ['#f0bd97', '#b9d8c6'], ['#808080'], ['#101010', '#202020'], ['#fafafa', '#f0f0ea'], ['#b3312f', '#1f1d1c', '#f7f5f1'], ['#27344f', '#66404f', '#c39a3c', '#efe6d3'], ['#ffd1dc', '#c1e1ff', '#fdfd96']];
const OWNS = ['shade-d6c3a4', 'shade-2c3b59', 'edge-2c3b59-e6dcc9', 'drapes-bda887', 'drapes-994f2d', 'weave-2f3f5c-e2d3b5-b9623c', 'shoji-472c22-331d16', 'bare', 'mine-a16c35-abc123-30x78-c', null, null];
function made() {
  const look = any(LOOKS).set, r = makeRoom({ size: { w: 160 + 30 * rnd(), d: 150, h: 96 }, openings: [{ kind: 'window', wall: 3, at: 70, width: 44, bottom: 34, top: 78 }, { kind: 'blocked', wall: 3, at: 14, width: 32, bottom: 0, top: 80 }, { kind: 'window', wall: any([0, 1, 2]), at: 50, width: 40, bottom: 30, top: 80 }], things: ['nightstand', 'nightstand', 'low'], set: { floor: any(['oak', 'dark', 'pale', 'carpet']), wood: any(['walnut', 'white']), trim: 'white', ...(rnd() < 0.5 ? look : surprise(look, [], rnd)) }, keep: [], now: {} });
  for (const o of r.openings) { const id = any(OWNS.filter((v) => o.kind === 'blocked' || !/^(weave|mine)/.test(v ?? ''))); if (id) r.set[coverKey(o)] = id; }
  if (rnd() < 0.6) r.keep.push('walls', 'floor', 'wood'); for (const k of ['rug', 'bedding', 'lamps', 'curtains', 'feature']) if (rnd() < 0.12) r.keep.push(k);
  for (const k of r.keep) r.now[k] = r.set[k]; noteCovers(r); for (const o of r.openings) if (coverOn(r, o) && !r.keep.includes('curtains') && rnd() < 0.2) keepCover(r, o); return r;
}
const cloth = (r, set) => hangings(r, set).map((g) => ({ ...g, wall: g.list[0].wall, colors: g.wide ? [choice('curtains', set.curtains).c] : g.list.map((o) => ownCover(coverOn({ ...r, set }, o)).c) }));

test('a dark blind stays dark, in the color of the hanging beside it that is dark too', () => {
  for (const door of ['mine-a16c35-abc123-34x80-c', 'weave-2f3f5c-e2d3b5-b9623c', 'bare']) for (const wall of ['cream', 'white', 'sage', 'mist']) for (const [blind, want] of [['edge-2c3b59-e6dcc9', '#3b4a45'], ['shade-5b3a2a', '#3b4a45']]) {
    const r = made(), [w, d] = r.openings.map(coverKey); r.keep = ['walls', 'floor', 'wood']; r.set = { ...r.set, ...LOOKS[0].set, walls: wall, [w]: blind, [d]: door }; r.now = { walls: wall, floor: r.set.floor, wood: r.set.wood };
    for (const l of looksFrom(PALETTES[0], r).slice(0, 2)) assert.equal(ownCover(worn(r, l)[w]).c, want, `${l.name} ${door}`);
    r.set[w] = 'shade-d6c3a4'; if (door !== 'weave-2f3f5c-e2d3b5-b9623c') for (const l of looksFrom(PALETTES[0], r).slice(0, 2)) assert.equal(weight(ownCover(worn(r, l)[w]).c), 'light');
  }
});

test('the rules hold in every room, with every palette', () => {
  const n = { looks: 0, weight: 0, fade: 0, both: 0, twice: 0 };
  for (let i = 0; i < 700; i++) {
    const r = made(), before = structuredClone(r.set), list = rnd() < 0.5 ? any(PALETTES) : Array.from({ length: 1 + Math.floor(rnd() * 6) }, color), looks = looksFrom(list, r), first = looks.map((l) => worn(r, l));
    for (const [k, l] of looks.entries()) {
      const s = first[k], tag = `${i} ${l.name} ${list} ${JSON.stringify(before)} keep ${r.keep} -> ${JSON.stringify(s)}`; n.looks++;
      for (const v of Object.values(s)) assert.ok(typeof v === 'string' && v.length <= 48 && !/NaN|undefined/.test(v), tag);
      // What stays, stays: locks, wood, images of one's own.
      for (const q of r.keep) if (q !== 'curtains') assert.equal(s[q], before[q], tag); for (const o of r.openings) { const id = coverOn(r, o); if (!id) continue; if (r.keep.includes('curtains') || r.keep.includes(coverKey(o)) || !CLOTH.includes(ownCover(id).kind.id)) assert.equal(s[coverKey(o)], id, tag); else assert.equal(ownCover(s[coverKey(o)]).kind, ownCover(id).kind, tag); }
      const was = cloth(r, before), now = cloth(r, s);
      for (const g of now) {
        assert.ok(g.colors.every((c) => c === g.colors[0]), `share ${tag}`); const lead = (was.find((q) => q.wall === g.wall && q.wide === g.wide) ?? { colors: [choice('curtains', before.curtains).c] }).colors[0], c = g.colors[0], wall = wallColor(r, before, g.wall), stood = standsOut(lead, wall), [a, b] = [weight(lead), toLab(c)[0]];
        const painted = alike(wall, wallColor(r, s, g.wall)) ? 0 : 0.12; if ((a === 'dark' && b > 0.52 + painted) || (a === 'light' && b < 0.64 - painted && l.name !== 'Darker')) n.weight++; if (stood && !standsOut(c, wallColor(r, s, g.wall))) n.fade++;
        const bed = choice('bedding', s.bedding); if (!r.keep.includes('bedding') && strong(c) && list.some((q) => strong(q) && !alike(q, c)) && alike(bed.c, c)) n.both++;
        if (strong(c) && !['bedding', 'lamps', 'rug'].some((q) => r.keep.includes(q)) && shownIn(r, s, c).length < 2) n.twice++;
      }
      assert.deepEqual(worn({ ...r, set: s }, l), s, `twice ${tag}`); for (const [m, o] of looks.entries()) assert.deepEqual(worn({ ...r, set: s }, o), first[m], `trying one changes the others ${tag}`);
      assert.ok(Array.isArray(lockedOut(r, l.set, (q) => worn(q, l))));
    }
  }
  if (process.env.SHOW) console.log(n); assert.ok(n.weight <= n.looks * 0.01 && n.fade <= n.looks * 0.01 && n.both <= n.looks * 0.01 && n.twice <= n.looks * 0.01, JSON.stringify(n));
});

test('the color for one thing', () => {
  const list = ['#3b4a45', '#a16c35', '#e1e1e1'], at = (o) => pick({ list, want: '#d6c3a4', ...o });
  assert.deepEqual(at({}), { c: '#d6c3a4', why: null }); assert.deepEqual(at({ was: '#2c3b59' }), { c: '#3b4a45', why: 'weight' }); assert.equal(at({ was: '#efe9de' }).why, null); assert.equal(at({ back: '#e6d8c0' }).why, 'fade'); assert.equal(at({ near: ['#a16c35'] }).c, '#a16c35');
  assert.deepEqual(at({ want: '#3b4a45', never: ['#3b4a45'] }), { c: '#a16c35', why: 'over' }); assert.equal(weight(at({ was: '#2c3b59', list: ['#ffd1dc'] }).c), 'dark');
});

test('Claude’s ideas are held to the same rules, and what changed is said', () => {
  const r = made(); r.keep = ['walls', 'floor', 'wood']; r.set = { floor: 'oak', wood: 'walnut', trim: 'white', ...LOOKS[0].set, curtains: 'navy' }; r.now = { walls: 'cream' };
  const part = (id, ...colors) => ({ id, colors }), idea = { name: 'Pale', why: 'Calm.', layout: 'same', walls: part('cream'), feature: part('same'), curtains: part('linen'), bedding: part('white', '#efe9de', '#3b4a45'), rug: part('cream'), lamps: part('tablecream', '#3b4a45'), light: part('paper'), art: part('none'), trim: part('white') };
  const read = (w) => ideasFor(readAnswer({ reply: 'Yes', ideas: [{ ...idea, weight: w }] }).ideas, r)[0], keep = wear(r, read('keep')), change = wear(r, read('change'));
  assert.equal(choice('curtains', keep.set.curtains).c, '#3b4a45'); assert.match(notesWords(r, keep.notes, keep.set), /^The app made the curtains forest green, so they stay as dark as they were\.$/);
  assert.ok(!('weight' in read('keep')) && SCHEMA.properties.ideas.items.required.includes('weight')); assert.notEqual(weight(choice('curtains', change.set.curtains).c), 'dark');
  assert.match(weights(r), /Dark now: curtains, bedding\. Light now: rug\./);
  // The ready-made looks were put together by hand. They follow the rule about the bed by themselves.
  for (const l of LOOKS) { const q = { ...r, set: { ...r.set, ...l.set }, keep: [] }, c = choice('curtains', l.set.curtains).c; assert.ok(!strong(c) || !alike(choice('bedding', l.set.bedding).c, c), l.id); assert.equal(wear(q, l).set.curtains, l.set.curtains); }
  assert.ok(ORDER.length);
});

test('palette looks from before the rules get them too, and other lists don’t', () => {
  const r = made(); r.fresh = paletteLooks(PALETTES[1]); renew(r); assert.deepEqual(r.fresh.map((l) => l.rules.palette), [PALETTES[1], PALETTES[1], PALETTES[1]]); const same = r.fresh; renew(r); assert.equal(r.fresh, same);
  r.fresh = [{ name: 'Mine', set: r.set }]; renew(r); assert.equal(r.fresh[0].rules, undefined); delete r.fresh; renew(r);
});
