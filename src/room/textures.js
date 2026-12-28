// Patterns drawn in code, so the app needs no picture files.
// A pattern holds, per dot: R how light (128 = as is), G how much of the second colour, B height for tiny relief,
// A how much of the third colour. Colours themselves belong to the material, so any pattern comes in any colour.
import { dice } from './shapes.js';

export const SIZE = 512;
const NAMES = ['plain', 'plaster', 'oak', 'grain', 'linen', 'velvet', 'pile', 'boucle', 'stripes', 'plaid', 'quilt', 'sprigs', 'weave', 'planks', 'ticking', 'leaf', 'cane'];
export const LAYER = Object.fromEntries(NAMES.map((n, i) => [n, i]));

// Real surfaces, scanned (Poly Haven and ambientCG, both free for any use). Each file holds four grey pictures under one another:
// how light, tilt to the right, tilt upwards, and how much of the second colour or how tall the pile. Colours are the material's own.
const SCANS = ['linen', 'burlap', 'velvet', 'teddy', 'plaster', 'pile', 'wood', 'boards', 'planks', 'crease'];
export const SCAN = 1024, SCANNED = Object.fromEntries(SCANS.map((n, i) => [n, i]));
/** Fetches them all; `put(number, dots)` gets each one. One that can't be had is left plain, and the room still shows. */
export async function scans(put) {
  let turn = Promise.resolve(); // fetched together, unpacked one by one: that takes less memory
  await Promise.all(SCANS.map(async (name, k) => {
    const all = new Uint8Array(SCAN * SCAN * 4).fill(128); for (let i = 3; i < all.length; i += 4) all[i] = 255;
    try {
      const response = await fetch(new URL(`../../assets/${name}.webp`, import.meta.url)); if (!response.ok) throw new Error(`${name}: ${response.status}`);
      const file = await response.blob(), before = turn; let done; turn = new Promise((r) => { done = r; }); await before;
      try { const picture = await createImageBitmap(file, { colorSpaceConversion: 'none' }), c = new OffscreenCanvas(SCAN, SCAN * 4).getContext('2d', { willReadFrequently: true }); c.drawImage(picture, 0, 0); picture.close();
      for (let part = 0; part < 4; part++) { const d = c.getImageData(0, part * SCAN, SCAN, SCAN).data; for (let i = 0; i < d.length; i += 4) all[i + part] = d[i]; } } finally { done(); }
    } catch (error) { console.warn(error); }
    put(k, all);
  }));
}

/** Smooth noise that repeats after `px`×`py` cells. */
function noise(px, py, seed) {
  const r = dice(seed), t = new Float32Array(px * py).map(() => r());
  return (x, y) => {
    x = (x % px + px) % px; y = (y % py + py) % py;
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    const a = t[j * px + i], b = t[j * px + (i + 1) % px], c = t[(j + 1) % py * px + i], d = t[(j + 1) % py * px + (i + 1) % px];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
function layered(px, py, seed, octaves) {
  const n = Array.from({ length: octaves }, (_, k) => noise(px << k, py << k, seed + k)), total = 2 - 2 ** (1 - octaves);
  return (u, v) => n.reduce((s, f, k) => s + f(u * (px << k), v * (py << k)) / 2 ** k, 0) / total;
}

const MAKE = {
  plain: () => [128, 0, 128, 0],
  plaster() {
    const big = layered(3, 3, 1, 5), fine = layered(48, 48, 7, 3), brush = layered(9, 26, 3, 3);
    return (u, v) => { const b = big(u, v), f = fine(u, v); return [128 + (b - 0.5) * 62 + (brush(u, v) - 0.5) * 20, 0, 128 + (f - 0.5) * 60, 0]; };
  },
  oak() { // 24 rows of boards over 54 inches, each with its own shade and grain
    const rows = 24, r = dice(5), shift = Array.from({ length: rows }, () => r()), shade = Array.from({ length: rows * 2 }, () => r()), grain = layered(5, 128, 11, 4), pores = layered(10, 256, 21, 2);
    return (u, v) => {
      const y = v * rows, row = Math.floor(y) % rows, f = y - Math.floor(y), x = (u + shift[row]) % 1, board = x < 0.5 ? 0 : 1, g = (x * 2) % 1;
      const w = grain(u + shift[row] * 7, v + shift[row]), p = pores(u + shift[row], v), seam = Math.min(f, 1 - f) * 2.25 < 0.045 || Math.min(g, 1 - g) * 27 < 0.06;
      return [seam ? 70 : 128 + (w - 0.5) * 95 + (p - 0.5) * 34, shade[row * 2 + board] * 235, seam ? 60 : 128 + (p - 0.5) * 20, 0];
    };
  },
  grain() {
    const w = layered(2, 40, 31, 5), p = layered(6, 220, 33, 2), wave = layered(2, 4, 35, 3);
    return (u, v) => { const g = w(u, v + (wave(u, v) - 0.5) * 0.12); return [128 + (g - 0.5) * 105 + (p(u, v) - 0.5) * 30, g * 200, 128 + (p(u, v) - 0.5) * 18, 0]; };
  },
  linen() {
    const a = layered(4, 170, 41, 1), b = layered(170, 4, 43, 1), slub = layered(3, 60, 45, 3), slab = layered(60, 3, 47, 3), N = 128;
    return (u, v) => {
      const over = (Math.floor(u * N) + Math.floor(v * N)) % 2, x = Math.sin(Math.PI * ((u * N) % 1)), y = Math.sin(Math.PI * ((v * N) % 1)), h = over ? y : x;
      return [112 + h * 20 + (a(u, v) + b(u, v) - 1) * 24 + (slub(u, v) + slab(u, v) - 1) * 18, 0, 90 + h * 110, 0];
    };
  },
  velvet() { const b = layered(6, 6, 51, 4), f = layered(256, 256, 53, 1); return (u, v) => [128 + (b(u, v) - 0.5) * 44 + (f(u, v) - 0.5) * 16, 0, 128 + (f(u, v) - 0.5) * 40, 0]; },
  pile() { const f = layered(120, 120, 61, 2), b = layered(7, 7, 63, 4); return (u, v) => { const h = f(u, v); return [112 + (h - 0.5) * 62 + (b(u, v) - 0.5) * 40 + 12, 0, h * 255, 0]; }; },
  boucle() { const f = layered(44, 44, 71, 3), g = layered(90, 90, 73, 1); return (u, v) => { const h = Math.abs(f(u, v) - 0.5) * 2; return [146 - h * 60 + (g(u, v) - 0.5) * 24, 0, 235 - h * 200, 0]; }; },
  stripes() { const l = MAKE.linen(); return (u, v) => { const t = (u * 4) % 1, c = l(u, v); return [c[0], t < 0.5 ? 255 : 0, c[2], t > 0.70 && t < 0.80 ? 255 : 0]; }; },
  ticking() { const l = MAKE.linen(); return (u, v) => { const t = (u * 8) % 1, c = l(u, v); return [c[0], t < 0.13 || (t > 0.22 && t < 0.27) ? 230 : 0, c[2], 0]; }; },
  plaid() {
    const l = MAKE.linen(), band = (t) => { t %= 1; return t < 0.42 ? 1 : 0; }, thin = (t) => { t %= 1; return t > 0.68 && t < 0.73 ? 1 : 0; };
    return (u, v) => { const c = l(u, v), twill = Math.floor((u + v) * 180) % 2 ? 1 : 0.82; return [c[0], (band(u * 2) + band(v * 2)) * 127 * twill, c[2], Math.max(thin(u * 2), thin(v * 2)) * 210]; };
  },
  quilt() {
    const l = MAKE.linen();
    return (u, v) => {
      const d = Math.min(...[u + v, u - v + 1].map((t) => { const q = (t * 4) % 1; return Math.min(q, 1 - q); })) * 2, puff = Math.sqrt(Math.min(1, d * 1.6)), c = l(u, v);
      return [c[0] - 26 + puff * 28, 0, 20 + puff * 215, 0];
    };
  },
  weave() { const N = 16; return (u, v) => { const i = Math.floor(u * N), j = Math.floor(v * N), x = (u * N) % 1, y = (v * N) % 1, o = (i + j) % 2, h = Math.sin(Math.PI * (o ? y : x)) * (0.75 + 0.25 * Math.sin(Math.PI * (o ? x : y))); return [64 + h * 90, 0, h * 255, 0]; }; },
  cane() { const N = 16; return (u, v) => { const x = Math.abs(((u * N) % 1) - 0.5) * 2, y = Math.abs(((v * N) % 1) - 0.5) * 2, o = (Math.floor(u * N) + Math.floor(v * N)) % 2, a = Math.max(0, 1 - x / 0.62), b = Math.max(0, 1 - y / 0.5), h = Math.max(a * (o ? 1 : 0.8), b * (o ? 0.8 : 1)); return [92 + Math.sqrt(h) * 60, 0, h > 0 ? 90 + 165 * h : 0, 0]; }; },
  planks() { // 8 upright boards over 48 inches
    const r = dice(81), shade = Array.from({ length: 8 }, () => r()), w = layered(48, 2, 83, 5), p = layered(220, 5, 85, 2), knots = layered(20, 5, 87, 2);
    return (u, v) => {
      const x = u * 8, f = x % 1, b = Math.floor(x) % 8, seam = Math.min(f, 1 - f) * 6 < 0.09, g = w(u + (knots(u, v) - 0.5) * 0.03, v + shade[b]);
      return [seam ? 40 : 128 + (g - 0.5) * 100 + (p(u, v) - 0.5) * 34, seam ? 0 : shade[b] * 240, seam ? 0 : 140 + (p(u, v) - 0.5) * 26, 0];
    };
  },
  leaf() { const w = layered(3, 3, 91, 3); return (u, v) => { const m = Math.abs(u - 0.5), vein = m < 0.02 || Math.abs(((v * 9 + m * 5) % 1) - 0.5) < 0.05; return [118 + (w(u, v) - 0.5) * 50 + (vein ? 26 : 0), 0, vein ? 80 : 150, 0]; }; },
};

// Small leafy sprigs with a flower, for bedding.
function drawSprigs(c) {
  c.fillStyle = '#000'; c.fillRect(0, 0, SIZE, SIZE);
  const r = dice(12);
  const wrap = (x, y, reach, draw) => { for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) if (x + dx > -reach && x + dx < SIZE + reach && y + dy > -reach && y + dy < SIZE + reach) { c.save(); c.translate(x + dx, y + dy); draw(); c.restore(); } };
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const x = (i + (j % 2) / 2 + 0.25 + r() * 0.1) * SIZE / 4, y = (j + 0.5 + r() * 0.12) * SIZE / 4, a = r() * 6.28;
    wrap(x, y, 70, () => { c.rotate(a); sprig(c, 46, '#0f0', '#f00'); });
  }
}
function sprig(c, l, leafInk, flowerInk) {
  c.strokeStyle = c.fillStyle = leafInk; c.lineWidth = l / 26;
  c.beginPath(); c.moveTo(-l, 0); c.quadraticCurveTo(0, l * 0.3, l * 0.7, 0); c.stroke();
  for (let k = 0; k < 6; k++) { const t = -l + k * l * 0.27; for (const s of [-1, 1]) { c.save(); c.translate(t, l * 0.12 * Math.sin((k + 1) / 7 * Math.PI)); c.rotate(s * 0.9); c.beginPath(); c.ellipse(l * 0.17, 0, l * 0.17, l * 0.06, 0, 0, 7); c.fill(); c.restore(); } }
  c.fillStyle = flowerInk;
  for (let k = 0; k < 5; k++) { c.beginPath(); c.arc(l * 0.78 + Math.cos(k * 1.257) * l * 0.13, Math.sin(k * 1.257) * l * 0.13, l * 0.12, 0, 7); c.fill(); }
}

let ready = null;
/** All repeating patterns, one after another. Made once. */
export async function patterns(progress = () => {}) {
  if (ready) return ready;
  const all = new Uint8Array(SIZE * SIZE * 4 * NAMES.length);
  for (let k = 0; k < NAMES.length; k++) {
    const name = NAMES[k];
    let make;
    if (name === 'sprigs') {
      const canvas = new OffscreenCanvas(SIZE, SIZE), c = canvas.getContext('2d', { willReadFrequently: true });
      drawSprigs(c);
      const d = c.getImageData(0, 0, SIZE, SIZE).data, l = MAKE.linen();
      make = (u, v) => { const i = (Math.floor(v * SIZE) * SIZE + Math.floor(u * SIZE)) * 4, w = l(u, v); return [w[0], d[i + 1], w[2], d[i]]; };
    } else make = MAKE[name]();
    const fixed = typeof make === 'function' ? null : make;
    for (let j = 0, o = k * SIZE * SIZE * 4; j < SIZE; j++) for (let i = 0; i < SIZE; i++, o += 4) {
      const q = fixed ?? make((i + 0.5) / SIZE, (j + 0.5) / SIZE);
      for (let c = 0; c < 4; c++) all[o + c] = Math.max(0, Math.min(255, q[c]));
    }
    progress((k + 1) / NAMES.length);
    await new Promise((r) => setTimeout(r));
  }
  return (ready = all);
}

// ---- wallpaper: one at a time, 1024 dots for 48 inches, same meaning of the colours as above ----

export function drawPaper(kind) {
  const N = 1024, canvas = new OffscreenCanvas(N, N), c = canvas.getContext('2d'), r = dice(7);
  c.fillStyle = 'rgb(128,0,128)'; c.fillRect(0, 0, N, N);
  const leaf = 'rgb(128,255,128)', pale = 'rgb(128,120,128)', bloom = 'rgb(255,0,128)'; // bloom is told apart below
  const wrapped = (draw) => { for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { c.save(); c.translate(dx, dy); draw(); c.restore(); } };
  const petal = (x, y, a, l, w, ink) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = ink; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * 0.45, -w, l, 0); c.quadraticCurveTo(l * 0.45, w, 0, 0); c.fill(); c.restore(); };
  const flower = (x, y, s, q) => { for (let k = 0; k < 5; k++) { c.fillStyle = bloom; c.beginPath(); c.arc(x + s * Math.cos(k * 1.257 + q), y + s * Math.sin(k * 1.257 + q), s * 0.92, 0, 7); c.fill(); } c.fillStyle = pale; c.beginPath(); c.arc(x, y, s * 0.42, 0, 7); c.fill(); };
  if (kind === 'vine') {
    const lines = Array.from({ length: 5 }, (_, i) => ({ x: (i + 0.5) * N / 5, p: r() * 6.28, s: Array.from({ length: 90 }, () => r()) }));
    wrapped(() => {
      for (const { x, p, s } of lines) {
        const g = (y) => x + 40 * Math.sin(y / N * 4 * Math.PI + p) + 12 * Math.sin(y / N * 10 * Math.PI + p * 2);
        c.strokeStyle = 'rgb(128,190,128)'; c.lineWidth = 3; c.beginPath(); for (let y = 0; y <= N; y += 8) c.lineTo(g(y), y); c.stroke();
        for (let k = 0; k < 40; k++) { const y = k * N / 40, side = k % 2 ? 1 : -1; petal(g(y), y, -Math.PI / 2 + side * (0.55 + s[k] * 0.45), 34 + s[k + 40] * 22, 12, k % 5 === 1 ? pale : leaf); }
        for (let k = 0; k < 7; k++) { const y = (k + 0.5) * N / 7, side = k % 2 ? 1 : -1; c.lineWidth = 2; c.beginPath(); c.moveTo(g(y), y); c.quadraticCurveTo(g(y) + side * 30, y - 10, g(y) + side * 46, y - 44); c.stroke(); flower(g(y) + side * 48, y - 52, 11, s[k]); }
      }
    });
  } else if (kind === 'branches') { // large, loose branches
    const all = Array.from({ length: 7 }, (_, i) => ({ x: ((i * 0.37) % 1) * N, y: (i + r() * 0.4) / 7 * N, a: -Math.PI / 2 + (i % 2 ? 1 : -1) * (0.25 + r() * 0.35), bend: i % 2 ? -1 : 1, s: Array.from({ length: 40 }, () => r()) }));
    wrapped(() => {
      for (const b of all) {
        let { x, y, a } = b;
        for (let k = 0; k < 15; k++) {
          const nx = x + 26 * Math.cos(a), ny = y + 26 * Math.sin(a);
          c.strokeStyle = pale; c.lineWidth = 5 - k * 0.24; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke();
          x = nx; y = ny; a += b.bend * 0.075 + (b.s[k] - 0.5) * 0.16;
          for (const side of [-1, 1]) if ((k + (side > 0 ? 0 : 1)) % 2 === 0) petal(x, y, a + side * (0.6 + b.s[k + 15] * 0.45), 84 - k * 2.4 + b.s[k + 20] * 16, 21 - k * 0.5, side > 0 ? leaf : k % 3 ? leaf : pale);
          if (k % 5 === 3) flower(x + 34 * Math.cos(a + 1.6), y + 34 * Math.sin(a + 1.6), 13, b.s[k]);
        }
        petal(x, y, a, 46, 12, leaf);
      }
    });
  } else if (kind === 'arches') {
    wrapped(() => { for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const x = (i + (j % 2) / 2) * N / 8 + 64, y = j * N / 8 + 128; for (const [q, w] of [[56, 5], [40, 4], [24, 3]]) { c.strokeStyle = q === 40 ? pale : leaf; c.lineWidth = w; c.beginPath(); c.arc(x, y, q, Math.PI, 0); c.stroke(); } } });
  } else if (kind === 'stripe') {
    for (let i = 0; i < 8; i++) { c.fillStyle = 'rgb(128,150,128)'; c.fillRect(i * 128, 0, 64, N); c.fillStyle = leaf; c.fillRect(i * 128 + 70, 0, 3, N); c.fillRect(i * 128 + 119, 0, 3, N); }
  } else if (kind === 'grass') { // grasscloth
    const d = c.createImageData(N, N), shade = Array.from({ length: N }, () => r()), cut = layered(40, 340, 3, 2), knot = layered(150, 512, 5, 1);
    for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o += 4) { const g = cut(i / N, j / N), s = (shade[j >> 1] - 0.5) * 34 + (g - 0.5) * 60; d.data[o] = 128 + s; d.data[o + 1] = knot(i / N, j / N) > 0.8 ? 90 : 0; d.data[o + 2] = 128 + s; d.data[o + 3] = 255; }
    c.putImageData(d, 0, 0);
  }
  // Canvases cannot keep a separate fourth value safely, so the flowers were drawn as strong red.
  const image = c.getImageData(0, 0, N, N), d = image.data;
  for (let i = 0; i < d.length; i += 4) { const b = kind === 'grass' ? 0 : Math.max(0, (d[i] - 128) * 2); d[i + 3] = Math.min(255, b); if (kind !== 'grass') d[i] = 128; }
  return { size: N, data: new Uint8Array(d.buffer) };
}

// ---- pictures for the wall ----

const css = (c) => `rgb(${c.map((v) => Math.round(255 * v ** (1 / 2.2))).join()})`;
/** Draws a picture w×h dots. `inks` are colours from sky to front. */
export function drawArt(kind, inks, w, h, seed = 8) {
  const canvas = new OffscreenCanvas(w, h), c = canvas.getContext('2d'), r = dice(seed), ink = inks.map(css);
  const sky = c.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, ink[0]); sky.addColorStop(1, ink[1]);
  c.fillStyle = sky; c.fillRect(0, 0, w, h);
  const band = (y, amp, colour, p, f) => { c.fillStyle = colour; c.beginPath(); c.moveTo(0, h); for (let x = 0; x < w + 4; x += 4) c.lineTo(x, y + amp * Math.sin(x / w * f + p) + amp * 0.35 * Math.sin(x / w * f * 2.7 + p * 2)); c.lineTo(w, h); c.fill(); };
  if (kind === 'hills' || kind === 'sea') {
    const s = h * 0.13, x = w * 0.68, y = h * 0.34, glow = c.createRadialGradient(x, y, s * 0.6, x, y, s * 3.4);
    glow.addColorStop(0, ink[2]); glow.addColorStop(1, 'transparent'); c.globalAlpha = 0.35; c.fillStyle = glow; c.fillRect(0, 0, w, h); c.globalAlpha = 1;
    c.fillStyle = ink[2]; c.beginPath(); c.arc(x, y, s, 0, 7); c.fill();
    for (let k = 3; k < ink.length; k++) band(h * (0.42 + 0.13 * (k - 3)), h * 0.045, ink[k], r() * 6.28, 5 + r() * 4);
  } else if (kind === 'botanical') {
    const m = w > h * 1.3 ? 3 : 1;
    for (let q = 0; q < m; q++) {
      c.save(); c.translate(w * (q + 0.5) / m, h * 0.9); let a = -Math.PI / 2 + (r() - 0.5) * 0.2, x = 0, y = 0; const l = h * 0.78 / 14;
      for (let k = 0; k < 14; k++) {
        const nx = x + l * Math.cos(a), ny = y + l * Math.sin(a); c.strokeStyle = ink[3]; c.lineWidth = h * 0.006; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); x = nx; y = ny; a += (r() - 0.5) * 0.16;
        if (k > 2) for (const s of [-1, 1]) { const z = h * (0.17 - k * 0.0075) * (m === 1 ? 1.65 : 1), b = a + s * (0.75 + r() * 0.25); c.save(); c.translate(x, y); c.rotate(b); c.fillStyle = ink[2 + (k + q + (s > 0 ? 1 : 0)) % (ink.length - 2)]; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(z * 0.5, -z * 0.24, z, 0); c.quadraticCurveTo(z * 0.5, z * 0.24, 0, 0); c.fill(); c.restore(); }
      }
      c.restore();
    }
  } else if (kind === 'shapes') {
    const on = (seed - 8) * 0.29; for (let k = 2; k < ink.length; k++) { c.fillStyle = ink[k]; c.globalAlpha = 0.93; const x = w * (0.18 + 0.64 * ((k * 0.41 + on) % 1)), y = h * (0.25 + 0.5 * ((k * 0.63 + on) % 1)), s = h * (0.2 + 0.12 * ((k * 0.37) % 1)); c.beginPath(); for (let a = 0; a < 6.29; a += 0.1) c.lineTo(x + s * (1 + 0.22 * Math.sin(a * 2 + k) + 0.1 * Math.sin(a * 3 + k * 2)) * Math.cos(a) * 1.25, y + s * (1 + 0.2 * Math.cos(a * 2 + k)) * Math.sin(a)); c.fill(); }
    c.globalAlpha = 1; c.strokeStyle = ink.at(-1); c.lineWidth = h * 0.008; c.beginPath(); c.arc(w * 0.62, h * 0.5, h * 0.27, 0.4, 4.4); c.stroke();
  } else if (kind === 'mist') {
    for (let k = 2; k < ink.length; k++) { c.globalAlpha = 0.75; band(h * (0.3 + 0.12 * (k - 2)), h * 0.07, ink[k], r() * 6, 7 + r() * 6); }
    c.globalAlpha = 1;
  }
  // The faint tooth of paper.
  const d = c.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (r() - 0.5) * 9; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; } c.putImageData(d, 0, 0);
  return canvas;
}
