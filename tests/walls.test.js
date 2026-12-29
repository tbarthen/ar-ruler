// The bare wall beside doors: what was measured stays, guesses give way, and a dresser covers the trim if it really does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../src/room/build.js';
import { checkRoom, makeItem, makeRoom, troubles, trimOf } from '../src/room/plan.js';
import { bareWalls, inches, notePhoto, setBare, setTrim, sits, trimGuessed, wallBehind } from '../src/room/walls.js';
import { LOOKS } from '../src/room/style.js';

const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.01, `${why ?? ''} ${a} is not ${b}`);
const hall = () => { const r = makeRoom({ size: { w: 160, d: 150, h: 96 }, bed: null, things: [], openings: [{ kind: 'closet', wall: 2, at: 12, width: 48, bottom: 0, top: 80 }, { kind: 'door', wall: 2, at: 100, width: 32, bottom: 0, top: 80 }], set: { floor: 'oak', wood: 'walnut', ...LOOKS[0].set } }); r.items = [{ ...makeItem('low'), w: 32, x: 80, y: 149, turn: 2 }]; return r; };
const sizes = (r, k = 2) => bareWalls(r, k).map((b) => b.size), fits = (r, k) => near(sizes(r, k).reduce((a, b) => a + b, 0) + r.openings.filter((o) => o.wall === k).reduce((t, o) => t + o.width + 2 * trimOf(r), 0), k % 2 ? r.size.d : r.size.w, 'the wall adds up');

test('a measured stretch is exactly that, doors keep their width, and the room given is not changed', () => {
  const r = hall(), was = JSON.stringify(r), next = setBare(setTrim(r, 3.5), 2, 1, 30); assert.equal(JSON.stringify(r), was);
  near(sizes(next)[1], 30); fits(next, 2); assert.deepEqual(next.openings.map((o) => o.width), [48, 32]); assert.deepEqual(bareWalls(next, 2).map((b) => b.sure), [false, true, false]);
  const b = wallBehind(next, r.items[0]); assert.equal(b.n, 1); assert.equal(sits(32, b, 3.5), 'covers some trim on both sides'); assert.ok(!troubles({ ...r, ...next }).some((t) => t.kind === 'door'), 'trim may be covered');
});
test('what was measured before stays when something else is, and stops counting once a door is moved', () => {
  let r = setBare(hall(), 2, 1, 30); r = setBare(r, 2, 0, 9); near(sizes(r)[0], 9); near(sizes(r)[1], 30); fits(r, 2);
  r = setTrim(r, 3.25); near(sizes(r)[0], 9); near(sizes(r)[1], 30); fits(r, 2);
  r.openings.find((o) => o.kind === 'door').at += 3; assert.deepEqual(bareWalls(r, 2).map((b) => b.sure), [true, false, false]);
});
test('more than fits on the wall is not taken for settled', () => { const r = setBare(hall(), 2, 1, 100), b = bareWalls(r, 2)[1]; assert.ok(b.size < 80 && !b.sure); fits(r, 2); });
test('it survives a link or file, and nonsense in one does not', () => {
  const r = setBare(setTrim(hall(), 3.5), 2, 1, 30), back = checkRoom(JSON.parse(JSON.stringify(r))); assert.equal(back.casing, 3.5); assert.ok(bareWalls(back, 2)[1].sure);
  const bad = checkRoom({ ...JSON.parse(JSON.stringify(r)), casing: 'x' }); assert.equal(bad.casing, undefined);
});
test('in made-up walls nothing overlaps or leaves the room, whatever is typed', () => {
  let s = 7; const n = (lo, hi) => { s = (s * 16807) % 2147483647; return lo + (s % 1000) / 1000 * (hi - lo); };
  for (let t = 0; t < 400; t++) {
    const openings = []; let x = n(3, 25); for (const kind of ['door', 'window', 'closet']) { const width = n(24, 50); if (x + width > 195) break; openings.push({ kind, wall: 1, at: x, width, bottom: kind === 'window' ? 36 : 0, top: 80 }); x += width + n(6, 40); }
    let r = { ...hall(), size: { w: 150, d: 200, h: 96 }, openings }; if (n(0, 1) < 0.5) r = setTrim(r, n(1, 6));
    for (let k = 0; k < 3; k++) r = setBare(r, 1, Math.floor(n(0, openings.length + 0.99)), n(0, 120));
    const on = [...r.openings].sort((a, b) => a.at - b.at); on.forEach((o, i) => { assert.ok(o.at >= -0.01 && o.at + o.width <= 200.01, `${t}: ${o.at}`); if (i) assert.ok(o.at >= on[i - 1].at + on[i - 1].width - 0.01, `${t}: overlap`); });
  }
});
test('the trim is drawn as wide as it is', () => { const a = build(setTrim(hall(), 2)), b = build(setTrim(hall(), 5)); assert.notDeepEqual(a, b); assert.deepEqual(['3″', '2¼″', '½″', '29¾″'], [3, 2.25, 0.5, 29.75].map(inches)); });

test('what came out of a photo is settled but still an estimate, also after a link, until it is set by hand', () => {
  const next = setBare(setTrim(hall(), 3), 2, 1, 30); assert.ok(trimGuessed(hall())); assert.ok(!trimGuessed(next));
  notePhoto(next, 2, 1, 'photo', 'photo'); const sent = checkRoom(JSON.parse(JSON.stringify(next)));
  assert.deepEqual(bareWalls(sent, 2).map((b) => [b.sure, b.photo]), [[false, false], [true, true], [false, false]]); assert.ok(trimGuessed(sent));
  notePhoto(sent, 2, 1, undefined, undefined); assert.ok(bareWalls(sent, 2)[1].photo, 'left alone, it stays');
  notePhoto(sent, 2, 1, true, true); assert.ok(!bareWalls(sent, 2)[1].photo && bareWalls(sent, 2)[1].sure); assert.ok(!trimGuessed(sent));
});
