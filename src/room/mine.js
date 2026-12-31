// The person's own images on pictures, hangings and rugs. What is in a room is one short text for each, so that undo, layouts,
// links and backups hold it like any other choice: 'mine-b7a282-mabc123-96x120-s', which is its main color, which image, its real
// size in inches, and s: it has a shape of its own (cut out), f: framed, c: cloth, t: turned a quarter.
// The images themselves are on the device (keep.js). Without one, such as in a room somebody sent, the app's own design shows instead.

const REF = /^mine-([0-9a-f]{6})-([a-z0-9]{4,20})-(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)(?:-([sfct]+))?$/;
export const SMALLEST = 4, LARGEST = 240;
const known = new Map();
/** { ref, image, c, w, h, shape, framed, cloth, turned }, or null if it isn't one. `w` and `h` as the image is seen, also when turned. */
export function mineOf(ref) {
  if (typeof ref !== 'string' || !ref.startsWith('mine-')) return null; if (known.has(ref)) return known.get(ref);
  const m = REF.exec(ref), w = m && +m[3], h = m && +m[4], f = m?.[5] ?? '', o = m && w >= SMALLEST && h >= SMALLEST && w <= LARGEST && h <= LARGEST ? { ref, image: m[2], c: `#${m[1]}`, w, h, shape: f.includes('s'), framed: f.includes('f'), cloth: f.includes('c'), turned: f.includes('t') } : null;
  if (known.size > 500) known.clear(); known.set(ref, o); return o;
}
const half = (v) => Math.round(Math.max(SMALLEST, Math.min(LARGEST, v)) * 2) / 2;
export const mineRef = ({ image, c, w, h, shape, framed, cloth, turned }) => { const f = `${shape ? 's' : ''}${framed ? 'f' : ''}${cloth ? 'c' : ''}${turned ? 't' : ''}`; return `mine-${c.slice(1)}-${image}-${half(w)}x${half(h)}${f ? `-${f}` : ''}`; };
/** All of the person's own images in a room or in one design of it: { set, hung }. */
export const minesIn = ({ set, hung }) => [...Object.values(set ?? {}), ...(hung ?? []).flatMap((h) => h.own ?? [])].map(mineOf).filter(Boolean);
/** The ids of the images that anything in a room needs: what is on show, its starting design and its saved layouts. */
export const usedIn = (room) => new Set(minesOf(room).map((m) => m.image));
export const minesOf = (room) => [room, { set: room.now }, room.base ?? {}, ...(room.saved ?? [])].flatMap(minesIn);
/** 5′ × 8′, or 24″ × 36″ for smaller things. Rugs are named in feet sooner. */
export function sizeWords(w, h, rug) {
  const one = (v) => { const t = Math.round(v), f = Math.floor(t / 12), i = t % 12; return `${f}′${i ? ` ${i}″` : ''}`; }, inch = (v) => `${+v.toFixed(1)}″`; return Math.max(w, h) >= (rug ? 36 : 72) ? `${one(w)} × ${one(h)}` : `${inch(w)} × ${inch(h)}`;
}
/** A length as people type it, in inches: 96, 96", 8', 8' 6", 8 ft 6 in, 29 1/2, 29½. 0 if it is none. */
export function inchesIn(text) {
  let t = String(text).trim().toLowerCase().replace(',', '.').replace(/[½¼¾⅛⅜⅝⅞]/g, (c) => ` ${{ '½': '1/2', '¼': '1/4', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' }[c]}`).replace(/(feet|foot|ft|’|′)\.?/g, "'").replace(/(inches|inch|in|''|”|″)\.?/g, '"');
  const cm = /^([\d.]+)\s*cm$/.exec(t); if (cm) return +cm[1] / 2.54;
  const part = (s) => { const m = /^(?:(\d*\.?\d+|\d+\.)(?:\s+|$))?(?:(\d+)\/([1-9]\d*))?$/.exec(s.trim()); return s.trim() && m ? +(m[1] ?? 0) + (m[2] ? m[2] / m[3] : 0) : NaN; };
  const feet = /^(.+?)'(.*)$/.exec(t); let sum = 0; if (feet) { sum = part(feet[1]) * 12; t = feet[2].trim(); if (!t) return sum || 0; } return (sum + part(t.replace(/"$/, ''))) || 0;
}
