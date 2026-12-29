// The bare wall between doors, closets, windows and corners, and the trim round them. Whether a thing beside a door
// looks right hangs on these few inches, so the app says which of them nobody has measured, and takes the real ones.
import { curtainOn, footprint, horizontal, trimOf, wallLength } from './plan.js';

const SAME = 0.6; // a measured stretch counts as long as nothing beside it has moved more than this
/**
 * The bare stretches of a wall, from trim to trim, left to right as `at` goes: { wall, n, from, to, left, right, size, sure, photo }.
 * `left` and `right` are the openings beside it, or null for a corner. What was measured is kept with the openings, as
 * `before` and `after`, so that it stops counting by itself once one of them is moved or resized. `photo` says that it
 * was measured in a photo: settled, but still an estimate, so it is shown with a ~ like a guess.
 */
export function bareWalls(room, wall) {
  const t = trimOf(room), L = wallLength(room, wall), on = room.openings.filter((o) => o.wall === wall).sort((a, b) => a.at - b.at);
  return [...on, null].map((right, n) => {
    const left = on[n - 1] ?? null, from = left ? left.at + left.width + t : 0, to = right ? right.at - t : L, size = Math.max(0, to - from), is = (v) => Number.isFinite(v) && Math.abs(v - size) < SAME;
    const a = is(left?.after), b = is(right?.before); return { wall, n, from, to, left, right, size, sure: a || b, photo: !!((a && left.afterPhoto) || (b && right.beforePhoto)) };
  }).filter((b) => b.left || b.right);
}
/**
 * The openings once stretch `n` of a wall is `size`, and the trim `trim` wide. Doors keep their width and measured
 * stretches their size: what gives way is the nearest guess on either side, both alike if there are two.
 */
export function setBare(room, wall, n, size, trim = room.casing) {
  const now = bareWalls(room, wall), next = { ...room, casing: trim, openings: structuredClone(room.openings) }, t = trimOf(next), L = wallLength(room, wall);
  const on = next.openings.filter((o) => o.wall === wall).sort((a, b) => a.at - b.at); if (!on.length) return next;
  const free = L - on.reduce((s, o) => s + o.width + 2 * t, 0), want = now.map((b) => b.size), known = now.map((b) => b.sure);
  if (n !== null) { want[n] = Math.max(0, Math.min(size, Math.max(0, free))); known[n] = true; }
  let over = want.reduce((a, b) => a + b, 0) - Math.max(0, free); // how much the others have to give, or take if below 0
  const give = (list) => { // shared out evenly, none below nothing
    for (let left = list.filter((k) => over < 0 || want[k] > 0); left.length && Math.abs(over) > 0.001;) { const each = over / left.length; for (const k of left) { const v = Math.max(0, want[k] - each); over -= want[k] - v; want[k] = v; } left = left.filter((k) => over < 0 || want[k] > 0.001); }
  };
  const guess = want.map((_, k) => k).filter((k) => !known[k]), near = n === null ? guess : [guess.filter((k) => k < n).at(-1), guess.find((k) => k > n)].filter((k) => k !== undefined);
  give(near); give(guess); give(want.map((_, k) => k).filter((k) => k !== n)); if (n !== null) give([n]);
  if (n !== null && want[n] < size - 0.3) known[n] = false; // there is no room for that: something else on this wall is off, so it isn't settled
  let x = 0; on.forEach((o, k) => { o.at = Math.max(0, Math.min(L - o.width, x + want[k] + t)); x = o.at + o.width + t; });
  bareWalls(next, wall).forEach((b, k) => { if (!known[k] || (k !== n && Math.abs(b.size - now[k].size) > SAME)) return; if (b.left) b.left.after = b.size; if (b.right) b.right.before = b.size; });
  return next;
}
/** The trim made as wide as it is, on every wall. */
export const setTrim = (room, trim) => [0, 1, 2, 3].reduce((r, k) => ({ ...r, openings: setBare({ ...r, casing: room.casing }, k, null, 0, trim).openings }), { ...room, casing: trim });

/** Keeps with the openings which numbers came out of a photo. `sized` and `trimmed` are 'photo', true if set by hand, or nothing if left alone. */
export function notePhoto(room, wall, n, sized, trimmed) {
  const put = (o, k, how) => { if (!o || !how) return; if (how === 'photo') o[k] = true; else delete o[k]; }, b = n === null ? null : bareWalls(room, wall)[n];
  put(b?.left, 'afterPhoto', sized); put(b?.right, 'beforePhoto', sized); for (const o of room.openings) put(o, 'trimPhoto', trimmed);
}
/** Whether the trim width is the app's own estimate, by default or from a photo. */
export const trimGuessed = (room) => !room.casing || room.openings.some((o) => o.trimPhoto);

/** The bare wall a piece stands at, if a door or closet is so near that a few inches show; else null. */
export function wallBehind(room, item) {
  if (!item || item.kind === 'tv') return null; const f = footprint(item), k = item.turn, off = [f.y0, room.size.w - f.x1, room.size.d - f.y1, f.x0][k]; if (off > 12) return null;
  const [a, b] = horizontal(k) ? [f.x0, f.x1] : [f.y0, f.y1], c = curtainOn(room, k), shared = (s) => Math.min(b, s.to) - Math.max(a, s.from);
  const best = bareWalls(room, k).sort((p, q) => shared(q) - shared(p))[0]; if (!best || shared(best) < 4 || (c && a < c.to && b > c.from)) return null;
  return (best.left && best.left.kind !== 'window' && a - best.from < 8) || (best.right && best.right.kind !== 'window' && best.to - b < 8) ? best : null;
}
/** How a piece this wide sits on a stretch, in words. `between`: trim on both sides. */
export function sits(width, bare, trim) {
  const over = width - bare.size, both = bare.left && bare.right; if (Math.abs(over) < 0.25) return 'just fills it';
  if (over < 0) return `leaves ${inches(-over)} of bare wall`; if (over > (both ? 2 : 1) * trim + 1) return 'is too wide to stand there';
  return both ? 'covers some trim on both sides' : 'covers some of the trim';
}
/** To the nearest quarter, the way a tape says it. */
export const inches = (n) => { const q = Math.round(n * 4), i = Math.floor(q / 4), f = ['', '¼', '½', '¾'][q % 4]; return `${i || !f ? i : ''}${f}″`; };
