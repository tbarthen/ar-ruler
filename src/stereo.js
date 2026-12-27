// Measures distance by sight: finds the same details in pictures taken from different places
// and triangulates them. Needs only camera pictures and positions, not the phone's own depth map.
import { sideways, sub, mul, add, transformPoint } from './math.js';

// A view is { gray, width, height, projection, view, world, position }; gray is row by row from the top.
const R = 4; // patch radius in pixels
const SIDE = 2 * R + 1, AREA = SIDE * SIDE;
const NEAR = 0.14, FAR = 7; // metres
const MAX_VIEWS = 6;
const FAINTEST = 80; // weakest detail worth trying; matching rejects those that turn out to be noise
const CELL = 20; // at most one detail per square this size

/** Details worth matching: corner-like spots, spread over the picture. Returns [x, y] pixels. */
export function corners({ gray, width: w, height: h }, faintest = FAINTEST) {
  const strength = new Float32Array(w * h);
  const xx = new Float32Array(w * h), yy = new Float32Array(w * h), xy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, dx = gray[i + 1] - gray[i - 1], dy = gray[i + w] - gray[i - w];
    xx[i] = dx * dx; yy[i] = dy * dy; xy[i] = dx * dy;
  }
  const out = [], edge = R + 3;
  for (let y = edge; y < h - edge; y++) for (let x = edge; x < w - edge; x++) {
    let a = 0, b = 0, c = 0;
    for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) {
      const i = (y + v) * w + x + u;
      a += xx[i]; b += yy[i]; c += xy[i];
    }
    strength[y * w + x] = (a + b - Math.sqrt((a - b) ** 2 + 4 * c * c)) / 2;
  }
  for (let cy = edge; cy < h - edge; cy += CELL) for (let cx = edge; cx < w - edge; cx += CELL) {
    let best = faintest, at = null;
    for (let y = cy; y < Math.min(h - edge, cy + CELL); y++) for (let x = cx; x < Math.min(w - edge, cx + CELL); x++) {
      if (strength[y * w + x] > best) { best = strength[y * w + x]; at = [x, y]; }
    }
    if (at) out.push(at);
  }
  return out;
}

/** Views from places usefully far to the side, from a small step to a large one. */
export function chooseViews(main, views) {
  const far = views.map((v) => ({ v, base: sideways(main.world, v.position) }))
    .filter((f) => f.base > 0.012 && f.base < 0.8).sort((a, b) => a.base - b.base);
  if (far.length <= MAX_VIEWS) return far;
  return Array.from({ length: MAX_VIEWS }, (_, i) => far[Math.round(i * (far.length - 1) / (MAX_VIEWS - 1))]);
}

const toNdc = (view, x, y) => [(x + 0.5) / view.width * 2 - 1, 1 - (y + 0.5) / view.height * 2];

/** Returns [{ point, at, depth, score }]: details whose distance could be told, `at` in normalized device coordinates. */
export function triangulate(main, views, [nearest, farthest] = [NEAR, FAR]) {
  const chosen = chooseViews(main, views);
  if (!chosen.length) return [];
  const { projection: P, width: w, height: h, gray } = main;
  const focal = P[0] * w / 2;
  const widest = chosen.at(-1).base;
  const low = 1 / Math.min(FAR, farthest * 1.3), high = 1 / Math.max(NEAR, nearest / 1.3);
  const steps = Math.max(40, Math.min(320, Math.ceil(focal * widest * (high - low) / 0.9)));
  const inverse = (k) => low + (high - low) * k / steps;

  // For each other view: a detail seen along `ray` at depth 1/u appears at A * ray + u * B, before dividing.
  const others = chosen.map(({ v }) => {
    const M = v.view, W = main.world, Q = v.projection;
    const turn = (d) => {
      const g = [0, 1, 2].map((i) => W[i] * d[0] + W[i + 4] * d[1] + W[i + 8] * d[2]);
      return [0, 1, 2].map((i) => M[i] * g[0] + M[i + 4] * g[1] + M[i + 8] * g[2]);
    };
    const shift = transformPoint(M, main.position);
    const sx = v.width / 2, sy = v.height / 2;
    const place = (c, u, out) => {
      const x = c[0] + u * shift[0], y = c[1] + u * shift[1], z = -(c[2] + u * shift[2]);
      if (z < 0.05) return false;
      out[0] = (Q[0] * x / z - Q[8] + 1) * sx - 0.5;
      out[1] = (1 - Q[5] * y / z + Q[9]) * sy - 0.5;
      return true;
    };
    return { v, turn, place };
  });
  const ray = (x, y) => { const [a, b] = toNdc(main, x, y); return [(a + P[8]) / P[0], (b + P[9]) / P[5], -1]; };

  const patch = new Float32Array(AREA), other = new Float32Array(AREA);
  const c0 = [0, 0], cx = [0, 0], cy = [0, 0];

  const compare = (o, rays, u) => {
    if (!o.place(rays[0], u, c0) || !o.place(rays[1], u, cx) || !o.place(rays[2], u, cy)) return -2;
    const ax = (cx[0] - c0[0]) / R, ay = (cx[1] - c0[1]) / R, bx = (cy[0] - c0[0]) / R, by = (cy[1] - c0[1]) / R;
    const { gray: g, width: vw, height: vh } = o.v;
    let sum = 0, squares = 0, k = 0;
    for (let v = -R; v <= R; v++) for (let t = -R; t <= R; t++) {
      const x = c0[0] + ax * t + bx * v, y = c0[1] + ay * t + by * v;
      const xi = Math.floor(x), yi = Math.floor(y);
      if (xi < 0 || yi < 0 || xi >= vw - 1 || yi >= vh - 1) return -2;
      const fx = x - xi, fy = y - yi, i = yi * vw + xi;
      const s = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + vw] * (1 - fx) + g[i + vw + 1] * fx) * fy;
      other[k++] = s;
      sum += s;
      squares += s * s;
    }
    const spread = Math.sqrt(Math.max(1e-3, squares - sum * sum / AREA));
    let match = 0;
    for (let i = 0; i < AREA; i++) match += patch[i] * other[i];
    return match / spread;
  };

  const found = [];
  const scores = new Float32Array(steps + 1);
  for (const [x, y] of corners(main)) {
    let sum = 0, squares = 0, k = 0;
    for (let v = -R; v <= R; v++) for (let t = -R; t <= R; t++) { const s = gray[(y + v) * w + x + t]; patch[k++] = s; sum += s; squares += s * s; }
    const spread = Math.sqrt(Math.max(1e-3, squares - sum * sum / AREA));
    for (let i = 0; i < AREA; i++) patch[i] = (patch[i] - sum / AREA) / spread;
    const rays = [ray(x, y), ray(x + R, y), ray(x, y + R)];
    const turned = others.map((o) => rays.map(o.turn));
    // Average agreement over the views that show the spot, forgiving one that is blocked or blurred.
    const agreement = (u) => {
      const all = [];
      for (let j = 0; j < others.length; j++) { const s = compare(others[j], turned[j], u); if (s > -2) all.push(s); }
      if (all.length < Math.min(2, others.length)) return -1;
      all.sort((a, b) => b - a);
      const keep = all.length > 3 ? all.length - 1 : all.length;
      let t = 0;
      for (let j = 0; j < keep; j++) t += all[j];
      return t / keep;
    };
    let best = 0;
    for (let s = 0; s <= steps; s++) { scores[s] = agreement(inverse(s)); if (scores[s] > scores[best]) best = s; }
    if (scores[best] < 0.7 || best === 0 || best === steps) continue;
    // Repeated patterns, such as rows of keys, can match in several places. Then do not guess.
    let rival = -1;
    for (let s = 0; s <= steps; s++) if (Math.abs(s - best) > 4) rival = Math.max(rival, scores[s]);
    if (rival > scores[best] - 0.06) continue;
    let u = inverse(best), top = scores[best], step = (high - low) / steps;
    for (let pass = 0; pass < 4; pass++) {
      step /= 2;
      for (const c of [u - step, u + step]) { const s = agreement(c); if (s > top) { top = s; u = c; } }
    }
    const lo = agreement(u - step), hi = agreement(u + step), bend = lo - 2 * top + hi;
    if (bend < 0) u += step * Math.max(-0.5, Math.min(0.5, (lo - hi) / (2 * bend)));
    // How far the detail moves between views says how well its distance is known.
    if (focal * widest * u < 6) continue;
    const direction = sub(transformPoint(main.world, rays[0]), main.position);
    found.push({ point: add(main.position, mul(direction, 1 / u)), at: toNdc(main, x, y), depth: 1 / u, score: top });
  }
  return found;
}
