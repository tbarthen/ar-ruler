import test from 'node:test';
import assert from 'node:assert/strict';
import { triangulate } from '../src/stereo.js';
import { correctPath } from '../src/path.js';
import { locate } from '../src/surface.js';
import { dist, norm, cross } from '../src/math.js';

// The real failing case: a dark 14.26 inch laptop 0.3 m from a wide camera, table 2 cm below it, floor beneath.
const W = 640, H = 288, P = [1.4453, 0, 0, 0, 0, 3.2118, 0, 0, 0, 0, -1, -1, 0, 0, -0.2, 0];
const hash = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const noise = (x, y, s) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  return (hash(i, j, s) * (1 - f) + hash(i + 1, j, s) * f) * (1 - g) + (hash(i, j + 1, s) * (1 - f) + hash(i + 1, j + 1, s) * f) * g;
};
const HALF = 0.1811;
function brightness(x, z, y) {
  if (y === 0) { // laptop: rows of identical keys, a plain palm rest, two stickers
    if (z < 0.0) { const u = ((x + 1) % 0.019) / 0.019, v = ((z + 1) % 0.019) / 0.019; return u < 0.12 || v < 0.12 ? 25 : 60 + 60 * noise(x * 400, z * 400, 1) * (u > 0.3 && u < 0.6 && v > 0.3 && v < 0.6); }
    if (z > 0.06 && z < 0.09 && x < -0.12) return 90 + 120 * noise(x * 250, z * 250, 2);
    if (z > 0.03 && z < 0.09 && x > 0.04 && x < 0.06) return 60 + 150 * noise(x * 250, z * 250, 3);
    return 70 + 6 * noise(x * 60, z * 60, 4);
  }
  return y > -0.1 ? 140 + 60 * noise(x * 20, z * 200, 5) : 25 + 30 * noise(x * 60, z * 60, 6);
}
function camera(position, target) {
  const back = norm(position.map((v, i) => v - target[i])), right = norm(cross([0, 0, -1], back)), up = cross(back, right);
  const world = [...right, 0, ...up, 0, ...back, 0, ...position, 1];
  const d = (v) => -(v[0] * position[0] + v[1] * position[1] + v[2] * position[2]);
  const view = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, d(right), d(up), d(back), 1];
  return { position, world, view, projection: P, width: W, height: H };
}
function render(cam, seed) {
  const gray = new Float32Array(W * H), { world: m, position: o } = cam;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let sum = 0;
    for (const [a, b] of [[0.25, 0.25], [0.75, 0.75]]) {
      const x = ((i + a) / W * 2 - 1) / P[0], y = (1 - (j + b) / H * 2) / P[5];
      const d = [0, 1, 2].map((k) => m[k] * x + m[k + 4] * y - m[k + 8]);
      for (const [level, edge] of [[0, [HALF, -0.2, 0.1]], [-0.02, [0.27, -0.25, 0.13]], [-0.55, [9, -9, 9]]]) {
        const t = (level - o[1]) / d[1], X = o[0] + t * d[0], Z = o[2] + t * d[2];
        if (Math.abs(X) < edge[0] && Z > edge[1] && Z < edge[2]) { sum += brightness(X, Z, level); break; }
      }
    }
    // Reflections move with the camera, not with the laptop; exposure drifts; the sensor is noisy.
    const glare = 60 * Math.exp(-(((i - W * 0.6) / 90) ** 2 + ((j - H * 0.5) / 60) ** 2));
    gray[j * W + i] = (sum / 2 + glare) * (1 + 0.05 * Math.sin(seed)) + 5 * (hash(i, j, seed) - 0.5);
  }
  return { ...cam, gray };
}

test('reads a dark laptop to within 1.5% by sight, where the depth map was 50% off', () => {
  const main = render(camera([0.01, 0.306, 0.05], [0.01, 0, 0.0]), 1);
  const slide = [-0.12, -0.08, -0.05, -0.025, 0.03, 0.06, 0.09];
  // Positions a little wrong, as tracked ones are.
  const views = slide.map((x, k) => {
    const v = render(camera([0.01 + x, 0.31 + 0.01 * Math.sin(k), 0.05 + 0.01 * Math.cos(k)], [0.01 + x * 0.7, 0, 0]), k + 2);
    return v;
  });
  const began = performance.now();
  const points = triangulate(main, views);
  console.log(`${points.length} details in ${Math.round(performance.now() - began)} ms`);
  assert.ok(points.length > 25);
  // Mark both edges at z = 0.05, straight below the camera, as the user did.
  const mark = (x) => { const c = [x, 0, 0.03, 1], v = [0, 1, 2].map((r) => main.view[r] * c[0] + main.view[r + 4] * c[1] + main.view[r + 8] * c[2] + main.view[r + 12]); return [P[0] * v[0] / -v[2], P[5] * v[1] / -v[2]]; };
  const wrongDepth = { cols: 4, rows: 4, data: new Array(16).fill(0.47) };
  const r = locate({ ...main, planes: [], points: [], sight: points, depth: wrongDepth }, mark(-HALF), mark(HALF));
  const inches = dist(r.a, r.b) / 0.0254;
  console.log(`${inches.toFixed(2)} inches, true 14.26`);
  assert.equal(r.kind, 'sight');
  assert.ok(Math.abs(inches / 14.26 - 1) < 0.015);
});

test('stays within 4% when tracked positions are off by 2 mm and pictures are blurred', () => {
  const main = render(camera([0.01, 0.306, 0.05], [0.01, 0, 0.0]), 1);
  const blur = (g) => g.map((v, i) => (g[i - 1] ?? v) * 0.25 + v * 0.5 + (g[i + 1] ?? v) * 0.25);
  const errors = [];
  for (let trial = 0; trial < 3; trial++) {
    const views = [-0.12, -0.08, -0.04, 0.04, 0.08, 0.1].map((x, k) => {
      const at = [0.01 + x, 0.31, 0.05], off = [0, 1, 2].map((i) => (hash(k, i, trial + 50) - 0.5) * 0.004);
      const seen = render(camera(at, [0.01 + x * 0.7, 0, 0]), k + 2);
      const world = seen.world.slice(), view = seen.view.slice();
      off.forEach((o, i) => { world[12 + i] += o; });
      for (let r = 0; r < 3; r++) view[12 + r] -= view[r] * off[0] + view[4 + r] * off[1] + view[8 + r] * off[2];
      return { ...seen, gray: blur(seen.gray), world, view, position: at.map((v, i) => v + off[i]) };
    });
    const mark = (x) => { const v = [0, 1, 2].map((r) => main.view[r] * x + main.view[r + 8] * 0.03 + main.view[r + 12]); return [P[0] * v[0] / -v[2], P[5] * v[1] / -v[2]]; };
    const r = locate({ ...main, planes: [], points: [], sight: triangulate(main, views), depth: null }, mark(-HALF), mark(HALF));
    errors.push(r && dist(r.a, r.b) / (2 * HALF) - 1);
  }
  console.log('errors', errors.map((e) => e === null ? 'none' : `${(e * 100).toFixed(1)}%`).join(' '));
  assert.ok(errors.every((e) => e !== null && Math.abs(e) < 0.04));
});

test('recovers the path when early positions have drifted by centimetres', () => {
  // As measured on a real phone: right step by step, but 3 cm off 19 seconds before the shot.
  const main = { ...render(camera([0.01, 0.306, 0.05], [0.01, 0, 0.0]), 1), now: 20000 };
  const views = [0.02, 0.045, 0.07, 0.095, 0.07, 0.04, 0.015, -0.01, 0.005].map((x, k) => {
    const seen = render(camera([0.01 + x, 0.31, 0.05 + 0.002 * k], [0.01 + x * 0.8, 0, 0]), k + 2);
    const off = [0.02, 0.012, 0.022].map((v) => v * ((8 - k) / 8) ** 1.5);
    const world = seen.world.slice(), view = seen.view.slice();
    off.forEach((o, i) => { world[12 + i] += o; });
    for (let r = 0; r < 3; r++) view[12 + r] -= view[r] * off[0] + view[4 + r] * off[1] + view[8 + r] * off[2];
    return { ...seen, world, view, position: seen.position.map((v, i) => v + off[i]), now: 1000 + k * 800 };
  });
  const mark = (x) => { const v = [0, 1, 2].map((r) => main.view[r] * x + main.view[r + 8] * 0.03 + main.view[r + 12]); return [P[0] * v[0] / -v[2], P[5] * v[1] / -v[2]]; };
  const measure = (sight) => { const r = locate({ ...main, planes: [], points: [], sight, depth: null }, mark(-HALF), mark(HALF)); return r && dist(r.a, r.b) / (2 * HALF) - 1; };
  // Standing still before the shot adds pictures that show no distance. On a real phone they led it astray.
  for (const [age, off] of [[900, 0.003], [500, 0.001], [100, 0.002]]) {
    views.push({ ...render(camera([0.01 + off, 0.306, 0.05], [0.01 + off, 0, 0]), age), now: main.now - age });
  }
  const { views: corrected, range } = correctPath(main, views);
  const before = measure(triangulate(main, views)), after = measure(triangulate(main, corrected, range));
  console.log('drift: error before', before, 'after', after);
  assert.ok(corrected.length >= 7);
  assert.ok(Math.abs(after) < 0.04);
  assert.ok(before === null || Math.abs(before) > Math.abs(after));
});
