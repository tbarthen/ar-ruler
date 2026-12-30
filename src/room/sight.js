// Where a photo of the room was taken, and what is where in it. Nothing is sent anywhere: the app looks for the lines
// that the room's own doors, windows and corners would draw, and for the outline of a piece of furniture round the place
// that was tapped. What comes out is a first try for a person to accept or put right (look.js).
// Places in a photo are pixels from its top left corner. The room is in inches, as in plan.js, with z up from the floor.
import { ITEMS, onWall, trimOf, wallLength } from './plan.js';

const { sin, cos, hypot, min, max, abs, PI } = Math;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// ---- the camera: { x, y, z, yaw, pitch, roll, f, w, h }, f in pixels. Yaw 0 looks at wall 2 and grows to the right. ----
export function camera(c) {
  const sy = sin(c.yaw), cy = cos(c.yaw), sp = sin(c.pitch), cp = cos(c.pitch), sr = sin(c.roll), cr = cos(c.roll);
  const F = [sy * cp, cy * cp, sp], R0 = [cy, -sy, 0], U0 = [-sy * sp, -cy * sp, cp];
  const R = R0.map((v, i) => v * cr + U0[i] * sr), U = U0.map((v, i) => v * cr - R0[i] * sr), at = [c.x, c.y, c.z];
  return {
    ...c, at,
    /** Where a place in the room is in the photo, or null if it is behind the camera. */
    see(p) { const d = [p[0] - at[0], p[1] - at[1], p[2] - at[2]], z = dot(d, F); return z < 2 ? null : [c.w / 2 + c.f * dot(d, R) / z, c.h / 2 - c.f * dot(d, U) / z]; },
    /** The line of sight through a place in the photo. */
    ray([u, v]) { const a = (u - c.w / 2) / c.f, b = (c.h / 2 - v) / c.f; return F.map((k, i) => k + R[i] * a + U[i] * b); },
  };
}
const along = (cam, d, t) => (t > 0 && t < 900 ? cam.at.map((v, i) => v + d[i] * t) : null);
/** Where a line of sight meets the level `z`, or null. */
export const onLevel = (cam, p, z = 0) => { const d = cam.ray(p); return along(cam, d, (z - cam.at[2]) / d[2]); };
/** Where it meets a wall: { along, up }, or null. */
export function onWallAt(cam, p, room, wall) {
  const d = cam.ray(p), k = wall % 2 ? 0 : 1, far = [0, room.size.w, room.size.d, 0][wall], q = along(cam, d, (far - cam.at[k]) / d[k]);
  return q && { along: wall % 2 ? q[1] : q[0], up: q[2] };
}
/** How high a line of sight passes a spot on the floor, seen as standing straight above it. */
export function above(cam, p, foot) { const d = cam.ray(p), flat = hypot(d[0], d[1]), away = hypot(foot[0] - cam.at[0], foot[1] - cam.at[1]); return flat < 0.05 ? null : cam.at[2] + d[2] * away / flat; }
/** What a tap hits first: { wall, along, up }, or { floor: [x, y] } if that is in the way. */
export function hit(cam, p, room) {
  const d = cam.ray(p), t = [d[1] < 0 ? -cam.at[1] / d[1] : Infinity, d[0] > 0 ? (room.size.w - cam.at[0]) / d[0] : Infinity, d[1] > 0 ? (room.size.d - cam.at[1]) / d[1] : Infinity, d[0] < 0 ? -cam.at[0] / d[0] : Infinity], wall = t.indexOf(min(...t));
  const s = onWallAt(cam, p, room, wall); if (s && s.up >= 0) return { wall, ...s }; const f = onLevel(cam, p); return f && { floor: [f[0], f[1]] };
}
/** Left to right as one faces a wall from inside: whether `along` grows that way. */
export const grows = (wall) => wall >= 2;
/** The four corners of an opening in the room, from its top left clockwise as one faces it. */
export function cornersOf(room, o) { const [a, b] = grows(o.wall) ? [o.at, o.at + o.width] : [o.at + o.width, o.at]; return [[a, o.top], [b, o.top], [b, o.bottom], [a, o.bottom]].map(([s, z]) => [...onWall(room, o.wall, s), z]); }

// ---- where a photo was taken, from things in it whose place in the room is known ----
/** Pixels of focal length for a photo w by h: from what the camera wrote in it (35 mm terms), else that of a usual phone. */
export const focal = (w, h, mm) => (mm || 25) / 43.27 * hypot(w, h);
const KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'f'], STEP = { x: 0.01, y: 0.01, z: 0.01, yaw: 1e-5, pitch: 1e-5, roll: 1e-5, f: 0.01, tall: 0.01 };
/**
 * The camera that sees each room place at its place in the photo: `pairs` [[place, [u, v], top]]. `sure`: whether `start.f` came
 * from the photo itself. Nobody measures how high a door is, so what is marked `top` may be a little higher or lower than the
 * room says: that comes out as `tall`, in inches. Returns { camera, off, tall }, with `off` in pixels, or null.
 */
export function solve(pairs, start, sure = false) {
  let c = { ...start, tall: 0 }; const all = [...KEYS, 'tall'], f0 = start.f, slack = (sure ? 0.03 : 0.12) * f0;
  const miss = (q) => { const cam = camera(q), r = []; for (const [p, [u, v], top] of pairs) { const s = cam.see(top ? [p[0], p[1], p[2] + q.tall] : p); r.push(...(s ? [s[0] - u, s[1] - v] : [1e4, 1e4])); } r.push((q.f - f0) / slack, q.roll / 0.12, q.tall / 1.5); return r; };
  let r = miss(c), sum = r.reduce((s, v) => s + v * v, 0), damp = 1e-3;
  for (let n = 0; n < 60; n++) {
    const J = all.map((k) => miss({ ...c, [k]: c[k] + STEP[k] }).map((v, j) => (v - r[j]) / STEP[k]));
    const A = J.map((a, i) => [...J.map((b, j) => a.reduce((s, v, m) => s + v * b[m], 0) * (i === j ? 1 + damp : 1)), -a.reduce((s, v, m) => s + v * r[m], 0)]), by = eliminate(A); if (!by) return null;
    const next = { ...c }; all.forEach((k, i) => { next[k] += by[i]; }); const r2 = miss(next), s2 = r2.reduce((s, v) => s + v * v, 0);
    if (s2 < sum) { const done = sum - s2 < 1e-9 * sum; c = next; r = r2; sum = s2; damp = max(1e-9, damp / 5); if (done) break; } else { damp *= 6; if (damp > 1e8) break; }
  }
  const m = 2 * pairs.length, off = Math.sqrt(r.slice(0, m).reduce((s, v) => s + v * v, 0) / m);
  return Number.isFinite(off) ? { camera: camera(c), off, tall: c.tall } : null;
}
function eliminate(M) {
  const n = M.length;
  for (let i = 0; i < n; i++) {
    let p = i; for (let k = i + 1; k < n; k++) if (abs(M[k][i]) > abs(M[p][i])) p = k; if (abs(M[p][i]) < 1e-14) return null; [M[i], M[p]] = [M[p], M[i]];
    for (let k = 0; k < n; k++) if (k !== i) { const s = M[k][i] / M[i][i]; if (s) for (let j = i; j <= n; j++) M[k][j] -= s * M[i][j]; }
  }
  return M.map((row, i) => row[n] / row[i]);
}
/** The camera from the four marked corners of one opening, tried from several places in the room. */
export function fromOpening(room, o, corners, { w, h, f, sure }) {
  const places = cornersOf(room, o), mid = o.at + o.width / 2, face = [PI, PI / 2, 0, -PI / 2][o.wall]; let best = null;
  for (const off of [60, 120]) for (const side of [-50, 0, 50]) {
    const [x, y] = onWall(room, o.wall, mid + side, off), got = solve(places.map((p, i) => [p, corners[i], i < 2]), { x, y, z: 60, yaw: face + (grows(o.wall) ? -1 : 1) * Math.atan2(side, off), pitch: 0, roll: 0, f, w, h }, sure);
    if (got && got.camera.z > 5 && got.camera.f > 0 && (!best || got.off < best.off)) best = got;
  }
  return best;
}

// ---- lines in a photo ----
const WAYS = 8; // directions that lines are sorted into
/** How far it is from anywhere to the nearest line of each direction. `data`: RGBA. The photo should be about 400 pixels wide here. */
export function linesIn({ data, width: w, height: h }) {
  const g = new Float32Array(w * h), gx = new Float32Array(w * h), gy = new Float32Array(w * h), size = new Float32Array(w * h);
  // The strongest of the three colors at each place, so that a line between two colors equally bright still counts.
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < w * h; i++) g[i] = Math.sqrt(data[i * 4 + c]); // dark corners of a room count too
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, a = g[i + 1 - w] + 2 * g[i + 1] + g[i + 1 + w] - g[i - 1 - w] - 2 * g[i - 1] - g[i - 1 + w], b = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1], s = hypot(a, b);
      if (s > size[i]) { size[i] = s; gx[i] = a; gy[i] = b; }
    }
  }
  const FAR = 1e3, away = Array.from({ length: WAYS }, () => new Float32Array(w * h).fill(FAR));
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, s = size[i]; if (s < 1.6) continue; const dx = Math.round(gx[i] / s), dy = Math.round(gy[i] / s); if (size[i + dx + dy * w] > s || size[i - dx - dy * w] >= s) continue;
    const way = ((Math.atan2(gx[i], -gy[i]) / PI * WAYS) % WAYS + WAYS) % WAYS, k = Math.floor(way); away[k][i] = 0; away[(k + 1) % WAYS][i] = 0;
  }
  for (const d of away) {
    for (let y = 1; y < h; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; d[i] = min(d[i], d[i - 1] + 1, d[i - w] + 1, d[i - w - 1] + 1.41, d[i - w + 1] + 1.41); }
    for (let y = h - 2; y >= 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; d[i] = min(d[i], d[i + 1] + 1, d[i + w] + 1, d[i + w + 1] + 1.41, d[i + w - 1] + 1.41); }
  }
  return { w, h, away };
}
/** How well a stretch between two places in the photo follows a line there: [sum of 0..1, number looked at]. `k`: photo to line pixels. */
function follows(lines, a, b, k, loose) {
  const { w, h, away } = lines, ax = a[0] * k, ay = a[1] * k, dx = b[0] * k - ax, dy = b[1] * k - ay, l = hypot(dx, dy); if (l < 3 || l > 40 * w) return [0, 0];
  const way = ((Math.atan2(dy, dx) / PI * WAYS) % WAYS + WAYS) % WAYS, d = away[Math.floor(way + 0.5) % WAYS], n = max(4, min(60, Math.round(l / 5))); let sum = 0, seen = 0;
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = (ax + dx * t) | 0, y = (ay + dy * t) | 0; if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue; seen++; const m = d[y * w + x] / loose; if (m < 3) sum += Math.exp(-m * m); }
  const share = l / n; return [sum * share, seen * share];
}

/** The lines a room draws: round its openings, with and without the trim, and where walls, ceiling and floor meet. */
function drawn(room) {
  const t = trimOf(room), { h } = room.size, out = [];
  for (const o of room.openings) {
    const rect = (g) => { const low = o.bottom > 0 ? o.bottom - g : 0, p = [[o.at - g, low], [o.at - g, o.top + g], [o.at + o.width + g, o.top + g], [o.at + o.width + g, low]].map(([s, z]) => [...onWall(room, o.wall, s), z]); return [[p[0], p[1]], [p[1], p[2]], [p[2], p[3]], ...(low > 0 ? [[p[3], p[0]]] : [])]; };
    for (const [a, b] of [...rect(0), ...rect(t)]) out.push({ a, b, of: o, worth: 1 });
  }
  for (const k of [0, 1, 2, 3]) { const L = wallLength(room, k), p = (s, z) => [...onWall(room, k, s), z]; out.push({ a: p(0, h), b: p(L, h), worth: 0.6 }, { a: p(0, 0), b: p(L, 0), worth: 0.3 }, { a: p(0, 0), b: p(0, h), worth: 0.6 }); }
  return out;
}
/**
 * Finds by itself where a photo of a known room was taken: the places from which the room's own lines fall on lines in the photo,
 * best first: [{ camera, opening, score }]. `score` is 0 to 1. `photo`: { w, h, f }. `tap` is on a door, closet or window; which one it is comes out as `opening`.
 */
export function findRoom(lines, room, { w, h, f, sure }, tap) {
  const holes = room.openings.map((o) => ({ o, c: cornersOf(room, o) }));
  /** The opening whose outline holds the tap, if enough of it is in the photo to know it by. */
  const under = (cam) => holes.find(({ c }) => { const p = c.map(cam.see); if (p.some((q) => !q)) return false; const side = p.map((q, i) => { const r = p[(i + 1) % 4]; return (r[0] - q[0]) * (tap[1] - q[1]) - (r[1] - q[1]) * (tap[0] - q[0]); }); return side.every((v) => v > 0) && p.filter(([u, v]) => u > -0.05 * w && v > -0.05 * h && u < 1.05 * w && v < 1.05 * h).length >= 3 && hypot(p[0][0] - p[2][0], p[0][1] - p[2][1]) > 0.15 * h; })?.o;
  const model = drawn(room), k = lines.w / w, { size } = room;
  const rate = (c, loose) => {
    const cam = camera(c), mine = under(cam); if (!mine) return 0; let got = 0, all = 0, own = 0, whole = 0;
    for (const s of model) { let a = s.a, b = s.b; const p = cam.see(a), q = cam.see(b); if (!p || !q) continue; const [v, n] = follows(lines, p, q, k, loose); got += v * s.worth; all += n * s.worth; if (s.of === mine) { own += v; whole += n; } }
    return all < 0.9 * lines.h || !whole ? 0 : (got / all + own / whole) / 2 * min(1, 0.4 + 0.12 * all / lines.h); // a view with little of the room in it proves nothing
  };
  let list = [];
  for (let x = 14; x < size.w - 6; x += max(14, size.w / 11)) for (let y = 14; y < size.d - 6; y += max(14, size.d / 11)) for (const z of [48, 60, 70]) for (let a = 0; a < 24; a++) for (const pitch of [-0.3, -0.15, 0, 0.12]) { const c = { x, y, z, yaw: a * PI / 12, pitch, roll: 0, f, w, h }, s = rate(c, 7); if (s > 0) list.push({ c, s }); }
  const wide = { x: 7, y: 7, z: 6, yaw: 0.07, pitch: 0.06, roll: 0.02, f: sure ? 0 : f * 0.04 };
  // One thing at a time, and those together that look nearly alike in a photo: higher and looking down, aside and turned, farther and zoomed.
  const steps = (c) => [...KEYS.map((key) => ({ [key]: wide[key] })), ...[60, 110, 170].flatMap((far) => { const n = wide.x; return [{ z: n, pitch: -n / far }, { x: cos(c.yaw) * n, y: -sin(c.yaw) * n, yaw: -n / far }, { x: -sin(c.yaw) * n, y: -cos(c.yaw) * n, f: n / far * c.f }]; }), { x: -sin(c.yaw) * wide.x, y: -cos(c.yaw) * wide.x }, { x: cos(c.yaw) * wide.x, y: -sin(c.yaw) * wide.x }];
  const climb = (o, loose, grow, rounds) => { let { c } = o, s = rate(c, loose), g = grow; for (let n = 0; n < rounds; n++) { let better = false; for (const by of steps(c)) for (const dir of [1, -1]) { const next = { ...c }; for (const key in by) next[key] += dir * by[key] * g; if (abs(next.f / f - 1) > (sure ? 0.04 : 0.15)) continue; if (next.x < 2 || next.y < 2 || next.x > size.w - 2 || next.y > size.d - 2 || next.z < 20 || next.z > size.h - 4 || abs(next.roll) > 0.12) continue; const v = rate(next, loose); if (v > s) { s = v; c = next; better = true; } } if (!better) g /= 2; } return { c, s }; };
  const apart = (l, n) => l.sort((a, b) => b.s - a.s).reduce((o, q) => (o.length < n && !o.some((p) => hypot(p.c.x - q.c.x, p.c.y - q.c.y) < 10 && abs(sin((p.c.yaw - q.c.yaw) / 2)) < 0.06) ? [...o, q] : o), []);
  list = apart(list, 60).map((o) => climb(o, 6, 1, 14)); list = apart(list, 16).map((o) => climb(o, 3, 0.6, 24)); list = apart(list, 6).map((o) => climb(o, 1.6, 0.4, 40));
  return list.sort((a, b) => b.s - a.s).map(({ c, s }) => { const cam = camera(c); return { camera: cam, opening: under(cam), score: s }; });
}

/** The four corners of an opening, each moved a little so that the sides between them lie on the lines there. What else is guessed about the room no longer counts then. */
export function snug(lines, room, o, corners, w, within = 0.045) {
  const k = lines.w / w, zoom = max(1, lines.w / 400), start = corners, far = within * w, t = trimOf(room), tx = t / o.width, ty = t / (o.top - o.bottom), whole = o.bottom > 0;
  // The trim has an outer edge too. Only the right way in between do both show, so the one isn't taken for the other.
  const outer = ([a, b, c, d]) => { const out = (p, q, r, low) => [0, 1].map((i) => p[i] + (p[i] - q[i]) * tx + (low ? 0 : (p[i] - r[i]) * ty)); return [out(a, b, d), out(b, a, c), out(c, d, b, !whole), out(d, c, a, !whole)]; };
  const rate = (c, loose) => { let v = 0; const e = outer(c), side = (l, i, worth) => { const [got, n] = follows(lines, l[i], l[(i + 1) % 4], k, loose); v += worth * (n ? got / n : 0.4); }; for (let i = 0; i < 4; i++) { side(c, i, i === 2 ? 0.7 : 1); if (i !== 2 || whole) side(e, i, 0.8); } return v - 0.5 * c.reduce((s, p, i) => s + hypot(p[0] - start[i][0], p[1] - start[i][1]), 0) / (4 * far); };
  let c = corners.map((p) => [...p]);
  for (const loose of zoom > 1 ? [2.5 * zoom, 1.2 * zoom, 1.5] : [2.5, 1.2]) {
    let v = rate(c, loose);
    for (let g = far / 2; g > 0.25 / k; g /= 2) for (let n = 0; n < 6; n++) {
      let better = false; // one corner, or a whole side
      for (const set of [[0], [1], [2], [3], [0, 1], [1, 2], [2, 3], [3, 0]]) for (const [dx, dy] of [[g, 0], [-g, 0], [0, g], [0, -g]]) { const next = c.map((p, i) => (set.includes(i) ? [p[0] + dx, p[1] + dy] : p)); if (next.some((p, i) => hypot(p[0] - start[i][0], p[1] - start[i][1]) > far)) continue; const q = rate(next, loose); if (q > v) { v = q; c = next; better = true; } }
      if (!better) break;
    }
  }
  return { corners: c, fit: rate(c, 1.5 * zoom) / (whole ? 7.7 : 6.1) };
}
/** Where a photo was taken, best first, as { opening, corners, score }: found roughly in `lines`, then set on the finer lines in `fine`. */
export function findDoor(lines, fine, room, photo, tap) {
  return findRoom(lines, room, photo, tap).map(({ opening, camera: cam, score }) => { const { corners, fit } = snug(fine, room, opening, cornersOf(room, opening).map((p) => cam.see(p)), photo.w); return { opening, corners, score: score + fit }; }).sort((a, b) => b.score - a.score);
}

/** The upright line on a wall nearest to `at` that shows between two heights, as a place along it; `at` itself if there is none. */
export function edgeNear(lines, cam, room, wall, at, z0, z1, { within = 5, trim = 0 } = {}) {
  const k = lines.w / cam.w, wide = 1.3 * Math.sqrt(max(1, lines.w / 400)), on = (s) => { const [a, b] = [z0, z1].map((z) => cam.see([...onWall(room, wall, s), z])); if (!a || !b) return 0; const [v, n] = follows(lines, a, b, k, wide); return n ? v / n : 0; };
  let best = at, most = 0;
  for (let s = -within; s <= within; s += 0.25) { const edge = on(at + s), good = edge - 0.04 * abs(s) + (trim ? 0.8 * max(...[-0.4, 0, 0.4].map((e) => on(at + s + trim + e))) : 0); if (edge > 0.45 && good > most) { most = good; best = at + s; } }
  return best;
}

// ---- a piece of furniture round a tapped place ----
/** A piece: `turn` is the wall its back is to, x, y the middle of its back edge, as in plan.js. Its corners seen from its front: front left, front right, back right, back left. */
export function feetOf({ x, y, turn, w, d }) {
  const [ix, iy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][turn], [rx, ry] = [iy, -ix].map((v) => -v), at = (s, o) => [x + rx * s * w / 2 + ix * o, y + ry * s * w / 2 + iy * o]; // right as one faces its front
  return [at(-1, d), at(1, d), at(1, 0), at(-1, 0)];
}
/**
 * The box of a piece of furniture of about the size `guess` { w, d, h } round the tapped place, by the lines round it:
 * { x, y, turn, w, d, h, score }. `box`: [x0, y0, x1, y1] in the photo, if something has already seen how far it reaches.
 */
export function findPiece(lines, cam, room, tap, guess, box = null) {
  const k = lines.w / cam.w, zoom = max(1, lines.w / 400), { size } = room;
  const rate = (p, loose) => {
    const f = feetOf(p), low = f.map((q) => cam.see([...q, 0])), top = f.map((q) => cam.see([...q, p.h])); if ([...low, ...top].some((q) => !q)) return -1;
    const eye = cam.at, seen = f.map((a, i) => { const b = f[(i + 1) % 4], n = [b[1] - a[1], a[0] - b[0]], mid = [(f[0][0] + f[2][0]) / 2, (f[0][1] + f[2][1]) / 2], out = Math.sign((a[0] - mid[0]) * n[0] + (a[1] - mid[1]) * n[1]); return out * ((eye[0] - a[0]) * n[0] + (eye[1] - a[1]) * n[1]) > 0; });
    if (!seen.some(Boolean)) return -1; const over = eye[2] > p.h; let got = 0, all = 0;
    const add = (a, b, worth) => { const [v, n] = follows(lines, a, b, k, loose); got += v * worth; all += n * worth; };
    seen.forEach((s, i) => { const j = (i + 1) % 4; if (s) { add(low[i], low[j], 0.8); } if (s || over) add(top[i], top[j], 1); if (s || seen[(i + 3) % 4]) add(low[i], top[i], 1.2); });
    if (!all) return -1; let v = got / all;
    // Far from the usual size, off the wall behind it, or not where it was tapped or seen: possible, but it takes better lines.
    v -= 0.10 * (abs(Math.log(p.w / guess.w)) + abs(Math.log(p.h / guess.h)) + abs(Math.log(p.d / guess.d)));
    const gap = [p.y, size.w - p.x, size.d - p.y, p.x][p.turn]; v -= 0.12 * min(1, max(0, gap - 2) / 20);
    const u = [...low, ...top], x0 = min(...u.map((q) => q[0])), x1 = max(...u.map((q) => q[0])), y0 = min(...u.map((q) => q[1])), y1 = max(...u.map((q) => q[1]));
    if (tap[0] < x0 || tap[0] > x1 || tap[1] < y0 || tap[1] > y1) v -= 0.5;
    if (box) v -= 1.2 * (abs(x0 - box[0]) + abs(x1 - box[2]) + abs(y0 - box[1]) + abs(y1 - box[3])) / (box[2] - box[0] + box[3] - box[1]);
    return v;
  };
  const fits = (p) => { const f = feetOf(p); return f.every(([x, y]) => x > -1.5 && y > -1.5 && x < size.w + 1.5 && y < size.d + 1.5) && p.w > 6 && p.d > 3 && p.h > 4 && p.h < size.h && p.w < 120 && p.d < 110; };
  let list = [];
  for (let turn = 0; turn < 4; turn++) for (let s = 6; s < wallLength(room, turn); s += 4) for (const off of [0.5, 5, 12, 24, 40, 60]) {
    const [x, y] = onWall(room, turn, s, off); for (const [a, b] of [[1, 1], [0.8, 1], [1.25, 1], [1, 0.85], [1, 1.2]]) { const p = { x, y, turn, w: guess.w * a, d: guess.d, h: guess.h * b }; if (fits(p)) { const v = rate(p, 5 * zoom); if (v > 0) list.push({ p, v }); } }
  }
  const apart = (l, n) => l.sort((a, b) => b.v - a.v).reduce((o, q) => (o.length < n && !o.some((r) => r.p.turn === q.p.turn && hypot(r.p.x - q.p.x, r.p.y - q.p.y) < 5) ? [...o, q] : o), []);
  const MOVES = [[1, 0, 0, 0, 0], [0, 1, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1], [0.5, 0, 1, 0, 0], [-0.5, 0, 1, 0, 0]]; // along, off, wide, deep, high; the last two move one side only
  const climb = ({ p, v }, loose, grow, rounds) => {
    v = rate(p, loose); let g = grow; const [ix, iy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][p.turn];
    for (let n = 0; n < rounds; n++) { let better = false; for (const m of MOVES) for (const s of [g, -g]) { const next = { ...p, x: p.x + (abs(iy) * m[0] + ix * m[1]) * s, y: p.y + (abs(ix) * m[0] + iy * m[1]) * s, w: p.w + m[2] * s, d: p.d + m[3] * s, h: p.h + m[4] * s }; if (!fits(next)) continue; const q = rate(next, loose); if (q > v) { v = q; p = next; better = true; } } if (!better) g /= 2; if (g < 0.1) break; }
    return { p, v };
  };
  list = apart(list, 24).map((o) => climb(o, 4 * zoom, 4, 14)); list = apart(list, 6).map((o) => climb(o, 2 * zoom, 1.5, 24)); list = apart(list, 2).map((o) => climb(o, 1.3 * Math.sqrt(zoom), 0.5, 30));
  const best = list.sort((a, b) => b.v - a.v)[0]; return best ? { ...best.p, score: best.v } : null;
}
/** A piece of the usual size where it was tapped, for when no lines round it can be made out. */
export function placedAt(cam, room, tap, kind) {
  const { w, d, h } = ITEMS[kind], f = onLevel(cam, tap), [x, y] = f ?? [room.size.w / 2, room.size.d / 2], turn = [0, 1, 2, 3].sort((a, b) => [y, room.size.w - x, room.size.d - y, x][a] - [y, room.size.w - x, room.size.d - y, x][b])[0];
  const L = wallLength(room, turn), s = max(w / 2, min(L - w / 2, turn % 2 ? y : x)), [px, py] = onWall(room, turn, s, 0.5); return { x: px, y: py, turn, w, d, h, score: 0 };
}
