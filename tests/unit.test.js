import test from 'node:test';
import assert from 'node:assert/strict';
import { formatLength, formatTolerance, formatDistance, INCH } from '../src/units.js';
import { howHeld, heldAs, upFromScreen, ScaleCalibration } from '../src/accuracy.js';
import { locate, scaleFromPlanes } from '../src/surface.js';
import { buildRuler } from '../src/ruler.js';
import { cross, dot, dist, sideways } from '../src/math.js';

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const view = { position: [0.5, 0, 2], right: [1, 0, 0] };

test('lengths format and carry correctly', () => {
  assert.equal(formatLength(63.25 * INCH, 'imperial'), '5′ 3 1/4″');
  assert.equal(formatLength(11.99 * INCH, 'imperial'), '1′ 0″');
  assert.equal(formatLength(0.5 * INCH, 'imperial'), '1/2″');
  assert.equal(formatLength(0.4567, 'metric'), '45.7 cm');
  assert.equal(formatLength(1.2345678, 'metric'), '1.235 m');
  assert.equal(formatDistance(0.4, 'imperial'), '16″');
  assert.equal(formatTolerance(0.004, 'metric'), '±4 mm');
});

test('long references correct the scale, short ones barely do, wrong ones are refused', () => {
  const card = new ScaleCalibration(), door = new ScaleCalibration();
  card.addReference('a', 0.0856, 0.0856 / 1.02, { kind: 'plane', distance: 0.5 });
  door.addReference('a', 2.032, 2.032 / 1.02, { kind: 'plane', distance: 3 });
  assert.ok(card.scale < 1.005);
  assert.ok(door.scale > 1.015);
  const once = door.scale;
  door.addReference('a', 2.032, 2.032 / 1.02, { kind: 'plane', distance: 3 });
  assert.equal(door.scale, once);
  assert.equal(door.addReference('b', 2, 1, { kind: 'plane', distance: 3 }), false);
  // A photo that is 15% off is fixed itself, without skewing later ones.
  assert.equal(door.addReference('b', 1.15, 1, { kind: 'plane', distance: 3 }), true);
  assert.equal(door.scale, once);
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
  for (const b of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0.7, 0.7, 0]]) {
    const a = [0, 0, 0];
    const make = (reversed) => buildRuler({ a, b, reversed }, view, { system: 'imperial', scale: 1 });
    const zero = (g) => g.labels.find((l) => l.text === '0');
    assert.ok(dist(zero(make(false)).center, a) < dist(zero(make(false)).center, b));
    assert.ok(dist(zero(make(true)).center, b) < dist(zero(make(true)).center, a));
    const l = zero(make(false));
    assert.ok(dot(cross(l.right, l.up), view.position) > 0);
    assert.ok(dot(l.right, view.right) > 0.6);
  }
});

// Camera two units above a table, looking straight down. Screen x is room x, and 1 on screen is `depth` metres.
const lookingDown = (extra) => ({
  projection: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, -0.02, 0],
  world: [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 2, 0, 1],
  position: [0, 2, 0], planes: [], points: [], depth: null, ...extra,
});
const level = (y, at) => ({ point: [0, y, 0], normal: [0, 1, 0], at });
const depthMap = (f) => {
  const cols = 40, rows = 72, data = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) data.push(f((c + 0.5) / cols * 2 - 1, 1 - (r + 0.5) / rows * 2));
  return { cols, rows, data };
};

const speckle = (depth, xs = [-0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2]) =>
  xs.map((x, i) => ({ point: [x * depth(x), 2 - depth(x), 0.001 * (i % 3)], at: [x, 0] }));

test('the floor seen through a table does not count', () => {
  const floor = [-0.5, 0, 0.5].map((x) => level(0, [x, 0])), marks = [[-0.31, 0], [0.31, 0]];
  assert.equal(locate(lookingDown({ planes: floor }), ...marks), null);
  const byPoints = locate(lookingDown({ planes: floor, points: speckle(() => 0.9) }), ...marks);
  near(dist(byPoints.a, byPoints.b), 0.62 * 0.9, 0.005);
  // Floor points remembered from another angle do not outvote the object in front, even when there are more.
  const mixed = [...speckle(() => 2), ...speckle(() => 1.99), ...speckle(() => 0.9)];
  near(locate(lookingDown({ planes: floor, points: mixed }), ...marks).distance, 0.9, 0.01);
  // The depth map alone is not trusted.
  assert.equal(locate(lookingDown({ planes: floor, depth: depthMap(() => 0.9) }), ...marks), null);
});

test('both ends go on the object, though the marks sit where the floor shows', () => {
  // Object 1.5 m away, spanning -0.3..0.3 on screen, floor at 2 m around it.
  const object = level(0.5, [0, 0]), floor = [level(0, [-0.4, 0]), level(0, [0.4, 0])];
  const depth = depthMap((x) => (Math.abs(x) < 0.3 ? 1.5 : 2));
  for (const shot of [{ planes: [...floor, object], depth }, { planes: [...floor, object], points: speckle(() => 1.5) }]) {
    const r = locate(lookingDown(shot), [-0.31, 0], [0.31, 0]);
    near(dist(r.a, r.b), 0.62 * 1.5, 0.01);
  }
});

test('details bunched together do not tilt a level surface', () => {
  // As on a real laptop: all details near one sticker, with an error that grows across them.
  const sight = Array.from({ length: 20 }, (_, i) => ({ at: [0.05 + (i % 5) * 0.03, Math.floor(i / 5) * 0.03], depth: 2 + (i % 5 - 2) * 0.01 }));
  const r = locate(lookingDown({ sight }), [-0.4, 0], [0.4, 0]);
  assert.ok(r.level);
  near(dist(r.a, r.b), 1.6, 0.01);
});

test('moving toward the object does not count as sliding', () => {
  const { world } = lookingDown({});
  near(sideways(world, [0, 1.8, 0]), 0);
  near(sideways(world, [0.06, 1.8, 0.08]), 0.1);
});

test('a tilted surface is measured in true length', () => {
  const normal = [Math.SQRT1_2, Math.SQRT1_2, 0];
  const shot = lookingDown({ planes: [{ point: [0, 0, 0], normal, at: [0, 0] }],
    points: speckle((x) => 2 / (1 - x), [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4]) });
  const r = locate(shot, [0, 0], [0.5, 0]);
  near(dist(r.a, r.b), 2 * Math.SQRT2); // meets the 45 degree slope at x = 2, y = -2
  const sight = [-0.1, 0, 0.1].flatMap((y) => [0.05, 0.12, 0.2, 0.28, 0.35, 0.42].map((x) => ({ at: [x, y], depth: 2 / (1 - x) })));
  const bySight = locate(lookingDown({ sight }), [0, 0], [0.5, 0]);
  assert.equal(bySight.kind, 'sight');
  assert.equal(bySight.level, false);
  near(dist(bySight.a, bySight.b), 2 * Math.SQRT2, 0.01);
});

test('feature points lift a table plane to the object on it', () => {
  const points = [-0.2, -0.15, -0.1, 0, 0.1, 0.15, 0.2].map((x) => ({ point: [x, 0.02, 0], at: [x, 0] }));
  const r = locate(lookingDown({ planes: [level(0, [0, 0])], points }), [-0.3, 0], [0.3, 0]);
  near(dist(r.a, r.b), 0.6 * 1.98);
  assert.equal(locate(lookingDown({}), [-0.3, 0], [0.3, 0]), null);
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
  // Sideways, 15 degrees off straight down, with the hand tilted more than that: still sideways.
  const c = Math.cos, s = Math.sin, t = 0.26, tilt = 0.35;
  const away = [0, s(t), -c(t)], across = [1, 0, 0];
  const down = cross(across, away);
  const top = [0, 1, 2].map((i) => -across[i] * c(tilt) - down[i] * s(tilt));
  assert.deepEqual(howHeld(camera(away, top), seen).up, [1, 0]);
  // After the user corrects a wrong guess, the next picture gets it right.
  const flat = camera([1, 0, 0], [0, 0, -1]);
  assert.deepEqual(howHeld(flat, heldAs(flat, [-1, 0])).up, [-1, 0]);
  // The display was turned when AR started, and the phone points straight down.
  const start = camera([0, 0, -1], [-1, 0, 0]);
  assert.deepEqual(howHeld(start, heldAs(start, upFromScreen(90))).up, [1, 0]);
  assert.deepEqual(upFromScreen(270), [-1, 0]);
  assert.deepEqual(upFromScreen(0), [0, 1]);
  // Pointing down from the start: go by last time.
  assert.deepEqual(howHeld(camera([1, 0, 0], [0, 0, -1]), { up: [1, 0], facing: null }).up, [1, 0]);
});

test('a detected surface sets the scale only when most details lie on it', () => {
  const details = (depth, n = 60) => Array.from({ length: n }, (_, i) => ({ at: [(i % 10) / 10 - 0.45, Math.floor(i / 10) / 10 - 0.25], depth: depth * (1 + 0.004 * ((i * 7) % 5 - 2)) }));
  const floor = [level(0, [0, 0])]; // 2 m away
  near(scaleFromPlanes(lookingDown({ planes: floor, sight: details(1.85) })), 2 / 1.85, 0.01);
  // An object far in front of the floor, even with some floor showing.
  assert.equal(scaleFromPlanes(lookingDown({ planes: floor, sight: details(1) })), null);
  assert.equal(scaleFromPlanes(lookingDown({ planes: floor, sight: [...details(1, 80), ...details(1.95, 35)] })), null);
  assert.equal(scaleFromPlanes(lookingDown({ sight: details(1.85) })), null);
});

test('a headboard above nearer pillows: right on the headboard, and a warning where both are under the ruler', () => {
  const sight = [];
  for (let i = 0; i < 24; i++) for (let j = 0; j < 14; j++) {
    const at = [-0.75 + i / 23 * 1.5 + 0.01 * Math.sin(j * 5), -0.9 + j / 13 * 1.6 + 0.01 * Math.sin(i * 3)];
    // Pillows below the middle, much nearer and with far more detail than the plain cushion.
    if (at[1] < -0.05) sight.push({ at, depth: 1.2 });
    else if ((i + j) % 3 === 0) sight.push({ at, depth: 1.5 });
  }
  const shot = { projection: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, -0.02, 0], world: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], position: [0, 0, 0], sight, planes: [], points: [], depth: null };
  const across = (y) => locate(shot, [-0.55, y], [0.55, y]);
  const on = across(0.35), between = across(-0.05);
  near(dist(on.a, on.b), 1.65, 0.02);
  assert.equal(on.mixed, false);
  assert.equal(between.mixed, true);
});
