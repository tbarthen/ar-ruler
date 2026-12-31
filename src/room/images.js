// The person's own images, ready to draw. A room is built in one go, so it asks here for what is there already; what isn't
// is fetched from this device, and `images.changed` says when it has come, for the room to be drawn again.
import { getMine } from './keep.js';

const held = new Map(); // image id → a bitmap, 'coming' or 'gone'
export const images = { changed: null };
/** The image as a bitmap, or null if it isn't here (yet). */
export function imageOf(id) {
  const now = held.get(id); if (now) return typeof now === 'string' ? null : now;
  held.set(id, 'coming');
  getMine(id).then(async (m) => { if (!m) throw new Error('not on this device'); hold(id, await createImageBitmap(m.file)); images.changed?.(); }).catch(() => { if (held.get(id) === 'coming') held.set(id, 'gone'); });
  return null;
}
/** Keeps an image that is at hand already. */
export function hold(id, bitmap) { if (held.size > 40) for (const [k, v] of held) if (typeof v !== 'string') { held.delete(k); break; } held.delete(id); held.set(id, bitmap); }
/** After images came in from a file: looks again for those that weren't here. */
export function lookAgain() { let any = false; for (const [k, v] of held) if (v === 'gone') { held.delete(k); any = true; } if (any) images.changed?.(); }
export const isGone = (id) => held.get(id) === 'gone';

/** An image at the size it is drawn in, `w` by `h` dots, each of them either there or not, so that the light at its edge is right. */
const made = new Map();
export function atSize(id, w, h, shape) {
  const key = `${id},${w},${h},${shape}`, b = imageOf(id); if (!b) return null; if (made.has(key)) return made.get(key);
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
  if (!shape) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } g.drawImage(b, 0, 0, w, h);
  if (shape) { const d = g.getImageData(0, 0, w, h); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] < 128 ? 0 : 255; g.putImageData(d, 0, 0); }
  if (made.size > 30) made.delete(made.keys().next().value); made.set(key, c); return c;
}
