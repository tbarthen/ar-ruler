import test from 'node:test';
import assert from 'node:assert/strict';
import { formatLength, formatTolerance, INCH } from '../src/units.js';
import { robustPoint, pickHit, uprightPoint, heightAim, onRay, foreground, howHeld, ScaleCalibration, tolerance } from '../src/accuracy.js';
import { buildRuler } from '../src/ruler.js';
import { cross, dot, dist, inverseRigidPoint, transformPoint } from '../src/math.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const view = { position: [0.5, 0, 2], right: [1, 0, 0] };

test('lengths format and carry correctly', () => {
  assert.equal(formatLength(63.25 * INCH, 'imperial'), '5′ 3 1/4″');
  assert.equal(formatLength(11.99 * INCH, 'imperial'), '1′ 0″');
  assert.equal(formatLength(0.5 * INCH, 'imperial'), '1/2″');
  assert.equal(formatLength(0.4567, 'metric'), '45.7 cm');
  assert.equal(formatLength(1.2345678, 'metric'), '1.235 m');
  assert.equal(formatTolerance(0.004, 'metric'), '±4 mm');
});

test('sampling ignores outliers', () => {
  const s = Array.from({ length: 28 }, (_, i) => [1 + 0.001 * Math.sin(i), 2, 3]);
  const r = robustPoint([...s, [9, 9, 9], [5, 5, 5]]);
  near(r.point[0], 1, 3e-4);
  assert.equal(r.kept, 28);
  near(robustPoint([[1, 1, 1], [1, 1, 1]]).spread, 0);
});

test('planes win unless a point is clearly in front', () => {
  const plane = { distance: 2 };
  assert.equal(pickHit(plane, { distance: 1.98 }), plane);
  assert.notEqual(pickHit(plane, { distance: 1.5 }), plane);
  assert.equal(pickHit(null, null), null);
});

test('height mode finds the aimed height', () => {
  const p = uprightPoint([0, 0, -2], [0, 1.5, 0], [0, 0.25, -1]);
  near(p[1], 2);
  assert.equal(uprightPoint([0, 0, -2], [0, 1.5, 0], [0, -1, 0]), null);
  assert.equal(uprightPoint([0, 0, 2], [0, 1.5, 0], [0, 0, -1]), null);
});

test('long references correct the scale, short ones barely do, wrong ones are refused', () => {
  const card = new ScaleCalibration(), door = new ScaleCalibration();
  card.addReference('a', 0.0856, 0.0856 / 1.02);
  door.addReference('a', 2.032, 2.032 / 1.02);
  assert.ok(card.scale < 1.002);
  near(door.scale, 1.02, 0.002);
  const once = door.scale;
  door.addReference('a', 2.032, 2.032 / 1.02);
  assert.equal(door.scale, once);
  assert.equal(door.addReference('b', 2, 1), false);
  const end = { kind: 'plane', spread: 0.001 };
  assert.ok(tolerance(2, end, end, door) < tolerance(2, end, end, new ScaleCalibration()));
});

test('ticks land on true distances, in both directions and with scale', () => {
  for (const reversed of [false, true]) {
    const scale = 1.02;
    const g = buildRuler({ a: [0, 0, 0], b: [1, 0, 0], reversed }, view, { system: 'metric', scale });
    near(g.length, 1.02);
    // After the 6-vertex body, each tick is one quad; its first and second vertices straddle it.
    const x = (i) => (g.vertices[(6 + i * 6) * 7] + g.vertices[(6 + i * 6 + 1) * 7]) / 2;
    near(x(0), reversed ? 1 : 0, 1e-5);
    const step = Math.abs(x(1) - x(0)) * scale;
    near(step, 0.05 * Math.round(step / 0.05) || 0.01 * Math.round(step / 0.01) || 0.005, 1e-5);
  }
});

test('zero label moves to the other end and text is never mirrored', () => {
  for (const b of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0.7, 0.7, 0]]) for (const side of [1, -1]) {
    const a = [0, 0, 0];
    const make = (reversed) => buildRuler({ a, b, side, reversed }, view, { system: 'imperial', scale: 1 });
    const zero = (g) => g.labels.find((l) => l.text === '0');
    assert.ok(dist(zero(make(false)).center, a) < dist(zero(make(false)).center, b));
    assert.ok(dist(zero(make(true)).center, b) < dist(zero(make(true)).center, a));
    const l = zero(make(false));
    assert.ok(dot(cross(l.right, l.up), view.position) > 0);
    assert.ok(dot(l.right, view.right) > 0.6);
  }
});

test('a tap ray meets the measured surface', () => {
  const ray = { origin: [0, 1, 0], direction: [0, -Math.SQRT1_2, -Math.SQRT1_2] };
  onRay(ray, { point: [5, 0, 5], normal: [0, 1, 0], kind: 'plane' }).forEach((v, i) => near(v, [0, 0, -1][i]));
  assert.equal(onRay(ray, { point: [0, 3, 0], normal: [0, 1, 0], kind: 'plane' }), null);
});

test('an edge tap takes the object, not what is behind it', () => {
  const ray = { origin: [0, 1, 0], direction: [0, -1, 0] };
  const surface = (y, kind = 'plane') => ({ point: [0.02, y, 0], normal: [0, 1, 0], kind });
  const laptop = surface(0.5), floor = surface(0);
  assert.equal(foreground(ray, floor, [floor, laptop]), laptop);
  assert.equal(foreground(ray, laptop, [floor]), laptop);
  assert.equal(foreground(ray, null, [laptop]), laptop);
  assert.equal(foreground(ray, null, []), null);
  assert.equal(foreground(ray, laptop, [surface(0.52, 'depth')]), laptop); // within depth noise
  const edgeOn = { point: [0.5, 0.2, 0], normal: [0.99, 0.14, 0], kind: 'plane' };
  assert.equal(foreground(ray, floor, [edgeOn]), floor);
});

test('knows which way the phone is held, even pointing straight down', () => {
  // right, top and back are the camera's axes in the room.
  const camera = (right, top) => [...right, 0, ...top, 0, ...cross(right, top), 0, 0, 0, 0, 1];
  const upright = { up: [0, 1], facing: null };
  assert.deepEqual(howHeld(camera([1, 0, 0], [0, 1, 0]), upright).up, [0, 1]);
  assert.deepEqual(howHeld(camera([0, 1, 0], [-1, 0, 0]), upright).up, [1, 0]);
  assert.deepEqual(howHeld(camera([0, -1, 0], [1, 0, 0]), upright).up, [-1, 0]);
  // Facing -z, then pointing straight down with the phone's right side away from the user.
  const seen = howHeld(camera([1, 0, 0], [0, 1, 0]), upright);
  near(seen.facing[2], -1);
  assert.deepEqual(howHeld(camera([0, 0, -1], [-1, 0, 0]), seen).up, [1, 0]);
  assert.deepEqual(howHeld(camera([1, 0, 0], [0, 0, -1]), seen).up, [0, 1]);
  // Pointing down from the start: go by last time.
  assert.deepEqual(howHeld(camera([1, 0, 0], [0, 0, -1]), { up: [1, 0], facing: null }).up, [1, 0]);
});

test('height is recognised without a setting', () => {
  const up = [0, 1, 0], base = [0, 0, -2], eye = [0, 1.5, 0];
  near(heightAim(base, up, eye, [0, 0.1, -1], [0, 2, -4], false)[1], 1.7); // wall behind it
  near(heightAim(base, up, eye, [0, 0, -1], null, false)[1], 1.5); // nothing behind it
  assert.equal(heightAim(base, up, eye, [0, -0.4, -1], [0, 0, -3.75], false), null); // further along the floor
  assert.equal(heightAim(base, up, eye, [0.5, 0, -1], [1, 1.5, -2], false), null); // off to the side
  assert.equal(heightAim(base, [0, 0, 1], eye, [0, 0, -1], [0, 1.5, -2], false), null); // on a wall
});

test('rigid inverse round-trips', () => {
  const m = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 3, 4, 5, 1];
  const p = inverseRigidPoint(m, transformPoint(m, [1, 2, 3]));
  p.forEach((v, i) => near(v, i + 1));
});
