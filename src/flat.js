// Lengths on a flat surface in a photo that was already taken. Two ways to know the surface:
//   fromShot   the photo was taken by this app and still has its camera data
//   fromKnown  any photo, once the four corners of something of known size on that surface are marked
// Places in a photo are [x, y] from 0 to 1, from its top left corner. Lengths are in metres.
import { sub, add, mul, dot, len, dist, sideways, transformPoint } from './math.js';
import { through } from './surface.js';
import { ScaleCalibration, tolerance } from './accuracy.js';

const cross2 = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Solves A x = b by elimination, or null. */
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) {
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Whether four corners, in order, go round without crossing or folding, and enclose something. */
export function goesRound(corners) {
  const turns = corners.map((p, i) => cross2(p, corners[(i + 1) % 4], corners[(i + 2) % 4]));
  return turns.every((t) => t > 1e-5);
}

function onto(corners, w, h) {
  const A = [], b = [];
  [[0, 0], [w, 0], [w, h], [0, h]].forEach(([X, Y], i) => {
    const [x, y] = corners[i];
    A.push([x, y, 1, 0, 0, 0, -X * x, -X * y], [0, 0, 0, x, y, 1, -Y * x, -Y * y]);
    b.push(X, Y);
  });
  const m = solve(A, b);
  return m && (([x, y]) => { const d = m[6] * x + m[7] * y + 1; return d > 1e-6 ? [(m[0] * x + m[1] * y + m[2]) / d, (m[3] * x + m[4] * y + m[5]) / d] : null; });
}

/**
 * corners: of something flat, from its top left one clockwise.
 * Returns measure(a, b, ends, set) => { length, tolerance } | null; `ends` and `set` say how far off each end and corner may be, as [x, y] parts of the photo.
 */
export function fromKnown(corners, w, h) {
  if (!goesRound(corners) || !(w > 0 && h > 0)) return null;
  const length = (c, a, b) => { const put = onto(c, w, h), p = put?.(a), q = put?.(b); return p && q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : NaN; };
  return (a, b, ends, set) => {
    const value = length(corners, a, b);
    if (!Number.isFinite(value)) return null;
    // Every mark may be a little off, each on its own. Corners close together make for a poor yardstick, and this shows it.
    const slips = [...set, ...ends];
    let sum = (0.004 * value) ** 2; // the lens, and a thing not quite flat against the wall
    [...corners, a, b].forEach((p, i, all) => [0, 1].forEach((k) => {
      const moved = all.map((q, j) => (j === i ? q.map((v, n) => v + (n === k ? slips[i][k] : 0)) : q));
      const other = length(moved.slice(0, 4), moved[4], moved[5]);
      sum += (other - value) ** 2;
    }));
    return Number.isFinite(sum) ? { length: value, tolerance: 2 * Math.sqrt(sum) } : null;
  };
}

/** The camera data of a photo saved by this app, as `fromShot` needs it, or null if it can't be measured. */
export function shotOf(meta) {
  const e = meta?.evidence, c = meta?.camera;
  if (!c?.projectionMatrix || !c.viewMatrix || !e?.sight) return null;
  const v = c.viewMatrix, world = [v[0], v[4], v[8], 0, v[1], v[5], v[9], 0, v[2], v[6], v[10], 0, 0, 0, 0, 1];
  const position = [0, 1, 2].map((i) => -(v[i * 4] * v[12] + v[i * 4 + 1] * v[13] + v[i * 4 + 2] * v[14]));
  position.forEach((p, i) => { world[12 + i] = p; });
  const sight = e.sight.map(([x, y, depth]) => ({ at: [x, y], depth }));
  const slid = Math.max(0, ...(e.positions ?? []).map((p) => sideways(world, p)));
  return { projection: c.projectionMatrix, world, position, up: meta.up ?? [0, 1], scale: meta.scale ?? 1, sight, planes: (e.planes ?? []).map(([, point, normal]) => ({ point, normal })), anchored: !!e.anchor, slid };
}

/** From a place in the saved photo, which is turned the way the phone was held, to where that was on the camera's own picture. */
export const toScreen = ([ux, uy], [x, y]) => { const r = 2 * x - 1, t = 1 - 2 * y; return [r * uy + t * ux, -r * ux + t * uy]; };

/**
 * The flat surface around two marks. A small gap has too few details of its own, so what surrounds it counts too,
 * the nearer the more. On a flat surface 1/depth = m . ray, with the ray one metre deep, which makes this linear.
 */
function surfaceAround(shot, a, b) {
  const ray = (at) => sub(transformPoint(shot.world, through(shot.projection, at)), shot.position);
  const flat = ([x, y]) => [x / shot.projection[0], y / shot.projection[5]];
  const A = flat(a), B = flat(b), step = [B[0] - A[0], B[1] - A[1]], long = Math.hypot(...step), reach = Math.max(0.12, long * 0.5);
  const use = shot.sight.map(({ at, depth }) => {
    const p = flat(at), t = Math.max(0, Math.min(1, ((p[0] - A[0]) * step[0] + (p[1] - A[1]) * step[1]) / (long ** 2 || 1)));
    const away = Math.hypot(p[0] - A[0] - t * step[0], p[1] - A[1] - t * step[1]);
    return { r: ray(at), u: 1 / depth, away, weight: 1 / (1 + (away / reach) ** 2) };
  }).filter((s) => s.away < 5 * reach && s.u > 0 && Number.isFinite(s.u));
  if (use.length < 10) return null;
  const share = (list) => list.reduce((n, s) => n + s.weight, 0);
  const on = (m, list, slack = 0.012) => list.filter((s) => Math.abs(dot(m, s.r) - s.u) < slack * s.u);
  let seed = 7;
  const pick = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const search = (list) => {
    let best = null;
    const judge = (m) => { if (!m || !m.every(Number.isFinite)) return; const inliers = on(m, list), weight = share(inliers); if (!best || weight > best.weight) best = { inliers, weight }; };
    for (const { point, normal } of shot.planes) { const h = dot(normal, sub(point, shot.position)); if (Math.abs(h) > 0.05) judge(mul(normal, 1 / h)); }
    for (let i = 0; i < 600 && list.length >= 8; i++) { const s = [0, 1, 2].map(() => list[pick(list.length)]); if (new Set(s).size === 3) judge(solve(s.map((o) => o.r), s.map((o) => o.u))); }
    return best && best.inliers.length >= 8 ? best : null;
  };
  // Least squares over some of the three directions; leaving out "up" makes an upright surface, only "up" a level one.
  const fit = (list, axes) => {
    const M = axes.map((i) => axes.map((j) => list.reduce((n, s) => n + s.weight * s.r[i] * s.r[j], i === j ? 1e-9 : 0)));
    const part = solve(M, axes.map((i) => list.reduce((n, s) => n + s.weight * s.r[i] * s.u, 0)));
    return part && [0, 1, 2].map((i) => (axes.includes(i) ? part[axes.indexOf(i)] : 0));
  };
  const first = search(use);
  if (!first) return null;
  const second = search(use.filter((s) => !first.inliers.includes(s)));
  let m = fit(first.inliers, [0, 1, 2]);
  if (!m) return null;
  // Walls stand upright and floors lie level. Gravity knows that better than a few details can.
  const steep = Math.abs(m[1]) / len(m), axes = steep < 0.2 ? [0, 2] : steep > 0.98 ? [1] : null;
  if (axes) { const straight = fit(first.inliers, axes); if (straight && share(on(straight, first.inliers, 0.02)) > 0.8 * first.weight) m = straight; }
  // Two things at different distances share this place, and nothing says which one is meant.
  const middle = ray([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), other = second && fit(second.inliers, [0, 1, 2]);
  const mixed = !!other && second.weight > 0.6 * first.weight && Math.abs(dot(other, middle) / dot(m, middle) - 1) > 0.05;
  return { depth: (at) => 1 / dot(m, ray(at)), ray, count: first.inliers.length, mixed };
}

/** Like `fromKnown`, for a photo of this app. The result has `unsure` too, when things at different distances meet at the marks. */
export function fromShot(shot) {
  const calibration = new ScaleCalibration();
  return (a, b, ends) => {
    const place = (p) => toScreen(shot.up, p), [p, q] = [place(a), place(b)], surface = surfaceAround(shot, p, q);
    if (!surface) return null;
    const length = (from, to) => {
      const ends = [from, to].map((at) => { const d = surface.depth(at); return d > 0.1 && d < 12 ? add(shot.position, mul(surface.ray(at), d)) : null; });
      return ends[0] && ends[1] ? dist(...ends) * shot.scale : NaN;
    };
    const value = length(p, q);
    if (!Number.isFinite(value) || value < 1e-4) return null;
    const distance = surface.depth([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
    let sum = tolerance(value, { kind: 'sight', distance, anchored: shot.anchored, slid: shot.slid }, calibration) ** 2;
    ends.forEach((slip, i) => [0, 1].forEach((k) => {
      const moved = [a, b].map((v, j) => place(v.map((n, m) => (j === i && m === k ? n + slip[k] : n)))), other = length(...moved);
      if (Number.isFinite(other)) sum += (2 * (other - value)) ** 2;
    }));
    return { length: value, tolerance: Math.sqrt(sum), unsure: surface.mixed };
  };
}

/** The measurement data this app put in a JPEG when it saved it, or null. Other apps may have taken it out. */
export async function metaIn(file) {
  const d = new Uint8Array(await file.slice(0, 400000).arrayBuffer());
  if (d[0] !== 0xff || d[1] !== 0xd8) return null;
  for (let at = 2; at + 4 < d.length && d[at] === 0xff && d[at + 1] !== 0xda;) {
    const size = d[at + 2] * 256 + d[at + 3];
    if (d[at + 1] === 0xfe && d[at + 4] === 0x7b) try { const meta = JSON.parse(new TextDecoder().decode(d.subarray(at + 4, at + 2 + size))); if (meta.camera) return meta; } catch { /* some other comment */ }
    if (size < 2) break;
    at += 2 + size;
  }
  return null;
}
