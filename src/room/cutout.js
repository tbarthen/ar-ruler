// Turning a photo of a picture, hanging or rug into just the thing itself: finding it on a plain background, following its edge,
// fringe and all, and straightening it when the photo was taken at an angle. Works on plain RGBA data, so it can be tested without a screen.
// Corners are [x, y] from 0 to 1, from the top left one clockwise.

const lin = Float32Array.from({ length: 256 }, (_, v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** Oklab for every dot, as three numbers each. */
function labs(data, n) {
  const out = new Float32Array(n * 3);
  for (let i = 0, o = 0; i < n; i++, o += 3) {
    const r = lin[data[i * 4]], g = lin[data[i * 4 + 1]], b = lin[data[i * 4 + 2]], l = Math.cbrt(0.4122215 * r + 0.5363325 * g + 0.0514460 * b), m = Math.cbrt(0.2119035 * r + 0.6806995 * g + 0.1073970 * b), s = Math.cbrt(0.0883025 * r + 0.2817188 * g + 0.6299787 * b);
    out[o] = 0.2104543 * l + 0.7936178 * m - 0.0040721 * s; out[o + 1] = 1.9779985 * l - 2.4285922 * m + 0.4505937 * s; out[o + 2] = 0.0259040 * l + 0.7827718 * m - 0.8086758 * s;
  }
  return out;
}

/**
 * The thing in a photo with a plain background: { mask, box, corners, straight }, or null when the background isn't plain, or nothing
 * stands out from it. `mask` has 1 for every dot of the thing. `corners` are where to crop: its own four corners if it has them
 * (`straight` is then false when it was seen at an angle), or else the box around it.
 */
export function findPiece(data, w, h) {
  const n = w * h; if (w < 16 || h < 16) return null;
  let clear = 0; for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 128) clear++;
  const mask = new Uint8Array(n).fill(1);
  if (clear > n * 0.02) { for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 128) mask[i] = 0; } // it was cut out already
  else if (!flood(labs(data, n), mask, w, h)) return null;
  keepLarge(mask, w, h);
  let count = 0, x0 = w, x1 = -1, y0 = h, y1 = -1; const ends = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => ({ a, b, best: Infinity, at: [0, 0] }));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { count++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (const e of ends) { const s = e.a * x + e.b * y; if (s < e.best) { e.best = s; e.at = [x, y]; } } }
  if (count < n * 0.03 || count > n * 0.985) return null;
  const box = [[x0 / w, y0 / h], [(x1 + 1) / w, y0 / h], [(x1 + 1) / w, (y1 + 1) / h], [x0 / w, (y1 + 1) / h]], own = ends.map((e) => [(e.at[0] + (e.a < 0 ? 1 : 0)) / w, (e.at[1] + (e.b < 0 ? 1 : 0)) / h]);
  const area = own.reduce((t, p, i) => { const q = own[(i + 1) % 4]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) / 2 * n, four = count / area > 0.94 && count / area < 1.04; // as much inside its corners as there is of it
  const off = Math.max(...own.map((p, i) => Math.hypot((p[0] - box[i][0]) * w, (p[1] - box[i][1]) * h))), straight = !four || off < 0.012 * Math.max(w, h);
  return { mask, box, corners: straight ? box : own, straight };
}
/** Marks the background, from the rim inwards: whatever is the rim's color, and soft shadows on it. False if there is no one color all round. */
function flood(lab, mask, w, h) {
  const rim = []; for (let x = 0; x < w; x++) rim.push(x, (h - 1) * w + x, w + x, (h - 2) * w + x); for (let y = 2; y < h - 2; y++) rim.push(y * w, y * w + w - 1, y * w + 1, y * w + w - 2);
  const far = (i, c) => Math.hypot(0.8 * (lab[i * 3] - c[0]), lab[i * 3 + 1] - c[1], lab[i * 3 + 2] - c[2]), mid = (k) => { const v = rim.map((i) => lab[i * 3 + k]).sort((a, b) => a - b); return v[v.length >> 1]; }, back = [mid(0), mid(1), mid(2)];
  const like = rim.filter((i) => far(i, back) < 0.05); if (like.length < rim.length * 0.72) return false;
  const noise = Math.sqrt(like.reduce((t, i) => t + far(i, back) ** 2, 0) / like.length), near = Math.max(0.022, Math.min(0.06, noise * 3.2));
  const queue = new Int32Array(w * h); let head = 0, tail = 0; for (const i of rim) if (mask[i] && far(i, back) < near) { mask[i] = 0; queue[tail++] = i; }
  while (head < tail) {
    const i = queue[head++], x = i % w, y = (i / w) | 0;
    for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, y > 0], [i + w, y < h - 1]]) {
      if (!ok || !mask[j]) continue; const d = far(j, back);
      if (d >= near) { // a soft shadow: a little darker than the background, in its color, and it comes on slowly
        const dark = back[0] - lab[j * 3]; if (dark < 0 || dark > 0.17 || Math.hypot(lab[j * 3 + 1] - back[1], lab[j * 3 + 2] - back[2]) > 0.012 || Math.abs(lab[j * 3] - lab[i * 3]) > 0.009) continue;
      }
      mask[j] = 0; queue[tail++] = j;
    }
  }
  return true;
}
/** Leaves out specks: only the largest part and what is not much smaller stays. */
function keepLarge(mask, w, h) {
  const part = new Int32Array(w * h), queue = new Int32Array(w * h), sizes = [0]; let id = 0;
  for (let s = 0; s < w * h; s++) if (mask[s] && !part[s]) {
    let head = 0, tail = 0; part[s] = ++id; queue[tail++] = s;
    while (head < tail) { const i = queue[head++], x = i % w, y = (i / w) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, j = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && mask[j] && !part[j]) { part[j] = id; queue[tail++] = j; } } }
    sizes.push(tail);
  }
  const most = Math.max(...sizes); for (let i = 0; i < w * h; i++) if (mask[i] && sizes[part[i]] < Math.max(12, most * 0.004)) mask[i] = 0;
}
/** Puts a mask in the picture's alpha. Dots at the edge that are half background take the thing's color or go, so no pale line stays round it. */
export function cutOut(data, mask, w, h) {
  const out = new Uint8ClampedArray(data), R = 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!mask[i]) { out[i * 4 + 3] = 0; continue; } out[i * 4 + 3] = 255;
    let n = 0, r = 0, g = 0, b = 0; const x0 = Math.max(0, x - R), x1 = Math.min(w - 1, x + R), y0 = Math.max(0, y - R), y1 = Math.min(h - 1, y + R);
    for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) { const j = Y * w + X; if (!mask[j] && data[j * 4 + 3] > 127) { n++; r += data[j * 4]; g += data[j * 4 + 1]; b += data[j * 4 + 2]; } }
    if (!n) continue; r /= n; g /= n; b /= n; const far = (j) => Math.abs(data[j * 4] - r) + Math.abs(data[j * 4 + 1] - g) + Math.abs(data[j * 4 + 2] - b);
    let best = i, most = far(i); for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) { const j = Y * w + X; if (mask[j]) { const f = far(j); if (f > most) { most = f; best = j; } } }
    const share = far(i) / Math.max(1, most); if (share < 0.45 && most > 40) out[i * 4 + 3] = 0; else if (share < 0.9) for (let k = 0; k < 3; k++) out[i * 4 + k] = data[best * 4 + k];
  }
  return out;
}

/** From a square, 0 to 1 both ways, to four corners in a photo. */
export function onto(c) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = c, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1 || 1e-12, g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3; return (u, v) => { const q = g * u + k * v + 1; return [(a * u + b * v + x0) / q, (d * u + e * v + y0) / q]; };
}
/**
 * How wide a flat rectangle really is for its height, from its corners in a photo `w` by `h`. Seen at an angle, its sides say how it was
 * tilted (after Zhang and He's whiteboard scanning). Where they say too little, the sides as they look have to do.
 */
export function shapeOf(corners, w, h) {
  const p = corners.map(([x, y]) => [x * w, y * h]), side = (i, j) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]), looks = (side(0, 1) + side(3, 2)) / Math.max(1e-6, side(0, 3) + side(1, 2));
  const m = [p[0], p[1], p[3], p[2]].map(([x, y]) => [x - w / 2, y - h / 2, 1]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const [m1, m2, m3, m4] = m, k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3), k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2), n2 = m2.map((v, i) => k2 * v - m1[i]), n3 = m3.map((v, i) => k3 * v - m1[i]);
  if (Math.abs(n2[2]) < 0.04 || Math.abs(n3[2]) < 0.04) return looks; const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]), big = Math.max(w, h);
  if (!(f2 > (0.5 * big) ** 2 && f2 < (4 * big) ** 2)) return looks; const long = (v) => Math.sqrt((v[0] ** 2 + v[1] ** 2) / f2 + v[2] ** 2), real = long(n2) / long(n3);
  return Number.isFinite(real) && real / looks < 1.8 && looks / real < 1.8 ? real : looks;
}
/** What is between four corners, straightened to W by H. `oval` keeps only the oval that fits in it. */
export function straighten(data, w, h, corners, W, H, oval) {
  const out = new Uint8ClampedArray(W * H * 4), at = onto(corners), n = Math.max(1, Math.min(3, Math.round(Math.max(Math.hypot((corners[1][0] - corners[0][0]) * w, (corners[1][1] - corners[0][1]) * h) / W, Math.hypot((corners[3][0] - corners[0][0]) * w, (corners[3][1] - corners[0][1]) * h) / H))));
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    if (oval && ((X + 0.5) / W * 2 - 1) ** 2 + ((Y + 0.5) / H * 2 - 1) ** 2 > 1) continue;
    let r = 0, g = 0, b = 0, a = 0;
    for (let q = 0; q < n * n; q++) { // several looks for each dot where the photo is finer
      const [u, v] = at((X + (q % n + 0.5) / n) / W, (Y + (Math.floor(q / n) + 0.5) / n) / H), x = Math.max(0, Math.min(w - 1.001, u * w - 0.5)), y = Math.max(0, Math.min(h - 1.001, v * h - 0.5)), i = Math.floor(x), j = Math.floor(y), s = x - i, t = y - j;
      for (const [o, k] of [[j * w + i, (1 - s) * (1 - t)], [j * w + i + 1, s * (1 - t)], [(j + 1) * w + i, (1 - s) * t], [(j + 1) * w + i + 1, s * t]]) { const c = k * data[o * 4 + 3]; a += c; r += c * data[o * 4]; g += c * data[o * 4 + 1]; b += c * data[o * 4 + 2]; }
    }
    const o = (Y * W + X) * 4; if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = a / (n * n); }
  }
  return out;
}
