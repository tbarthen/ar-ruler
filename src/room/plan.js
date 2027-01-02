// The room as numbers: its size, doors and windows, and where the furniture stands. Inches.
// Seen from above, x goes right and y goes up. Walls: 0 bottom, 1 right, 2 top, 3 left.
// An opening's `at` is where it starts along its wall, from the left or the bottom.
// A piece of furniture's x, y is the middle of its back edge; `turn` is the wall its back is to.
import { mineOf, sizeWords } from './mine.js';

export const BEDS = { twin: { name: 'Twin', w: 38, l: 75 }, full: { name: 'Full', w: 53, l: 75 }, queen: { name: 'Queen', w: 60, l: 80 }, king: { name: 'King', w: 76, l: 80 } };
export const ITEMS = {
  bed: { name: 'Bed', w: 66, d: 86, h: 41, object: 20 },
  nightstand: { name: 'Nightstand', w: 22, d: 17, h: 24, step: 1 },
  tall: { name: 'Tall dresser', w: 42, d: 19, h: 52 },
  low: { name: 'Low dresser', w: 34, d: 18, h: 30 },
  wide: { name: 'Wide dresser', w: 60, d: 19, h: 33 },
  shelf: { name: 'Bookcase', w: 36, d: 13, h: 60 },
  desk: { name: 'Desk and chair', w: 44, d: 22, h: 30, front: 22 },
  chair: { name: 'Armchair', w: 31, d: 31, h: 32 },
  sofa: { name: 'Sofa', w: 84, d: 36, h: 33 },
  coffee: { name: 'Coffee table', w: 44, d: 22, h: 17 },
  table: { name: 'Dining table and chairs', w: 60, d: 60, h: 30 }, // with its chairs pushed in, which stand along its two long sides
  bench: { name: 'Bench', w: 44, d: 17, h: 18 },
  tv: { name: 'TV on the wall', w: 50, d: 3, h: 28 },
  lamp: { name: 'Floor lamp', w: 15, d: 15, h: 62, loose: true },
  plant: { name: 'Plant', w: 18, d: 18, h: 56, loose: true },
  petbed: { name: 'Pet bed', w: 25, d: 25, h: 7, loose: true },
};
/**
 * Furniture that can be bought, drawn as it is: its true size, shape and color. A piece that is one has its key in `style`, and what it was before in `was`.
 * It belongs to the layout it was picked in, like a color. `door`: how far its door swings out, `drawer`: how far its drawer slides out. `wood` is its color, whatever the rest of the room has.
 */
export const MODELS = {
  eugene: { kind: 'nightstand', name: 'Winsome Eugene', what: 'Drawer and door', w: 18.9, d: 15, h: 25, door: 15, drawer: 10, wood: 'espresso' },
};
export const modelOf = (item) => { const m = MODELS[item?.style]; return m?.kind === item?.kind ? m : null; };
/** Whether the size of a piece is known, so that nothing may make it slimmer. */
const firm = (item) => !!(item.real || modelOf(item));
export const OPENINGS = { door: 'Door', closet: 'Closet', window: 'Window', blocked: 'Door never used' };
/** Whether a person entered how tall an opening is, and nothing changed it since. Links round to a tenth, hence the slack. */
export const tallKnown = (o) => Number.isFinite(o.tall) && Math.abs(o.tall - (o.top - o.bottom)) < 0.2;
/** An opening made `tall` high by hand. A door stands on the floor; a window keeps its top, and moves up only where the floor is in the way. */
export function setTall(room, o, tall) {
  const most = room.size.h - 3, low = o.bottom > 0 ? 1 : 0; o.tall = Math.max(20, Math.min(most - low, tall));
  if (low) { o.bottom = Math.max(low, o.top - o.tall); } o.top = o.bottom + o.tall;
}
export const WALK = 24; // inches a person needs to pass
export const TRIM = 2.6; // the boards round doors and windows, until someone measures theirs
export const trimOf = (room) => room.casing ?? TRIM;
export const CURTAIN = 7; // how far curtains stand off the wall
export const TV_LOW = 38; // how high a TV on the wall starts
const PASS = 18; // the narrowest way a person gets through

/** The piece a room is arranged around, or null if nothing in it matters more than the rest. */
const MAIN = ['bed', 'sofa', 'table'];
export const mainOf = (items) => MAIN.map((k) => items.filter((i) => i.kind === k).sort((a, b) => b.w - a.w)[0]).find(Boolean) ?? null;

let counter = 0;
export const newId = () => Date.now().toString(36) + (counter++).toString(36);
export const horizontal = (wall) => wall % 2 === 0;
export const wallLength = ({ size }, wall) => (horizontal(wall) ? size.w : size.d);
export const INWARD = [[0, 1], [-1, 0], [0, -1], [1, 0]];

/** A spot on a wall, `off` inches into the room. */
export function onWall({ size: { w, d } }, wall, along, off = 0) {
  return [[along, off], [w - off, along], [along, d - off], [off, along]][wall];
}

/** The floor a piece covers: { x0, x1, y0, y1 }. `grow` adds room at its front. */
export function footprint(item, grow = 0) {
  const { x, y, turn, w } = item, d = item.d + grow, [ix, iy] = INWARD[turn];
  return ix ? { x0: Math.min(x, x + ix * d), x1: Math.max(x, x + ix * d), y0: y - w / 2, y1: y + w / 2 } : { x0: x - w / 2, x1: x + w / 2, y0: Math.min(y, y + iy * d), y1: Math.max(y, y + iy * d) };
}
export const overlap = (a, b, slack = 0.5) => a.x0 < b.x1 - slack && b.x0 < a.x1 - slack && a.y0 < b.y1 - slack && b.y0 < a.y1 - slack;
const reach = (item) => ITEMS[item.kind].front ?? 0;
/** The floor over which a piece's drawers slide out, or null if it has none. Two pieces may share it: one opens at a time. */
const PULL = { tall: 16, low: 16, wide: 16, nightstand: 11 }; // with an inch to spare
export const STAND = 15; // how much more floor is comfortable for a person at an open dresser drawer
/** How far the drawers of a piece slide out, in inches. 0 if it has none. */
export const pullOf = (item) => modelOf(item)?.door ?? Math.max(0, Math.min(PULL[item.kind] ?? 0, item.d - 2) - 1);
const ROWS = { nightstand: [[1, 1], [1, 1]], tall: [[1.25, 1], [1.25, 1], [1.2, 1], [0.95, 2], [0.95, 2]], low: [[1, 1], [1, 1], [1, 1]], wide: [[1, 2], [1, 2], [0.8, 3]] }; // from the bottom: [share of height, number across]
/** The rows of drawers in a piece, from the bottom: { n, z0, z1, out }. `out` is how far each comes, as a share: the lowest all the way, those above it less, so that one sees into them all. */
export function drawerRows(item) {
  const m = modelOf(item); if (m) return [{ n: 1, z0: 17.3, z1: 23.6, out: m.drawer / m.door }];
  const rows = ROWS[item.kind] ?? [], foot = Math.min(4.5, item.h * 0.16), all = rows.reduce((t, r) => t + r[0], 0), space = item.h - 1.3 - foot - 1.6; let z = foot + 1;
  return rows.map(([share, n], k) => { const z0 = z; z += space * share / all; return { n, z0, z1: z - 0.7, out: 1 - 0.55 * k / (rows.length - 1) }; });
}
export function drawersOf(item) {
  const m = modelOf(item), pull = m ? m.door + 1 : Math.min(PULL[item.kind] ?? 0, item.d - 2); if (pull <= 0) return null; const [ix, iy] = INWARD[item.turn];
  return footprint({ ...item, x: item.x + ix * item.d, y: item.y + iy * item.d, d: pull });
}
/** Whether `b` stands where the drawers of `a` slide out. A pet bed is nudged aside. */
const stops = (a, b) => { const z = b.kind !== 'tv' && b.kind !== 'petbed' && a !== b && drawersOf(a); return !!z && overlap(z, footprint(b, reach(b)), 1); };
const inTheWay = (a, others) => others.some((b) => b.id !== a.id && (stops(a, b) || stops(b, a)));
/**
 * The free floor a piece needs to be used, in inches, whatever room it is in: to stand at an open drawer, for the legs of
 * who sits there, to pull out a chair. `short` is how much of it is missing. 0 if it is fine, or for anything else.
 */
const DRESSERS = ['tall', 'low', 'wide'], NEEDS = { sofa: 18, chair: 18, table: 26 }, needs = (i) => (DRESSERS.includes(i.kind) ? pullOf(i) + STAND : NEEDS[i.kind] ?? 0);
const frontOf = (room, a, items) => {
  const others = items.filter((i) => i.id !== a.id && !['tv', 'petbed', ...(a.kind === 'sofa' || a.kind === 'chair' ? ['coffee'] : [])].includes(i.kind)), g = gapBeside(room, a, (a.turn + 2) % 4, others);
  if (a.kind !== 'table') return g; const back = gapBeside(room, a, a.turn, others); return back.gap < g.gap ? back : g; // chairs on both sides
};
const short = (room, a, items) => (needs(a) ? Math.max(0, needs(a) - frontOf(room, a, items).gap) : 0);
/**
 * What opening the drawers of a piece does to the floor before it: { pull, full, left, thing, a, b, c }. They come out `pull` inches, less than `full` if `thing`
 * is in the way, and `left` is what remains between them and `thing`. On the floor that is from a (the piece) to b (the drawers) to c. Null for a piece without drawers.
 */
export function openDrawers(room, item) {
  const full = pullOf(item); if (!full) return null;
  const { gap, thing, where } = frontOf(room, item, room.items), pull = Math.max(0, Math.min(full, gap)), left = Math.max(0, gap - full), [ix, iy] = INWARD[item.turn], f = footprint(item);
  const mid = !where ? (ix ? item.y : item.x) : ix ? (Math.max(f.y0, where.y0) + Math.min(f.y1, where.y1)) / 2 : (Math.max(f.x0, where.x0) + Math.min(f.x1, where.x1)) / 2;
  const at = (out) => (ix ? [item.x + ix * (item.d + out), mid] : [mid, item.y + iy * (item.d + out)]); return { pull, full, left, thing, a: at(0), b: at(pull), c: at(pull + left) };
}
/** Whether the open drawers of two pieces would be in each other's way. */
export const drawersMeet = (a, b) => { const p = drawersOf(a), q = drawersOf(b); return !!p && !!q && overlap(p, q, 1); };
/** Whether the room itself ends before the drawers are out. */
const cramped = (room, a) => { const z = drawersOf(a); return !!z && (z.x0 < -1 || z.y0 < -1 || z.x1 > room.size.w + 1 || z.y1 > room.size.d + 1); };

/** Whether any daylight comes in: only through a window that isn't kept covered. */
export const daylight = (room) => room.openings.some((o) => o.kind === 'window' && !isShut(room, o));
/** Whether a window is always kept covered. Each layout says so for itself, in its `set` under `shut_` and the opening's id. One that doesn't goes by the room's own answer, `o.shut`. */
export const shutKey = (o) => `shut_${o.id}`, isShut = (room, o) => { const own = room.set?.[shutKey(o)]; return own ? own === '1' : !!o.shut; };
// A window, or a door nobody uses, can have a covering of its own instead of curtains from wall to wall. Which one is in `room.set`
// under `on_` and the opening's id, so that versions, undo, links and backups hold it like any other choice (`ownCover` in style.js reads it).
export const coverKey = (o) => `on_${o.id}`, coverable = (o) => o.kind === 'window' || o.kind === 'blocked';
export const coverOn = (room, o) => (coverable(o) && room.set?.[coverKey(o)]) || null;
/** Whether the openings of a wall are covered one by one. One without a covering of its own is bare there. */
export const oneByOne = (room, wall) => room.openings.some((o) => o.wall === wall && coverOn(room, o));
export const ownCovers = (set) => Object.fromEntries(Object.entries(set ?? {}).filter(([k]) => k.startsWith('on_')));
/** Choices with other coverings of their own: those in `from`, and no others. */
export const withCovers = (set, from) => ({ ...Object.fromEntries(Object.entries(set).filter(([k]) => !k.startsWith('on_'))), ...ownCovers(from) });
/** Whether what covers an opening stays in every idea: by itself (its `on_` key is in `room.keep`), or with all that covers the windows ('curtains'). */
export const coverStays = (room, o) => !!room.keep?.some((k) => k === 'curtains' || k === coverKey(o));
/** Turns that on or off for one opening. The others stay or change as they did. */
export function keepCover(room, o) { if (coverStays(room, o)) return unlock(room, [coverKey(o)]); room.keep = [...(room.keep ?? []), coverKey(o)]; noteCovers(room); }
/** Lets ideas change these parts again, by their keys in `room.keep` or `room.set`. Every other covering that stayed goes on doing so. */
export function unlock(room, keys) {
  const keep = new Set(room.keep ?? []); if (keys.some((k) => k === 'curtains' || k.startsWith('on_')) && keep.delete('curtains')) for (const o of room.openings) if (coverOn(room, o)) keep.add(coverKey(o));
  for (const k of keys) keep.delete(k); room.keep = [...keep]; noteCovers(room);
}
/** Remembers the kept coverings as they are now, and forgets those that are gone from every layout. */
export function noteCovers(room) {
  const keep = room.keep ?? []; if (keep.includes('curtains')) { room.now = withCovers(room.now ?? {}, room.set); return; }
  const now = withCovers(room.now ?? {}, {}); room.keep = keep.filter((k) => !k.startsWith('on_') || [room, room.base, ...(room.saved ?? [])].some((d) => d?.set?.[k])); for (const k of room.keep) if (k.startsWith('on_') && room.set[k]) now[k] = room.set[k]; room.now = now;
}
/** What is locked, as it is in the layout on show. A lock holds off new ideas; it never carries a choice from one layout to another. */
export function nowHere(room) {
  const keep = room.keep ?? [], now = withCovers(room.now ?? {}, keep.includes('curtains') ? room.set : {}); for (const k of keep) if (room.set[k]) now[k] = room.set[k]; return now;
}
/** Choices with the coverings that stay put back. The rest of the wall of one that stays keeps a covering too, instead of going bare. */
export function heldCovers(room, set) {
  if (room.keep?.includes('curtains')) return withCovers(set, room.now); const out = { ...set };
  for (const o of room.openings) { const k = coverKey(o); if (!room.keep?.includes(k) || !room.now?.[k]) continue; out[k] = room.now[k]; for (const q of room.openings) if (q.wall === o.wall && !out[coverKey(q)] && coverOn(room, q)) out[coverKey(q)] = coverOn(room, q); }
  return out;
}
/** Where an opening's own covering hangs: { from, to, lo, hi, deep }, or null. Coverings on one wall end at the same height. */
export function coverSpan(room, o) {
  const kind = coverOn(room, o)?.split('-')[0]; if (!kind || kind === 'bare') return null; if (kind === 'mine') return mineSpan(room, o, mineOf(coverOn(room, o)));
  const t = trimOf(room), a = o.at - t, b = a + o.width + 2 * t, L = wallLength(room, o.wall), here = room.openings.filter((q) => q.wall === o.wall && q !== o), drapes = kind === 'drapes', want = drapes ? 5 : 1.4;
  const left = Math.max(0, ...here.filter((q) => q.at < o.at).map((q) => q.at + q.width + t)), right = Math.min(L, ...here.filter((q) => q.at > o.at).map((q) => q.at - t));
  const side = (gap, end) => Math.max(0, Math.min(want, end ? gap - 1.2 : gap * 0.3)), top = Math.max(...room.openings.filter((q) => q.wall === o.wall && coverSpanKind(room, q)).map((q) => q.top)) + t;
  return { from: a - side(a - left, left === 0), to: b + side(right - b, right === L), lo: drapes ? 0.4 : o.bottom ? o.bottom - t - 1.5 : 1.5, hi: Math.min(room.size.h - 7, top + (drapes ? 5.5 : 3)), deep: drapes ? CURTAIN : 5 };
}
/** A hanging or shade of the person's own before a window or a door nobody uses, at its real size: in the middle, its top a little over the trim, or as low as it takes. Null if it is too large for the place. `bare`: how much of the door or window shows, { side, under }, and `frame`: how much of its frame at the sides. */
export function mineSpan(room, o, m) {
  if (!m || !coverable(o)) return null; const t = trimOf(room), L = wallLength(room, o.wall), here = room.openings.filter((q) => q.wall === o.wall && q !== o), mid = o.at + o.width / 2, top = o.top + t;
  const left = Math.max(1, ...here.filter((q) => q.at < o.at).map((q) => q.at + q.width + t + 0.5)), right = Math.min(L - 1, ...here.filter((q) => q.at > o.at).map((q) => q.at - t - 0.5)); if (m.w > right - left || m.h > room.size.h - 4) return null;
  const at = Math.max(left + m.w / 2, Math.min(right - m.w / 2, mid)), hi = Math.max(m.h + 0.5, Math.min(room.size.h - 3, top + 2)), lo = hi - m.h; return { from: at - m.w / 2, to: at + m.w / 2, lo, hi, deep: 5, bare: { side: Math.max(0, at - m.w / 2 - o.at, o.at + o.width - at - m.w / 2), under: Math.max(0, lo - (o.kind === 'window' ? o.bottom : 6)), frame: Math.max(0, at - m.w / 2 - (o.at - t), o.at + o.width + t - at - m.w / 2) } };
}
const coverSpanKind = (room, o) => { const c = coverOn(room, o); return c && c !== 'bare'; };
/** Everything that hangs before a wall: [{ from, to, deep }]. */
export function veils(room, wall) {
  const c = curtainOn(room, wall); if (c) return [{ ...c, deep: CURTAIN }];
  return room.openings.filter((o) => o.wall === wall).map((o) => coverSpan(room, o)).filter(Boolean);
}
/** The stretch of wall that curtains cover, or null. Wall to wall, unless a door or closet in use is in the way. */
export function curtainOn(room, wall) {
  const here = room.openings.filter((o) => o.wall === wall), windows = here.filter((o) => o.kind === 'window');
  if (!windows.length || oneByOne(room, wall)) return null;
  const stops = here.filter((o) => o.kind === 'door' || o.kind === 'closet').map((o) => [o.at - trimOf(room) - 0.4, o.at + o.width + trimOf(room) + 0.4]);
  let from = 1, to = wallLength(room, wall) - 1; const at = windows[0].at + windows[0].width / 2;
  for (const [a, b] of stops) { if (b <= at) from = Math.max(from, b); else if (a >= at) to = Math.min(to, a); }
  return { from, to };
}
/** How far off the wall furniture must stand. */
export function gapAt(room, wall, from, to) {
  return Math.max(1, ...veils(room, wall).filter((c) => from < c.to && to > c.from).map((c) => c.deep));
}

/** Floor that must stay free: where doors swing, and in front of closets. */
export function keepClear(room) {
  return room.openings.filter((o) => o.kind === 'door' || o.kind === 'closet').map((o) => {
    const depth = o.kind === 'door' ? (o.width > 48 ? o.width / 2 : o.width) : WALK, // wider than 48 is a double door
      a = onWall(room, o.wall, o.at), b = onWall(room, o.wall, o.at + o.width, depth);
    return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]), opening: o };
  });
}

/** The floor under the curtains, which run along the wall in front of whatever else is there. */
export function curtains(room) {
  return [0, 1, 2, 3].flatMap((k) => veils(room, k).map((c) => ({ ...between(onWall(room, k, c.from), onWall(room, k, c.to, c.deep)), wall: k, curtain: true })));
}
const between = (a, b) => ({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) });
/** The nearest spot to `along` a wall, `off` it, where a piece is inside the room and clear of the curtains: [x, y]. */
export function spotAt(room, item, along, off) {
  const { turn, w } = item, L = wallLength(room, turn), deep = horizontal(turn) ? room.size.d : room.size.w, [first, last] = horizontal(turn) ? [3, 1] : [0, 2];
  const back = (a) => Math.min(Math.max(off, gapAt(room, turn, a - w / 2, a + w / 2)), deep - item.d - gapAt(room, (turn + 2) % 4, a - w / 2, a + w / 2));
  for (let n = 0; n < 2; n++) {
    const [x, y] = onWall(room, turn, along, back(along)), f = footprint({ ...item, x, y }), [from, to] = horizontal(turn) ? [f.y0, f.y1] : [f.x0, f.x1];
    const lo = gapAt(room, first, from, to) - 0.5 + w / 2, hi = L - gapAt(room, last, from, to) + 0.5 - w / 2; along = lo > hi ? L / 2 : Math.max(lo, Math.min(hi, along));
  }
  return onWall(room, turn, along, back(along));
}
/** Everywhere no furniture may stand. Every way of placing a piece, and every check, goes by this. */
export const offLimits = (room) => [...keepClear(room), ...curtains(room)];
/** What a TV on the wall may not hang over: openings, curtains and whatever stands up in front of it. */
const noTv = (room, items) => [...room.openings.map((o) => ({ ...between(onWall(room, o.wall, o.at), onWall(room, o.wall, o.at + o.width, 3)), what: OPENINGS[o.kind].toLowerCase() })), ...curtains(room).map((c) => ({ ...c, what: 'curtains' })), ...items.filter((i) => i.kind !== 'tv' && i.h > TV_LOW).map((i) => ({ ...footprint(i), what: ITEMS[i.kind].name.toLowerCase(), id: i.id }))];

/** Free floor on one side of a piece, up to the next thing or wall: { gap, thing, where }. `side` is the wall it faces. */
export function gapBeside(room, item, side, others = room.items.filter((i) => i !== item && !['tv', 'nightstand', 'petbed'].includes(i.kind))) {
  const { w, d } = room.size, b = footprint(item, reach(item)), h = horizontal(side), edge = [b.y0, w - b.x1, d - b.y1, b.x0][side];
  let gap = edge - gapAt(room, side, h ? b.x0 : b.y0, h ? b.x1 : b.y1) + 1, thing = 'wall', where = null;
  for (const o of others) {
    const f = footprint(o, reach(o)), across = h ? Math.min(f.x1, b.x1) - Math.max(f.x0, b.x0) : Math.min(f.y1, b.y1) - Math.max(f.y0, b.y0);
    const g = [b.y0 - f.y1, f.x0 - b.x1, f.y0 - b.y1, b.x0 - f.x1][side];
    if (across > 1 && g > -0.5 && g < gap) { gap = g; thing = ITEMS[o.kind].name.toLowerCase(); where = f; }
  }
  return { gap, thing, where };
}

const RUGS = [[60, 96, '5′ × 8′'], [72, 108, '6′ × 9′'], [96, 120, '8′ × 10′'], [108, 144, '9′ × 12′']];
/**
 * The rug sold in shops that suits the bed, its long side across it: as large as goes in without running under
 * dressers or up to the walls. From y0 to y1 off the wall behind the bed, its middle `along` that wall.
 */
export function rugPlace(room) {
  const m = mineOf(room.set?.rug); return m ? mineRug(room, m) : usualRug(room);
}
/** The person's own rug at its real size, where a rug goes in this room; turned the other way if it only fits so. `fits` is false if it is larger than the floor. `under`: what stands on its far end. */
function mineRug(room, m) {
  const main = mainOf(room.items), turn = main?.turn ?? 0, h = horizontal(turn), long = wallLength(room, turn), deep = h ? room.size.d : room.size.w, [lo, hi] = h ? [3, 1] : [0, 2], edge = (k) => Math.max(1, ...veils(room, k).map((c) => c.deep + 0.5)), a = edge(lo), b = edge(hi), end = deep - edge((turn + 2) % 4), start = main ? 1 : edge(turn), usual = usualRug(room);
  const from = (f) => [f.y0, room.size.w - f.x1, room.size.d - f.y1, f.x0][turn], foot = main && from(footprint(main)) + main.d;
  for (const turned of [m.turned, !m.turned]) {
    const [w, s] = turned ? [m.h, m.w] : [m.w, m.h]; if (w > long - a - b || s > end - start) continue;
    const along = Math.max(a + w / 2, Math.min(long - b - w / 2, usual.along)), over = room.items.filter((i) => ['tall', 'low', 'wide', 'shelf', 'desk'].includes(i.kind)).map((i) => ({ i, f: footprint(i) })).filter(({ f }) => { const [p, q] = h ? [f.x0, f.x1] : [f.y0, f.y1]; return main && from(f) >= foot - 2 && p < along + w / 2 && q > along - w / 2; }), stop = Math.min(end, ...over.map(({ f }) => from(f) - 1));
    const want = main?.kind === 'bed' ? Math.max(30, foot + 20 - s) : main?.kind === 'sofa' ? usual.y0 : (usual.y0 + usual.y1 - s) / 2, clear = stop - s >= Math.min(want, 8), y0 = Math.max(start, Math.min(want, (clear ? stop : end) - s)), y1 = y0 + s, [x, y] = onWall(room, turn, along, y0);
    return { own: true, w, y0, y1, along, turn, turned, foot, name: sizeWords(m.w, m.h, true), fits: true, under: over.filter(({ f }) => from(f) < y1 - 1).map(({ i }) => i.kind), place: footprint({ x, y, turn, w, d: s }), next: null };
  }
  return { ...usual, own: true, name: sizeWords(m.w, m.h, true), fits: false, next: null };
}
function usualRug(room) {
  const bed = room.items.find((i) => i.kind === 'bed'), { w: W, d: D } = room.size;
  const sofa = !bed && room.items.find((i) => i.kind === 'sofa');
  if (sofa) { // its front legs on the rug, the rug a little wider than the sofa
    const h = horizontal(sofa.turn), long = wallLength(room, sofa.turn), deep = h ? D : W, back = [sofa.y, W - sofa.x, D - sofa.y, sofa.x][sofa.turn], y0 = back + sofa.d - 9, w = Math.min(sofa.w + 24, 120, long - 16);
    return { w, y0, y1: Math.max(y0 + 36, Math.min(y0 + 84, deep - 20)), along: Math.max(8 + w / 2, Math.min(long - 8 - w / 2, h ? sofa.x : sofa.y)), turn: sofa.turn };
  }
  const table = !bed && room.items.find((i) => i.kind === 'table');
  if (table) { // under the table and its chairs, also when they are pulled out
    const h = horizontal(table.turn), long = wallLength(room, table.turn), deep = h ? D : W, back = [table.y, W - table.x, D - table.y, table.x][table.turn], along = h ? table.x : table.y, w = Math.min(table.w + 48, (Math.min(along, long - along) - 6) * 2), out = Math.min(18, back - 6, deep - 6 - back - table.d);
    return { w: Math.max(w, table.w), y0: back - Math.max(0, out), y1: back + table.d + Math.max(0, out), along, turn: table.turn };
  }
  if (!bed) return { w: W * 0.6, y0: D * 0.22, y1: D * 0.78, along: W / 2 };
  const h = horizontal(bed.turn), long = wallLength(room, bed.turn), deep = h ? D : W, b = footprint(bed), from = (f) => [f.y0, W - f.x1, D - f.y1, f.x0][bed.turn], foot = from(b) + bed.d, y0 = 30, mid = h ? bed.x : bed.y;
  const [lo, hi] = h ? [3, 1] : [0, 2], edges = [lo, hi].map((k) => Math.max(6, ...veils(room, k).map((c) => c.deep + 1))), room2 = long - edges[0] - edges[1], at = (w) => Math.max(edges[0] + w / 2, Math.min(long - edges[1] - w / 2, mid));
  const stop = (w) => Math.min(deep - 10, ...room.items.filter((i) => ['tall', 'low', 'wide', 'shelf', 'desk'].includes(i.kind)).map((i) => footprint(i)).filter((f) => { const [p, q] = h ? [f.x0, f.x1] : [f.y0, f.y1]; return from(f) >= foot - 2 && p < at(w) + w / 2 && q > at(w) - w / 2; }).map((f) => from(f) - 1));
  const ok = ([s, w]) => w <= room2 && y0 + s <= stop(w), wanted = RUGS.filter(([, w]) => (w - bed.w) / 2 <= 33), fit = wanted.filter(ok).at(-1), [s, w, name] = fit ?? RUGS[0], bigger = wanted[wanted.findIndex((r) => r[2] === name) + 1], wide = Math.min(w, room2), y1 = Math.min(y0 + s, deep - 6), along = at(wide), [x, y] = onWall(room, bed.turn, along, y0);
  return { w: wide, y0, y1, along, foot, name, fits: !!fit, place: footprint({ x, y, turn: bed.turn, w: wide, d: y1 - y0 }), next: fit && bigger ? { name: bigger[2], why: bigger[1] > room2 ? 'reach the walls' : stop(bigger[1]) < deep - 10 ? 'run under the furniture across from the bed' : 'nearly reach the wall across from the bed' } : null };
}

/**
 * Straight lines from each side of a piece to the nearest thing, curtain or wall, wherever along that side it is: { side, a, b, n, sure, to }.
 * `sure` if both sizes are real; `to` is the piece it ends at, if it is one.
 */
export function gapsRound(room, item) {
  const f = footprint(item), { w, d } = room.size, others = [...room.items.filter((i) => i !== item && i.kind !== 'tv' && !(item.kind === 'bed' && i.kind === 'nightstand')).map((i) => ({ ...footprint(i), sure: firm(i), id: i.id })), ...curtains(room).map((c) => ({ ...c, sure: true }))];
  return [0, 1, 2, 3].map((side) => {
    const h = horizontal(side), [p, q] = h ? [f.x0, f.x1] : [f.y0, f.y1]; let n = [f.y0, w - f.x1, d - f.y1, f.x0][side], mid = (p + q) / 2, sure = true, to = null;
    for (const o of others) {
      const from = Math.max(p, h ? o.x0 : o.y0), end = Math.min(q, h ? o.x1 : o.y1), g = [f.y0 - o.y1, o.x0 - f.x1, o.y0 - f.y1, f.x0 - o.x1][side];
      if (end - from > 1 && g > -1 && g < n) { n = g; mid = (from + end) / 2; sure = o.sure; to = o.id ?? null; }
    }
    const a = [[mid, f.y0], [f.x1, mid], [mid, f.y1], [f.x0, mid]][side], [ix, iy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side];
    return { side, a, b: [a[0] + ix * n, a[1] + iy * n], n, sure: !!(sure && firm(item)), to };
  }).filter((g) => g.n > 7);
}

/** Everything wrong with where things stand, in words, with the place on the floor. */
export function troubles(room, items = room.items, { ways = true } = {}) { // `ways`: also whether one can walk everywhere, which takes longest
  const out = [], solid = items.filter((i) => i.kind !== 'tv'), foot = new Map(solid.map((i) => [i, footprint(i, reach(i))])), name = (i) => ITEMS[i.kind].name.toLowerCase(), opens = (i) => (modelOf(i) ? 'door' : 'drawers');
  const { w, d } = room.size;
  solid.forEach((a, k) => {
    const fa = foot.get(a);
    for (const b of solid.slice(k + 1)) if (overlap(fa, foot.get(b))) out.push({ kind: 'hit', items: [a.id, b.id], place: meet(fa, foot.get(b)), text: `The ${name(a)} and ${name(b)} are in the same spot` });
    for (const c of curtains(room)) if (overlap(fa, c, 1)) out.push({ kind: 'curtain', items: [a.id], place: meet(fa, c), text: `The ${name(a)} stands in the curtains` });
    if (a.h > room.size.h) out.push({ kind: 'out', items: [a.id], place: fa, text: `The ${name(a)} is taller than the ceiling` });
    for (const c of keepClear(room)) if (overlap(fa, c, 1)) {
      // What a hand or a foot moves aside blocks nothing for good: a pet bed is fine at a closet, and the rest is only worth a word.
      const door = c.opening.kind === 'door', soft = a.kind === 'petbed'; if (soft && !door) continue;
      if (soft || (ITEMS[a.kind].loose && !door)) out.push({ kind: 'tight', items: [a.id], place: meet(fa, c), text: door ? `The door bumps into the ${name(a)} when it opens` : `The ${name(a)} is in front of the closet` });
      else out.push({ kind: 'door', items: [a.id], place: meet(fa, c), text: c.opening.kind === 'door' ? `The ${name(a)} stops the door from opening` : `The ${name(a)} is in front of the closet` });
    }
    if (fa.x0 < -0.6 || fa.y0 < -0.6 || fa.x1 > w + 0.6 || fa.y1 > d + 0.6) out.push({ kind: 'out', items: [a.id], place: fa, text: `The ${name(a)} doesn’t fit there` });
  });
  for (const tv of items.filter((i) => i.kind === 'tv')) { const f = footprint(tv), over = noTv(room, items).find((o) => overlap(f, o)); if (over) out.push({ kind: 'hit', items: [tv.id, ...(over.id ? [over.id] : [])], place: meet(f, over), text: `The TV hangs where the ${over.what} ${over.what === 'curtains' ? 'are' : 'is'}` }); }
  for (const a of solid) { // drawers have to open
    if (cramped(room, a)) out.push({ kind: 'drawer', items: [a.id], place: drawersOf(a), text: `No room to open the ${opens(a)} of the ${name(a)}` });
    for (const b of solid) if (stops(a, b) && !overlap(foot.get(a), foot.get(b))) out.push({ kind: ITEMS[b.kind].loose ? 'tight' : 'drawer', items: [a.id, b.id], place: meet(drawersOf(a), foot.get(b)), text: `The ${name(b)} stops the ${opens(a)} of the ${name(a)} from opening` });
  }
  for (const a of solid.filter((i) => (needs(i) || i.kind === 'shelf') && !out.some((t) => t.kind === 'drawer' && t.items[0] === i.id))) { // room to stand in front
    const { gap, thing } = frontOf(room, a, items), left = Math.max(0, Math.round(gap));
    if (needs(a)) { const lack = short(room, a, items); if (lack > 0.5) out.push({ kind: 'tight', stand: true, lack, items: [a.id], gap, place: footprint(a), text: DRESSERS.includes(a.kind) ? `With a drawer of the ${name(a)} open, you have ${Math.max(0, Math.round(gap - pullOf(a)))}″ to stand in. ${STAND}″ is comfortable` : `There’s ${left}″ ${a.kind === 'table' ? 'to pull out the chairs' : `for your legs in front of the ${name(a)}`}. ${needs(a)}″ is comfortable` }); }
    else if (gap < PASS && thing !== 'bed') out.push({ kind: 'tight', items: [a.id], gap, place: footprint(a), text: `There’s only ${left}″ in front of the ${name(a)}` });
  }
  // Narrow ways past the bed.
  const bed = items.find((i) => i.kind === 'bed');
  if (bed) {
    const b = foot.get(bed), others = solid.filter((i) => i !== bed && i.kind !== 'nightstand' && !(i.kind === 'petbed')), walls = [0, 1, 2, 3].filter((k) => k !== bed.turn);
    for (const side of walls) {
      const h = horizontal(side), { gap, thing, where } = gapBeside(room, bed, side, others);
      const narrowBed = bed.w < 50 && side !== (bed.turn + 2) % 4; // a twin may stand against a wall
      if (gap < WALK && !(gap < 4 && narrowBed)) {
        const place = { ...b };
        if (side === 0) { place.y1 = b.y0; place.y0 = b.y0 - gap; } if (side === 2) { place.y0 = b.y1; place.y1 = b.y1 + gap; } if (side === 1) { place.x0 = b.x1; place.x1 = b.x1 + gap; } if (side === 3) { place.x1 = b.x0; place.x0 = b.x0 - gap; }
        if (where) { if (h) { place.x0 = Math.max(b.x0, where.x0); place.x1 = Math.min(b.x1, where.x1); } else { place.y0 = Math.max(b.y0, where.y0); place.y1 = Math.min(b.y1, where.y1); } }
        out.push({ kind: 'tight', lack: WALK - gap, items: [bed.id], place, gap, text: gap < 4 ? `No way past the bed by the ${thing}` : `There’s ${Math.round(gap) < WALK ? '' : 'just under '}${Math.round(gap)}″ to walk between the bed and the ${thing}. ${WALK}″ is comfortable` });
      }
    }
  }
  if (ways) {
    const none = cutOff(room, solid); out.push(...none);
    // One gets there, but has to squeeze through on the way: worth a word, unless one of the above already says so.
    if (!none.length && !out.some((t) => t.kind === 'tight')) { const t = cutOff(room, solid, WALK - 2).find((q) => q.items.length || q.place); if (t) out.push({ ...t, kind: 'tight', lack: cutOff(room, solid, WALK - 4).length ? 6 : 2, text: t.text.replace('No way to walk from the door to', 'A tight squeeze to get to').replace('No way to walk to', 'A tight squeeze to get to') }); }
  }
  return out;
}
/**
 * What nobody can walk to from the door: finds the way over the floor, for someone `wide` inches across. It asks this of
 * every piece one uses, of closets, and of the floor itself, whatever stands around it.
 */
function cutOff(room, solid, wide = PASS) {
  const doors = keepClear(room).filter((c) => c.opening.kind === 'door'); if (!doors.length) return [];
  const { w, d } = room.size, step = Math.max(2, Math.max(w, d) / 90), nx = Math.floor(w / step), ny = Math.floor(d / step), r = wide / 2, things = solid.filter((i) => i.kind !== 'petbed').map((i) => footprint(i)); // one steps over a pet bed
  const free = new Uint8Array(nx * ny), seen = new Uint8Array(nx * ny), at = (i) => [(i % nx + 0.5) * step, (Math.floor(i / nx) + 0.5) * step], far = (f, x, y) => Math.hypot(Math.max(f.x0 - x, 0, x - f.x1), Math.max(f.y0 - y, 0, y - f.y1));
  const cells = (f, near, use) => { // every cell whose middle is within `near` of a piece of floor
    for (let v = Math.max(0, Math.floor((f.y0 - near) / step)), y1 = Math.min(ny - 1, Math.ceil((f.y1 + near) / step)); v <= y1; v++) for (let u = Math.max(0, Math.floor((f.x0 - near) / step)), x1 = Math.min(nx - 1, Math.ceil((f.x1 + near) / step)); u <= x1; u++) { const i = v * nx + u; if (far(f, ...at(i)) <= near && use(i)) return true; }
    return false;
  };
  cells({ x0: r, x1: w - r, y0: r, y1: d - r }, step * 0.7, (i) => { free[i] = 1; }); for (const f of things) cells(f, r - step / 2 - 0.01, (i) => { free[i] = 0; });
  const from = (f) => { const todo = []; cells(f, 0, (i) => { if (free[i] && !seen[i]) { seen[i] = 1; todo.push(i); } }); while (todo.length) { const i = todo.pop(), x = i % nx; for (const j of [x ? i - 1 : -1, x < nx - 1 ? i + 1 : -1, i - nx, i + nx]) if (j >= 0 && j < free.length && free[j] && !seen[j]) { seen[j] = 1; todo.push(j); } } };
  const reached = (f) => cells(f, 0, (i) => seen[i] === 1);
  // From the first door to every other one, then on from all of them.
  from(doors[0]); const apart = doors.slice(1).find((f) => !reached(f)); for (const f of doors) from(f);
  // The floor someone stands on to use a piece: its front, or for a bed its two long sides.
  const stand = (i) => {
    const k = wide + step, b = footprint(i), [ix, iy] = INWARD[i.turn];
    if (i.kind !== 'bed') return [footprint({ ...i, x: i.x + ix * i.d, y: i.y + iy * i.d, d: k })];
    return horizontal(i.turn) ? [{ ...b, x0: b.x0 - k, x1: b.x0 }, { ...b, x0: b.x1, x1: b.x1 + k }] : [{ ...b, y0: b.y0 - k, y1: b.y0 }, { ...b, y0: b.y1, y1: b.y1 + k }];
  };
  // A bed for two is walked to from both sides, up to the pillows: not just to a corner of its foot. A side that is against the wall is told elsewhere.
  const pillows = (i) => [0, 1, 2, 3].filter((s) => horizontal(s) !== horizontal(i.turn) && gapBeside(room, i, s, []).gap >= PASS).map((s) => {
    const half = footprint({ ...i, d: i.d / 2 }), k = PASS; return s === 0 ? { ...half, y0: half.y0 - k, y1: half.y0 } : s === 2 ? { ...half, y0: half.y1, y1: half.y1 + k } : s === 1 ? { ...half, x0: half.x1, x1: half.x1 + k } : { ...half, x0: half.x0 - k, x1: half.x0 };
  });
  // Floor with room to stand on that is walled in, by anything.
  const lost = []; if (wide === PASS) for (let i = 0; i < free.length; i++) if (free[i] && !seen[i]) {
    const part = [i]; seen[i] = 2; for (let n = 0; n < part.length; n++) { const c = part[n], x = c % nx; for (const j of [x ? c - 1 : -1, x < nx - 1 ? c + 1 : -1, c - nx, c + nx]) if (j >= 0 && j < free.length && free[j] && !seen[j]) { seen[j] = 2; part.push(j); } }
    if (part.length * step * step > 220) { const p = part.map(at), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), place = { x0: Math.min(...xs) - r, x1: Math.max(...xs) + r, y0: Math.min(...ys) - r, y1: Math.max(...ys) + r }; lost.push({ place, by: solid.filter((q) => q.kind !== 'petbed' && overlap(footprint(q), { x0: place.x0 - 3, x1: place.x1 + 3, y0: place.y0 - 3, y1: place.y1 + 3 }, 0)) }); }
  }
  const oneSided = solid.filter((i) => i.kind === 'bed' && i.w >= 50 && stand(i).some(reached) && !pillows(i).every(reached));
  return [...(apart ? [{ kind: 'path', items: [], place: apart, text: 'No way to walk from one door to the other' }] : []), ...oneSided.map((i) => ({ kind: 'path', items: [i.id], place: footprint(i), text: 'No way to walk to one side of the bed' })), ...solid.filter((i) => ['bed', 'tall', 'low', 'wide', 'shelf', 'desk', 'chair', 'bench', 'sofa', 'coffee', 'table'].includes(i.kind) && !stand(i).some(reached)).map((i) => ({ kind: 'path', items: [i.id], place: footprint(i), text: `No way to walk from the door to the ${ITEMS[i.kind].name.toLowerCase()}` })),
    ...keepClear(room).filter((c) => c.opening.kind === 'closet' && !reached(c)).map((c) => ({ kind: 'path', items: [], place: c, text: 'No way to walk from the door to the closet' })),
    ...lost.filter((l) => !oneSided.some((i) => l.by.includes(i))).map((l) => ({ kind: 'path', items: l.by.map((i) => i.id), place: l.place, text: 'No way to walk to part of the room' }))];
}
/** Whether someone could climb out of a window, going by its size: 20 by 24 inches, no higher than 44. */
export const wayOut = (room) => room.openings.some((o) => o.kind === 'window' && o.width >= 20 && o.top - o.bottom >= 24 && o.bottom <= 44);
/** Heavy pieces in front of a door that isn't used, where it may be the only other way out in a fire: [item]. What a hand moves aside is fine. */
export function atExit(room, items = room.items) {
  if (wayOut(room)) return [];
  const doors = room.openings.filter((o) => o.kind === 'blocked').map((o) => between(onWall(room, o.wall, o.at + 2), onWall(room, o.wall, o.at + o.width - 2, WALK)));
  return items.filter((i) => !ITEMS[i.kind].loose && !['nightstand', 'tv'].includes(i.kind) && doors.some((f) => overlap(f, footprint(i), 1)));
}
const meet = (a, b) => ({ x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) });

/** Puts nightstands on both sides of the bed, where there is room. */
export function besideBed(room, items, { keepAll = false, stay } = {}) { // `stay`: ids of those that are not to be moved
  const bed = items.find((i) => i.kind === 'bed'), stands = items.filter((i) => i.kind === 'nightstand' && !stay?.has(i.id));
  if (!bed) return items;
  const [ix, iy] = INWARD[bed.turn], placed = [];
  const axis = ix ? 'y' : 'x', end = ix ? room.size.d : room.size.w;
  const spots = [1, -1].map((s) => (item) => {
    const p = { ...item, turn: bed.turn, x: bed.x, y: bed.y }; p[axis] += s * (bed.w / 2 + item.w / 2 + 2);
    const over = Math.max(0, p[axis] + item.w / 2 - end) - Math.max(0, item.w / 2 - p[axis]); if (firm(item) && Math.abs(over) <= 1.5) p[axis] -= over; // one that can't be slimmer goes closer to the bed before it goes into the wall
    return p;
  });
  // Each keeps to the side of the bed it is on, now that the two can differ.
  const there = stands.every((i) => i.turn === bed.turn), sides = there && stands.length === 2 ? [...stands].sort((a, b) => b[axis] - a[axis]) : there && keepAll && stands.length === 1 ? (stands[0][axis] < bed[axis] ? [null, stands[0]] : stands) : [], own = new Map(sides.map((i, n) => [i?.id, spots[n]]));
  const rest = items.filter((i) => !stands.includes(i)), others = rest.map((i) => footprint(i, reach(i))), clear = offLimits(room), open = (p) => !cramped(room, p) && !inTheWay(p, rest);
  for (let stand of stands) {
    // A slimmer one, if that is what fits, unless this is the size of the real one.
    const free = (item) => spots.some((spot) => { const f = footprint(spot(item)); return open(spot(item)) && f.x0 > -0.5 && f.y0 > -0.5 && f.x1 < room.size.w + 0.5 && f.y1 < room.size.d + 0.5 && ![...others, ...clear].some((o) => overlap(f, o)); });
    const mine = own.get(stand.id); if (mine && spots.length > 1 && spots.includes(mine)) spots.sort((a, b) => (b === mine) - (a === mine));
    for (let w = stand.w; w >= (firm(stand) ? stand.w : 14); w--) if (free({ ...stand, w })) { stand = { ...stand, w }; break; }
    const k = spots.findIndex((spot) => { const f = footprint(spot(stand)); return open(spot(stand)) && f.x0 > -0.5 && f.y0 > -0.5 && f.x1 < room.size.w + 0.5 && f.y1 < room.size.d + 0.5 && ![...others, ...clear].some((o) => overlap(f, o)); });
    if (k >= 0) placed.push(spots.splice(k, 1)[0](stand)); else if (keepAll) { // no room for it: as near as it goes, for the user to sort out
      const p = spots.length ? spots.shift()(stand) : { ...stand }, f = footprint(p); p.x += Math.max(0, -f.x0) - Math.max(0, f.x1 - room.size.w); p.y += Math.max(0, -f.y0) - Math.max(0, f.y1 - room.size.d); placed.push(p);
    }
  }
  return [...rest, ...placed];
}

const centre = (i) => { const f = footprint(i); return [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2]; };
/** Where a dining table can stand: free on all sides if there is room, so that the chairs come out. `wall`: 4 in the middle, else the wall it is nearest to. */
function tableSpots(room, item, stops) {
  const { w: W, d: D } = room.size, out = [], by = Math.max(3, (W + D) / 80);
  for (const turn of [0, 1]) {
    const [ix, iy] = INWARD[turn], a = (ix ? item.d : item.w) / 2, b = (ix ? item.w : item.d) / 2, long = item.w >= item.d === (W >= D) ? turn === 0 : turn === 1;
    for (let cx = a + 1; cx <= W - a - 1; cx += by) for (let cy = b + 1; cy <= D - b - 1; cy += by) {
      const p = { ...item, turn, x: cx - ix * item.d / 2, y: cy - iy * item.d / 2 }, f = footprint(p); if (stops.some((q) => overlap(f, q))) continue;
      const gap = [cy - b, W - cx - a, D - cy - b, cx - a].map((g, k) => stops.reduce((n, q) => { const [over, away] = [[Math.min(f.x1, q.x1) - Math.max(f.x0, q.x0), f.y0 - q.y1], [Math.min(f.y1, q.y1) - Math.max(f.y0, q.y0), q.x0 - f.x1], [Math.min(f.x1, q.x1) - Math.max(f.x0, q.x0), q.y0 - f.y1], [Math.min(f.y1, q.y1) - Math.max(f.y0, q.y0), f.x0 - q.x1]][k]; return over > 1 && away > -1 && away < n && !q.opening ? away : n; }, g));
      const walls = [cy - b, W - cx - a, D - cy - b, cx - a], near = Math.min(...walls), chairs = [turn, (turn + 2) % 4], wall = near >= 14 ? 4 : walls.indexOf(near);
      out.push({ b: p, wall, score: 100 - gap.reduce((t, g, k) => t + Math.max(0, 36 - g) * (chairs.includes(k) ? 1.6 : 0.8), 0) - Math.hypot(cx - W / 2, cy - D / 2) * 0.25 + (long ? 5 : 0) });
    }
  }
  return out.sort((p, q) => q.score - p.score);
}
/** Where a sofa can stand: its back to a wall, no door behind it. */
function sofaSpots(room, item, stops) {
  return [0, 1, 2, 3].flatMap((wall) => {
    const L = wallLength(room, wall), deep = horizontal(wall) ? room.size.d : room.size.w, spots = new Set([L / 2]), out = []; for (let a = item.w / 2 + 1; a <= L - item.w / 2 - 1; a += 3) spots.add(a);
    for (const a of spots) {
      if (a < item.w / 2 || a > L - item.w / 2) continue; const from = a - item.w / 2, to = a + item.w / 2, off = gapAt(room, wall, from, to), [x, y] = onWall(room, wall, a, off), b = { ...item, x, y, turn: wall }, f = footprint(b), behind = (k) => room.openings.some((o) => o.wall === wall && o.at < to && o.at + o.width > from && o.kind === k);
      if (off + item.d > deep - 18 || stops.some((c) => overlap(f, c)) || behind('door') || behind('closet')) continue;
      out.push({ b, wall, score: 100 - Math.max(0, 60 - (deep - off - item.d)) * 1.5 - (behind('window') ? 8 : 0) - (behind('blocked') ? (atExit(room, [b]).length ? 45 : 14) : 0) - Math.abs(a - L / 2) * 0.35 });
    }
    return out;
  });
}
/** The coffee table goes with the sofa, within reach of who sits there. Null if there is no room for it. */
function beforeSofa(room, sofa, item, stops) {
  const [ix, iy] = INWARD[sofa.turn];
  for (const gap of [16, 14, 18]) { const o = sofa.d + gap, p = { ...item, turn: sofa.turn, x: sofa.x + ix * o, y: sofa.y + iy * o }, f = footprint(p); if (f.x0 > 0 && f.y0 > 0 && f.x1 < room.size.w && f.y1 < room.size.d && !stops.some((q) => overlap(f, q))) return p; }
  return null;
}

/** The best place along the walls for one more piece, or null: { s, p }, its score and the piece put there. */
function findSpot(room, item, taken, clear, bedAt, b, standing, only) { // `only`: the one wall it may stand at
  let best = null; const near = [...room.items, ...(standing ? [standing].flat() : [])], tvs = item.kind === 'tv' ? noTv(room, [...room.items, ...(standing ?? [])]) : null;
  if (item.h > TV_LOW && !tvs) taken = [...taken, ...[...room.items, ...(standing ?? [])].filter((i) => i.kind === 'tv').map((i) => footprint(i))]; // not in front of the screen
  if (item.kind === 'table') { for (const { b: p, score, wall } of tableSpots(room, item, [...taken, ...clear])) if ((only === undefined || only === wall) && !inTheWay(p, near)) { const f = footprint(p), away = bedAt ? Math.max(f.x0 - bedAt.x1, bedAt.x0 - f.x1, f.y0 - bedAt.y1, bedAt.y0 - f.y1) : 99, s = score - 100 - Math.max(0, 30 - away) * 3 - (b?.kind === 'sofa' && overlap(f, footprint(b, 140)) ? 30 : 0); if (!best || s > best.s) best = { s, p }; } return best; }
  for (let w = 0; w < 4; w++) {
    if (only !== undefined && only !== w) continue;
    const L = wallLength(room, w);
    for (let a = item.w / 2 + 1; a <= L - item.w / 2 - 1; a += 2) {
      const off = gapAt(room, w, a - item.w / 2, a + item.w / 2), [x, y] = onWall(room, w, a, off), p = { ...item, x, y, turn: w }, f = footprint(p, reach(p));
      if (tvs ? tvs.some((o) => overlap(f, o)) : (taken.some((t) => overlap(f, t)) || clear.some((c) => overlap(f, c)))) continue;
      if (f.x0 < 0 || f.y0 < 0 || f.x1 > room.size.w || f.y1 > room.size.d) continue;
      if (cramped(room, p) || inTheWay(p, near)) continue;
      // A pet bed may lie before a dresser, but nobody would put it there.
      if (item.kind === 'petbed' && near.some((i) => { const z = drawersOf(i); return z && overlap(z, f, 1); })) continue;
      const all = [...near, p], lacks = (item.kind === 'petbed' && near.some((i) => DRESSERS.includes(i.kind) && overlap(footprint(i, needs(i)), f, 1))) || all.some((i) => (i === p || needs(i)) && short(room, i, all) > 0.5 && (i === p || short(room, i, near) <= 0.5)); // room to stand at every dresser
      const hides = room.openings.some((o) => o.wall === w && o.at < a + item.w / 2 && o.at + o.width > a - item.w / 2 && (o.kind !== 'blocked') && item.kind !== 'petbed');
      const exit = room.openings.some((o) => o.wall === w && o.at < a + item.w / 2 && o.at + o.width > a - item.w / 2 && o.kind === 'blocked');
      let s = -(hides ? 25 : 0) - (exit ? (atExit(room, [p]).length ? 40 : 14) : 0) - (off > 2 ? 6 : 0) - (lacks ? 45 : 0);
      if (bedAt) {
        const dx = Math.max(f.x0 - bedAt.x1, bedAt.x0 - f.x1, 0), dy = Math.max(f.y0 - bedAt.y1, bedAt.y0 - f.y1, 0), away = Math.max(dx, dy);
        if (item.kind === 'tv') s += w === (b.turn + 2) % 4 ? 40 - Math.abs(a - (horizontal(w) ? b.x : b.y)) * 0.4 : -30;
        else s -= Math.max(0, 30 - away) * (item.kind === 'petbed' ? 0.25 : away < WALK ? 3 : 1);
      }
      if (item.kind === 'chair' && b?.kind === 'sofa') s += w === b.turn ? 0 : horizontal(w) === horizontal(b.turn) ? 6 : 12; // to talk to who sits on the sofa
      if (item.kind === 'lamp' && near.some((i) => ['chair', 'sofa'].includes(i.kind) && (([u, v], [m, n]) => Math.hypot(u - m, v - n))(centre(i), centre(p)) < i.w / 2 + 26)) s += 24; // light to read by
      const corner = Math.min(a - item.w / 2, L - a - item.w / 2); s += (ITEMS[item.kind].loose ? 1.4 : 0.35) * Math.max(0, 12 - corner);
      if (!ITEMS[item.kind].loose && taken.some((t) => { const g = Math.max(t.x0 - f.x1, f.x0 - t.x1, t.y0 - f.y1, f.y0 - t.y1); return g >= 0 && g < 4; })) s += 3; // side by side looks tidy
      if (!best || s > best.s) best = { s, p };
    }
  }
  return best;
}
/** Puts one more piece where there is room for it, leaving everything else alone. Null if there is none. */
export function fitIn(room, item) {
  const bed = room.items.find((i) => i.kind === 'bed'), taken = room.items.filter((i) => i.kind !== 'tv').map((i) => footprint(i, reach(i))), best = findSpot(room, item, taken, offLimits(room), bed && footprint(bed), bed);
  return best && best.s > -110 ? best.p : null;
}

/** The least bad place for a bed that fits nowhere properly. What is wrong there shows in troubles(). */
function squeezed(room, bed) {
  let best = null;
  for (let wall = 0; wall < 4; wall++) for (let a = 0, L = wallLength(room, wall); a <= L; a += 3) {
    const p = { ...bed, turn: wall }; [p.x, p.y] = spotAt(room, p, a, 0); const bad = wrong(room, [p]).length * 100 + troubles(room, [p], { ways: false }).length * 10 + Math.abs(a - L / 2) * 0.01;
    if (!best || bad < best.bad) best = { b: p, bad, wall };
  }
  return { b: best.b, wall: best.wall, score: -best.bad };
}
/** What the person wants to stay: `fixed` pieces, exactly where they are, and walls that others keep to, by id. A spot that can't be any more counts as its wall. */
function pinned(room, items, pins) {
  const fixed = [], at = {};
  for (const p of pins) {
    const i = items.find((q) => q.id === p.id); if (!i) continue; const there = { ...i, x: p.x, y: p.y, turn: p.turn };
    if (p.how === 'here' && !wrong(room, [...fixed, there]).length) fixed.push(there); else at[i.id] = p.wall;
  }
  return { fixed, at };
}
/** Where the main piece is: the wall behind it, or 4 for a table in the middle. Null if there is none. */
export function spotOf(room, items) {
  const m = mainOf(items) ?? (items.length === 1 ? items[0] : null); if (!m) return null; if (m.kind !== 'table') return m.turn;
  const f = footprint(m), { w, d } = room.size, gap = [f.y0, w - f.x1, d - f.y1, f.x0], near = Math.min(...gap);
  return near >= 14 ? 4 : gap.indexOf(near);
}
/**
 * Finds ways to arrange the furniture, best first: { items, score, left }, where `left` holds what did not fit.
 * Keeps ways clear past the bed, in front of closets and where doors swing. `at`: walls that pieces must stand at, by id.
 * One for each wall the main piece can go on, unless `every`. `pins`: what the person wants to stay, always kept to.
 * `wide`: tries the main piece all along its wall, not only at the best spots.
 */
export function arrange(room, items = room.items, { at: asked = {}, every = false, pins = room.pins ?? [], wide = false } = {}) {
  const { fixed, at: held } = pinned(room, items, pins), at = { ...asked, ...held }, stay = new Set(fixed.map((i) => i.id)), fixedAt = fixed.filter((i) => i.kind !== 'tv').map((i) => footprint(i, reach(i)));
  const main = mainOf(items), bed = main?.kind === 'bed' ? main : null, clear = offLimits(room), out = [], stops = [...clear, ...fixedAt];
  const few = (list) => { if (!wide) return list.slice(0, 3); const got = []; for (const l of list) if (got.length < 14 && !got.some((g) => Math.hypot(g.b.x - l.b.x, g.b.y - l.b.y) < 5)) got.push(l); return got; };
  const starts = main && stay.has(main.id) ? [{ b: fixed.find((i) => i.id === main.id), score: 100, wall: spotOf(room, fixed) }] : main && !bed ? [0, 1, 2, 3, 4].filter((k) => at[main.id] === undefined || at[main.id] === k).flatMap((k) => few((main.kind === 'sofa' ? sofaSpots : tableSpots)(room, main, stops).filter((q) => q.wall === k && !inTheWay(q.b, fixed)).sort((p, q) => q.score - p.score))) : bed ? [0, 1, 2, 3].filter((k) => at[bed.id] === undefined || at[bed.id] === k).flatMap((wall) => {
    const L = wallLength(room, wall), h = horizontal(wall), deep = h ? room.size.d : room.size.w, spots = new Set([L / 2]);
    for (let a = bed.w / 2 + 1; a <= L - bed.w / 2 - 1; a += 3) spots.add(a);
    return few([...spots].map((a) => {
      const off = gapAt(room, wall, a - bed.w / 2, a + bed.w / 2), [x, y] = onWall(room, wall, a, off), b = { ...bed, x, y, turn: wall }, f = footprint(b);
      if (off + bed.d > deep - 18 || stops.some((c) => overlap(f, c)) || inTheWay(b, fixed)) return null;
      const [lo, hi] = h ? [f.y0, f.y1] : [f.x0, f.x1], sides = [a - bed.w / 2 - gapAt(room, (h ? 3 : 0), lo, hi), L - a - bed.w / 2 - gapAt(room, (h ? 1 : 2), lo, hi)], foot = deep - off - bed.d;
      const behind = room.openings.filter((o) => o.wall === wall && o.at < a + bed.w / 2 && o.at + o.width > a - bed.w / 2);
      if (behind.some((o) => o.kind === 'door' || o.kind === 'closet')) return null;
      const short = (g, want) => Math.max(0, want - g), small = bed.w < 50, narrow = small ? Math.min(...sides) < 3 ? short(Math.max(...sides), 28) : short(sides[0], WALK) + short(sides[1], WALK) : short(sides[0], 28) + short(sides[1], 28);
      const score = 100 - narrow * 5 - short(foot, 30) * 3 - (behind.some((o) => o.kind === 'window') ? 12 : 0) - (behind.some((o) => o.kind === 'blocked') ? (atExit(room, [b]).length ? 50 : 18) : 0) - Math.abs(a - L / 2) * (small ? 0.05 : 0.35) + Math.min(foot, 60) * 0.1;
      const stands = items.filter((i) => i.kind === 'nightstand' && !stay.has(i.id)), fits = besideBed(room, [b, ...stands]).slice(1), wide = fits.reduce((t, i) => t + i.w, 0);
      return { b, score: score - (stands.length - fits.length) * 14 + wide * 0.2, wall };
    }).filter(Boolean).sort((p, q) => q.score - p.score));
  }) : [{ b: null, score: 0, wall: 0 }];
  if (!starts.length) {
    if (at[main.id] !== undefined || fixed.length) return []; // nowhere, with what has to stay
    if (!bed) return arrange(room, items.filter((i) => i !== main), { at: asked, every, pins, wide }).map((l) => ({ ...l, left: [main, ...l.left] }));
    starts.push(squeezed(room, bed));
  }
  for (const { b, score, wall } of starts) {
    const others = fixed.filter((i) => i.id !== b?.id), free = (k) => items.filter((i) => i.kind === k && !stay.has(i.id)), first = b && b.kind !== 'bed' ? [b, ...others] : b ? besideBed(room, [b, ...others, ...free('nightstand')], { stay }) : others, left = [];
    let total = score - (bed ? free('nightstand').length - (first.length - others.length - 1) : 0) * 9; const placed = [...first];
    if (b?.kind === 'sofa') for (const item of free('coffee')) { const p = beforeSofa(room, b, item, [...stops, ...placed.filter((i) => i.kind !== 'tv').map((i) => footprint(i, reach(i)))]); if (p) placed.push(p); else { left.push(item); total -= 25; } }
    const rest = items.filter((i) => i.id !== b?.id && !stay.has(i.id) && !(bed && i.kind === 'nightstand') && !(b?.kind === 'sofa' && i.kind === 'coffee')).sort((p, q) => q.w * q.d * (ITEMS[q.kind].loose ? 0.1 : 1) - p.w * p.d * (ITEMS[p.kind].loose ? 0.1 : 1));
    for (const item of rest) {
      const taken = placed.filter((p) => p.kind !== 'tv').map((p) => footprint(p, reach(p))), bedAt = b && footprint(b);
      const best = findSpot({ ...room, items: [] }, item, taken, clear, bedAt, b, placed, at[item.id]);
      if (best && best.s > -110) { placed.push(best.p); total += best.s * 0.5; } else { left.push(item); total -= 25; }
    }
    out.push({ items: placed, score: total - troubles(room, placed).reduce((n, t) => n + 12 + (t.kind === 'tight' ? Math.min(40, (t.lack ?? 10) * 2) : 40), 0), left, wall });
  }
  out.sort((p, q) => q.score - p.score);
  if (every) return out;
  // One per wall the main piece can go on; the rest are near copies.
  return out.filter((o, i) => out.findIndex((q) => q.wall === o.wall) === i);
}

export const feet = (inches) => { const t = Math.round(inches), f = Math.floor(t / 12), i = t % 12; return f ? (i ? `${f}′ ${i}″` : `${f}′`) : `${i}″`; };

/** The mattress size nearest to a frame this wide. */
export const bedSize = (w) => Object.keys(BEDS).reduce((a, b) => (Math.abs(BEDS[b].w + 6 - w) < Math.abs(BEDS[a].w + 6 - w) ? b : a));
/**
 * Gives a piece its real size, and nightstands as a pair, then sees that everything still fits: where it stands, else a
 * little along its wall, else on another wall. The bed never changes walls. { items, moved, how, trouble }, where `how`
 * is 'stay', 'slide', 'wall' or 'tight', `moved` is in inches and `trouble` says in words what is now too tight.
 */
export function giveSize(room, id, size, { as } = {}) { // `as`: what the piece becomes, without a word on the real size of any
  const it = room.items.find((i) => i.id === id), pair = (i) => i.id === id || (!as && it.kind === 'nightstand' && i.kind === 'nightstand' && !modelOf(i));
  const bed = room.items.find((i) => i.kind === 'bed'), sided = bed && (it === bed || it.kind === 'nightstand') && room.items.some((i) => i.kind === 'nightstand' && i.turn === bed.turn);
  const sized = room.items.map((i) => (as && i.id === id ? { ...as } : pair(i) ? { ...i, ...size, real: true, ...(i.kind === 'bed' ? { bed: bedSize(size.w) } : {}) } : { ...i }));
  const found = (items, ways = true) => troubles(room, items, { ways }).filter((t) => t.items.some((k) => k === id || (sided && items.find((i) => i.id === k)?.kind === 'nightstand')) || t.kind === 'tight'), count = (items, ways) => found(items, ways).reduce((n, t) => n + (['tight', 'path'].includes(t.kind) ? 1 : 100), 0), before = Math.min(99, count(room.items)); // what cannot be always counts for more than what is tight
  const L = wallLength(room, it.turn), h = horizontal(it.turn), was = h ? it.x : it.y, w = size.w ?? it.w;
  const put = (along) => { const items = sized.map((i) => (i.id === id ? { ...i, [h ? 'x' : 'y']: along } : i)); return sided ? besideBed(room, items, { keepAll: true }) : items; };
  const start = Math.max(w / 2 + 0.5, Math.min(L - w / 2 - 0.5, was)), stay = put(start); let best = stay, least = count(stay);
  if (least <= before) return { items: stay, moved: 0, how: 'stay' };
  if (it.kind !== 'nightstand') for (let s = 1; s <= L; s++) for (const along of [start - s, start + s]) {
    if (along < w / 2 || along > L - w / 2) continue; const items = put(along), quick = count(items, false), n = quick <= before ? count(items) : quick;
    if (n <= before) return { items, moved: Math.round(Math.abs(along - was)), how: 'slide' }; if (n < least) { least = n; best = items; }
  }
  if (it !== bed && it.kind !== 'nightstand') { const rest = sized.filter((i) => i.id !== id), spot = fitIn({ ...room, items: rest }, sized.find((i) => i.id === id)), items = spot && sized.map((i) => (i.id === id ? spot : i)); if (items && count(items) <= before) return { items, moved: 0, how: 'wall' }; }
  const all = tidy({ ...room, items: best }); if (all && count(all.items) <= before) return { items: all.items, moved: 0, how: 'all' };
  return { items: best, moved: 0, how: 'tight', trouble: found(best).sort((a, b) => ['tight', 'path'].includes(a.kind) - ['tight', 'path'].includes(b.kind))[0]?.text };
}

/** Makes one piece a model that can be bought, or with null what it was before. The same answer as `giveSize`. */
export function giveStyle(room, id, style) {
  const it = room.items.find((i) => i.id === id), { style: old, was, w, d, h, real, hand, ...rest } = it, before = modelOf(it) ? was ?? makeItem(it.kind) : { w, d, h, real, hand }, m = MODELS[style];
  const size = (o) => ({ w: o.w, d: o.d, h: o.h, ...(o.real ? { real: true } : {}), ...(o.hand ? { hand: o.hand } : {}) });
  const as = m ? { ...rest, style, was: size(before), w: m.w, d: m.d, h: m.h } : { ...rest, ...size(before) }; return giveSize(room, id, size(as), { as });
}

/** What cannot be, as against what is only tight. */
const wrong = (room, items) => troubles(room, items, { ways: false }).filter((t) => t.kind !== 'tight' && t.kind !== 'path');
/**
 * Puts right what cannot be (things in each other, in the curtains, in front of a door) while moving as little as it can:
 * first along the wall, neighbours giving way, else to another free spot. The bed keeps its wall. Null if nothing is wrong
 * or nothing helps, else { items, moved } with `moved` in words.
 */
export function tidy(room) {
  let items = room.items.map((i) => ({ ...i })), left = wrong(room, items).length; const first = left; if (!left) return null;
  const bed = items.find((i) => i.kind === 'bed'), tried = (next) => { const n = wrong(room, next).length; if (n < left) { items = next; left = n; } };
  const move = (i, along, off) => { const [x, y] = onWall(room, i.turn, along, off); return { ...i, x, y }; }, offOf = (i) => [i.y, room.size.w - i.x, room.size.d - i.y, i.x][i.turn], alongOf = (i) => (horizontal(i.turn) ? i.x : i.y);
  if (bed && wrong(room, items).some((t) => t.kind !== 'drawer' && t.items.some((k) => k === bed.id || items.find((i) => i.id === k)?.kind === 'nightstand'))) {
    const L = wallLength(room, bed.turn), was = Math.max(bed.w / 2 + 1, Math.min(L - bed.w / 2 - 1, alongOf(bed))), others = items; let best = null;
    for (let s = 0; s <= L && !best?.clean; s++) for (const along of s ? [was - s, was + s] : [was]) {
      if (along < bed.w / 2 || along > L - bed.w / 2) continue;
      const b = move(bed, along, Math.max(offOf(bed), gapAt(room, bed.turn, along - bed.w / 2, along + bed.w / 2))), next = besideBed(room, others.map((i) => (i.id === bed.id ? b : i)), { keepAll: true });
      const n = wrong(room, next).filter((t) => t.items.some((k) => ['bed', 'nightstand'].includes(next.find((i) => i.id === k)?.kind))).length; if (!best || n < best.n) best = { n, next, clean: !n };
    }
    if (best) tried(best.next);
  }
  for (let turn = 0; turn < 4 && left; turn++) for (const dir of [1, -1]) { // push along the wall from one end, then from the other
    const L = wallLength(room, turn), mine = items.filter((i) => i.turn === turn && offOf(i) < 15 && !['bed', 'nightstand', 'tv'].includes(i.kind)).sort((a, b) => dir * (alongOf(a) - alongOf(b)));
    const done = [], still = items.filter((i) => !mine.includes(i) && i.kind !== 'tv').map((i) => footprint(i, reach(i))), stops = [...still, ...offLimits(room)]; let end = dir > 0 ? 0 : L;
    for (const i of mine) for (let a = dir > 0 ? Math.max(alongOf(i), end + i.w / 2) : Math.min(alongOf(i), end - i.w / 2); ; a += dir) {
      if (a < i.w / 2 && dir > 0) continue; if (a > L - i.w / 2 && dir < 0) continue; if (a < i.w / 2 || a > L - i.w / 2) break;
      const p = move(i, a, Math.max(offOf(i), gapAt(room, turn, a - i.w / 2, a + i.w / 2))), f = footprint(p, reach(p)); if (stops.some((q) => overlap(f, q))) continue;
      done.push(p); end = a + dir * (i.w / 2 + 0.2); break;
    }
    if (done.length === mine.length) tried(items.map((i) => done.find((p) => p.id === i.id) ?? i));
  }
  for (let n = 0; n < items.length && left; n++) { // whatever is still wrong gets another spot
    const t = wrong(room, items).flatMap((q) => q.items.map((k) => items.find((i) => i.id === k))).filter((i) => i && !['bed', 'nightstand'].includes(i.kind)).sort((a, b) => a.w * a.d - b.w * b.d)[n]; if (!t) break;
    const spot = fitIn({ ...room, items: items.filter((i) => i !== t) }, t); if (spot) { const had = left; tried(items.map((i) => (i === t ? spot : i))); if (left < had) n = -1; }
  }
  if (left >= first) return null;
  const name = (i) => ITEMS[i.kind].name.toLowerCase(), moved = [...new Set(items.filter((i) => { const o = room.items.find((q) => q.id === i.id); return Math.hypot(o.x - i.x, o.y - i.y) > 0.5 || o.w !== i.w || o.turn !== i.turn; }).map(name))];
  return { items, moved: moved.length > 1 ? `${moved.slice(0, -1).join(', ')} and ${moved.at(-1)}` : moved[0] ?? '', left };
}

/** A new room, ready to look at. */
export function makeRoom({ name = 'My room', size, taped, openings = [], bed = 'queen', things = ['nightstand', 'nightstand', 'low'], sizes = {}, set, now = {}, keep = [] }) {
  const room = { v: 1, id: newId(), name, size, openings: openings.map((o) => ({ id: newId(), ...o })), items: [], set, now, keep, day: false, saved: [], ...(taped?.length ? { taped } : {}) };
  const items = [...(bed ? [makeBed(bed)] : []), ...things.map((k) => ({ ...makeItem(k), ...sizes[k] }))];
  const best = arrange(room, items)[0];
  room.checked = CHECKED;
  room.aside = best?.left ?? [];
  room.items = best?.items ?? items.map((i) => ({ ...i, x: size.w / 2, y: 10, turn: 0 }));
  return room;
}
export const makeItem = (kind) => { const { w, d, h } = ITEMS[kind]; return { id: newId(), kind, w, d, h, x: 0, y: 0, turn: 0 }; };
export const makeBed = (bedSize) => ({ ...makeItem('bed'), bed: bedSize, w: BEDS[bedSize].w + 6, d: BEDS[bedSize].l + 6 });

/** A design, brought up to date with what is known about the room itself: real sizes and doors. Its colors and coverings are its own. */
export function startingDesign(room) {
  const { base } = room, r = { ...room, set: { ...base.set }, items: structuredClone(base.items), hung: structuredClone(base.hung) };
  r.aside = structuredClone(base.aside ?? []); const out = room.aside ?? [];
  for (const i of [...room.items, ...out].filter((q) => q.real && !modelOf(q))) { // a real piece is never lost: what has no place in this design is kept aside
    const model = [...r.items, ...r.aside].find((q) => q.id === i.id && modelOf(q)); if (model) { model.was = { w: i.w, d: i.d, h: i.h, real: true, ...(i.hand ? { hand: i.hand } : {}) }; continue; } // what it is instead here keeps its own size
    const kept = r.aside.find((q) => q.id === i.id); if (kept) { Object.assign(kept, { w: i.w, d: i.d, h: i.h, real: true, hand: i.hand, ...(i.top ? { top: i.top } : {}), ...(i.bed ? { bed: i.bed } : {}) }); continue; }
    const was = r.items.find((q) => q.id === i.id); if (!was) { const spot = i.kind !== 'bed' && !out.includes(i) && fitIn(r, { ...i }); if (spot) r.items.push(spot); else r.aside.push({ ...i }); continue; }
    if (!was.real || ['w', 'd', 'h', 'top'].some((k) => was[k] !== i[k])) r.items = giveSize(r, i.id, { w: i.w, d: i.d, h: i.h, hand: i.hand, ...(i.top ? { top: i.top } : {}) }).items; else was.hand = i.hand;
  }
  r.items = tidy(r)?.items ?? r.items; return { set: r.set, items: r.items, aside: r.aside, hung: r.hung };
}

/** Goes up when the rules above change, so that rooms made before are looked over once. */
export const CHECKED = 3;

/** Anything read from a link or file: put right what can be, refuse what cannot. */
/** How many shopping notes one room can hold. */
export const NOTES = 200;
export function checkRoom(r) {
  const n = (v, lo, hi, or) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : or), size = { w: n(r?.size?.w, 60, 480, 0), d: n(r?.size?.d, 60, 480, 0), h: n(r?.size?.h, 78, 168, 96) };
  if (!size.w || !size.d) throw new Error('That isn’t a room.');
  const list = (v) => (Array.isArray(v) ? v : []), text = (v, or) => (typeof v === 'string' ? v.slice(0, 60) : or);
  const room = { v: 1, id: text(r.id, newId()), name: text(r.name, 'My room'), size, set: {}, day: !!r.day, saved: [], edited: n(r.edited, 0, 1e14, 0), ...(r.touched > 0 ? { touched: n(r.touched, 0, 1e14, 0) } : {}), checked: n(r.checked, 0, 99, 0), decor: n(r.decor, 0, 99, 0) };
  room.openings = list(r.openings).slice(0, 20).filter((o) => OPENINGS[o?.kind] && [0, 1, 2, 3].includes(o.wall)).map((o) => {
    const L = [2, 0].includes(o.wall) ? size.w : size.d, width = n(o.width, 10, L - 2, 32);
    return { id: text(o.id, newId()), kind: o.kind, wall: o.wall, width, at: n(o.at, 0, L - width, 0), bottom: n(o.bottom, 0, size.h - 10, 0), top: n(o.top, 20, size.h - 2, 80), ...(o.shut && o.kind === 'window' ? { shut: true } : {}), ...Object.fromEntries(['before', 'after', 'taped'].filter((k) => Number.isFinite(o[k])).map((k) => [k, n(o[k], 0, L, 0)])), ...(Number.isFinite(o.tall) ? { tall: n(o.tall, 0, size.h, 0) } : {}), ...Object.fromEntries(['beforePhoto', 'afterPhoto', 'trimPhoto'].filter((k) => o[k] === true).map((k) => [k, true])) };
  });
  if (Number.isFinite(r.casing)) room.casing = n(r.casing, 0.5, 8, TRIM);
  const taped = ['w', 'd', 'h'].filter((k) => list(r.taped).includes(k)); if (taped.length) room.taped = taped; // the sides of the room a person entered; the rest are estimates
  const model = (i) => { // a model has its own size, whatever the file says
    const m = modelOf(i); if (!m) return null; const o = i.was ?? {}, k = ITEMS[i.kind];
    return { w: m.w, d: m.d, h: m.h, style: i.style, was: { w: n(o.w, 6, 120, k.w), d: n(o.d, 2, 120, k.d), h: n(o.h, 4, 96, k.h), ...(o.real ? { real: true } : {}), ...(Array.isArray(o.hand) ? { hand: ['w', 'd', 'h'].filter((q) => o.hand.includes(q)) } : {}) } };
  };
  const pieces = (l) => list(l).slice(0, 40).filter((i) => ITEMS[i?.kind]).map((i) => ({
    id: text(i.id, newId()), kind: i.kind, w: n(i.w, 6, 120, ITEMS[i.kind].w), d: n(i.d, 2, 120, ITEMS[i.kind].d), h: n(i.h, 4, 96, ITEMS[i.kind].h),
    x: n(i.x, 0, size.w, size.w / 2), y: n(i.y, 0, size.d, size.d / 2), turn: [0, 1, 2, 3].includes(i.turn) ? i.turn : 0, ...(i.kind === 'bed' ? { bed: BEDS[i.bed] ? i.bed : 'queen', ...(Number.isFinite(i.top) ? { top: n(i.top, 14, 42, 25) } : {}) } : {}), ...(i.real ? { real: true } : {}), ...(Array.isArray(i.hand) ? { hand: ['w', 'd', 'h', 'top'].filter((k) => i.hand.includes(k)) } : {}), ...model(i),
  }));
  room.items = pieces(r.items); room.aside = pieces(r.aside).filter((i) => !room.items.some((q) => q.id === i.id)); // left out of the design, but not forgotten
  for (const [k, v] of Object.entries(r.set ?? {})) if (typeof v === 'string' && /^\w+$/.test(k)) room.set[k] = v.slice(0, 48);
  room.now = Object.fromEntries(Object.entries(r.now ?? {}).filter(([k, v]) => /^\w+$/.test(k) && typeof v === 'string').map(([k, v]) => [k, v.slice(0, 48)]));
  room.keep = list(r.keep).filter((k) => ['walls', 'floor', 'wood', 'feature', 'curtains', 'bedding', 'rug', 'lamps', 'light', 'art', 'trim'].includes(k) || room.openings.some((o) => coverKey(o) === k));
  const pins = list(r.pins).slice(0, 40).filter((p) => ['here', 'wall'].includes(p?.how) && [0, 1, 2, 3, 4].includes(p.wall)).map((p) => ({ id: text(p.id, ''), how: p.how, wall: p.wall, x: n(p.x, 0, size.w, 0), y: n(p.y, 0, size.d, 0), turn: [0, 1, 2, 3].includes(p.turn) ? p.turn : 0 })); if (pins.length) room.pins = pins;
  const color = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
  room.inspo = list(r.inspo).slice(0, 30).filter((i) => i && /^(room|bedding|curtains|rug|lamps|light|art|feature|walls|wood)$/.test(i.of)).map((i) => ({ id: text(i.id, newId()), of: i.of, by: ['color', 'feel', 'both'].includes(i.by) ? i.by : 'both', photo: !!i.photo, palette: list(i.palette).filter(color).slice(0, 6), url: typeof i.url === 'string' && /^https?:\/\//i.test(i.url) ? i.url.slice(0, 1000) : '' }));
  const notes = list(r.notes).slice(0, NOTES).filter((i) => typeof i?.text === 'string' && i.text.trim()).map((i) => ({ id: text(i.id, newId()), text: i.text.slice(0, 2000) })); if (notes.length) room.notes = notes;
  const hung = (v) => list(v).slice(0, 24).filter((h) => h && [0, 1, 2, 3].includes(h.wall) && /^[a-z]{2,8}$/.test(h.id)).map((h) => { const own = list(h.own).slice(0, 12).map((v) => (mineOf(v) ? v : null)); return { wall: h.wall, at: n(h.at, 0, 480, 0), id: h.id, colors: ['match', 'quiet', 'bold'].includes(h.colors) ? h.colors : 'match', ...(own.some(Boolean) ? { own } : {}) }; });
  room.hung = hung(r.hung);
  const both = (d) => { const { items, aside } = checkRoom({ size, openings: [], items: d.items, aside: d.aside }); return { items, aside }; };
  const design = (d) => ({ set: Object.fromEntries(Object.entries(d.set).filter(([k, v]) => /^\w+$/.test(k) && typeof v === 'string').map(([k, v]) => [k, v.slice(0, 48)])), ...both(d), hung: hung(d.hung) });
  if (r.base && typeof r.base.set === 'object' && r.base.set && Array.isArray(r.base.items)) room.base = design(r.base);
  const others = list(r.aka).filter((v) => typeof v === 'string').slice(0, 10); if (others.length) room.aka = others;
  room.saved = list(r.saved).slice(0, 40).filter((s) => s && typeof s.set === 'object').map((s) => ({ id: text(s.id, newId()), name: text(s.name, 'Idea'), set: Object.fromEntries(Object.entries(s.set).filter(([, v]) => typeof v === 'string')), ...(s.items ? both(s) : {}), ...(s.hung ? { hung: hung(s.hung) } : {}), ...(typeof s.layout === 'string' && s.layout ? { layout: s.layout.slice(0, 3000) } : {}), ...(s.at > 0 ? { at: n(s.at, 0, 1e14, 0) } : {}), ...(list(s.dropped).length ? { dropped: list(s.dropped).filter((v) => typeof v === 'string').slice(0, 40) } : {}) }));
  return room;
}
