// Inspiration: photos, links and color palettes the user likes, each for the whole room or for one thing in it.
import { paletteOf } from './colors.js';

/** A photo made small enough to keep, and its colors. Making it anew also leaves out where it was taken. */
export async function readPhoto(file) {
  let image; try { image = await createImageBitmap(file); } catch { throw new Error('That picture can’t be opened. A screenshot of it works'); }
  const k = Math.min(1, 1200 / Math.max(image.width, image.height)), c = new OffscreenCanvas(Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k))), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(image, 0, 0, c.width, c.height);
  const s = Math.min(1, 160 / Math.max(c.width, c.height)), t = new OffscreenCanvas(Math.max(1, Math.round(c.width * s)), Math.max(1, Math.round(c.height * s))), q = t.getContext('2d', { willReadFrequently: true });
  q.imageSmoothingQuality = 'high'; q.drawImage(c, 0, 0, t.width, t.height); image.close();
  return { blob: await c.convertToBlob({ type: 'image/jpeg', quality: 0.86 }), palette: paletteOf(q.getImageData(0, 0, t.width, t.height).data, t.width, t.height) };
}

/** The room with the inspiration photos under it, numbered: one picture, since not every app takes several. */
export async function together(roomPhoto, photos) {
  if (!photos.length) return roomPhoto;
  const W = 1500, gap = 24, across = Math.min(3, photos.length), room = await createImageBitmap(roomPhoto), k = Math.min(W / room.width, 1050 / room.height), rw = room.width * k, rh = room.height * k, cw = (W - gap * (across + 1)) / across, ch = Math.min(480, cw * 0.8);
  const c = new OffscreenCanvas(W, Math.round(rh + 70 + Math.ceil(photos.length / across) * (ch + gap))), g = c.getContext('2d');
  g.fillStyle = '#f7f0e6'; g.fillRect(0, 0, W, c.height); g.drawImage(room, (W - rw) / 2, 0, rw, rh); g.fillStyle = '#33291f'; g.font = '600 30px system-ui, sans-serif'; g.textBaseline = 'middle'; g.fillText('My inspiration', gap, rh + 36);
  for (const [i, p] of photos.entries()) {
    const image = await createImageBitmap(p), s = Math.min(cw / image.width, ch / image.height), x = gap + (i % across) * (cw + gap), y = rh + 70 + Math.floor(i / across) * (ch + gap);
    g.drawImage(image, x, y, image.width * s, image.height * s); g.fillStyle = '#2f3d5c'; g.beginPath(); g.arc(x + 34, y + 34, 26, 0, 7); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(i + 1, x + 34, y + 36); g.textAlign = 'left';
  }
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
}

/** The first web address in some text, or ''. */
export const findLink = (text) => /https?:\/\/[^\s<>"']+/i.exec(text ?? '')?.[0].replace(/[).,!]+$/, '').slice(0, 1000) ?? '';
/** All web addresses in some text, and the text without them. */
export const linksIn = (text) => (text.match(/https?:\/\/[^\s<>"']+/gi) ?? []).map((l) => l.replace(/[).,!]+$/, ''));
export const wordsIn = (text) => linksIn(text).reduce((t, l) => t.replace(l, ' '), text).replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
export const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'A link'; } };

// Android's Share menu hands things to sw.js, which leaves them here until the app has opened.
const INBOX = 'room-ideas-inbox';
/** What was shared to the app: { files, text }, or null. It stays until emptyInbox(). */
export async function inbox() {
  if (!('caches' in window) || !await caches.has(INBOX)) return null;
  const box = await caches.open(INBOX), files = []; let text = '';
  for (const key of await box.keys()) { const r = await box.match(key); if (key.url.endsWith('/text')) text = await r.text(); else files.push(await r.blob()); }
  return files.length || text.trim() ? { files, text } : null;
}
export const emptyInbox = async () => { if ('caches' in window) await caches.delete(INBOX); };
