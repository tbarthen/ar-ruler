// Colors: reading a palette out of a photo or a few color codes, naming colors, and spreading a palette over a room.
// Distances are measured in Oklab, where equal steps look equally different.

const hex2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
const linear = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, curve = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055);
function lab(R, G, B) {
  const r = linear(R), g = linear(G), b = linear(B), l = Math.cbrt(0.4122215 * r + 0.5363325 * g + 0.0514460 * b), m = Math.cbrt(0.2119035 * r + 0.6806995 * g + 0.1073970 * b), s = Math.cbrt(0.0883025 * r + 0.2817188 * g + 0.6299787 * b);
  return [0.2104543 * l + 0.7936178 * m - 0.0040721 * s, 1.9779985 * l - 2.4285922 * m + 0.4505937 * s, 0.0259040 * l + 0.7827718 * m - 0.8086758 * s];
}
export const toLab = (hex) => lab(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
export function fromLab([L, a, b]) {
  const l = (L + 0.3963378 * a + 0.2158038 * b) ** 3, m = (L - 0.1055613 * a - 0.0638542 * b) ** 3, s = (L - 0.0894842 * a - 1.2914855 * b) ** 3;
  return `#${[4.0767417 * l - 3.3077116 * m + 0.2309699 * s, -1.2684380 * l + 2.6097574 * m - 0.3413194 * s, -0.0041961 * l - 0.7034186 * m + 1.7076147 * s].map((v) => hex2(curve(v))).join('')}`;
}
export const chroma = (c) => Math.hypot(c[1], c[2]);
/** Light and shade on one thing count less than a different color. */
export const apart = (p, q) => Math.hypot(0.75 * (p[0] - q[0]), p[1] - q[1], p[2] - q[2]);

/**
 * The colors that make up a picture, most of it first. A plain pale background, as in a shop's photo, comes last:
 * it is not what the picture is about. `data` is RGBA.
 */
export function paletteOf(data, w, h, most = 6) {
  const bins = new Map(); let total = 0, rim = 0;
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    if (data[o + 3] < 128) continue;
    const c = lab(data[o], data[o + 1], data[o + 2]), key = `${Math.round(c[0] / 0.035)},${Math.round(c[1] / 0.02)},${Math.round(c[2] / 0.02)}`, edge = x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
    let b = bins.get(key); if (!b) bins.set(key, b = { n: 0, rim: 0, sum: [0, 0, 0] });
    b.n++; total++; if (edge) { b.rim++; rim++; } for (let i = 0; i < 3; i++) b.sum[i] += c[i];
  }
  const all = [...bins.values()].map((b) => ({ ...b, c: b.sum.map((v) => v / b.n) })).sort((a, b) => b.n - a.n);
  let groups = []; for (const b of all) if (!groups.some((g) => apart(g, b.c) < 0.085)) groups.push(b.c);
  let made = [];
  for (let round = 0; round < 6; round++) {
    made = groups.map(() => ({ n: 0, rim: 0, sum: [0, 0, 0] }));
    for (const b of all) { let best = 0, d = Infinity; groups.forEach((g, i) => { const e = apart(g, b.c); if (e < d) { d = e; best = i; } }); const m = made[best]; m.n += b.n; m.rim += b.rim; b.sum.forEach((v, i) => { m.sum[i] += v; }); }
    made = made.filter((m) => m.n); groups = made.map((m) => m.sum.map((v) => v / m.n));
  }
  made.forEach((m, i) => { m.c = groups[i]; m.share = m.n / total; });
  const back = (m) => m.rim > 0.6 * rim && m.c[0] > 0.86 && chroma(m.c) < 0.03;
  // Small but bright things are noticed; large plain ones are too.
  const out = []; for (const m of made.filter((q) => q.share > 0.03 || (q.share > 0.008 && chroma(q.c) > 0.07)).sort((a, b) => b.share ** 0.6 * (0.4 + 5 * chroma(b.c)) - a.share ** 0.6 * (0.4 + 5 * chroma(a.c)))) if (out.length < most && !out.some((q) => apart(q.c, m.c) < 0.075)) out.push(m);
  return out.sort((a, b) => back(a) - back(b) || b.share - a.share).map((m) => fromLab(m.c));
}
/** Colors written out: '#264653 #2a9d8f', or a link such as coolors.co/264653-2a9d8f. Empty unless there are two or more. */
export function readPalette(text) {
  const link = /(?:coolors\.co\/(?:palette\/)?|colorhunt\.co\/palette\/)([0-9a-f-]+)/i.exec(text), codes = link ? link[1].replace(/-/g, '').match(/[0-9a-f]{6}/gi) : [...String(text).matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})(?![\w-])/gi)].map((m) => (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]));
  const list = [...new Set((codes ?? []).map((c) => `#${c.toLowerCase()}`))]; return list.length > 1 ? list.slice(0, 6) : [];
}

const NAMES = Object.entries({ White: '#f7f5f1', Ivory: '#efe6d3', Cream: '#e6d8bd', Sand: '#d6c19c', Tan: '#bf9d74', Caramel: '#a97142', Brown: '#7a5138', 'Dark brown': '#4a3024', Black: '#1f1d1c', Charcoal: '#45454a', Grey: '#8c8c8c', 'Light grey': '#c9c9c7', 'Warm grey': '#a69c90', Blush: '#e5c6b8', 'Dusty rose': '#c4958a', Pink: '#e8a3b4', Red: '#b3312f', Burgundy: '#6b2434', Terracotta: '#b9704e', Rust: '#96482a', Orange: '#dd8238', Peach: '#f0bd97', Mustard: '#c39a3c', Yellow: '#e8cf6a', Olive: '#76764a', Sage: '#a3ac90', Green: '#5e8a57', 'Forest green': '#37503f', Mint: '#b9d8c6', Teal: '#3a7f80', 'Soft blue': '#a9bccb', Blue: '#4f7fb0', 'Slate blue': '#66798f', Navy: '#27344f', Lavender: '#b9aecb', Purple: '#75588f', Plum: '#66404f' }).map(([n, h]) => [n, toLab(h)]);
export function colorName(hex) { const c = toLab(hex); return NAMES.reduce((best, [n, q]) => { const d = Math.hypot(c[0] - q[0], 1.6 * (c[1] - q[1]), 1.6 * (c[2] - q[2])); return d < best[1] ? [n, d] : best; }, ['', Infinity])[0]; }

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** Paints a picture in other colors: pale ones for the sky, the liveliest for the sun, and light to dark towards the front. */
export function inksFrom(colors, inks) {
  const list = colors.map(toLab).sort((a, b) => b[0] - a[0]), live = list.reduce((a, b) => (chroma(b) > chroma(a) ? b : a)), pale = [Math.max(0.9, list[0][0]), list[0][1] * 0.5, list[0][2] * 0.5];
  const ramp = [mix(list[0], pale, 0.35), ...list.slice(1)], at = (t) => { const x = t * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(x)); return i < 0 ? ramp[0] : mix(ramp[i], ramp[i + 1], x - i); };
  return inks.map((_, i) => fromLab(i === 0 ? pale : i === 1 ? mix(pale, live, 0.16) : i === 2 ? live : i === 7 ? at(0.15) : at((i - 2) / 4)));
}

const plain = (hex) => hex.slice(1), darker = (hex, k = 0.8) => { const c = toLab(hex); return fromLab([c[0] * k, c[1], c[2]]); };
const unlike = (hex, list) => { const c = toLab(hex); return list.filter((h) => h !== hex).sort((a, b) => Math.abs(toLab(b)[0] - c[0]) - Math.abs(toLab(a)[0] - c[0]))[0]; };
/** One thing in new colors, as a choice's id. `now` is the choice it has, whose cloth or pattern it keeps. */
export function tint(slot, now, palette, first) {
  const main = palette[0], other = unlike(main, palette), base = now.none || now.kind === 'moon' ? first : now, id = String(base.id).split('-')[0], own = (...c) => [id, ...c.filter(Boolean).map(plain)].join('-');
  if (slot === 'art') return own(...palette.slice(0, 5));
  if (slot === 'feature') return base.kind === 'paper' ? own(main, other, palette.find((h) => h !== main && h !== other)) : `same-${plain(main)}`;
  if (slot === 'wood' || slot === 'floor') return own(main, darker(main));
  if (slot === 'bedding' || (slot === 'rug' && base.edge)) return own(main, other);
  return own(main);
}
/** Three ways to spread a palette over a whole room. */
export function paletteLooks(palette) {
  const list = palette.map(toLab); if (!list.length) return [];
  const sorted = [...list].sort((a, b) => b[0] - a[0]), top = sorted[0], low = sorted.at(-1);
  const lively = [...list].sort((a, b) => chroma(b) * (1 - Math.abs(b[0] - 0.55)) - chroma(a) * (1 - Math.abs(a[0] - 0.55))), bold = lively[0], second = lively.find((c) => apart(c, bold) > 0.1) ?? [bold[0] > 0.55 ? bold[0] - 0.22 : bold[0] + 0.22, bold[1] * 0.7, bold[2] * 0.7];
  const at = (c, L, k = 1) => [L, c[1] * k, c[2] * k], wall = top[0] > 0.84 ? top : at(top, 0.88, 0.45), soft = sorted.find((c) => c[0] < 0.86 && c[0] > 0.66 && chroma(c) < 0.09) ?? at(wall, 0.8, 1.2), dark = low[0] < 0.46 ? at(low, Math.max(0.27, low[0])) : at(low, 0.38, 0.8), pale = at(wall, 0.91, 0.7);
  const h = (c) => plain(fromLab(c)), art = palette.slice(0, 5).map(plain).join('-');
  return [
    { name: 'Its colors', set: { walls: `white-${h(wall)}`, feature: 'same', curtains: `linen-${h(soft)}`, bedding: `navy-${h(bold)}-${h(second)}-${h(pale)}`, rug: `creamnavy-${h(at(wall, 0.84))}-${h(dark)}`, lamps: `tablenavy-${h(second)}`, light: 'woven', art: `sea-${art}`, trim: 'white' } },
    { name: 'Bolder', set: { walls: `white-${h(wall)}`, feature: `same-${h(bold)}`, curtains: `linen-${h(at(wall, 0.86))}`, bedding: `white-${h(pale)}-${h(second)}-${h(pale)}`, rug: `cream-${h(soft)}`, lamps: `tablecream-${h(at(wall, 0.84))}`, light: 'paper', art: `shapes-${art}`, trim: 'white' } },
    { name: 'Darker', set: { walls: `cocoa-${h(dark)}`, feature: `same-${h(dark)}`, curtains: `brown-${h(at(dark, Math.min(0.5, dark[0] + 0.08)))}`, bedding: `oat-${h(soft)}-${h(bold)}-${h(pale)}`, rug: `cream-${h(at(wall, 0.82))}`, lamps: 'globe', light: 'paper', art: `sunset-${art}`, trim: 'white' } },
  ];
}
