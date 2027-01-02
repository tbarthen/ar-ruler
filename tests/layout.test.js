// Hundreds of made-up rooms: whatever is placed, moved or resized, nothing may end up where it cannot be without the app saying so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arrange, checkRoom, CURTAIN, curtainOn, fitIn, footprint, giveSize, makeItem, makeRoom, overlap, spotAt, tidy, troubles } from '../src/room/plan.js';
import { build, loadDuvet } from '../src/room/build.js';
import { LOOKS } from '../src/room/style.js';
import { bareWhy, hanging, hangIdeas, hangUp, dressed, hungAt, inShort, places, startWith, whereTo } from '../src/room/wallart.js';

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
    for (const o of r.openings) if ((o.kind === 'door' && i.kind !== 'petbed') || (o.kind === 'closet' && !['petbed', 'plant', 'lamp'].includes(i.kind))) { const deep = [a.y0, r.size.w - a.x1, r.size.d - a.y1, a.x0][o.wall], [p, q] = o.wall % 2 ? [a.y0, a.y1] : [a.x0, a.x1]; if (deep < (o.kind === 'door' ? o.width : 24) - 1.1 && p < o.at + o.width - 1.1 && q > o.at + 1.1) out.push(`${i.kind} before the ${o.kind}`); }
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
      if (o === 3) { const out = Math.min(...[0, 1, 2, 3].filter((k) => curtainOn(r, k) || r.openings.some((q) => q.wall === k && q.kind === 'blocked')).map((k) => [y, r.size.w - x, r.size.d - y, x][k])) - CURTAIN; if (out > (worst.curtain ?? 0)) worst.curtain = out; }
    }
    for (const [k, v] of Object.entries(worst)) assert.ok(v < (k === 'curtain' ? 0.75 : 2), `${s}: ${k} sticks out ${v.toFixed(1)}″`);
  }
});

// ---- what hangs on the walls ----
/** Stands in for the browser's drawing sheet, which Node lacks. */
globalThis.OffscreenCanvas ??= class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return new Proxy({}, { get: (o, k) => (k === 'getImageData' ? () => ({ data: [] }) : /^create/.test(k) ? () => ({ addColorStop() {} }) : o[k] ?? (() => {})), set: (o, k, v) => { o[k] = v; return true; } }); } };
/** What a piece hangs over or against: a door, a window, a curtain, a corner, the ceiling, furniture, or another piece. */
function clashes(r, wall, pieces, all) {
  const out = [], L = wall % 2 ? r.size.d : r.size.w, c = curtainOn(r, wall), hits = (p, a, b, lo, hi, by = 0) => p.at - p.w / 2 < b - by && p.at + p.w / 2 > a + by && p.z - p.h / 2 < hi - by && p.z + p.h / 2 > lo + by;
  for (const p of pieces) {
    if (p.at - p.w / 2 < 1 || p.at + p.w / 2 > L - 1 || p.z + p.h / 2 > r.size.h - 5 || p.z - p.h / 2 < 3) out.push('off the wall');
    if (c && hits(p, c.from, c.to, 0, 999)) out.push('on a curtain');
    for (const o of r.openings) if (o.wall === wall && hits(p, o.at, o.at + o.width, o.bottom, o.top)) out.push(`on the ${o.kind}`);
    for (const i of r.items) {
      const f = footprint(i), off = [f.y0, r.size.w - f.x1, r.size.d - f.y1, f.x0][wall], [a, b] = wall % 2 ? [f.y0, f.y1] : [f.x0, f.x1];
      if (off < 6 && hits(p, a, b, i.kind === 'tv' ? 30 : 0, i.kind === 'tv' ? 80 : i.h, 0.5)) out.push(`behind the ${i.kind}`);
    }
    for (const q of all) if (q !== p && !p.ledge && !q.ledge && hits(p, q.at - q.w / 2, q.at + q.w / 2, q.z - q.h / 2, q.z + q.h / 2, 0.1)) out.push('on another piece');
  }
  return out;
}
const p2 = (i) => i.W >= Math.min((i.whole[1] - i.whole[0]) * 0.5, 88) && Math.abs(i.at - (i.whole[0] + i.whole[1]) / 2) < 1; // spread out, and in the middle
test('whatever is suggested for a wall fits there, clear of doors, windows, curtains, furniture and the other pieces', () => {
  let ideas = 0, walls = 0, withIdea = 0; const kinds = new Set();
  for (let seed = 1; seed <= 300; seed++) {
    const { room, r } = anyRoom(seed); if (!bedFits(room)) continue; room.hung = [];
    for (let wall = 0; wall < 4; wall++) {
      const list = places(room, wall); walls++; if (list.some((p) => hangIdeas(room, p).length)) withIdea++; else assert.ok(bareWhy(room, wall, list[0]).length > 20);
      for (const place of list) {
        const some = hangIdeas(room, place); if (!some.length) continue;
        for (const i of some) {
          ideas++; kinds.add(i.id); assert.deepEqual(clashes(room, wall, i.pieces, i.pieces), [], `room ${seed}, wall ${wall}, ${i.id}: ${told(room)}`);
          if (i.whole && !p2(i)) assert.fail(`${i.id} covers only ${i.W} of ${i.whole}`);
          const text = [i.what, i.why, i.size, inShort(room, place, i), ...whereTo(room, place, i)].join(' '); assert.ok(!/undefined|NaN|null/.test(text), text);
        }
        assert.equal(new Set(some.map((i) => i.id)).size, some.length);
        const id = some[Math.floor(r() * some.length)].id; room.hung = hangUp(room, place, id, 'bold'); assert.equal(hungAt(room, place).idea.id, id);
      }
    }
    // Everything picked at once, and still right after the link to another phone.
    const up = hanging(room); assert.equal(up.length, room.hung.length); for (let wall = 0; wall < 4; wall++) { const all = up.filter((o) => o.place.wall === wall).flatMap((o) => o.idea.pieces); assert.deepEqual(clashes(room, wall, all, all), [], `room ${seed}, wall ${wall}: ${told(room)}`); }
    assert.deepEqual(hanging(checkRoom(JSON.parse(JSON.stringify(room)))).map((o) => o.idea.id), up.map((o) => o.idea.id));
  }
  assert.ok(ideas > 2000 && withIdea > walls * 0.4, `${ideas} ideas, ${withIdea} of ${walls} walls`); for (const k of ['one', 'two', 'three', 'grid', 'cloth', 'mirror', 'long', 'lights', 'ledge', 'duo', 'row', 'gallery']) assert.ok(kinds.has(k), k);
});
test('what hangs follows the furniture, and is left out where there is no longer room', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const { room, n } = anyRoom(seed); room.hung = []; for (let wall = 0; wall < 4; wall++) for (const p of places(room, wall)) { const [i] = hangIdeas(room, p); if (i) room.hung = hangUp(room, p, i.id); }
    for (const i of room.items) if (i.kind !== 'tv') [i.x, i.y] = spotAt(room, i, n(0, 200), 0);
    for (let wall = 0; wall < 4; wall++) { const all = hanging(room).filter((o) => o.place.wall === wall).flatMap((o) => o.idea.pieces); assert.deepEqual(clashes(room, wall, all, all), [], `room ${seed}: ${told(room)}`); }
  }
});
test('hanging things draw, and taking one down leaves the others', async () => {
  globalThis.fetch = async () => ({ arrayBuffer: async () => { const b = readFileSync(new URL('../assets/duvet.bin', import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } }); await loadDuvet();
  for (let seed = 1; seed <= 24; seed++) {
    const { room } = anyRoom(seed); room.hung = []; const bare = build(room).shape.index.length; let picks = 0;
    for (let wall = 0; wall < 4; wall++) for (const p of places(room, wall)) { const l = hangIdeas(room, p), i = l[(seed + picks) % l.length]; if (i) { room.hung = hangUp(room, p, i.id, ['match', 'quiet', 'bold'][picks++ % 3]); } }
    const full = build(room); if (picks) assert.ok(full.shape.index.length > bare); assert.ok(full.materials.length <= 64, `${full.materials.length} materials`); assert.ok(full.shape.pos.every(Number.isFinite)); assert.ok(full.sheet.used <= full.sheet.high, `${full.sheet.used} of the sheet used`);
    if (room.hung.length > 1) { const o = hanging(room)[0], left = hangUp(room, o.place, null); assert.equal(left.length, room.hung.length - 1); }
  }
});
test('a tap finds the wall behind it, from inside and from outside the room', async () => {
  const { Studio } = await import('../src/room/studio.js'), { camera } = await import('../src/room/light.js'), room = { size: { w: 150, d: 130, h: 96 } }; let seen = 0;
  for (const [eye, dir] of [[[20, 20, 60], [0.7, 0.6, -0.2]], [[130, 30, 60], [-0.8, 0.3, 0.1]], [[75, 65, 50], [0.1, -1, 0]], [[-160, -140, 260], [0.65, 0.55, -0.5]]]) for (const shift of [0, 0.4]) {
    const l = Math.hypot(...dir), cam = { eye, dir: dir.map((v) => v / l), fov: 70, shift }, view = camera(eye, cam.dir, [0, 0, 1], 70, 0.5, 3, shift), at = Object.assign(Object.create(Studio.prototype), { camera: () => cam, room, canvas: { width: 400, height: 800 } });
    for (let wall = 0; wall < 4; wall++) for (const along of [15, 60, 110]) for (const z of [20, 70]) {
      if (eye[0] < 0 && (wall === 0 || wall === 3)) continue; // the near walls are left out of the view from outside
      const p = [[along, 0, z], [150, along, z], [along, 130, z], [0, along, z]][wall], q = [0, 1, 3].map((k) => view[k] * p[0] + view[4 + k] * p[1] + view[8 + k] * p[2] + view[12 + k]); if (q[2] < 1 || Math.abs(q[0] / q[2]) > 1 || Math.abs(q[1] / q[2]) > 1) continue;
      const got = at.wallAt((q[0] / q[2] + 1) / 2, (1 - q[1] / q[2]) / 2); seen++; const [sx, sy] = at.seen(p); assert.ok(Math.hypot(sx - (q[0] / q[2] + 1) / 2, sy - (1 - q[1] / q[2]) / 2) < 1e-3, 'and where it is in the picture'); assert.equal(got.wall, wall); assert.ok(Math.abs(got.along - along) < 0.5, `${got.along} for ${along}`);
    }
  }
  assert.ok(seen > 20, `${seen}`);
});

test('a new room starts balanced: one calm piece besides the bed, and no gallery is crowded', () => {
  let some = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const { room } = anyRoom(seed); room.set.art = 'sea'; room.hung = startWith(room); const up = hanging(room), bed = room.items.find((i) => i.kind === 'bed'); assert.ok(up.length <= 1);
    if (up.length) { some++; assert.ok(up[0].idea.pieces.length <= 4 && up[0].idea.id !== 'gallery', up[0].idea.id); assert.notEqual(up[0].place.wall, bed.turn); assert.ok(dressed(room, (bed.turn + 1) % 4) <= 2); }
    for (let w = 0; w < 4; w++) for (const p of places(room, w)) for (const i of hangIdeas(room, p)) if (i.whole) { assert.ok(i.pieces.length <= 6); assert.ok(i.W <= (i.whole[1] - i.whole[0]) * 0.81, `${i.id} ${i.W} of ${i.whole}`); }
  }
  assert.ok(some > 100, `${some}`);
});

test('the starting design keeps its layout and takes on what is known about the room since', async () => {
  const { startingDesign, checkRoom: check } = await import('../src/room/plan.js');
  const room = makeRoom({ name: 'T', size: { w: 170, d: 160, h: 96 }, things: ['wide'], openings: [], set: { ...LOOKS[0].set, walls: 'clay' } }), base = structuredClone({ set: room.set, items: room.items, hung: [] });
  const moved = { ...room, base, keep: ['walls'], now: { walls: 'cream' }, set: { ...LOOKS[1].set }, items: room.items.map((i) => (i.kind === 'wide' ? { ...i, x: 85, y: 80, h: 40, real: true } : i)) };
  const got = startingDesign(check(JSON.parse(JSON.stringify(moved)))), of = (r) => r.items.find((i) => i.kind === 'wide');
  assert.equal(got.set.walls, 'clay', 'in its own colors'); assert.equal(got.set.bedding, base.set.bedding); assert.equal(of(got).h, 40); assert.deepEqual([of(got).x, of(got).y], [of(base).x, of(base).y]);
});

test('turning round shows every wall from across the room, smoothly and never from inside furniture', async () => {
  const { roundTheRoom } = await import('../src/room/studio.js');
  for (const size of [{ w: 170, d: 160, h: 96 }, { w: 240, d: 120, h: 96 }]) for (const things of [[], ['tall', 'wide'], ['shelf', 'nightstand', 'nightstand', 'low']]) {
    const room = makeRoom({ name: 'T', size, things, openings: [], set: { ...LOOKS[0].set } }), ring = roundTheRoom(room), { w, d } = size; let last = ring(-0.02);
    for (let yaw = 0; yaw < 2 * Math.PI; yaw += 0.02) {
      const [x, y] = ring(yaw); assert.ok(x >= 11 && y >= 11 && x <= w - 11 && y <= d - 11); assert.ok(Math.hypot(x - last[0], y - last[1]) < 9, 'no jumps'); last = [x, y];
      for (const i of room.items.filter((q) => q.h > 48 && q.kind !== 'bed' && q.kind !== 'tv')) { const f = footprint(i); assert.ok(!(x > f.x0 && x < f.x1 && y > f.y0 && y < f.y1), `inside the ${i.kind}`); }
    }
    [[0, w], [Math.PI / 2, d]].forEach(([yaw, long]) => { for (const a of [yaw, yaw + Math.PI]) { const [x, y] = ring(a), left = yaw ? (a > 3.2 ? y : d - y) : (a > 3 ? x : w - x); assert.ok(left > long * 0.6, `${left} of ${long}`); } });
  }
});

test('every way of covering a window wall draws in any color, by day and in the evening, clear of the room', async () => {
  const { COVERS, coverAs, coverColors, choice } = await import('../src/room/style.js'), { build } = await import('../src/room/build.js'), { shopping } = await import('../src/room/shopping.js'), { curtainOn } = await import('../src/room/plan.js');
  for (const wall of [0, 1, 2, 3]) for (const o of COVERS) for (const day of [false, true]) {
    const room = makeRoom({ name: 'T', size: { w: 150, d: 140, h: 96 }, things: [], openings: [{ kind: 'window', wall, at: 80, width: 48, bottom: 36, top: 80 }, { kind: 'blocked', wall, at: 20, width: 32, bottom: 0, top: 80 }], set: { ...LOOKS[0].set, curtains: o.base } }); room.day = day; room.items = [];
    const { shape: { pos, tag }, materials } = build(room); assert.ok(curtainOn(room, wall)); assert.ok(materials.length < 64); let seen = 0;
    for (let i = 0; i < pos.length / 3; i++) { const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]; assert.ok(p.every(Number.isFinite), o.id); if (tag[i * 4 + 1] === 3) { seen++; const off = [p[1], 150 - p[0], 140 - p[1], p[0]][wall]; assert.ok(off > -0.8 && off < 9.2 && p[2] <= 96.1 && p[2] >= -0.1, `${o.id} at ${p}`); } }
    assert.ok(seen > 100, o.id);
  }
  for (const o of COVERS) {
    const colors = coverColors(o); assert.ok(colors.length >= 6 && new Set(colors.map((q) => q.id)).size === colors.length, o.id);
    for (const q of colors) { const c = choice('curtains', q.id); assert.equal(c.hang, o.id); assert.equal(c.c, q.c); assert.ok(!/undefined/.test(c.name)); for (const p of COVERS) assert.equal(choice('curtains', coverAs(q.id, p.id)).hang, p.id); }
    const room = makeRoom({ name: 'T', size: { w: 150, d: 140, h: 96 }, things: [], openings: [{ kind: 'window', wall: 3, at: 60, width: 48, bottom: 36, top: 80 }], set: { ...LOOKS[0].set, curtains: o.base } });
    assert.doesNotMatch(JSON.stringify(shopping(room)), /undefined|NaN/);
  }
});

test('every scanned surface is there, kept for use without a signal, and known to the materials that ask for it', async () => {
  const { SCANNED } = await import('../src/room/textures.js'), sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const name of [...Object.keys(SCANNED), 'garden']) { assert.ok(readFileSync(new URL(`../assets/${name}.webp`, import.meta.url)).length > 10000, name); assert.ok(sw.includes(`'${name}'`), name); }
  for (let s = 1; s <= 12; s++) for (const m of build(anyRoom(s).room).materials) assert.ok(!m.scan || m.scan in SCANNED, m.scan);
});

test('nothing the app suggests ever adds, moves or removes a door or window', () => {
  for (let s = 1; s <= 20; s++) {
    const { room } = anyRoom(s), was = JSON.stringify(room.openings);
    for (const { set } of LOOKS) { room.set = { ...set }; room.day = !room.day; build(room); tidy(room); arrange(room); assert.equal(JSON.stringify(room.openings), was); }
    assert.equal(JSON.stringify(makeRoom({ size: room.size, openings: room.openings, set: LOOKS[0].set }).openings), was);
    assert.equal(makeRoom({ size: room.size, set: LOOKS[0].set }).openings.length, 0);
  }
});

test('a window kept covered stays covered by day, and lets no light or view in', async () => {
  const { COVERS } = await import('../src/room/style.js');
  for (const { base } of COVERS) for (const shut of [true, false]) {
    const room = checkRoom({ ...makeRoom({ size: { w: 150, d: 140, h: 96 }, things: [], openings: [{ kind: 'window', wall: 3, at: 60, width: 44, bottom: 44, top: 80, shut }, { kind: 'blocked', wall: 3, at: 7, width: 37, bottom: 0, top: 80 }], set: { ...LOOKS[0].set, curtains: base } }), day: true });
    const { materials, sky } = build(room), seen = materials.some((m) => m.flags === 32); assert.equal(seen, !shut, base); assert.equal(!sky, shut, base);
    if (shut) assert.deepEqual([...build(room).shape.pos], [...build({ ...room, day: false }).shape.pos], base);
  }
});

test('a wall goes where it is pulled, by finger and by mouse, on a phone and on a computer', async () => {
  const { Studio, roundTheRoom } = await import('../src/room/studio.js'), { camera } = await import('../src/room/light.js');
  for (let n = 1; n <= 12; n++) for (const [width, height] of [[412, 700], [880, 800], [1500, 900]]) for (const pointerType of ['touch', 'mouse']) for (let a = 0; a < 12; a++) for (const pull of [-20, 20]) {
    const { room } = anyRoom(n), { w, d } = room.size, ring = roundTheRoom(room), yaw = a * Math.PI / 6, s = Object.create(Studio.prototype);
    Object.assign(s, { room, canvas: { width, height, clientWidth: width, clientHeight: height }, under: 0, free: 0, zoom: 1, ring, yaw, pitch: 0, spot: { eye: [...ring(yaw), 60], yaw, pitch: 0 } });
    const from = s.camera(), p = [0, 1].map((k) => { const t = Math.min(...[0, 1].map((q) => { const v = from.dir[q]; return Math.abs(v) < 1e-9 ? Infinity : ((v > 0 ? [w, d][q] : 0) - from.eye[q]) / v; })); return from.eye[k] + from.dir[k] * t; }); // the wall straight ahead
    const across = (c) => { const m = camera(c.eye, c.dir, [0, 0, 1], c.fov, width / height, 3, c.shift), at = (r) => m[r] * p[0] + m[r + 4] * p[1] + m[r + 8] * 60 + m[r + 12]; return at(0) / at(3); }, before = across(from);
    s.drag({ pointerType, clientX: pull, clientY: 0 }, [0, 0], 1); assert.ok((across(s.camera()) - before) * pull > 0, `${pointerType} ${width} ${a}`);
  }
});

test('phones are told to read every picture finely, or walls get stripes', () => {
  const code = readFileSync(new URL('../src/room/light.js', import.meta.url), 'utf8'), head = code.slice(code.indexOf('const HEAD'), code.indexOf('const MATERIAL'));
  for (const kind of new Set([...code.matchAll(/uniform (sampler\w+)/g)].map((m) => m[1]))) assert.ok(head.includes(`precision highp ${kind};`), kind);
});

// ---- moving furniture ----
/** A finger that goes anywhere, also off the floor. */
const anywhere = (r, n) => [n(-10, r.size.w + 10), n(-10, r.size.d + 10)];
test('in 200 made-up rooms, a move that is allowed never leaves anything where it cannot be, and no piece is ever lost', async () => {
  const { carry, judge, setAside, bringBack, turned } = await import('../src/room/moving.js'); let ok = 0, no = 0, back = 0;
  for (let s = 1; s <= 200; s++) {
    const { room, n, pick } = anyRoom(s); if (!bedFits(room) || cannot(room).length) continue; room.set.art = 'sea'; room.hung = startWith(room); room.aside ??= []; const everyone = () => [...room.items, ...room.aside].map((i) => i.id).sort().join(), who = everyone(), sizes = new Map([...room.items, ...room.aside].map((i) => [i.id, i.kind === 'nightstand' ? 0 : i.w * i.d * i.h]));
    const check = (what) => { assert.equal(everyone(), who, what); assert.deepEqual(cannot(room).map((t) => t.text), [], `${what} ${told(room)}`); assert.deepEqual(brute(room), [], `${what} ${told(room)}`); for (const i of [...room.items, ...room.aside]) if (sizes.get(i.id)) assert.equal(i.w * i.d * i.h, sizes.get(i.id)); };
    for (let k = 0; k < 8; k++) {
      const all = [...room.items, ...room.aside], i = pick(all), was = JSON.stringify(room), how = n(0, 5);
      if (how < 4) { const next = carry(room, i.id, anywhere(room, n)), says = judge(room, next, i.id); assert.equal(JSON.stringify(room), was, 'only looked at'); if (says.no) { no++; continue; } ok++; Object.assign(room, next); check(`${i.kind} moved`); }
      else if (how === 4) { Object.assign(room, setAside(room, i.id)); check('aside'); const next = bringBack(room, i.id); if (next) { back++; Object.assign(room, next); check(`${i.kind} back`); } }
      else if (room.items.includes(i)) { const next = turned(room, i.id); if (next) { Object.assign(room, next); check(`${i.kind} turned`); } }
    }
  }
  assert.ok(ok > 150 && no > 100 && back > 60, `${ok} ${no} ${back}`);
});
test('a picture that no longer fits is told before letting go, and comes back when there is room again', async () => {
  const { carry, judge } = await import('../src/room/moving.js'), { pictures } = await import('../src/room/wallart.js');
  const room = makeRoom({ size: { w: 170, d: 160, h: 96 }, openings: [], things: ['low', 'tall'], set: { ...NOW, ...LOOKS[0].set, art: 'none', feature: 'same' } }), at = (kind, x, y, turn) => Object.assign(room.items.find((i) => i.kind === kind), { x, y, turn });
  at('bed', 85, 1, 0); at('low', 85, 159, 2); at('tall', 169, 130, 1); const place = places(room, 2).find((p) => p.item?.kind === 'low'); room.hung = hangUp(room, place, 'one');
  const tall = room.items.find((i) => i.kind === 'tall'), low = room.items.find((i) => i.kind === 'low'), was = pictures(room); assert.equal(was.length, 1);
  assert.deepEqual(judge(room, carry(room, tall.id, [150, 40]), tall.id).hung, []); const clear = { ...room, items: room.items.filter((i) => i !== low), aside: [low] }, had = pictures(clear); assert.equal(had.length, 1);
  const next = carry(clear, tall.id, [85, 148]), says = judge(clear, next, tall.id); assert.equal(says.no, null); assert.equal(says.hung.length, 1); assert.match(says.hung[0].text, /smaller here|No room for the/); assert.deepEqual(pictures(room), was);
});
test('pieces left out are remembered with their size, and nothing else knows of them', async () => {
  await loadDuvet(`data:application/octet-stream;base64,${readFileSync(new URL('../assets/duvet.bin', import.meta.url)).toString('base64')}`);
  const { toLink, fromLink } = await import('../src/room/keep.js'), { shopping } = await import('../src/room/shopping.js'), { tipsFor } = await import('../src/room/tips.js'), { startingDesign } = await import('../src/room/plan.js'), { setAside } = await import('../src/room/moving.js');
  const room = makeRoom({ size: { w: 170, d: 160, h: 96 }, openings: [{ kind: 'door', wall: 1, at: 100, width: 32, bottom: 0, top: 80 }], things: ['low', 'tall'], set: { ...NOW, ...LOOKS[0].set } }), tall = room.items.find((i) => i.kind === 'tall'); Object.assign(tall, { w: 47, h: 55, real: true }); room.hung = [];
  const never = { ...room, items: room.items.filter((i) => i !== tall), aside: [] }; Object.assign(room, setAside(room, tall.id)); const say = (r) => JSON.stringify([shopping(r), tipsFor(r, null), tipsFor(r, 'rug'), troubles(r), arrange(r).map((l) => l.items), [0, 1, 2, 3].map((w) => places(r, w)), build(r).shape.pos.length]);
  assert.equal(say(room), say(never));
  room.saved = [{ id: 'v', name: 'V', set: room.set, items: room.items, aside: room.aside }]; room.base = { set: room.set, items: [...room.items, { ...tall, w: 42 }], hung: [] };
  const { room: got } = await fromLink(await toLink(room)), real = got.aside[0]; assert.deepEqual([real.id, real.w, real.h, real.real], [tall.id, 47, 55, true]); assert.equal(got.saved[0].aside[0].w, 47); assert.ok(!got.items.some((i) => i.id === tall.id));
  const start = startingDesign(got); assert.equal(start.items.find((i) => i.id === tall.id).w, 47, 'the starting design has it, at its real size'); assert.deepEqual(start.aside, []);
  const later = startingDesign({ ...got, base: { set: room.set, items: room.items, hung: [] } }); assert.equal(later.aside[0].w, 47, 'a real piece the starting design never had is kept');
  assert.deepEqual(checkRoom({ ...JSON.parse(JSON.stringify(got)), aside: [{ kind: 'nonsense' }, got.items[0], { kind: 'low', w: 1e9 }] }).aside.map((i) => [i.kind, i.w]), [['low', 120]], 'nothing odd, and nothing twice');
});
test('a pet bed may lie in front of a closet, a dresser may not, and the app itself keeps both away from it', async () => {
  const { judge, carry } = await import('../src/room/moving.js'), base = makeRoom({ size: { w: 170, d: 160, h: 96 }, openings: [{ kind: 'closet', wall: 2, at: 100, width: 60, bottom: 0, top: 80 }, { kind: 'door', wall: 1, at: 20, width: 32, bottom: 0, top: 80 }], things: [], set: { ...NOW, ...LOOKS[0].set } });
  for (const kind of ['petbed', 'plant', 'low']) {
    const spot = fitIn(base, makeItem(kind)), room = { ...base, items: [...base.items, spot] }, says = (c) => judge(room, carry(room, spot.id, c), spot.id), shut = says([130, 146]), door = says([150, 36]);
    assert.ok(!troubles(room).some((t) => t.items.includes(spot.id) && /closet|door/.test(t.text)), kind);
    if (kind === 'petbed') { assert.equal(shut.no, null); assert.equal(shut.tight, null); const p = carry(room, spot.id, [130, 146]).items.at(-1); assert.ok(Math.abs(p.x - 130) < 1 && p.y > 155, 'right where it was put'); assert.equal(door.no, null); assert.match(door.tight.text, /bumps into the pet bed/); assert.equal(tidy({ ...room, ...carry(room, spot.id, [130, 146]) }), null, 'and nothing moves it away again'); }
    else { assert.equal(shut.no?.kind, kind === 'low' ? 'door' : undefined); assert.match((shut.no ?? shut.tight).text, /in front of the closet/); assert.equal(door.no.kind, 'door'); }
  }
});
test('a room can be set up in several ways that really differ, all of them fit, and nothing is lost', async () => {
  const { findLayouts, apart, namesOf } = await import('../src/room/layouts.js'), { cannot } = await import('../src/room/moving.js');
  const holes = [{ kind: 'window', wall: 0, at: 60, width: 60, bottom: 36, top: 80 }, { kind: 'door', wall: 1, at: 130, width: 32, bottom: 0, top: 80 }];
  for (const [w, d, bed, things] of [[200, 170, 'king', ['nightstand', 'nightstand', 'wide', 'tall', 'desk', 'chair', 'lamp']], [170, 170, 'queen', ['nightstand', 'low', 'petbed']], [150, 170, 'queen', ['low', 'tall']]]) {
    const room = makeRoom({ size: { w, d, h: 96 }, openings: holes, things, bed, set: { ...NOW, ...LOOKS[0].set } }), work = findLayouts(room); let step; do step = work.next(); while (!step.done);
    const list = step.value, spots = list.map((l) => l.spot); assert.ok(list.length >= 3 && list.length <= 12, `${list.length} ways`); assert.ok(new Set(spots).size <= 4 && spots.every((k) => spots.filter((q) => q === k).length <= 3), 'few plans, and a few ways in each'); assert.equal(list[0].key, 'start'); assert.deepEqual(list[0].items, room.items); assert.equal(new Set(list.map((l) => l.key)).size, list.length);
    assert.ok(new Set(list.map((l) => l.items.find((i) => i.kind === 'bed').turn)).size >= 2, 'the bed is not always at the same wall');
    list.forEach((l, n) => { assert.ok(!troubles(room, l.items).some(cannot)); assert.deepEqual([...l.items, ...l.aside].map((i) => i.id).sort(), room.items.map((i) => i.id).sort()); assert.ok(l.aside.every((i) => i.kind === 'nightstand')); for (const o of list.slice(0, n)) assert.ok(apart(o.items, l.items) >= 0.9); });
    const names = namesOf(room, list.map((l) => l.items)).map((q) => q.join()); assert.equal(new Set(names).size, names.length, names.join(' | '));
  }
});
test('drawers can always open: by hand, in every layout, and in rooms saved before this rule', async () => {
  const { judge, carry } = await import('../src/room/moving.js'), { findLayouts } = await import('../src/room/layouts.js'), { drawersOf } = await import('../src/room/plan.js');
  const base = makeRoom({ size: { w: 170, d: 160, h: 96 }, openings: [{ kind: 'door', wall: 1, at: 110, width: 32, bottom: 0, top: 80 }], things: [], set: { ...NOW, ...LOOKS[0].set } }); base.items = [];
  const tall = { ...makeItem('tall'), x: 22, y: 160, turn: 2 }, low = { ...makeItem('low'), x: 0, y: 90, turn: 3 }, corner = { ...base, items: [tall, low] };
  // The corner: the low dresser at the side wall, right in front of the tall one.
  const into = judge(corner, carry(corner, low.id, [9, 122], 3), low.id); assert.equal(into.no?.kind, 'drawer'); assert.match(into.no.text, /low dresser stops the drawers of the tall dresser/);
  assert.equal(judge(corner, carry(corner, low.id, [9, 100], 3), low.id).no, null, 'far enough along the wall is fine');
  for (const [kind, how] of [['petbed', null], ['plant', 'tight'], ['bench', 'drawer']]) { const i = makeItem(kind), t = troubles(base, [tall, { ...i, turn: 0, x: 22, y: 141 - i.d - 2 }]).find((q) => /drawers/.test(q.text)); assert.equal(t?.kind ?? null, how, kind); }
  // Kept from before: put right by itself.
  const old = { ...base, items: [tall, { ...low, y: 122 }] }, put = tidy(old); assert.ok(put.moved); assert.ok(!troubles(old, put.items).some((t) => t.kind === 'drawer'));
  for (const [w, d] of [[200, 170], [142, 137], [150, 170], [130, 150]]) {
    const room = makeRoom({ size: { w, d, h: 96 }, openings: [{ kind: 'window', wall: 0, at: 50, width: 50, bottom: 36, top: 80 }, { kind: 'door', wall: 1, at: 95, width: 32, bottom: 0, top: 80 }], things: ['nightstand', 'nightstand', 'tall', 'low', 'plant'], set: { ...NOW, ...LOOKS[0].set } }), work = findLayouts(room); let step; do step = work.next(); while (!step.done);
    for (const l of step.value) for (const a of l.items) { const z = drawersOf(a); if (!z) continue; assert.ok(z.x0 > -1.1 && z.y0 > -1.1 && z.x1 < w + 1.1 && z.y1 < d + 1.1); for (const b of l.items) if (b !== a && b.kind !== 'petbed') { const f = footprint(b); assert.ok(!(z.x0 < f.x1 - 1 && f.x0 < z.x1 - 1 && z.y0 < f.y1 - 1 && f.y0 < z.y1 - 1), `${b.kind} before ${a.kind} in ${w} × ${d}`); } }
  }
});
test('no layout is offered where one cannot stand at an open drawer, and a layout is judged by itself', async () => {
  const { findLayouts } = await import('../src/room/layouts.js'), { judge, carry } = await import('../src/room/moving.js');
  // Whether a dresser is in the way depends on the layout asked about, not on the one the room is in.
  const base = makeRoom({ size: { w: 170, d: 160, h: 96 }, openings: [{ kind: 'door', wall: 1, at: 110, width: 32, bottom: 0, top: 80 }], things: [], set: { ...NOW, ...LOOKS[0].set } }), tall = { ...makeItem('tall'), x: 0, y: 134, turn: 3 }, low = { ...makeItem('low'), x: 60, y: 160, turn: 2 };
  const near = [tall, low], away = [tall, { ...low, x: 110 }], stand = (now, asked) => troubles({ ...base, items: now }, asked).filter((t) => t.stand).map((t) => t.items[0]);
  for (const now of [near, away]) { assert.deepEqual(stand(now, near), [tall.id]); assert.deepEqual(stand(now, away), []); }
  const v = judge({ ...base, items: away }, carry({ ...base, items: away }, low.id, [60, 150], 2), low.id); assert.equal(v.no, null); assert.match(v.tight.text, /With a drawer of the tall dresser open, you have \d+″ to stand in\. 15″ is comfortable/);
  for (const [w, d] of [[200, 170], [142.5, 137.3], [150, 170], [130, 150], [156, 144]]) for (const things of [['tall', 'low'], ['nightstand', 'nightstand', 'wide', 'plant'], ['tall', 'low', 'petbed', 'petbed']]) {
    const room = makeRoom({ size: { w, d, h: 96 }, openings: [{ kind: 'window', wall: 3, at: 60, width: 50, bottom: 36, top: 80 }, { kind: 'door', wall: 1, at: 95, width: 32, bottom: 0, top: 80 }], things, set: { ...NOW, ...LOOKS[0].set } }), work = findLayouts(room); let step; do step = work.next(); while (!step.done);
    for (const l of step.value.slice(1)) for (const a of l.items.filter((i) => ['tall', 'low', 'wide'].includes(i.kind))) {
      const f = footprint(a), z = footprint({ ...a, d: a.d + 28 }); assert.ok(z.x0 > -1 && z.y0 > -1 && z.x1 < w + 1 && z.y1 < d + 1);
      for (const b of l.items) if (b !== a) { const g = footprint(b); assert.ok(!(z.x0 < g.x1 - 1 && g.x0 < z.x1 - 1 && z.y0 < g.y1 - 1 && g.y0 < z.y1 - 1) || overlap(f, g), `${b.kind} close before ${a.kind} in ${w} × ${d}`); }
    }
  }
});
test('both sides of a bed for two can be walked to, past whatever stands at its foot', () => {
  const base = makeRoom({ size: { w: 142.5, d: 137.3, h: 96 }, openings: [{ kind: 'window', wall: 3, at: 60, width: 50, bottom: 36, top: 80, shut: true }, { kind: 'door', wall: 1, at: 98, width: 32, bottom: 0, top: 80 }], things: [], bed: 'queen', set: { ...NOW, ...LOOKS[0].set } });
  const bed = { ...base.items[0], w: 64.5, d: 84.5, x: 69, y: 1, turn: 0 }, tall = { ...makeItem('tall'), d: 20, x: 7, y: 115, turn: 3 }, path = (items) => troubles(base, items).filter((t) => t.kind === 'path').map((t) => t.text);
  assert.deepEqual(path([bed, tall]), ['No way to walk to one side of the bed'], '12 inches between the corners'); assert.deepEqual(path([{ ...bed, x: 77 }, tall]), [], 'more room, and it is fine'); assert.deepEqual(path([bed]), []);
  assert.deepEqual(path([{ ...bed, w: 44, x: 58 }, tall]), ['No way to walk to part of the room'], 'and so for a twin');
});
test('walking is asked of any furniture: a room without a bed or dresser follows the same rules', async () => {
  const { findLayouts } = await import('../src/room/layouts.js'), { cannot } = await import('../src/room/moving.js');
  const room = makeRoom({ size: { w: 150, d: 120, h: 96 }, openings: [{ kind: 'door', wall: 1, at: 80, width: 32, bottom: 0, top: 80 }], things: [], bed: null, set: { ...NOW, ...LOOKS[0].set } }); assert.equal(room.items.length, 0);
  const wall = (kind, x, y, turn, more) => ({ ...makeItem(kind), x, y, turn, ...more }), path = (items) => troubles(room, items).filter((t) => t.kind === 'path' || /squeeze/.test(t.text)).map((t) => [t.kind, t.text]);
  // A bookcase and a bench across the room leave the far end walled in; a gap of 20 inches is a squeeze; 40 is fine.
  const across = (gap) => [wall('shelf', 75, 0, 0, { w: 24, d: 60 }), wall('bench', 75, 120, 2, { w: 24, d: 60 - gap }), wall('chair', 1, 24, 3)];
  assert.ok(path(across(10)).some(([k, t]) => k === 'path' && /armchair/.test(t))); assert.match(path(across(20))[0][1], /tight squeeze/); assert.deepEqual(path(across(40)), []);
  assert.ok(path(across(10).slice(0, 2)).some(([k, t]) => k === 'path' && t === 'No way to walk to part of the room'), 'even with nothing standing there');
  for (const things of [['desk', 'chair', 'shelf', 'lamp'], ['chair', 'chair', 'bench', 'tv', 'plant'], ['desk', 'shelf', 'shelf', 'petbed']]) {
    const r = makeRoom({ size: { w: 150, d: 120, h: 96 }, openings: [{ kind: 'door', wall: 1, at: 80, width: 32, bottom: 0, top: 80 }, { kind: 'window', wall: 2, at: 50, width: 50, bottom: 36, top: 80 }], things, bed: null, set: { ...NOW, ...LOOKS[0].set } }), work = findLayouts(r); let step; do step = work.next(); while (!step.done);
    assert.ok(step.value.length > 1, `${things}: ${step.value.length}`); for (const l of step.value) assert.ok(!troubles(r, l.items).some((t) => cannot(t) || t.kind === 'path' || t.stand));
  }
});
// ---- plans, pieces that stay, and how far a comfort rule may bend ----
const all = (work) => { let step; do step = work.next(); while (!step.done); return step.value; }, door = (wall, at, width = 32, kind = 'door') => ({ kind, wall, at, width, bottom: 0, top: 80 }), win = (wall, at, width = 50, more) => ({ kind: 'window', wall, at, width, bottom: 36, top: 80, ...more }), LOOK = { ...NOW, ...LOOKS[0].set };
test('whatever stays, stays: in every layout, or the app says why nothing works', async () => {
  const { findLayouts, keepsPins } = await import('../src/room/layouts.js'); let kept = 0, none = 0;
  for (let s = 1; s <= 24; s++) {
    const { room: r, n, pick } = anyRoom(s + 900); if (!bedFits(r) || cannot(r).length) continue; const i = pick(r.items.filter((q) => q.kind !== 'nightstand')), how = s % 2 ? 'here' : 'wall', wall = how === 'here' ? i.turn : n(0, 3), room = { ...r, pins: [{ id: i.id, how, wall, x: i.x, y: i.y, turn: i.turn }] }, list = all(findLayouts(room)), good = list.slice(1);
    for (const l of good) { assert.ok(keepsPins(room, l.items), told({ ...r, items: l.items })); assert.deepEqual([cannot(r, l.items), brute({ ...r, items: l.items })], [[], []]); assert.ok(l.aside.length <= 1 && !l.aside.some((q) => q.id === i.id)); if (how === 'here') { const q = l.items.find((o) => o.id === i.id); assert.deepEqual([q.x, q.y, q.turn], [i.x, i.y, i.turn]); } }
    if (good.length) kept++; else { none++; if (!keepsPins(room, list[0].items)) assert.ok(Object.values(list.why).some((t) => t.length > 8), 'a reason'); }
  }
  assert.ok(kept >= 8, `${kept} kept, ${none} not`);
});
test('a comfort rule bends a few inches at most, only where nothing comfortable is possible, and never more than twice', async () => {
  const { findLayouts, verdict } = await import('../src/room/layouts.js'); let tight = 0;
  for (let s = 1; s <= 40; s++) {
    const { room: r } = anyRoom(s + 300); if (!bedFits(r)) continue; const list = all(findLayouts(r)).slice(1);
    for (const l of list) { const t = troubles(r, l.items), lack = t.reduce((n, q) => n + q.lack, 0); assert.ok(t.length <= 2 && lack <= 5 && t.every((q) => q.kind === 'tight' && q.lack <= 4), told({ ...r, items: l.items })); if (l.bent) { tight++; assert.match(l.note, /is comfortable|tight squeeze/); assert.ok(!list.some((q) => q.spot === l.spot && !q.bent), 'not next to a comfortable one'); } }
  }
  assert.ok(tight > 0, 'some rooms need it');
  // By hand: 21 inches beside the bed will do, 18 will not.
  const room = makeRoom({ size: { w: 160, d: 160, h: 96 }, openings: [door(2, 100)], things: [], set: LOOK }), bed = (gap) => [{ ...room.items[0], turn: 0, y: 0, x: gap + room.items[0].w / 2 }];
  assert.ok(verdict(room, bed(21)).bent > 0); assert.match(verdict(room, bed(18)).no, /18″ to walk/); assert.equal(verdict(room, bed(40)).bent, 0);
});
test('a bed can go before a door that is never used and a covered window, a few inches under if it must', async () => {
  const { findLayouts, namesOf } = await import('../src/room/layouts.js');
  const room = makeRoom({ size: { w: 146, d: 140, h: 96 }, openings: [door(1, 100), door(1, 2, 60, 'closet'), win(3, 68, 48, { shut: true }), door(3, 8, 34, 'blocked')], things: ['nightstand', 'nightstand', 'tall', 'low'], sizes: { tall: { w: 40, d: 19, h: 52 }, low: { w: 32, d: 19, h: 31 } }, set: LOOK }), bed = room.items.find((i) => i.kind === 'bed');
  const list = all(findLayouts({ ...room, pins: [{ id: bed.id, how: 'wall', wall: 3, x: 0, y: 0, turn: 3 }] })), there = list.filter((l) => l.spot === 3); assert.ok(there.length, JSON.stringify(list.why)); assert.match(namesOf(room, there.map((l) => l.items))[0][0], /covered wall/);
  // The same wall with the door in use: the bed can't go there, whatever is asked.
  const used = { ...room, openings: room.openings.map((o) => (o.kind === 'blocked' ? { ...o, kind: 'door' } : o)), pins: [{ id: bed.id, how: 'wall', wall: 3, x: 0, y: 0, turn: 3 }] }; for (const l of all(findLayouts(used)).slice(1)) assert.deepEqual(cannot(used, l.items), []);
});
test('any room is laid out by what stands in it: living room, dining room, entryway, office, or nothing', async () => {
  const { findLayouts, namesOf } = await import('../src/room/layouts.js'), { spotOf } = await import('../src/room/plan.js');
  for (const [w, d, things, openings, plans] of [[192, 156, ['sofa', 'coffee', 'chair', 'tv', 'shelf', 'lamp', 'plant'], [door(1, 110, 36), win(2, 60, 72)], 2], [144, 132, ['table', 'wide', 'plant'], [door(1, 10, 36), win(3, 40, 60)], 1], [84, 120, ['bench', 'plant'], [door(0, 20, 36), door(2, 26, 36)], 0], [84, 120, [], [door(0, 20, 36), door(2, 26, 36)], 0], [120, 120, ['desk', 'shelf', 'chair', 'lamp'], [door(1, 80), win(3, 30)], 0]]) {
    const room = makeRoom({ size: { w, d, h: 96 }, openings, things, bed: null, set: LOOK }), list = all(findLayouts(room)), spots = new Set(list.map((l) => l.spot)); assert.equal(room.items.length, things.length, `${things}`); assert.ok(plans ? spots.size >= plans : spots.size === 1 && list[0].spot === null, `${things}: ${[...spots]}`); assert.ok(list.length <= 15);
    for (const l of list) { assert.deepEqual([cannot(room, l.items), brute({ ...room, items: l.items })], [[], []]); assert.ok(!troubles(room, l.items).some((t) => t.kind === 'path')); if (l.spot !== null) assert.equal(spotOf(room, l.items), l.spot); }
    for (const l of list) { const sofa = l.items.find((i) => i.kind === 'sofa'), low = l.items.find((i) => i.kind === 'coffee'); if (sofa && low) { const a = footprint(sofa), b = footprint(low), gap = Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1); assert.ok(gap >= 13 && gap <= 19, `${gap} to the coffee table`); } }
    assert.ok(namesOf(room, list.map((l) => l.items)).every(([a]) => a.length > 3)); const out = build({ ...room, set: LOOK }); assert.ok(out);
  }
});
test('one can walk from door to door, and is told when an unused door may be the only other way out', async () => {
  const { atExit } = await import('../src/room/plan.js'), hall = makeRoom({ size: { w: 84, d: 140, h: 96 }, openings: [door(0, 20, 36), door(2, 26, 36)], things: [], bed: null, set: LOOK }), across = [{ ...makeItem('shelf'), w: 76, d: 14, x: 42, y: 70, turn: 0 }];
  assert.ok(troubles(hall, across).some((t) => t.kind === 'path' && /door/.test(t.text)));
  const room = (openings) => makeRoom({ size: { w: 160, d: 150, h: 96 }, openings: [door(1, 100), door(3, 50, 34, 'blocked'), ...openings], things: [], set: LOOK }), over = (r) => atExit(r, [{ ...r.items[0], turn: 3, x: 0, y: 67 }]).length;
  assert.equal(over(room([])), 1); assert.equal(over(room([win(2, 40)])), 0, 'the window will do'); assert.equal(over(room([win(2, 40, 14)])), 1, 'too narrow to climb through'); assert.equal(over(room([win(2, 40, 50, { bottom: 60 })])), 1, 'too high up');
});
test('what stays is kept with the room, and rooms from before are read as they were', () => {
  const r = makeRoom({ size: { w: 160, d: 150, h: 96 }, openings: [door(1, 100)], things: ['low'], set: LOOK }), id = r.items[0].id; assert.ok(!('pins' in checkRoom(structuredClone(r))));
  const pin = { id, how: 'wall', wall: 2, x: 10, y: 20, turn: 2 }; assert.deepEqual(checkRoom({ ...structuredClone(r), pins: [pin, { id, how: 'fly', wall: 1 }, { id, how: 'here', wall: 9 }, null] }).pins, [pin]);
});

test('another layout is seen from the same spot, unless something tall stands there', async () => {
  const { clearSpot, roundTheRoom } = await import('../src/room/studio.js'), spot = { eye: [12, 12, 62], yaw: Math.PI / 4, pitch: -0.2 }, size = { w: 170, d: 160, h: 96 };
  const seen = (kind, h, x, y) => { const room = { size, openings: [], items: [{ id: 'a', kind, x, y, w: 36, d: 22, h, turn: 0 }] }; return clearSpot(room, spot, roundTheRoom(room)); };
  assert.equal(seen('dresser', 34, 20, 14), spot); assert.equal(seen('wardrobe', 78, 140, 20), spot);
  for (const [x, y] of [[20, 14], [40, 40]]) { const s = seen('wardrobe', 78, x, y); assert.equal(s.yaw, spot.yaw); assert.equal(s.pitch, spot.pitch); assert.ok(Math.abs(s.eye[0] - x) > 18 || Math.abs(s.eye[1] - y) > 11, 'not inside it'); assert.notDeepEqual(s.eye, spot.eye); }
});

test('the page asks for all of the app’s files at once, and for no others', () => {
  const root = new URL('../', import.meta.url), found = new Set(), walk = (url) => { if (found.has(url.href)) return; found.add(url.href); for (const [, from] of readFileSync(url, 'utf8').matchAll(/^import .*?from '(\..*?)';/gm)) walk(new URL(from, url)); };
  for (const f of ['app', 'studio', 'warm', 'textures-worker']) walk(new URL(`src/room/${f}.js`, root));
  const named = [...readFileSync(new URL('index.html', root), 'utf8').matchAll(/rel="modulepreload".*? href="(.*?)"/g)].map(([, f]) => new URL(f, root).href);
  assert.deepEqual(named.sort(), [...found].sort());
});

test('the layout saved last comes first, then older ones without a time, then those never changed', async () => {
  const { latestFirst, savedWhen } = await import('../src/room/layouts.js'), saved = [{ id: 'new' }, { id: 'a', at: 2e12 }, { id: 'old' }, { id: 'b', at: 3e12 }];
  assert.deepEqual(latestFirst(['start', 'old', 'a', 'way', 'b', 'new'], (id) => savedWhen(saved, saved.findIndex((i) => i.id === id))), ['b', 'a', 'new', 'old', 'start', 'way']);
  const { checkRoom, makeRoom } = await import('../src/room/plan.js'), r = makeRoom({ name: 'T', size: { w: 160, d: 170, h: 96 }, things: [], openings: [], set: {} });
  assert.deepEqual(checkRoom({ ...r, saved: [{ id: 'a', name: 'A', set: {}, at: 2e12 }, { id: 'b', name: 'B', set: {} }, { id: 'c', name: 'C', set: {}, at: 'x' }] }).saved.map((i) => i.at), [2e12, undefined, undefined]);
});
