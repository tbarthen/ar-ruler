// Corrects where the phone thinks it was when each small picture was taken.
//
// Tracking is still settling in the first seconds: on a real phone, places reported 19 seconds before the shot
// were 3 cm off, though each short movement was right to a few percent. So this follows the same details from
// picture to picture, newest to oldest, and finds the path that lines them all up while keeping close to the
// phone's short movements, not its old positions (bundle adjustment with odometry between neighbours).
import { corners } from './stereo.js';
import { cross, norm } from './math.js';

const R = 4, SIDE = 2 * R + 1, AREA = SIDE * SIDE;
const MAX_VIEWS = 14, MAX_DETAILS = 200, ENOUGH = 12;
const APART = 0.008; // metres between the pictures used: closer ones show no distance
const SETTLED = 0.03; // metres of movement after which the overall distance is known
const PIXEL = 0.4; // expected error of a matched detail
// Expected error of one movement: a fixed part, a share of its length, and a part that grows with time.
const SHIFT = 0.001, SHARE = 0.03, DRIFT = 0.001; // metres, ratio, metres per root second
const TURN = 0.001, SWAY = 0.0015; // radians, radians per root second

/** Patches of 9 x 9 pixels, compared regardless of brightness and contrast. */
const patchAt = ({ gray, width }, x, y) => {
  const p = new Float32Array(AREA);
  let sum = 0, squares = 0, k = 0;
  for (let v = -R; v <= R; v++) for (let t = -R; t <= R; t++) { const s = gray[(y + v) * width + x + t]; p[k++] = s; sum += s; squares += s * s; }
  const spread = Math.sqrt(Math.max(1e-3, squares - sum * sum / AREA));
  for (let i = 0; i < AREA; i++) p[i] = (p[i] - sum / AREA) / spread;
  return p;
};
const turned = (M, [a, b, c]) => { // rotation by a small vector, applied to the rows of a camera rotation
  const l = Math.hypot(a, b, c);
  if (l < 1e-12) return M;
  const n = [a / l, b / l, c / l], s = Math.sin(l), k = 1 - Math.cos(l);
  return [0, 1, 2].map((j) => { const v = [M[0][j], M[1][j], M[2][j]], w = cross(n, v), d = n[0] * v[0] + n[1] * v[1] + n[2] * v[2];
    return v.map((x, i) => x + s * w[i] + k * (d * n[i] - x)); }).reduce((rows, column) => rows.map((r, i) => [...r, column[i]]), [[], [], []]);
};

/** Solves a x = b for a symmetric positive matrix, in place. */
function solve(a, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) for (let r = i + 1; r < n; r++) {
    const f = a[r][i] / a[i][i];
    if (!f) continue;
    for (let c = i; c < n; c++) a[r][c] -= f * a[i][c];
    b[r] -= f * b[i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) b[i] -= a[i][c] * b[c];
    b[i] /= a[i][i];
  }
  return b;
}

/** The pictures worth using, newest first: each taken a little apart from the one before. */
export function chooseSteps(main, views) {
  const steps = [];
  let from = main.position;
  for (const v of views.filter((o) => o.now < main.now).sort((a, b) => b.now - a.now)) {
    if (Math.hypot(...v.position.map((p, i) => p - from[i])) < APART) continue;
    steps.push(v);
    from = v.position;
  }
  return steps.length <= MAX_VIEWS ? steps
    : Array.from({ length: MAX_VIEWS }, (_, i) => steps[Math.round(i * (steps.length - 1) / (MAX_VIEWS - 1))]);
}

/**
 * Returns { views, range }: the views whose place could be corrected, with new `view`, `world` and `position`. Empty if too little detail.
 * `range` is the nearest and farthest detail in metres.
 */
export function correctPath(main, views) {
  const { projection: P, width: w, height: h, world: W } = main;
  const spots = corners(main);
  const stride = Math.max(1, spots.length / MAX_DETAILS);
  const details = Array.from({ length: Math.floor(spots.length / stride) }, (_, i) => spots[Math.floor(i * stride)]).map(([x, y]) => {
    const ray = (px, py) => { // direction in the room, one metre deep
      const a = ((px + 0.5) / w * 2 - 1 + P[8]) / P[0], b = (1 - (py + 0.5) / h * 2 + P[9]) / P[5];
      return [0, 1, 2].map((i) => W[i] * a + W[4 + i] * b - W[8 + i]);
    };
    return { patch: patchAt(main, x, y), rays: [ray(x, y), ray(x + R, y), ray(x, y + R)], u: 0, seen: [] };
  });
  if (details.length < ENOUGH) return { views: [] };

  const chosen = chooseSteps(main, views);
  const home = main.position;
  const placed = []; // { v, M, at, turn, shift }: corrected so far; turn and shift are the corrections

  const pose = (c) => ({ M: turned(c.M0, c.turn), at: c.v.position.map((p, i) => p + c.shift[i] - home[i]) });
  /** Pixel where a point at `ray / u` from home appears; false if behind the camera. */
  const place = (v, { M, at }, ray, u, out) => {
    const x = ray[0] - u * at[0], y = ray[1] - u * at[1], z = ray[2] - u * at[2];
    const depth = -(M[2][0] * x + M[2][1] * y + M[2][2] * z);
    if (depth < 0.02) return false;
    const Q = v.projection;
    out[0] = ((M[0][0] * x + M[0][1] * y + M[0][2] * z) * Q[0] / depth - Q[8] + 1) * v.width / 2 - 0.5;
    out[1] = (1 - (M[1][0] * x + M[1][1] * y + M[1][2] * z) * Q[5] / depth + Q[9]) * v.height / 2 - 0.5;
    return true;
  };
  const c0 = [0, 0], cx = [0, 0], cy = [0, 0];
  const compare = (d, v, p, u, sx, sy) => {
    if (!place(v, p, d.rays[0], u, c0) || !place(v, p, d.rays[1], u, cx) || !place(v, p, d.rays[2], u, cy)) return -2;
    const ax = (cx[0] - c0[0]) / R, ay = (cx[1] - c0[1]) / R, bx = (cy[0] - c0[0]) / R, by = (cy[1] - c0[1]) / R;
    const g = v.gray, vw = v.width, vh = v.height, reach = R * (Math.abs(ax) + Math.abs(bx)) + 1, tall = R * (Math.abs(ay) + Math.abs(by)) + 1;
    const mx = c0[0] + sx, my = c0[1] + sy;
    if (!(mx > reach && my > tall && mx < vw - 1 - reach && my < vh - 1 - tall)) return -2;
    let sum = 0, squares = 0, match = 0, k = 0;
    for (let q = -R; q <= R; q++) for (let t = -R; t <= R; t++) {
      const x = mx + ax * t + bx * q, y = my + ay * t + by * q;
      const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * vw + xi;
      const s = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + vw] * (1 - fx) + g[i + vw + 1] * fx) * fy;
      sum += s; squares += s * s; match += s * d.patch[k++];
    }
    return match / Math.sqrt(Math.max(1e-3, squares - sum * sum / AREA));
  };
  const follow = (d, v, p, u, sx, sy, reach) => {
    let best = 0.75, x = 0, y = 0, hit = false;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const s = compare(d, v, p, u, sx + dx, sy + dy);
      if (s > best) { best = s; x = dx; y = dy; hit = true; }
    }
    if (!hit || Math.max(Math.abs(x), Math.abs(y)) === reach) return null;
    const peak = (lo, hi) => { const bend = lo - 2 * best + hi; return bend < 0 && lo > -2 && hi > -2 ? (lo - hi) / (2 * bend) : 0; };
    x += sx; y += sy;
    const px = peak(compare(d, v, p, u, x - 1, y), compare(d, v, p, u, x + 1, y));
    const py = peak(compare(d, v, p, u, x, y - 1), compare(d, v, p, u, x, y + 1));
    place(v, p, d.rays[0], u, c0);
    return [c0[0] + x + px, c0[1] + y + py, best];
  };

  for (const v of chosen) {
    // Start from the last corrected place and the phone's movement since.
    const last = placed.at(-1);
    const c = { v, M0: [0, 1, 2].map((r) => [v.view[r], v.view[4 + r], v.view[8 + r]]), turn: [...(last?.turn ?? [0, 0, 0])], shift: [...(last?.shift ?? [0, 0, 0])] };
    const p = pose(c);
    const known = details.filter((d) => d.u);
    const base = Math.hypot(...p.at);
    // All details together tell roughly how far off that is: by a few pixels, and in overall distance.
    const some = (known.length ? known : details).filter((_, i, all) => i % Math.ceil(all.length / 50) === 0);
    const widest = Math.max(0, ...placed.map((o) => Math.hypot(...pose(o).at)));
    const open = widest < SETTLED; // the first pictures are too close together to tell the overall distance
    const depths = known.length ? (open ? [0.4, 0.5, 0.62, 0.77, 0.88, 1, 1.13, 1.3, 1.6, 2, 2.5] : [0.75, 0.87, 1, 1.15, 1.33]) : Array.from({ length: 28 }, (_, i) => 0.15 * 1.16 ** i);
    let best = { score: -1 };
    const vote = (k, sx, sy) => {
      let score = 0;
      for (const d of some) score += Math.max(0, compare(d, v, p, known.length ? d.u * k : k, sx, sy));
      if (score > best.score) best = { score, k, sx, sy };
    };
    for (const k of depths) for (let sy = -12; sy <= 12; sy += 3) for (let sx = -12; sx <= 12; sx += 3) vote(k, sx, sy);
    const { k, sx, sy } = best;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) vote(k, sx + dx, sy + dy);
    if (best.score / some.length < 0.35) continue;
    if (open && known.length) { for (const d of known) d.u *= best.k; best.k = 1; }
    for (const d of details) {
      let t = null;
      if (d.u) t = follow(d, v, p, d.u * best.k, best.sx, best.sy, 4);
      else {
        // Not placed yet: try all distances that would show a difference from this place.
        let top = null;
        const steps = known.length || base > 0.008 ? 24 : 1;
        for (let i = 0; i < steps; i++) {
          const u = steps === 1 ? best.k : 0.15 * 1.18 ** i;
          const s = compare(d, v, p, u, best.sx, best.sy);
          if (s > 0.6 && (!top || s > top.s)) top = { s, u };
        }
        for (const u of top ? [top.u] : []) t = follow(d, v, p, u, best.sx, best.sy, 4);
        if (t) d.u = known.length ? top.u : best.k;
      }
      if (t) d.seen.push([placed.length, t[0], t[1]]);
    }
    placed.push(c);
    adjust(placed, details, main, place, pose, 3);
  }
  adjust(placed, details, main, place, pose, 15);

  const inverse = details.filter((d) => d.seen.length > 1).map((d) => d.u).sort((a, b) => a - b);
  if (inverse.length < ENOUGH) return { views: [] };
  const good = placed.filter((c, i) => details.filter((d) => d.seen.some((s) => s[0] === i)).length >= ENOUGH).map((c) => {
    const { M, at } = pose(c), position = at.map((a, i) => a + home[i]);
    const back = [0, 1, 2].map((r) => -(M[r][0] * position[0] + M[r][1] * position[1] + M[r][2] * position[2]));
    return {
      ...c.v, position, moved: Math.hypot(...c.shift),
      view: [M[0][0], M[1][0], M[2][0], 0, M[0][1], M[1][1], M[2][1], 0, M[0][2], M[1][2], M[2][2], 0, ...back, 1],
      world: [...norm(M[0]), 0, ...norm(M[1]), 0, ...norm(M[2]), 0, ...position, 1],
    };
  });
  // If most pictures could not be lined up, the few that were may be lined up wrongly. Then do not guess.
  if (good.length < Math.max(3, chosen.length / 2)) return { views: [] };
  // Leave out the odd stray at either end.
  const pick = (share) => inverse[Math.floor(share * (inverse.length - 1))];
  return { views: good, range: [1 / pick(0.98), 1 / pick(0.02)] };
}

/** Finds the places and distances that line up all details best, then drops matches that still do not fit. */
function adjust(placed, details, main, place, pose, passes) {
  const n = placed.length, H = 1e-5;
  const q = [0, 0], r1 = [0, 0];
  // Movements between neighbours in time. The newest is linked to the picture being measured, which stays put.
  const links = placed.map((c, i) => {
    const next = placed[i - 1]?.v ?? main;
    const seconds = Math.max(0.03, (next.now - c.v.now) / 1000), length = Math.hypot(...c.v.position.map((p, k) => p - next.position[k]));
    return { shift: 1 / (SHIFT ** 2 + (SHARE * length) ** 2 + DRIFT ** 2 * seconds), turn: 1 / (TURN ** 2 + SWAY ** 2 * seconds) };
  });
  for (let pass = 0; pass < passes; pass++) {
    const A = Array.from({ length: 6 * n }, () => new Float64Array(6 * n)), b = new Float64Array(6 * n);
    links.forEach((link, i) => {
      for (let k = 0; k < 6; k++) {
        const weight = k < 3 ? link.turn : link.shift, value = (c) => (k < 3 ? c.turn[k] : c.shift[k - 3]);
        const a = 6 * i + k, e = a - 6, gap = value(placed[i]) - (i ? value(placed[i - 1]) : 0);
        A[a][a] += weight; b[a] -= weight * gap;
        if (i) { A[e][e] += weight; A[a][e] -= weight; A[e][a] -= weight; b[e] += weight * gap; }
      }
    });
    const now = placed.map(pose);
    const nudged = placed.map((c) => [0, 1, 2, 3, 4, 5].map((k) => {
      const t = { ...c, turn: [...c.turn], shift: [...c.shift] };
      if (k < 3) t.turn[k] += H; else t.shift[k - 3] += H;
      return pose(t);
    }));
    const back = details.map((d) => {
      if (!d.u || !d.seen.length) return null;
      let uu = 1e-4, ur = 0;
      const links2 = [];
      for (const [i, x, y] of d.seen) {
        const { v } = placed[i];
        if (!place(v, now[i], d.rays[0], d.u, q)) continue;
        const ex = x - q[0], ey = y - q[1], wt = PIXEL ** -2 / Math.max(1, Math.hypot(ex, ey) / (2 * PIXEL));
        const J = nudged[i].map((p) => { place(v, p, d.rays[0], d.u, r1); return [(r1[0] - q[0]) / H, (r1[1] - q[1]) / H]; });
        place(v, now[i], d.rays[0], d.u + H, r1);
        const U = [(r1[0] - q[0]) / H, (r1[1] - q[1]) / H];
        for (let a = 0; a < 6; a++) {
          for (let c = 0; c < 6; c++) A[6 * i + a][6 * i + c] += wt * (J[a][0] * J[c][0] + J[a][1] * J[c][1]);
          b[6 * i + a] += wt * (J[a][0] * ex + J[a][1] * ey);
          links2.push([6 * i + a, wt * (J[a][0] * U[0] + J[a][1] * U[1])]);
        }
        uu += wt * (U[0] ** 2 + U[1] ** 2);
        ur += wt * (U[0] * ex + U[1] * ey);
      }
      for (const [a, s] of links2) { b[a] -= s * ur / uu; for (const [c, t] of links2) A[a][c] -= s * t / uu; }
      return { uu, ur, links2 };
    });
    const step = solve(A, b);
    placed.forEach((c, i) => { for (let k = 0; k < 3; k++) { c.turn[k] += step[6 * i + k]; c.shift[k] += step[6 * i + 3 + k]; } });
    details.forEach((d, i) => {
      if (!back[i]) return;
      const { uu, ur, links2 } = back[i];
      const change = (ur - links2.reduce((t, [a, s]) => t + s * step[a], 0)) / uu;
      d.u = Math.min(8, Math.max(0.1, d.u + Math.max(-0.3 * d.u, Math.min(0.3 * d.u, change))));
    });
    if (step.every((s) => Math.abs(s) < 1e-6)) break;
  }
  const now = placed.map(pose);
  for (const d of details) {
    d.seen = d.seen.filter(([i, x, y]) => place(placed[i].v, now[i], d.rays[0], d.u, q) && Math.hypot(x - q[0], y - q[1]) < 1.5);
    if (!d.seen.length) d.u = 0;
  }
}
