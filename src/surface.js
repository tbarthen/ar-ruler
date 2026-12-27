// Works out how far away the thing between two marks on a still photo is, so both ends get the same surface.
import { add, mul, sub, dot, norm, transformPoint } from './math.js';
import { median } from './accuracy.js';

/** Camera-space direction through a screen point (normalized device coordinates), one metre deep. */
export const through = (projection, [x, y]) =>
  [(x + projection[8]) / projection[0], (y + projection[9]) / projection[5], -1];

const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** Nearest reading of the saved depth grid, in metres, or 0. */
export function depthAt(grid, [x, y]) {
  if (!grid || Math.abs(x) > 1 || Math.abs(y) > 1) return 0;
  const c = Math.min(grid.cols - 1, Math.floor((x + 1) / 2 * grid.cols));
  const r = Math.min(grid.rows - 1, Math.floor((1 - y) / 2 * grid.rows));
  return grid.data[r * grid.cols + c];
}

/** Straight line through (t, v) that shrugs off outliers. */
function fitLine(samples) {
  let use = samples, p = 0, q = 0;
  for (let pass = 0; pass < 4; pass++) {
    const n = use.length;
    const mt = use.reduce((s, [t]) => s + t, 0) / n, mv = use.reduce((s, [, v]) => s + v, 0) / n;
    const var_ = use.reduce((s, [t]) => s + (t - mt) ** 2, 0) + 0.002 * n; // leans towards level when unsure
    q = use.reduce((s, [t, v]) => s + (t - mt) * (v - mv), 0) / var_;
    p = mv - q * mt;
    const error = ([t, v]) => Math.abs(v - p - q * t);
    const limit = 2.5 * median(samples.map(error)) + 1e-6;
    const next = samples.filter((s) => error(s) <= limit);
    if (next.length < 4) break;
    use = next;
  }
  return (t) => p + q * t;
}

/**
 * Of readings [t, 1/depth], those on the nearest thing that has a fair share of them. Points remembered
 * from other angles can lie behind the object, never in front of it.
 */
function nearest(samples) {
  const groups = [];
  let last = 0;
  // Nearest first. A slope is one unbroken run; an object and the floor behind it have a gap between them.
  for (const s of [...samples].sort((a, b) => b[1] - a[1])) {
    if (!groups.length || s[1] < last * 0.91) groups.push([]);
    groups.at(-1).push(s);
    last = s[1];
  }
  const enough = Math.max(6, 0.3 * Math.max(0, ...groups.map((g) => g.length)));
  return groups.find((g) => g.length >= enough) ?? [];
}

/**
 * shot: { projection, world, position, planes: [{ point, normal, at }], points: [{ point, at }], depth: grid|null }
 *   `at` is where on screen the reading was taken.
 * Returns { a, b, kind, distance } in metres, or null if nothing between the marks could be measured.
 *
 * Detected planes are the most exact but show through things: the floor is reported right through a table.
 * So a plane only counts if feature points or the depth map, which see the front of things, agree with it.
 *
 * A flat surface has 1/depth that changes evenly across a picture, so every candidate is a line in 1/depth
 * from mark a (t = 0) to mark b (t = 1). Only the part between the marks is judged: that is the object,
 * while the marks themselves sit on its edges, where a reading can just as well be of the floor behind.
 */
export function locate(shot, markA, markB) {
  const direction = (at) => sub(transformPoint(shot.world, through(shot.projection, at)), shot.position);
  const inverseDepth = ({ point, normal }) => {
    const height = dot(normal, sub(point, shot.position));
    return (t) => dot(normal, direction(between(markA, markB, t))) / height;
  };
  const forward = norm([-shot.world[8], -shot.world[9], -shot.world[10]]);
  const step = [markB[0] - markA[0], markB[1] - markA[1]];
  const along = (p) => ((p[0] - markA[0]) * step[0] + (p[1] - markA[1]) * step[1]) / (step[0] ** 2 + step[1] ** 2 || 1);
  const inside = Array.from({ length: 21 }, (_, i) => 0.1 + 0.04 * i);
  const near = (at) => Math.min(...inside.map((t) => gap(at, between(markA, markB, t))));

  const depths = inside.map((t) => [t, depthAt(shot.depth, between(markA, markB, t))])
    .filter(([, d]) => d > 0.1 && d < 8).map(([t, d]) => [t, 1 / d]);
  const depthLine = depths.length >= 6 ? fitLine(depths) : null;

  const features = shot.points.map((p) => {
    const t = along(p.at);
    const depth = dot(forward, sub(p.point, shot.position));
    return { ...p, t, depth };
  }).filter((p) => p.depth > 0.1 && p.t > 0.03 && p.t < 0.97 && gap(p.at, between(markA, markB, p.t)) < 0.15);
  const front = nearest(features.map((p) => [p.t, 1 / p.depth]));
  const seen = front.length ? fitLine(front) : depthLine;
  if (!seen) return null;

  let best = null;
  for (const plane of shot.planes) {
    const line = inverseDepth(plane);
    if (!(line(0) > 0.05 && line(1) > 0.05)) continue;
    const mismatch = median(inside.map((t) => Math.abs(line(t) / seen(t) - 1)));
    const score = mismatch + 0.05 * near(plane.at);
    if (mismatch < 0.08 && (!best || score < best.score)) best = { line, score, plane, kind: 'plane' };
  }
  if (best) {
    // The plane may be the table the object lies on. Feature points on the object show the offset.
    const offsets = features.map((p) => dot(best.plane.normal, sub(p.point, best.plane.point))).filter((o) => Math.abs(o) < 0.05);
    if (offsets.length >= 4) {
      const shift = median(offsets);
      if (median(offsets.map((o) => Math.abs(o - shift))) < 0.008) {
        const { point, normal } = best.plane;
        best.line = inverseDepth({ point: add(point, mul(normal, shift)), normal });
      }
    }
  } else best = { line: seen, kind: front.length ? 'point' : 'depth' };
  const at = (mark, t) => add(shot.position, mul(direction(mark), 1 / best.line(t)));
  if (!(best.line(0) > 0.05 && best.line(1) > 0.05)) return null;
  return { a: at(markA, 0), b: at(markB, 1), kind: best.kind, distance: 1 / best.line(0.5), points: front.length };
}
