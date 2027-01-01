import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRoom, gapsRound, giveSize, makeItem, makeRoom, openDrawers, setTall, troubles, startingDesign } from '../src/room/plan.js';
import { fromLink, stamp, toLink } from '../src/room/keep.js';
import { entered, hidden, placeHidden, placeSizes, say, sizesOf } from '../src/room/sizes.js';
import { LOOKS } from '../src/room/style.js';

const OPEN = [{ kind: 'window', wall: 3, at: 48, width: 54, bottom: 36, top: 82 }, { kind: 'door', wall: 2, at: 6, width: 32, bottom: 0, top: 80 }, { kind: 'closet', wall: 2, at: 78, width: 60, bottom: 0, top: 80 }];
const room = (more) => makeRoom({ size: { w: 156, d: 144, h: 96 }, openings: structuredClone(OPEN), things: ['nightstand', 'nightstand', 'wide', 'plant'], set: { ...LOOKS[0].set }, ...more });
const of = (r, id) => sizesOf(r).find((s) => s.id === id);

test('every number the app worked out has a tilde, and one a person entered has none', () => {
  const r = room(); for (const s of sizesOf(r)) { assert.match(s.text, /^~/, s.id); assert.equal(s.sure, false); }
  const d = r.items.find((i) => i.kind === 'wide'), door = r.openings[1];
  r.items = giveSize(r, d.id, { w: 58, d: 19, h: 33, hand: ['w', 'd', 'h', 'top'] }).items; door.taped = door.width; r.taped = ['w'];
  assert.equal(of(r, `${d.id}.w`).text, '58″'); assert.equal(of(r, `${door.id}.w`).text, '32″'); assert.equal(of(r, 'room.w.0').text, '13′'); assert.equal(of(r, 'room.d.1').text, '~12′');
  door.width = 34; assert.equal(of(r, `${door.id}.w`).text, '~34″'); assert.equal(say(33.75, true), '33¾″'); assert.equal(say(33.75, false), '~34″');
});
test('what the camera measured stays an estimate until someone corrects it, side by side', () => {
  const r = room(), d = r.items.find((i) => i.kind === 'wide'); r.items = giveSize(r, d.id, { w: 58, d: 19, h: 33, hand: ['w'] }).items;
  const i = r.items.find((q) => q.id === d.id); assert.deepEqual(['w', 'd', 'h'].map((k) => entered(i, k)), [true, false, false]); assert.ok(entered({ real: true }, 'w'), 'from before this was kept'); assert.ok(!entered({}, 'w'));
});
test('who measured what is kept with the room, in links and in its starting design', async () => {
  const r = room({ taped: ['w', 'd'] }), d = r.items.find((i) => i.kind === 'wide'); r.base = { set: r.set, items: structuredClone(r.items), aside: [], hung: [] };
  const plain = stamp(r); r.items = giveSize(r, d.id, { w: 58, d: 19, h: 33, hand: ['w'] }).items; assert.notEqual(stamp(r), plain);
  assert.deepEqual(startingDesign(r).items.find((i) => i.id === d.id).hand, ['w']);
  const back = checkRoom(JSON.parse(JSON.stringify(r))); assert.deepEqual(back.taped, ['w', 'd']); assert.deepEqual(back.items.find((i) => i.id === d.id).hand, ['w']);
  const got = await fromLink(await toLink(r)), link = got.room ?? got; assert.deepEqual(link.taped, ['w', 'd']); assert.deepEqual(link.items.find((i) => i.id === d.id).hand, ['w']);
  assert.equal(checkRoom({ ...r, taped: 'x', items: [{ ...d, hand: 'w' }] }).taped, undefined);
});
test('a height entered by hand has no tilde, in links too, and how high a window sits stays an estimate', async () => {
  const r = room(), [win, door] = r.openings; setTall(r, win, 33.25); setTall(r, door, 81.5);
  assert.deepEqual([win.bottom, win.top, door.bottom, door.top], [48.75, 82, 0, 81.5]);
  for (const q of [r, checkRoom(JSON.parse(JSON.stringify(r))), (await fromLink(await toLink(r))).room]) { assert.equal(of(q, `${win.id}.h`).text, '33¼″'); assert.equal(of(q, `${door.id}.h`).text, '81½″'); assert.match(of(q, `${win.id}.up`).text, /^~49/); }
  door.top = 84; assert.equal(of(r, `${door.id}.h`).text, '~84″', 'changed since'); setTall(r, win, 90); assert.deepEqual([win.bottom, win.top], [1, 91]); setTall(r, door, 200); assert.equal(door.top, 93);
});
test('the numbers are the lengths of the lines they stand on', () => {
  for (const s of sizesOf(room())) for (const l of s.lines) {
    const long = Math.hypot(...l.a.map((v, k) => v - l.b[k])), n = s.text.replace('~', '').match(/(?:(\d+)′)? ?(?:(\d+)″)?/), said = (+n[1] || 0) * 12 + (+n[2] || 0);
    assert.ok(Math.abs(long - said) < 2.6, `${s.id}: ${said} on a line of ${long}`);
  }
});
const look = (eye, to) => { const v = to.map((q, k) => q - eye[k]), l = Math.hypot(...v), dir = v.map((q) => q / l), m = Math.hypot(dir[0], dir[1]), right = [dir[1] / m, -dir[0] / m, 0], up = [right[1] * dir[2], -right[0] * dir[2], m], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    return { eye, width: 412, height: 860, seen: (p) => { const q = p.map((c, k) => c - eye[k]), far = dot(q, dir); return [(dot(q, right) / far / 0.5 + 1) / 2, (1 - dot(q, up) / far / 1.04) / 2, far]; } }; };
test('no two numbers cover each other, and nothing shows through furniture or from behind a wall', () => {
  const r = room();
  for (const eye of [[14, 14, 60], [140, 14, 60], [140, 130, 60], [14, 130, 60]]) {
    const view = look(eye, [78, 72, 30]), list = placeSizes(r, view); assert.ok(list.length > 2);
    list.forEach((a, n) => list.slice(n + 1).forEach((b) => assert.ok(Math.abs(a.at[0] - b.at[0]) >= (a.w + b.w) / 2 || Math.abs(a.at[1] - b.at[1]) >= (a.h + b.h) / 2, `${a.id} and ${b.id}`)));
    assert.deepEqual(placeSizes(r, view, { before: list }).map((s) => s.id).sort(), list.map((s) => s.id).sort(), 'the same view shows the same');
  }
  const high = { ...r, items: [{ id: 'a', kind: 'shelf', w: 150, d: 13, h: 90, x: 78, y: 60, turn: 0 }] }, behind = placeSizes(high, look([78, 130, 60], [78, 0, 40])); assert.ok(!behind.some((s) => s.id === 'room.w.0' && s.n === 1), 'the foot of the wall is behind it');
  assert.ok(!placeSizes(r, look([78, -200, 60], [78, 72, 40])).some((s) => s.id === 'room.w.0'), 'a wall seen from behind is left out');
});
test('each stretch of free floor is said once', () => {
  const r = room(), ids = sizesOf(r).map((s) => s.id); assert.equal(new Set(ids).size, ids.length); assert.ok(gapsRound(r, r.items.find((i) => i.kind === 'bed')).length);
});
test('open drawers show how far they come out and what is left to the thing before them, the same as the note about it', () => {
  const r = room(); r.openings = []; const bed = { ...r.items.find((i) => i.kind === 'bed'), x: 70, y: 0, turn: 0 }, tall = { ...makeItem('tall'), y: 60, turn: 1 }, at = (gap) => ({ ...r, items: [bed, { ...tall, x: bed.x + bed.w / 2 + gap + tall.d }] }), open = new Set([tall.id]);
  const now = at(27), o = openDrawers(now, now.items[1]), list = sizesOf(now, open), of = (k) => list.find((s) => s.id === `${tall.id}.${k}`);
  assert.deepEqual([o.pull, Math.round(o.left), o.thing], [15, 12, 'bed']); assert.equal(of('pull').text, '~15″'); assert.equal(of('left').text, '~12″'); assert.equal(of('left').words[0], 'To the bed');
  now.size = { ...now.size, w: now.items[1].x }; assert.match(troubles(now).find((t) => t.stand).text, /you have 12″ to stand in\. 15″ is comfortable/);
  for (const s of [of('pull'), of('left')]) for (const l of s.lines) assert.ok(Math.abs(Math.hypot(...l.a.map((v, k) => v - l.b[k])) - (s === of('pull') ? 15 : 12)) < 0.6);
  assert.ok(sizesOf(now).some((s) => s.id.startsWith('gap.') && s.text === '~27″') && !list.some((s) => s.id.startsWith('gap.') && s.text === '~27″'), 'the same floor is not told twice');
  const tight = at(6); assert.deepEqual([Math.round(openDrawers(tight, tight.items[1]).pull), openDrawers(tight, tight.items[1]).left], [6, 0]); assert.ok(!sizesOf(tight, open).some((s) => s.id === `${tall.id}.left`));
  assert.equal(openDrawers(now, bed), null); assert.equal(openDrawers(now, { ...tall, d: 12, x: 130 }).full, 9, 'a shallow piece has short drawers');
});
test('a height always says what it is of, and what a covering hides is outlined where it really is', () => {
  const r = room({ things: [] }), [win, door] = r.openings; r.items = [];
  for (const o of r.openings) assert.ok(!of(r, `${o.id}.h`).words.includes('')); assert.deepEqual(of(r, `${win.id}.up`).words, ['Floor to window']);
  assert.deepEqual(hidden(r).map((o) => o.id), [win.id], 'the curtained window, not the door in use');
  const view = look([150, 72, 60], [0, 75, 55]), [back] = placeHidden(r, view), near = ([x, y], p) => { const q = view.seen(p); return Math.hypot(x - q[0] * 412, y - q[1] * 860) < 2; }; assert.equal(back.runs.length, 1);
  for (const [y, z] of [[win.at, win.bottom], [win.at, win.top], [win.at + win.width, win.top], [win.at + win.width, win.bottom]]) assert.ok(back.runs[0].some((p) => near(p, [8, y, z])), `corner ${y}, ${z}`);
  const shelf = { ...r, items: [{ id: 'a', kind: 'shelf', w: 30, d: 13, h: 60, x: 9, y: 75, turn: 3 }] }; assert.ok(placeHidden(shelf, view)[0].runs.flat().length < back.runs[0].length, 'not through what stands before it');
  assert.deepEqual(placeHidden(r, look([-100, 72, 60], [0, 75, 55])), [], 'nor from behind the wall'); assert.ok(placeSizes(r, view).find((s) => s.id === `${win.id}.h`).text.startsWith('Window')); assert.equal(door.kind, 'door');
});
