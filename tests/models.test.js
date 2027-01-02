// Nightstands that are a model one can buy, and the wood of one piece alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { besideBed, checkRoom, drawersOf, footprint, giveSize, giveStyle, makeRoom, MODELS, modelOf, openDrawers, pullOf, startingDesign, troubles } from '../src/room/plan.js';
import { choice, dress, LOOKS, woodKey, woodOf } from '../src/room/style.js';
import { fromLink, toLink } from '../src/room/keep.js';
import { shopping } from '../src/room/shopping.js';
import { build, loadDuvet } from '../src/room/build.js';

const E = MODELS.eugene, set = { floor: 'oak', wood: 'walnut', trim: 'white', ...LOOKS[0].set };
/** A room with the bed `left` inches from one wall and `right` from the other. */
function room(left = 50, right = 50, sizes = [{}, {}]) {
  const W = left + 66 + right, r = makeRoom({ name: 'Test', size: { w: W, d: 170, h: 96 }, things: ['nightstand', 'nightstand'], openings: [{ kind: 'door', wall: 2, at: 8, width: 32, bottom: 0, top: 80 }], set });
  const bed = { ...r.items.find((i) => i.kind === 'bed'), x: left + 33, y: 0, turn: 0 }, stands = r.items.filter((i) => i.kind === 'nightstand').map((i, n) => ({ ...i, ...sizes[n], turn: 0, y: 0, x: n ? left + 66 + 13 : left - 13 })); r.items = [bed, ...stands]; return { r, a: stands[0].id, b: stands[1].id };
}
const of = (items, id) => items.find((i) => i.id === id), side = (items, id) => Math.sign(of(items, id).x - items.find((i) => i.kind === 'bed').x);

test('a model has its own size, on the side it was picked for, and leaves the other alone', () => {
  for (const [l, g] of [[50, 50], [60, 21], [21, 60], [40, 20]]) for (const k of ['a', 'b']) {
    const t = room(l, g, [{ w: Math.min(22, l - 3) }, { w: Math.min(22, g - 3) }]), id = t[k], other = t[k === 'a' ? 'b' : 'a'], was = structuredClone(of(t.r.items, other)), got = giveStyle(t.r, id, 'eugene'), i = of(got.items, id);
    assert.deepEqual([i.w, i.d, i.h], [E.w, E.d, E.h]); assert.equal(modelOf(i), E); assert.equal(side(got.items, id), k === 'a' ? -1 : 1, `${k} in ${l}, ${g}`); assert.equal(side(got.items, other), k === 'a' ? 1 : -1); assert.equal(of(got.items, other).w, was.w); assert.ok(!of(got.items, other).style);
    for (const q of got.items.filter((v) => v.kind === 'nightstand')) { const f = footprint(q); assert.ok(f.x0 > -0.01 && f.x1 < t.r.size.w + 0.01, `not in the wall: ${l}, ${g}`); }
    assert.deepEqual(got.items.map((v) => v.id), t.r.items.map((v) => v.id)); assert.equal(troubles({ ...t.r, items: got.items }, got.items, { ways: false }).filter((v) => v.kind !== 'tight').length, 0);
  }
});
test('both sides, and back to what was there', () => {
  const { r, a, b } = room(50, 50, [{ w: 20, real: true, hand: ['w'] }, {}]); const was = structuredClone(r.items);
  r.items = giveStyle(r, a, 'eugene').items; r.items = giveStyle(r, b, 'eugene').items; assert.ok([a, b].every((id) => of(r.items, id).style === 'eugene'));
  assert.equal(of(giveStyle(r, a, 'eugene').items, a).was.w, 20, 'picked twice, it still knows what it was');
  r.items = giveStyle(r, a, null).items; r.items = giveStyle(r, b, null).items; for (const o of was.slice(1)) { const { x, y, ...i } = of(r.items, o.id), { x: _, y: __, ...q } = o; assert.deepEqual(i, q); }
});
test('the real size of the other nightstand does not touch a model', () => {
  const { r, a, b } = room(); r.items = giveStyle(r, a, 'eugene').items; r.items = giveSize(r, b, { w: 20, d: 16, h: 23 }).items; assert.equal(of(r.items, a).w, E.w); assert.equal(of(r.items, b).w, 20);
  r.items = besideBed(r, r.items); assert.equal(of(r.items, a).w, E.w);
});
test('where there is no room it says so', () => { const { r, b } = room(17, 17, [{ w: 14 }, { w: 14 }]), got = giveStyle(r, b, 'eugene'); assert.equal(got.how, 'tight'); assert.match(got.trouble, /nightstand/); });
test('its door needs room to swing, its drawer comes out less', () => {
  const { r, a } = room(); r.items = giveStyle(r, a, 'eugene').items; const i = of(r.items, a); assert.equal(pullOf(i), E.door); assert.equal(openDrawers(r, i).pull, E.door); const z = drawersOf(i); assert.equal(Math.round(z.y1 - z.y0), E.door + 1);
  const chest = { id: 'chest', kind: 'low', w: 34, d: 18, h: 30, x: i.x, y: 15 + 12 + 18, turn: 2 }; assert.ok(troubles(r, [...r.items, chest]).some((t) => /stops the door of the nightstand/.test(t.text)));
});
test('it lasts through links and files, and belongs to its own layout', async () => {
  const { r, a } = room(50, 50, [{ w: 20, real: true }, { w: 20, real: true }]); r.base = structuredClone({ set: r.set, items: r.items, aside: [], hung: [] }); r.items = giveStyle(r, a, 'eugene').items; r.set[woodKey(r.items[0])] = 'oak';
  for (const q of [checkRoom(JSON.parse(JSON.stringify(r))), (await fromLink(await toLink(r))).room]) { const i = of(q.items, a) ?? q.items.find((v) => v.style); assert.equal(i.style, 'eugene'); assert.equal(i.w, E.w); assert.equal(i.was.w, 20); assert.equal(i.was.real, true); }
  const odd = structuredClone(r); of(odd.items, a).w = 90; assert.equal(of(checkRoom(odd).items, a).w, E.w); of(odd.items, a).style = 'constructor'; assert.ok(!of(checkRoom(odd).items, a).style); odd.items[0].style = 'eugene'; assert.ok(!checkRoom(odd).items[0].style, 'a bed is no nightstand');
  assert.ok(!startingDesign(r).items.some((i) => i.style), 'another layout keeps its own nightstands');
  const other = room(); other.r.base = structuredClone({ set: r.set, items: giveStyle(other.r, other.a, 'eugene').items, aside: [], hung: [] }); Object.assign(of(other.r.items, other.a), { w: 20, real: true }); assert.equal(of(startingDesign(other.r).items, other.a).w, E.w, 'a real size found elsewhere does not stretch it');
});
test('one piece can have its own wood, and a model always has', () => {
  const { r, a, b } = room(); r.items = giveStyle(r, a, 'eugene').items; const bed = r.items[0]; r.set[woodKey(bed)] = 'oak'; r.set[woodKey(of(r.items, a))] = 'white';
  assert.equal(woodOf(r.set, bed).id, 'oak'); assert.equal(woodOf(r.set, of(r.items, b)).id, 'walnut'); assert.equal(woodOf(r.set, of(r.items, a)).id, 'espresso'); assert.equal(choice('wood', 'nothing').id, 'walnut', 'rooms from before keep their wood');
  assert.equal(dress(r, LOOKS[2].set)[woodKey(bed)], 'oak');
});
test('it is drawn inside its own size, and is on the shopping list', async () => {
  await loadDuvet(`data:application/octet-stream;base64,${readFileSync(new URL('../assets/duvet.bin', import.meta.url)).toString('base64')}`);
  globalThis.OffscreenCanvas ??= class { getContext() { return new Proxy({}, { get: () => () => ({ addColorStop() {}, data: [] }), set: () => true }); } };
  const { r, a, b } = room(); r.set.lamps = 'none'; r.set.art = 'none'; r.set.no_vase = r.set.no_books = '1'; r.items = giveStyle(r, a, 'eugene').items; r.items = giveStyle(r, b, 'eugene').items; const i = of(r.items, a), n = r.items.indexOf(i) + 1;
  for (const open of [new Set(), new Set([a])]) { const { shape } = build(r, open), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = 0; k < shape.pos.length / 3; k++) if (shape.tag[k * 4 + 2] === n) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], shape.pos[k * 3 + q]); hi[q] = Math.max(hi[q], shape.pos[k * 3 + q]); }
    const size = hi.map((v, q) => v - lo[q]); assert.ok(Math.abs(size[0] - E.w) < 0.1 && Math.abs(size[2] - E.h) < 0.1, size.join()); if (open.size) assert.ok(size[1] > E.d + 12 && size[1] < E.d + E.door + 1.5, size.join()); else assert.ok(size[1] < E.d + 1.2, size.join()); }
  const line = shopping(r).find((l) => /Winsome Eugene/.test(l.what)); assert.match(line.what, /espresso/); assert.match(line.size, /^2, each 18\.9″ wide/);
});
