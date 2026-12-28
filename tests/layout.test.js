// Hundreds of made-up rooms: whatever is placed, moved or resized, nothing may end up where it cannot be without the app saying so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arrange, CURTAIN, curtainOn, fitIn, footprint, giveSize, makeItem, makeRoom, overlap, spotAt, tidy, troubles } from '../src/room/plan.js';
import { build, loadDuvet } from '../src/room/build.js';
import { LOOKS } from '../src/room/style.js';

const NOW = { walls: 'cream', floor: 'oak', wood: 'walnut', trim: 'white' };
const dice = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** A made-up room, its openings side by side and never on top of each other. */
function anyRoom(seed) {
  const r = dice(seed), n = (lo, hi) => Math.round(lo + r() * (hi - lo)), pick = (l) => l[Math.floor(r() * l.length)], size = { w: n(110, 220), d: n(110, 200), h: n(90, 110) }, openings = [], used = [8, 8, 8, 8];
  for (const kind of ['door', 'window', ...(r() < 0.6 ? ['closet'] : []), ...(r() < 0.4 ? ['window'] : []), ...(r() < 0.3 ? ['blocked'] : [])]) {
    const wall = n(0, 3), L = wall % 2 ? size.d : size.w, width = { door: n(28, 40), window: n(24, 70), closet: n(36, 60), blocked: 34 }[kind], at = used[wall] + n(0, 40); if (at + width > L - 6) continue;
    used[wall] = at + width + 8; openings.push({ kind, wall, at, width, bottom: kind === 'window' ? 36 : 0, top: 80 });
  }
  const things = [...(r() < 0.7 ? ['nightstand', 'nightstand'] : []), ...['tall', 'low', 'wide', 'shelf', 'desk', 'chair', 'tv', 'lamp', 'plant', 'petbed'].filter(() => r() < 0.3)];
  return { r, n, pick, room: makeRoom({ size, openings, bed: pick(['twin', 'full', 'queen', 'king']), things, set: { ...NOW, ...LOOKS[seed % LOOKS.length].set, art: 'none', feature: 'same' }, now: NOW }) };
}
/** Whether a bed has a proper place here at all. If not, the app shows it where it is least bad, and says what is wrong. */
const bedFits = (r) => { const b = r.items.find((i) => i.kind === 'bed'); return !b || !cannot(r, arrange(r, [b])[0].items).length; };
const cannot = (r, items) => troubles(r, items, { ways: false }).filter((t) => !['tight', 'path'].includes(t.kind));
const told = (r) => JSON.stringify({ size: r.size, openings: r.openings.map((o) => [o.kind, o.wall, o.at, o.width]), items: r.items.map((i) => [i.kind, i.w, i.d, i.x, i.y, i.turn]), t: troubles(r).map((t) => t.text) });
/** The same, worked out another way: no two things share floor, and none is in a wall, a curtain or a door's way. */
function brute(r) {
  const f = r.items.filter((i) => i.kind !== 'tv').map((i) => [i, footprint(i)]), out = [];
  for (const [i, a] of f) {
    if (a.x0 < -0.7 || a.y0 < -0.7 || a.x1 > r.size.w + 0.7 || a.y1 > r.size.d + 0.7) out.push(`${i.kind} in the wall`);
    for (const [j, b] of f) if (i !== j && overlap(a, b, 0.6)) out.push(`${i.kind} on ${j.kind}`);
    for (let k = 0; k < 4; k++) { const c = curtainOn(r, k); if (!c) continue; const deep = [a.y0, r.size.w - a.x1, r.size.d - a.y1, a.x0][k], [p, q] = k % 2 ? [a.y0, a.y1] : [a.x0, a.x1]; if (deep < 5.9 && p < c.to - 1.1 && q > c.from + 1.1) out.push(`${i.kind} in the curtains on wall ${k}`); }
    for (const o of r.openings) if (o.kind === 'door' || o.kind === 'closet') { const deep = [a.y0, r.size.w - a.x1, r.size.d - a.y1, a.x0][o.wall], [p, q] = o.wall % 2 ? [a.y0, a.y1] : [a.x0, a.x1]; if (deep < (o.kind === 'door' ? o.width : 24) - 1.1 && p < o.at + o.width - 1.1 && q > o.at + 1.1) out.push(`${i.kind} before the ${o.kind}`); }
  }
  return out;
}
test('in 300 made-up rooms nothing is placed where it cannot be, in any layout, and one more thing neither', () => {
  let small = 0;
  for (let s = 1; s <= 300; s++) {
    const { room: r, pick } = anyRoom(s); if (!bedFits(r)) { small++; assert.ok(cannot(r).every((t) => t.items.includes(r.items.find((i) => i.kind === 'bed').id)), told(r)); continue; }
    for (const l of [{ items: r.items }, ...arrange(r)]) { const q = { ...r, items: l.items }; assert.deepEqual([cannot(q), brute(q)], [[], []], `${s}: ${told(q)}`); }
    const p = fitIn(r, makeItem(pick(['low', 'shelf', 'chair', 'tv', 'plant']))); if (p) { const q = { ...r, items: [...r.items, p] }; assert.deepEqual([cannot(q), brute(q)], [[], []], `${s}: ${told(q)}`); }
  }
  assert.ok(small < 45, `${small} rooms too small for their bed`);
});
test('whatever is wrong is noticed, wherever things are dragged', () => {
  let wrong = 0; for (let s = 1; s <= 300; s++) { const { room: r, n, pick } = anyRoom(s); for (let k = 0; k < 5; k++) { const i = pick(r.items); if (!i) break; i.x = n(0, r.size.w); i.y = n(0, r.size.d); i.turn = n(0, 3); if (brute(r).length) { wrong++; assert.ok(cannot(r).length, `${s}: ${brute(r)} ${told(r)}`); } } }
  assert.ok(wrong > 500);
});
test('a room with something wrong is put right, moving little', () => {
  let was = 0, left = 0; for (let s = 1; s <= 300; s++) {
    const { room: r, n, pick } = anyRoom(s), i = pick(r.items.filter((q) => !['bed', 'nightstand', 'tv'].includes(q.kind))); if (!i || !bedFits(r)) continue; assert.equal(tidy(r), null, 'a good room is left alone');
    if (i.turn % 2) i.y += n(-30, 30); else i.x += n(-30, 30); const before = cannot(r).length; if (!before) continue; was++;
    const t = tidy(r); if (!t || cannot(r, t.items).length) { left++; continue; } assert.deepEqual(brute({ ...r, items: t.items }), []); assert.equal(t.items.length, r.items.length); assert.ok(t.moved, `${s} ${told(r)} ${told({ ...r, items: t.items })}`);
  }
  assert.ok(was > 60 && left <= was * 0.05, `${left} of ${was} are still wrong`);
});
test('real sizes never leave something wrong without saying so', () => {
  for (let s = 1; s <= 150; s++) { const { room: r, n, pick } = anyRoom(s), i = pick(r.items.filter((q) => q.kind !== 'tv')); if (!i || !bedFits(r)) continue; const g = giveSize(r, i.id, { w: i.w + n(-6, 14), d: i.d + n(-4, 8), h: i.h }); if (cannot(r, g.items).length) assert.ok(g.how === 'tight' && g.trouble, `${s} ${g.how} ${told({ ...r, items: g.items })}`); }
});
test('a finger leaves a piece in the room and out of the curtains', () => {
  for (let s = 1; s <= 300; s++) { const { room: r, n, pick } = anyRoom(s), i = pick(r.items.filter((q) => q.kind !== 'tv')); if (!i) continue; i.turn = n(0, 3); const L = i.turn % 2 ? r.size.d : r.size.w; [i.x, i.y] = spotAt(r, i, n(-20, L + 20), n(0, 60)); assert.deepEqual(brute({ ...r, items: [i] }).filter((t) => /wall/.test(t)), [], `${s} ${told({ ...r, items: [i] })}`); }
});
test('the case that got away: a dresser beside a curtained wall', () => {
  const r = makeRoom({ size: { w: 150, d: 144, h: 96 }, things: ['tall', 'low'], openings: [{ kind: 'window', wall: 3, at: 50, width: 48, bottom: 36, top: 80 }, { kind: 'door', wall: 1, at: 104, width: 30, bottom: 0, top: 80 }], set: { ...NOW, ...LOOKS[0].set } }), one = (l, k) => l.find((i) => i.kind === k);
  Object.assign(one(r.items, 'bed'), { x: 72, y: 1, turn: 0 }); Object.assign(one(r.items, 'tall'), { x: 22, y: 143, turn: 2 }); Object.assign(one(r.items, 'low'), { x: 60.5, y: 143, turn: 2 });
  assert.ok(troubles(r).some((t) => t.text === 'The tall dresser stands in the curtains')); const t = tidy(r); assert.equal(cannot(r, t.items).length, 0); assert.match(t.moved, /tall dresser/); assert.match(t.moved, /low dresser/); assert.ok(Math.abs(one(t.items, 'tall').x - 28) < 1.1 && one(t.items, 'tall').turn === 2);
});
test('a dead end is noticed', () => {
  const r = makeRoom({ size: { w: 150, d: 150, h: 96 }, things: ['wide', 'wide'], openings: [{ kind: 'door', wall: 0, at: 10, width: 32, bottom: 0, top: 80 }] }), [a, b] = r.items.filter((i) => i.kind === 'wide'); assert.ok(!troubles(r).some((t) => t.kind === 'path'));
  Object.assign(r.items.find((i) => i.kind === 'bed'), { x: 75, y: 149, turn: 2 }); Object.assign(a, { x: 35, y: 45, turn: 0, w: 68 }); Object.assign(b, { x: 108, y: 45, turn: 0, w: 76 }); assert.ok(troubles(r).some((t) => /No way to walk from the door to the bed/.test(t.text)));
});
test('what is drawn stays within the floor it was given, and the curtains within theirs', async () => {
  await loadDuvet(`data:application/octet-stream;base64,${readFileSync(new URL('../assets/duvet.bin', import.meta.url)).toString('base64')}`);
  for (let s = 1; s <= 16; s++) {
    const { room: r } = anyRoom(s), { shape: { pos: P, tag: T } } = build(r), worst = {};
    for (let v = 0; v < P.length / 3; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], o = T[v * 4 + 1]; if (P[v * 3 + 2] > 80) continue;
      if (o >= 20) { const i = r.items[o - 20]; if (i.kind === 'plant') continue; const f = footprint(i, i.kind === 'desk' ? 22 : 0), out = Math.max(f.x0 - x, x - f.x1, f.y0 - y, y - f.y1); if (out > (worst[i.kind] ?? 0)) worst[i.kind] = out; }
      if (o === 3) { const out = Math.min(...[0, 1, 2, 3].filter((k) => curtainOn(r, k)).map((k) => [y, r.size.w - x, r.size.d - y, x][k])) - CURTAIN; if (out > (worst.curtain ?? 0)) worst.curtain = out; }
    }
    for (const [k, v] of Object.entries(worst)) assert.ok(v < (k === 'curtain' ? 0.75 : 2), `${s}: ${k} sticks out ${v.toFixed(1)}″`);
  }
});
