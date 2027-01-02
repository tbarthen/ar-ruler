// Measurements over the room: what there is to say, and which of it fits on the screen from where one looks.
// Nothing here draws the room or changes it. A tilde stands before whatever the app worked out; what a person entered has none.
import { drawerRows, feet, footprint, gapsRound, horizontal, ITEMS, modelOf, onWall, openDrawers, OPENINGS, tallKnown, trimOf, TV_LOW, veils, wallLength } from './plan.js';
import { bareWalls, inches } from './walls.js';

/** Whether a person entered this side of a piece ('w', 'd' or 'h'). `hand` is kept once the camera had a part in it. */
export const entered = (item, k) => (modelOf(item) ? true : item.hand ? item.hand.includes(k) : !!item.real);
/** A guess to the whole inch, since more would look surer than it is. */
export const say = (n, sure, long) => (sure ? (long && Math.abs(n - Math.round(n)) < 0.13 ? feet(n) : inches(n)) : `~${long ? feet(n) : `${Math.round(n)}″`}`);

const LOOSE = ['lamp', 'plant'], SEAT = { sofa: 18, chair: 18 };
/** How high a piece is where one stands before it. A headboard or the back of a chair is higher. */
const frontHeight = (i) => (i.kind === 'bed' ? i.top ?? 26 : SEAT[i.kind] ?? i.h);

/** A line on a wall, before its curtains if it has them there. */
const lineOn = (room, wall, p, q, z0, z1 = z0) => { const off = Math.max(1.2, ...veils(room, wall).filter((c) => Math.max(p, q) > c.from && Math.min(p, q) < c.to).map((c) => c.deep + 1)); return { a: [...onWall(room, wall, p, off), z0], b: [...onWall(room, wall, q, off), z1], wall }; };
/** The doors, closets and windows that a covering hides. Their sizes say little without seeing where they are. */
export const hidden = (room) => room.openings.filter((o) => veils(room, o.wall).some((c) => Math.min(c.to, o.at + o.width) - Math.max(c.from, o.at) > o.width / 2));
/** Their edges, without the trim, as far as nothing stands before them: { id, runs }, each run a list of places in the picture. `view` as for `placeSizes`. */
export function placeHidden(room, view) {
  const { eye, seen, width, height, hide = 0, open = new Set() } = view, boxes = boxesOf(room, hide, open), inside = insideOf(room, eye);
  return hidden(room).filter((o) => inside[o.wall]).map((o) => {
    const a = o.at, b = a + o.width, c = [[a, o.bottom], [a, o.top], [b, o.top], [b, o.bottom], [a, o.bottom]], runs = []; let run = null;
    for (let n = 0; n < 4; n++) { const l = lineOn(room, o.wall, c[n][0], c[n + 1][0], c[n][1], c[n + 1][1]); for (let k = n ? 1 : 0; k <= 30; k++) { const p = l.a.map((v, i) => v + (l.b[i] - v) * k / 30), [x, y, far] = seen(p); if (far > 5 && !boxes.some((q) => hits(q, eye, p))) { if (!run) runs.push(run = []); run.push([x * width, y * height]); } else run = null; } }
    return { id: o.id, runs: runs.filter((q) => q.length > 1) };
  });
}
/** Which walls are seen from the front. */
const insideOf = (room, eye) => [eye[1] > 0, eye[0] < room.size.w, eye[1] < room.size.d, eye[0] > 0];

/**
 * Everything worth measuring in a room, what matters most first: { id, kind, name, text, words, sure, rank, lines }. `words` are what may go before `text`, the best first; with '' among them the number may stand alone where there is no room. With `beside` the number may stand next to its line. Those come first, and only the view decides where they go, so that a view can be picked for them. `kind` is 'room', 'thing'
 * or 'space'. Each of `lines` is a place where it could be shown: { a, b, wall, item }, with `wall` the wall it is on, if any.
 * `open`: the ids of the pieces whose drawers are out. The floor before those is told as what the drawers take and what is left.
 */
export function sizesOf(room, open = new Set()) {
  const { w, d, h } = room.size, out = [], hand = (k) => !!room.taped?.includes(k), t = trimOf(room);
  const add = (id, kind, rank, name, n, sure, lines, { long = false, words = [''], beside = false } = {}) => { if (n > 0.5) out.push({ id, kind, rank, beside, name, sure, text: say(n, sure, long), words, lines }); };
  const on = (...at) => lineOn(room, ...at);
  /** Whether curtains hang before most of a stretch of wall. */
  const veiled = (wall, b) => { return veils(room, wall).some((c) => Math.min(c.to, b.to) - Math.max(c.from, b.from) > (b.to - b.from) / 2); };
  for (const [k, name, walls] of [['w', 'Room, one way', [0, 2]], ['d', 'Room, the other way', [1, 3]]]) for (const wall of walls) add(`room.${k}.${wall}`, 'room', 0, name, room.size[k], hand(k), [on(wall, 1, wallLength(room, wall) - 1, h - 5), on(wall, 1, wallLength(room, wall) - 1, 1.5)], { long: true });
  add('room.h', 'room', 1, 'Ceiling height', h, hand('h'), [0, 1, 2, 3].flatMap((k) => [on(k, 3, 3, 0.5, h - 0.5), on(k, wallLength(room, k) - 3, wallLength(room, k) - 3, 0.5, h - 0.5)]), { long: true });

  for (const o of room.openings) {
    const word = OPENINGS[o.kind === 'blocked' ? 'door' : o.kind], b = o.at + o.width, mid = o.at + o.width / 2, up = Math.min(h - 2, o.top + t + 2), low = o.bottom > 0;
    add(`${o.id}.w`, 'thing', 1.5, `${word} width`, o.width, o.taped === o.width, [on(o.wall, o.at, b, up), on(o.wall, o.at, b, (o.top + o.bottom) / 2)], { words: [`${word} width`, word, ''] });
    add(`${o.id}.h`, 'thing', 4.5, `${word} height`, o.top - o.bottom, tallKnown(o), [on(o.wall, mid, mid, o.bottom, o.top), on(o.wall, o.at + 2, o.at + 2, o.bottom, o.top)], { words: [`${word} height`, word] }); // never a number alone: what it measures may be out of sight
    if (low) add(`${o.id}.up`, 'space', 5, `Floor to the ${word.toLowerCase()}`, o.bottom, false, [on(o.wall, mid, mid, 0.5, o.bottom), on(o.wall, o.at + 2, o.at + 2, 0.5, o.bottom)], { words: [`Floor to ${word.toLowerCase()}`] });
  }
  for (const k of [0, 1, 2, 3]) for (const b of bareWalls(room, k)) if (b.size >= 2 && !veiled(k, b)) add(`bare.${k}.${b.n}`, 'space', 2, 'Bare wall', b.size, b.sure && !b.photo, [on(k, b.from, b.to, 6), on(k, b.from, b.to, 60), on(k, b.from, b.to, 40)]);

  for (const i of room.items) {
    if (LOOSE.includes(i.kind)) continue; const f = footprint(i), name = ITEMS[i.kind].name.replace(' on the wall', '').replace(/ and chairs?$/, ''), tv = i.kind === 'tv', e = 0.7;
    const z = i.kind === 'table' ? 1 : tv ? TV_LOW + i.h + 1 : frontHeight(i) + 0.4, x0 = f.x0 - e, x1 = f.x1 + e, y0 = f.y0 - e, y1 = f.y1 + e;
    const side = [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x0, y1], [x1, y1]], [[x0, y0], [x0, y1]]], line = ([a, b]) => ({ a: [...a, z], b: [...b, z], item: i.id, ...(tv ? { wall: i.turn } : {}) });
    const front = (i.turn + 2) % 4, [l, r] = [(i.turn + 1) % 4, (i.turn + 3) % 4], small = i.kind === 'nightstand' || i.kind === 'petbed' ? 0.7 : 0;
    add(`${i.id}.w`, 'thing', 1.2 + small, `${name} width`, i.w, entered(i, 'w'), [side[front], side[i.turn]].map(line));
    if (tv) continue;
    add(`${i.id}.d`, 'thing', 3 + small, `${name} depth`, i.d, entered(i, 'd'), [side[l], side[r]].map(line));
    const tall = side[frontHeight(i) < i.h ? i.turn : front]; if (i.h > 12) add(`${i.id}.h`, 'thing', 3.5 + small, `${name} height`, i.h, entered(i, 'h'), tall.map((p) => ({ a: [...p, 0.5], b: [...p, i.h], item: i.id })));
  }
  // The free floor. It follows from where things stand, so nobody ever measured it.
  const told = new Set();
  for (const i of room.items) {
    const o = open.has(i.id) && openDrawers(room, i); if (!o || o.pull < 1) continue; const front = (i.turn + 2) % 4, z = drawerRows(i)[0].z1 + 0.4, across = horizontal(i.turn) ? 0 : 1, name = ITEMS[i.kind].name;
    const edge = (s, h) => { const p = [[...o.a, h], [...o.b, h]]; for (const q of p) q[across] = (across ? i.y : i.x) + s * (i.w / 2 + 0.7); return { a: p[0], b: p[1] }; }, level = Math.max(26, ...room.items.filter((q) => ITEMS[q.kind].name.toLowerCase() === o.thing).map(frontHeight)) + 0.6;
    add(`${i.id}.pull`, 'thing', -2, `${name}, open ${modelOf(i) ? 'door' : 'drawer'}`, o.pull, false, [edge(1, z), edge(-1, z), edge(1, 0.6), edge(-1, 0.6)], { words: [modelOf(i) ? 'Door' : 'Drawer', ''], beside: true });
    add(`${i.id}.left`, 'space', -3, `Open ${modelOf(i) ? 'door' : 'drawer'} to the ${o.thing}`, o.left, false, [0.6, z, Math.min(level, 40)].map((h) => ({ a: [...o.b, h], b: [...o.c, h] })), { words: [`To the ${o.thing}`, ''], beside: true });
    for (const g of gapsRound(room, i)) if (g.side === front) told.add([i.id, g.to ?? `wall${g.side}`].sort().join('.'));
  }
  for (const i of room.items) if (!LOOSE.includes(i.kind) && !['tv', 'nightstand', 'petbed'].includes(i.kind)) gapsRound(room, i).forEach((g, n) => {
    const key = [i.id, g.to ?? `wall${g.side}`].sort().join('.'); if (told.has(key)) return; told.add(key);
    add(`gap.${key}`, 'space', 2.5 + (n > 1 ? 0.2 : 0), 'Free floor', g.n, false, [{ a: [...g.a, 0.6], b: [...g.b, 0.6] }]);
  });
  return out.sort((a, b) => a.rank - b.rank);
}

/** What stands in the way of seeing, as boxes: [x0, x1, y0, y1, z0, z1]. A little smaller than the pieces, so that a line along one shows. */
function boxesOf(room, hide, open) {
  return room.items.flatMap((i, n) => {
    if (LOOSE.includes(i.kind) || (hide >> n) & 1) return []; const f = footprint(i), b = (g, z0, z1) => [g.x0 + 0.3, g.x1 - 0.3, g.y0 + 0.3, g.y1 - 0.3, z0, z1 - 0.3], low = frontHeight(i);
    if (i.kind === 'tv') return [b(f, TV_LOW, TV_LOW + i.h)]; if (i.kind === 'table') return [b(f, i.h - 4, i.h)];
    const o = open.has(i.id) && openDrawers(room, i), out = o ? drawerRows(i).map((r) => b(footprint(i, o.pull * r.out), r.z0, r.z1)) : [];
    return [...out, b(f, 0, low), ...(low < i.h ? [b(footprint({ ...i, d: i.kind === 'bed' ? 4 : 8 }), 0, i.h)] : [])];
  });
}
function hits(box, eye, p) {
  let near = 0, far = 0.999;
  for (let k = 0; k < 3; k++) {
    const v = p[k] - eye[k], lo = box[2 * k] - eye[k], hi = box[2 * k + 1] - eye[k]; if (Math.abs(v) < 1e-6) { if (lo > 0 || hi < 0) return false; continue; }
    near = Math.max(near, Math.min(lo / v, hi / v)); far = Math.min(far, Math.max(lo / v, hi / v)); if (near >= far) return false;
  }
  return true;
}
const STEPS = 20, HIGH = 23, apart = (a, b) => a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0;
/**
 * Which measurements to show, and where: { id, kind, text, name, at: [x, y], w, h, from, to, ends }, in pixels. `view`: { eye, seen, width, height, hide },
 * with `seen(p)` where a point of the room is in the picture, [x, y, how far], from 0 to 1. `taken`: parts of the screen to keep clear.
 * `before` is what this gave last time: that is kept where it can be, so that nothing flickers while the view turns.
 */
export function placeSizes(room, view, { taken = [], before = [], wide = (s) => s.length * 8 } = {}) {
  const { eye, seen, width, height, hide = 0, open = new Set() } = view, boxes = boxesOf(room, hide, open), was = new Map(before.map((s) => [s.id, s])), gone = new Set(room.items.filter((_, n) => (hide >> n) & 1).map((i) => i.id));
  const inside = insideOf(room, eye), out = [], full = [...taken];
  const shows = (p) => { const [x, y, far] = seen(p); return far > 5 && x > 0.005 && x < 0.995 && y > 0.005 && y < 0.995 && !boxes.some((b) => hits(b, eye, p)) ? [x * width, y * height] : null; };
  const list = sizesOf(room, open).map((s) => ({ ...s, rank: s.rank - (was.has(s.id) ? 0.6 : 0) })).sort((a, b) => a.rank - b.rank);
  for (const s of list) {
    const old = s.beside ? null : was.get(s.id), texts = s.words.map((q) => (q ? `${q} ${s.text}` : s.text)).map((text) => ({ text, w: wide(text) + 16 })), runs = [];
    s.lines.forEach((l, n) => {
      if ((l.wall !== undefined && !inside[l.wall]) || gone.has(l.item)) return;
      let run = null, long = null;
      for (let k = 0; k <= STEPS; k++) { const p = shows(l.a.map((v, i) => v + (l.b[i] - v) * k / STEPS)); if (p) { run ??= { k0: k, p }; run.k1 = k; run.q = p; if (!long || run.k1 - run.k0 >= long.k1 - long.k0) long = run; } else run = null; }
      if (long) { const dx = Math.abs(long.q[0] - long.p[0]), dy = Math.abs(long.q[1] - long.p[1]); runs.push({ ...long, n, dx, dy, score: Math.hypot(dx, dy) * (n ? 0.6 : 1) * (old?.n === n ? 1.5 : 1) }); }
    });
    runs.sort((a, b) => b.score - a.score);
    place: for (const { text, w } of texts) for (const l of runs) {
      const fits = l.dx >= w + 8 || l.dy >= HIGH + 12; if (!fits && !s.beside || (s.beside && Math.hypot(l.dx, l.dy) < 9)) continue; // the line has to show beside its number
      const long = Math.hypot(l.dx, l.dy), ux = (l.q[1] - l.p[1]) / long, uy = (l.p[0] - l.q[0]) / long, away = Math.abs(ux) * w / 2 + Math.abs(uy) * HIGH / 2 + 5; // across the line, clear of it
      const on = fits ? [...(old?.n === l.n ? [old.t] : []), 0.5, 0.36, 0.64, 0.22, 0.78].map((v) => [v, 0]) : [], by = s.beside ? [0.5, 0, 1].flatMap((v) => [[v, away], [v, -away]]) : [];
      for (const [t, off] of [...on, ...by]) {
        const x = l.p[0] + (l.q[0] - l.p[0]) * t + ux * off, y = l.p[1] + (l.q[1] - l.p[1]) * t + uy * off, box = { x0: x - w / 2 - 3, x1: x + w / 2 + 3, y0: y - HIGH / 2 - 3, y1: y + HIGH / 2 + 3 };
        if (box.x0 < 2 || box.x1 > width - 2 || box.y0 < 2 || box.y1 > height - 2 || full.some((b) => !apart(b, box))) continue;
        full.push(box); out.push({ id: s.id, kind: s.kind, text, name: s.name, sure: s.sure, at: [x, y], w, h: HIGH, from: l.p, to: l.q, ends: [l.k0 === 0, l.k1 === STEPS], n: l.n, t }); break place;
      }
    }
  }
  return out;
}

const FONT = '700 14px system-ui, sans-serif', INK = { room: ['#ffc46b', '#1c1714'], thing: ['#fffaf2', '#1c1714'], space: ['#2f3d5c', '#ffffff'] };
/** Draws the measurements on a canvas of their own, which lies over the room. */
export class Sizes {
  constructor(canvas) { this.canvas = canvas; this.pen = canvas.getContext('2d'); this.shown = []; }
  wide(s) { this.pen.font = FONT; return this.pen.measureText(s).width; }
  clear() { this.shown = []; this.pen.setTransform(1, 0, 0, 1, 0, 0); this.pen.clearRect(0, 0, this.canvas.width, this.canvas.height); }
  draw(room, view, taken) {
    const { canvas: c, pen } = this, { width, height } = view, k = Math.min(devicePixelRatio || 1, 3), W = Math.round(width * k), H = Math.round(height * k); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    pen.setTransform(k, 0, 0, k, 0, 0); pen.clearRect(0, 0, width, height); pen.font = FONT; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.lineCap = 'round';
    this.shown = placeSizes(room, view, { taken, before: this.shown, wide: (s) => pen.measureText(s).width });
    const stroke = (color, thick) => { pen.strokeStyle = color; pen.lineWidth = thick; pen.stroke(); };
    this.behind = placeHidden(room, view); pen.lineJoin = 'round'; pen.setLineDash([7, 6]);
    for (const { runs } of this.behind) { pen.beginPath(); for (const [[x, y], ...rest] of runs) { pen.moveTo(x, y); for (const q of rest) pen.lineTo(...q); } stroke('#1c1714b0', 4.5); stroke('#fffaf2', 2.2); }
    pen.setLineDash([]);
    for (const { from: [x0, y0], to: [x1, y1], ends, kind } of this.shown) {
      const l = Math.hypot(x1 - x0, y1 - y0) || 1, u = [-(y1 - y0) / l * 6, (x1 - x0) / l * 6]; pen.beginPath(); pen.moveTo(x0, y0); pen.lineTo(x1, y1);
      for (const [x, y, end] of [[x0, y0, ends[0]], [x1, y1, ends[1]]]) if (end) { pen.moveTo(x - u[0], y - u[1]); pen.lineTo(x + u[0], y + u[1]); }
      stroke(kind === 'space' ? '#ffffffd0' : '#1c1714b0', 4.5); stroke(INK[kind][0], 2);
    }
    for (const { at: [x, y], w, h, text, kind } of this.shown) {
      pen.beginPath(); pen.roundRect(x - w / 2, y - h / 2, w, h, h / 2); pen.fillStyle = INK[kind][0]; pen.fill(); pen.strokeStyle = kind === 'space' ? '#ffffffb0' : '#1c171466'; pen.lineWidth = 1; pen.stroke();
      pen.fillStyle = INK[kind][1]; pen.fillText(text, x, y + 0.5);
    }
  }
}
