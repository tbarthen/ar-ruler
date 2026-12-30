// Where a photo of a room was taken, and the size of what stands in it: on made-up cameras, with nothing drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { above, camera, cornersOf, feetOf, findPiece, fromOpening, hit, linesIn, onLevel, onWallAt } from '../src/room/sight.js';
import { readFound } from '../src/room/claude.js';

const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m ?? ''} ${a} is not ${b}`);
const room = { size: { w: 150, d: 130, h: 96 }, items: [], openings: [0, 1, 2, 3].map((wall) => ({ id: `o${wall}`, kind: 'door', wall, at: 40, width: 32, bottom: 0, top: 80 })) };
const FACE = [Math.PI, Math.PI / 2, 0, -Math.PI / 2], from = [[70, 110], [25, 70], [75, 20], [125, 60]];

test('the four corners of a door give the camera, at every wall, even if the door is a little higher than the room says', () => {
  for (const wall of [0, 1, 2, 3]) for (const higher of [0, 1.5]) {
    const cam = camera({ x: from[wall][0], y: from[wall][1], z: 61, yaw: FACE[wall] + 0.2, pitch: -0.15, roll: 0.02, f: 1300, w: 1500, h: 2000 }), o = room.openings[wall], c = cornersOf({ ...room }, { ...o, top: o.top + higher }).map((p) => cam.see(p));
    assert.ok(c[0][0] < c[1][0] && c[0][1] < c[3][1], 'from its top left clockwise');
    const got = fromOpening(room, o, c, { w: 1500, h: 2000, f: 1380, sure: false }); assert.ok(got.off < 2);
    // A piece on the floor, measured by its corners in the photo.
    const box = { x: [75, 149, 75, 1][wall], y: [1, 65, 129, 65][wall], turn: wall, w: 38, d: 20, h: 34 }, [l, r] = feetOf(box), a = onLevel(got.camera, cam.see([...l, 0])), b = onLevel(got.camera, cam.see([...r, 0]));
    near(Math.hypot(a[0] - b[0], a[1] - b[1]), 38, 1.5, `width at wall ${wall}`); near(above(got.camera, cam.see([...r, 34]), b), 34, 1.5, `height at wall ${wall}`);
    assert.ok(cam.see([...l, 0])[0] < cam.see([...r, 0])[0], 'left is left as one faces it');
    const p = cam.see([...cornersOf(room, o)[0].slice(0, 2), 50]), s = onWallAt(cam, p, room, wall); near(s.up, 50, 0.01); assert.equal(hit(cam, p, room).wall, wall);
  }
});

test('nothing to go by gives no answer that is not a number', () => {
  const flat = linesIn({ data: new Uint8ClampedArray(120 * 90 * 4).fill(128), width: 120, height: 90 }), cam = camera({ x: 75, y: 20, z: 60, yaw: 0, pitch: -0.1, roll: 0, f: 1300, w: 1500, h: 1125 });
  const p = findPiece(flat, cam, room, [700, 800], { w: 34, d: 18, h: 30 }); if (p) for (const k of ['x', 'y', 'w', 'd', 'h']) assert.ok(Number.isFinite(p[k]));
});

test('only furniture the app knows, in boxes that make sense, is taken from Claude', () => {
  const f = (kind, left, top, right, bottom) => ({ kind, left, top, right, bottom });
  assert.deepEqual(readFound({ furniture: [f('low', 100, 200, 300, 400), f('ufo', 0, 0, 500, 500), f('bed', 300, 300, 200, 500), f('tall', -50, 0, 1200, 900)] }), [{ kind: 'low', box: [0.1, 0.2, 0.3, 0.4] }, { kind: 'tall', box: [0, 0, 1, 0.9] }]);
  assert.deepEqual(readFound(null), []);
});
