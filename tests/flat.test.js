// Measuring in photos already taken: a made-up camera looks at a wall whose sizes are known.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromKnown, fromShot, goesRound, metaIn, shotOf, toScreen } from '../src/flat.js';
import { norm, cross, dot, sub } from '../src/math.js';

const IN = 0.0254, ONE = [1 / 1500, 1 / 2000], SLIP = [ONE, ONE], SET = [ONE, ONE, ONE, ONE];
/** A camera at `eye` looking at `to`. The wall is z = 0; x to the right, y up. */
function camera(eye, to, up = [0, 1]) {
  const z = norm(sub(eye, to)), x0 = norm(cross([0, 1, 0], z)), y0 = cross(z, x0), [ux, uy] = up;
  // `up` is the side of the screen that was on top: the screen itself is turned the other way.
  const x = [0, 1, 2].map((i) => uy * x0[i] + ux * y0[i]), y = [0, 1, 2].map((i) => uy * y0[i] - ux * x0[i]);
  const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
  const P = [1.6, 0, 0, 0, 0, 1.2, 0, 0, 0.02, -0.01, -1, -1, 0, 0, -0.02, 0];
  const see = (p) => { const d = sub(p, eye), depth = -dot(z, d); return { depth, at: [P[0] * dot(x, d) / depth - P[8], P[5] * dot(y, d) / depth - P[9]] }; };
  // The other way round from toScreen: where on the saved, turned photo.
  const photo = (p) => { const [sx, sy] = see(p).at, r = sx * uy - sy * ux, t = sx * ux + sy * uy; return [(r + 1) / 2, (1 - t) / 2]; };
  return { P, view, see, photo, up };
}
let seed = 3;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
function metaFor(cam, details, noise = 0.004) {
  const sight = details.map((p) => { const { at, depth } = cam.see(p); return [...at, depth * (1 + (random() - 0.5) * 2 * noise)]; }).filter(([x, y]) => Math.abs(x) < 1 && Math.abs(y) < 1);
  return { up: cam.up, scale: 1, camera: { projectionMatrix: cam.P, viewMatrix: cam.view }, evidence: { sight, planes: [], positions: [[0, 0, 0]], anchor: null } };
}
const near = (got, inches, off) => assert.ok(got && Math.abs(got.length / IN - inches) < off, `${got && got.length / IN} instead of ${inches}`);

test('a place on a turned photo is found on the screen', () => {
  for (const up of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
    const cam = camera([0.4, 0.2, 2.6], [0, 0, 0], up), p = [0.3, -0.2, 0];
    toScreen(up, cam.photo(p)).forEach((v, i) => assert.ok(Math.abs(v - cam.see(p).at[i]) < 1e-9));
  }
});

test('any photo: a door of known size gives the gap and the trim beside it, also seen from the side', () => {
  for (const eye of [[0, 0, 3], [1.6, 0.4, 2.4], [-1.2, -0.3, 2]]) {
    const cam = camera(eye, [0.3, 0, 0]), at = (x, y) => cam.photo([x * IN, y * IN, 0]);
    const measure = fromKnown([at(-30, 40), at(0, 40), at(0, -40), at(-30, -40)], 30 * IN, 80 * IN);
    near(measure(at(2.5, 5), at(30, 5), SLIP, SET), 27.5, 0.01);
    near(measure(at(0, 5), at(2.5, 5), SLIP, SET), 2.5, 0.01);
    const { tolerance } = measure(at(2.5, 5), at(30, 5), SLIP, SET);
    assert.ok(tolerance / IN > 0.05 && tolerance / IN < 1.5, `±${tolerance / IN}`);
  }
});

test('a small thing of known size is said to be a poorer yardstick', () => {
  const cam = camera([0, 0, 3], [0, 0, 0]), at = (x, y) => cam.photo([x * IN, y * IN, 0]);
  const box = (w, h) => fromKnown([at(-w, h), at(0, h), at(0, 0), at(-w, 0)], w * IN, h * IN)(at(3, 5), at(33, 5), SLIP, SET).tolerance;
  assert.ok(box(8.5, 11) > 2 * box(30, 80));
});

test('corners in the wrong order or on one line measure nothing', () => {
  assert.ok(goesRound([[0, 0], [1, 0], [1, 1], [0, 1]]));
  for (const c of [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0], [1, 1], [1, 0], [0, 1]], [[0, 0], [0.5, 0], [1, 0], [0.5, 0]]]) assert.equal(fromKnown(c, 1, 1), null);
});

test('a photo of this app needs nothing marked: a gap and a trim with few details of their own', () => {
  for (const up of [[0, 1], [1, 0], [-1, 0]]) for (const eye of [[0, 0, 2.8], [1.3, 0.3, 2.4]]) {
    const cam = camera(eye, [0.1, 0, 0], up);
    // Details at doors on both sides, none on the plain wall between them.
    const details = Array.from({ length: 160 }, (_, i) => [(i % 2 ? 16 + random() * 25 : -16 - random() * 25) * IN, (random() - 0.5) * 60 * IN, 0]);
    const measure = fromShot(shotOf(metaFor(cam, details))), at = (x, y) => cam.photo([x * IN, y * IN, 0]);
    near(measure(at(-14, 3), at(14, 3), SLIP), 28, 0.5);
    near(measure(at(14, 3), at(16.5, 3), SLIP), 2.5, 0.1);
    assert.ok(!measure(at(-14, 3), at(14, 3), SLIP).unsure);
  }
});

test('a dresser standing in front of the marks is not taken for the wall without a word', () => {
  const cam = camera([0, 0, 2.8], [0, 0, 0]), at = (x, y) => cam.photo([x * IN, y * IN, 0]);
  const wall = Array.from({ length: 80 }, () => [(random() - 0.5) * 70 * IN, (10 + random() * 25) * IN, 0]);
  const dresser = Array.from({ length: 80 }, () => [(random() - 0.5) * 60 * IN, (-5 - random() * 25) * IN, 18 * IN]);
  assert.equal(fromShot(shotOf(metaFor(cam, [...wall, ...dresser])))(at(-14, 2), at(14, 2), SLIP).unsure, true);
  near(fromShot(shotOf(metaFor(cam, [...wall, ...dresser])))(at(-14, 25), at(14, 25), SLIP), 28, 0.6);
});

test('without enough to go by there is no number', () => {
  const cam = camera([0, 0, 2.8], [0, 0, 0]);
  assert.equal(fromShot(shotOf(metaFor(cam, [[0, 0, 0], [0.1, 0, 0]])))([0.4, 0.5], [0.6, 0.5], SLIP), null);
  assert.equal(shotOf({ version: 1 }), null);
  assert.equal(shotOf(null), null);
});

test('the data is read from a saved photo, and other photos have none', async () => {
  const body = new TextEncoder().encode(JSON.stringify({ version: 2, camera: {} })), size = body.length + 2;
  const jpeg = (...parts) => new Blob([new Uint8Array([0xff, 0xd8]), ...parts, new Uint8Array([0xff, 0xda, 0, 2, 0, 0, 0])]);
  const other = new Uint8Array([0xff, 0xe0, 0, 4, 1, 2]);
  assert.equal((await metaIn(jpeg(other, new Uint8Array([0xff, 0xfe, size >> 8, size & 255]), body))).version, 2);
  assert.equal(await metaIn(jpeg(other)), null);
  assert.equal(await metaIn(new Blob(['hello there'])), null);
});
