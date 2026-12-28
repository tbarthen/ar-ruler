// Moving furniture. One set of rules for the plan and for the room itself, so that the two can't disagree.
// Nothing here changes the room it is given: a move is { items, aside }, to be put into the room or thrown away.
// `aside` holds the pieces left out of the design. Nothing but this file and the strip in the plan looks at it.
import { arrange, besideBed, fitIn, footprint, horizontal, spotAt, troubles, wallLength } from './plan.js';
import { pictures } from './wallart.js';

/** What cannot be, as against what is only tight. */
export const cannot = (t) => t.kind !== 'tight' && t.kind !== 'path';
export const middle = (i) => { const f = footprint(i); return [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2]; };
const all = (room) => [...room.items, ...(room.aside ?? [])];

/** The room with a piece in it as given. Nightstands go along with their bed; one that has no room there goes aside. */
function put(room, piece) {
  const rest = (l) => (l ?? []).filter((i) => i.id !== piece.id), items = [...rest(room.items), piece], aside = rest(room.aside);
  if (piece.kind !== 'bed' || !items.some((i) => i.kind === 'nightstand')) return { items, aside };
  const next = besideBed(room, items); return { items: next, aside: [...aside, ...items.filter((i) => !next.some((q) => q.id === i.id))] };
}
/** A piece with its middle near `c`. Close to a wall it turns its back to it and stands against it. `turn`: how it was held so far. */
export function carry(room, id, c, turn) {
  const was = all(room).find((i) => i.id === id), item = { ...was, turn: turn ?? was.turn }, { w, d } = room.size, held = item.turn, tv = item.kind === 'tv';
  const dist = [c[1], w - c[0], d - c[1], c[0]], near = [0, 1, 2, 3].sort((a, b) => (dist[a] - (a === held ? 5 : 0)) - (dist[b] - (b === held ? 5 : 0)))[0];
  if (dist[near] < item.d / 2 + 15 || tv) item.turn = near;
  let along = horizontal(item.turn) ? c[0] : c[1], off = dist[item.turn] - item.d / 2; const L = wallLength(room, item.turn);
  if (item.kind === 'bed' && Math.abs(along - L / 2) < 3) along = L / 2; // easy to centre
  if (off < 15 || tv) off = 0; // against the wall
  [item.x, item.y] = spotAt(room, item, along, off); return put(room, item);
}
/** Takes a piece out of the design. It is kept, with its size. */
export const setAside = (room, id) => { const { items, aside = [] } = room; return { items: items.filter((i) => i.id !== id), aside: [...aside, ...items.filter((i) => i.id === id && !aside.some((q) => q.id === id))] }; };

const stands = (room, next, id) => !troubles(room, next.items, { ways: false }).some((t) => cannot(t) && t.items.includes(id));
/** A piece as near as it can stand to `c`, at most `far` inches off, or null. A tap is never exact. */
export function nearest(room, id, c, far = 18) {
  for (let r = 0; r <= far; r += 3) for (let k = 0; k < (r ? 12 : 1); k++) { const next = carry(room, id, [c[0] + r * Math.cos(k * Math.PI / 6), c[1] + r * Math.sin(k * Math.PI / 6)]); if (stands(room, next, id)) return next; }
  return null;
}
/** Brings a piece back from aside to the best free spot, or null if there is none. */
export function bringBack(room, id) {
  const item = all(room).find((i) => i.id === id), left = { ...room, ...setAside(room, id) }, bed = left.items.find((i) => i.kind === 'bed');
  const beside = item.kind === 'nightstand' && bed && besideBed(room, [...left.items, item]).find((i) => i.id === id), tries = item.kind === 'bed' ? arrange(left, [item]).map((l) => l.items[0]) : beside ? [beside] : [], last = fitIn(left, item);
  for (const p of [...tries, last]) { const next = p && put(left, p); if (next && stands(room, next, id)) return next; }
  return null;
}
/** Turns a piece where it stands: a quarter, or further if there is no room for that. Null if there is none at all. */
export function turned(room, id) {
  const was = room.items.find((i) => i.id === id), c = middle(was), { w, d } = room.size;
  for (let n = 1; n < 4; n++) {
    const item = { ...was, turn: (was.turn + n) % 4 }, k = item.turn, off = item.kind === 'bed' || item.kind === 'tv' ? 0 : [c[1], w - c[0], d - c[1], c[0]][k] - item.d / 2;
    [item.x, item.y] = spotAt(room, item, horizontal(k) ? c[0] : c[1], off); const next = put(room, item); if (stands(room, next, id)) return next;
  }
  return null;
}

const before = new WeakMap(), once = (room) => { if (!before.has(room)) before.set(room, { said: new Set(troubles(room).map((t) => t.text)), hung: pictures(room) }); return before.get(room); };
/**
 * What a move does: { no, tight, hung, all }. `no` is why it cannot be, `tight` what it makes too tight, `hung` the pictures
 * that shrink or come down, each with `text`, and `after` for once it is done, and `all` everything wrong in the room. `from` is the room as it was, unchanged.
 */
export function judge(from, next, id) {
  const room = { ...from, ...next }, old = once(from), was = new Map(from.items.map((i) => [i.id, i])), list = troubles(room);
  const moved = new Set(room.items.filter((i) => { const o = was.get(i.id); return i.id === id || !o || o.turn !== i.turn || Math.hypot(o.x - i.x, o.y - i.y) > 0.5; }).map((i) => i.id)), mine = (t) => t.items.some((k) => moved.has(k));
  const now = pictures(room), hung = room.items.some((i) => i.id === id) ? old.hung.flatMap((p) => {
    const q = now.find((o) => o.key === p.key);
    if (!q) return p.key === 'bed' && !room.items.some((i) => i.kind === 'bed') ? [] : [{ ...p, gone: true, text: `No room for the ${p.what} here. ${p.many ? 'They come' : 'It comes'} down`, after: `The ${p.what} came down: no room there` }];
    return q.W * q.T < p.W * p.T * 0.93 ? [{ ...q, text: `The ${p.what} will get smaller here`, after: `The ${p.what} got smaller to fit` }] : [];
  }) : [];
  return { no: list.find((t) => cannot(t) && mine(t)) ?? null, tight: list.find((t) => !cannot(t) && (mine(t) || !old.said.has(t.text))) ?? null, hung, all: list };
}
/** A short buzz, on phones that can. */
export const buzz = (...ms) => { try { navigator.vibrate?.(ms); } catch { /* not allowed */ } };
