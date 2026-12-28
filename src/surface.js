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
 * The flat surface most of the details between the marks lie on. In 1/depth it is a + b * x + c * y.
 * Details close to the line being measured count most. `drop(at)` is how far a line of sight falls per metre of depth. Returns a function of t (0 at mark a, 1 at mark b).
 */
function fitSight(sight, projection, drop, markA, markB) {
  const flat = ([x, y]) => [x / projection[0], y / projection[5]];
  const A = flat(markA), B = flat(markB), length = gap(A, B);
  if (length < 1e-4) return null;
  const dx = (B[0] - A[0]) / length, dy = (B[1] - A[1]) / length;
  // Coordinates along (0..1) and across the line, both in units of its length.
  const use = sight.map(({ at, depth }) => {
    const [x, y] = flat(at);
    const p = ((x - A[0]) * dx + (y - A[1]) * dy) / length, q = ((y - A[1]) * dx - (x - A[0]) * dy) / length;
    return { p, q, u: 1 / depth, fall: drop(at) * depth, weight: 1 / (1 + (q / 0.07) ** 2) };
  }).filter((s) => s.p > 0.01 && s.p < 0.99 && Math.abs(s.q) < 0.6);
  let seed = 7;
  const pick = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };

  const search = (list) => {
    let best = null;
    for (let i = 0; i < 500 && list.length >= 8; i++) {
      const [s, t, r] = [list[pick(list.length)], list[pick(list.length)], list[pick(list.length)]];
      const area = (t.p - s.p) * (r.q - s.q) - (r.p - s.p) * (t.q - s.q);
      if (Math.abs(area) < 0.01) continue;
      const b = ((t.u - s.u) * (r.q - s.q) - (r.u - s.u) * (t.q - s.q)) / area;
      const c = ((t.p - s.p) * (r.u - s.u) - (r.p - s.p) * (t.u - s.u)) / area;
      const a = s.u - b * s.p - c * s.q;
      const middle = a + b / 2;
      // Seen from any sensible angle, the ends are not wildly nearer or farther than the middle.
      if (middle <= 0 || Math.abs(b) > middle || Math.abs(c) > 3 * middle) continue;
      const inliers = list.filter((o) => Math.abs(a + b * o.p + c * o.q - o.u) < 0.012 * o.u);
      const weight = inliers.reduce((n, o) => n + o.weight, 0);
      if (!best || weight > best.weight) best = { inliers, weight, middle };
    }
    return best && best.inliers.length >= 8 ? best : null;
  };
  let best = search(use);
  if (!best) return null;
  // The table or floor may show more detail than the object on it. The object is the nearer one.
  const second = search(use.filter((o) => !best.inliers.includes(o)));
  // Two things at clearly different distances share the line, such as pillows and the headboard behind them.
  const mixed = !!second && Math.abs(second.middle / best.middle - 1) > 0.06 && second.weight > 0.5 * best.weight;
  if (second && second.middle > best.middle * 1.03 && second.weight > 0.35 * best.weight) best = second;

  // Tables, floors and what lies on them are level. If the details fit that, gravity gives the tilt far better
  // than a few details bunched together can.
  const total = best.inliers.reduce((n, o) => n + o.weight, 0);
  const sorted = [...best.inliers].sort((a, b) => a.fall - b.fall);
  let sum = 0;
  const height = sorted.find((o) => (sum += o.weight) >= total / 2).fall;
  const agree = best.inliers.filter((o) => Math.abs(o.fall / height - 1) < 0.025).reduce((n, o) => n + o.weight, 0);
  if (Math.abs(drop(between(markA, markB, 0.5))) > 0.5 && agree > 0.75 * total) {
    return { line: (t) => drop(between(markA, markB, t)) / height, count: best.inliers.length, level: true, mixed };
  }

  // Weighted least squares over the details that agree, by Cramer's rule.
  let [n, sp, sq, pp, pq, qq, su, pu, qu] = new Array(9).fill(0);
  for (const { p: x, q, u, weight: w } of best.inliers) {
    const p = x - 0.5;
    n += w; sp += w * p; sq += w * q; pp += w * p * p; pq += w * p * q; qq += w * q * q;
    su += w * u; pu += w * p * u; qu += w * q * u;
  }
  pp += 1e-4 * n; qq += 1e-4 * n;
  const det = (a, b, c, d, e, f, g, h, i) => a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  const D = det(n, sp, sq, sp, pp, pq, sq, pq, qq);
  const a = det(su, sp, sq, pu, pp, pq, qu, pq, qq) / D, b = det(n, su, sq, sp, pu, pq, sq, qu, qq) / D;
  return { line: (t) => a + b * (t - 0.5), count: best.inliers.length, mixed };
}

/**
 * shot: { projection, world, position, planes: [{ point, normal, at }], points: [{ point, at }], depth: grid|null }
 *   `at` is where on screen the reading was taken.
 * Returns { a, b, kind, distance } in metres, or null if nothing between the marks could be measured.
 *
 * Detected planes are the most exact but show through things: the floor is reported right through a table.
 * The phone's own depth map can be half as far off again on dark or shiny things, so alone it is not used.
 * Best is `sight`: details triangulated between pictures. Otherwise a plane only counts if feature points or the depth map, which see the front of things, agree with it.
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
  const sight = fitSight(shot.sight ?? [], shot.projection, (at) => direction(at)[1], markA, markB);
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
  if (!sight && !seen) return null;

  let best = null;
  if (sight) best = { line: sight.line, kind: 'sight' };
  else for (const plane of shot.planes) {
    const line = inverseDepth(plane);
    if (!(line(0) > 0.05 && line(1) > 0.05)) continue;
    const mismatch = median(inside.map((t) => Math.abs(line(t) / seen(t) - 1)));
    const score = mismatch + 0.05 * near(plane.at);
    if (mismatch < 0.08 && (!best || score < best.score)) best = { line, score, plane, kind: 'plane' };
  }
  if (best?.plane) {
    // The plane may be the table the object lies on. Feature points on the object show the offset.
    const offsets = features.map((p) => dot(best.plane.normal, sub(p.point, best.plane.point))).filter((o) => Math.abs(o) < 0.05);
    if (offsets.length >= 4) {
      const shift = median(offsets);
      if (median(offsets.map((o) => Math.abs(o - shift))) < 0.008) {
        const { point, normal } = best.plane;
        best.line = inverseDepth({ point: add(point, mul(normal, shift)), normal });
      }
    }
  } else if (!best) {
    if (!front.length) return null;
    best = { line: seen, kind: 'point' };
  }
  const at = (mark, t) => add(shot.position, mul(direction(mark), 1 / best.line(t)));
  if (!(best.line(0) > 0.05 && best.line(1) > 0.05)) return null;
  return { a: at(markA, 0), b: at(markB, 1), kind: best.kind, distance: 1 / best.line(0.5), level: !!sight?.level, mixed: !!sight?.mixed, anchored: !!shot.anchor, slid: shot.slid, points: sight ? sight.count : front.length };
}

/**
 * How much the distances by sight must grow to agree with the phone's own flat surfaces, or null if they cannot say.
 * The slide gives the shape of things well but their overall size only as well as the phone knew its movement, which
 * is poor for far things and short slides. A detected surface sums up all tracking so far, so it is the better scale,
 * but only if most details lie on it: a floor behind the object must not count.
 */
export function scaleFromPlanes(shot) {
  const forward = [-shot.world[8], -shot.world[9], -shot.world[10]];
  const rays = shot.sight.map(({ at, depth }) => ({ depth, ray: sub(transformPoint(shot.world, through(shot.projection, at)), shot.position) }));
  let best = null;
  const seen = [];
  for (const { point, normal } of shot.planes) {
    const height = dot(normal, sub(point, shot.position));
    if (seen.some((s) => dot(s.normal, normal) > 0.999 && Math.abs(s.height - height) < 0.005)) continue;
    seen.push({ normal, height });
    const ratios = rays.map(({ ray, depth }) => height / dot(normal, ray) * dot(forward, ray) / depth).filter((r) => r > 0.88 && r < 1.14);
    for (const middle of ratios) {
      const near = ratios.filter((r) => Math.abs(r / middle - 1) < 0.02);
      if (!best || near.length > best.count) best = { count: near.length, scale: median(near) };
    }
  }
  return best && best.count >= 30 && best.count > 0.4 * rays.length ? best.scale : null;
}
