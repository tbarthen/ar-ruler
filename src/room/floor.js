// The room from above, for moving things: drag furniture, doors and windows with a finger.
import { INWARD, ITEMS, WALK, CURTAIN, curtains, feet, footprint, horizontal, onWall, overlap, troubles, wallLength, besideBed, curtainOn, spotAt } from './plan.js';

const NS = 'http://www.w3.org/2000/svg', M = 26; // margin round the room, in inches
const el = (tag, at = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...kids); return e; };
const COLOUR = { bed: '#e9d9bd', nightstand: '#8a624a', tall: '#7a5340', low: '#7a5340', wide: '#7a5340', shelf: '#8a624a', desk: '#9a7050', chair: '#d8c4a4', bench: '#b9aa94', tv: '#3a322d', lamp: '#eacb8f', plant: '#8fa27a', petbed: '#dccbb0' };

export class FloorPlan {
  /** `onChange(done)`: things moved; `done` once let go. `onPick(thing)`: { item } or { opening } or null. */
  constructor(svg, { onChange, onPick }) {
    this.svg = svg; this.onChange = onChange; this.onPick = onPick; this.picked = null; this.view = { k: 1, x: 0, y: 0 }; this.fingers = new Map();
    svg.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY / 500), [e.clientX, e.clientY]); }, { passive: false });
    svg.addEventListener('pointerdown', this.down); svg.addEventListener('pointermove', this.move);
    for (const e of ['pointerup', 'pointercancel']) svg.addEventListener(e, this.up);
  }
  show(room, picked = this.picked) { this.view = { k: 1, x: 0, y: 0 }; this.fingers.clear(); this.drag = null; this.room = room; this.picked = picked; this.draw(); }
  y(v) { return this.room.size.d - v; } // the screen's y goes down

  /** What part of the plan shows: `view` holds how close, and how far its middle is from the room's. */
  frame() {
    const { w, d } = this.room.size, v = this.view, W = w + 2 * M, H = d + 2 * M;
    v.x = Math.max(-w / 2, Math.min(w / 2, v.x)); v.y = Math.max(-d / 2, Math.min(d / 2, v.y)); if (v.k <= 1) v.x = v.y = 0;
    this.svg.setAttribute('viewBox', `${w / 2 + v.x - W / v.k / 2} ${d / 2 + v.y - H / v.k / 2} ${W / v.k} ${H / v.k}`);
  }
  /** Zooms, keeping what is under `at` (a place on the screen) where it is. */
  zoomBy(k, at) {
    const p = at && this.at({ clientX: at[0], clientY: at[1] }); this.view.k = Math.max(1, Math.min(5, this.view.k * k)); this.frame();
    if (p) { const q = this.at({ clientX: at[0], clientY: at[1] }); this.pan(p[0] - q[0], q[1] - p[1]); }
  }
  pan(x, y) { this.view.x += x; this.view.y += y; this.frame(); }

  draw() {
    const { size: { w, d }, openings, items } = this.room, bad = this.bad = troubles(this.room), svg = this.svg;
    this.frame();
    const rect = (f, at) => el('rect', { x: f.x0, y: this.y(f.y1), width: Math.max(0, f.x1 - f.x0), height: Math.max(0, f.y1 - f.y0), ...at });
    const text = (x, y, s, at = {}) => { const t = el('text', { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central', ...at }); t.textContent = s; return t; };
    const out = [el('rect', { x: -5, y: -5, width: w + 10, height: d + 10, class: 'walls' }), el('rect', { x: 0, y: 0, width: w, height: d, class: 'floor' })];
    for (let k = 0; k < 4; k++) { const c = curtainOn(this.room, k); if (c) { const a = onWall(this.room, k, c.from, 1), b = onWall(this.room, k, c.to, CURTAIN); out.push(rect(box(a, b), { class: 'curtain' })); } }
    for (const o of openings) {
      const a = onWall(this.room, o.wall, o.at, -5), b = onWall(this.room, o.wall, o.at + o.width, 0), g = el('g', { 'data-opening': o.id, class: `opening ${o.kind}${this.picked === o.id ? ' picked' : ''}` });
      g.append(rect(box(a, b), {}));
      if (o.kind === 'door') { // the swing
        const h = onWall(this.room, o.wall, o.at, 0), e = onWall(this.room, o.wall, o.at + o.width, 0), t = onWall(this.room, o.wall, o.at, o.width), flip = o.wall === 0 || o.wall === 1 ? 0 : 1;
        g.append(el('path', { d: `M${h[0]} ${this.y(h[1])}L${t[0]} ${this.y(t[1])}A${o.width} ${o.width} 0 0 ${1 - flip} ${e[0]} ${this.y(e[1])}`, class: 'swing' }));
      }
      const mid = onWall(this.room, o.wall, o.at + o.width / 2, -13), name = { door: 'Door', closet: 'Closet', window: 'Window', blocked: 'Unused door' }[o.kind];
      g.append(text(mid[0], this.y(mid[1]), name, horizontal(o.wall) ? { class: 'tag' } : { class: 'tag', transform: `rotate(${o.wall === 1 ? 90 : -90} ${mid[0]} ${this.y(mid[1])})` }));
      const p = onWall(this.room, o.wall, o.at - 2, -20), q = onWall(this.room, o.wall, o.at + o.width + 2, 9); g.append(rect(box(p, q), { class: 'touch' }));
      out.push(g);
    }
    // Small things are drawn last, so they stay within reach.
    for (const i of [...items].sort((a, b) => b.w * b.d - a.w * a.d)) {
      const f = footprint(i), cx = (f.x0 + f.x1) / 2, cy = this.y((f.y0 + f.y1) / 2), wrong = bad.some((t) => t.kind !== 'tight' && t.items.includes(i.id)), g = el('g', { 'data-item': i.id, class: `item${this.picked === i.id ? ' picked' : ''}${wrong ? ' wrong' : ''}` });
      g.append(rect(f, { rx: 2.5, fill: COLOUR[i.kind] }));
      const inner = (x0, x1, y0, y1, fill) => { const [ix, iy] = INWARD[i.turn], at = (u, v) => (ix ? [i.x + ix * v, i.y - ix * u] : [i.x + iy * u, i.y + iy * v]); g.append(rect(box(at(x0, y0), at(x1, y1)), { rx: 2, fill })); };
      if (i.kind === 'bed') { inner(-i.w / 2, i.w / 2, 0, 3.5, '#6f4a38'); inner(-i.w / 2 + 5, -2, 6, 20, '#fff9ee'); inner(2, i.w / 2 - 5, 6, 20, '#fff9ee'); inner(-i.w / 2 + 2, i.w / 2 - 2, 24, i.d - 2, '#d3bd98'); }
      if (i.kind === 'chair') { inner(-i.w / 2 + 5, i.w / 2 - 5, 8, i.d - 1, '#efe2ca'); }
      if (i.kind === 'desk') inner(-9, 9, i.d + 1, i.d + 14, '#c9ae88');
      const pad = Math.max(0, 9 - Math.min(f.x1 - f.x0, f.y1 - f.y0) / 2); g.append(rect({ x0: f.x0 - pad, x1: f.x1 + pad, y0: f.y0 - pad, y1: f.y1 + pad }, { class: 'touch' }));
      const wide = f.x1 - f.x0, tall = f.y1 - f.y0, label = i.kind === 'bed' ? 'Bed' : i.kind === 'petbed' ? 'Pets' : ITEMS[i.kind].name.replace(' on the wall', '').replace(' and chair', '');
      if (Math.max(wide, tall) > 24 && Math.min(wide, tall) > 9) { const up = tall > wide * 1.3, words = i.kind === 'bed' ? [label] : label.length * 3.6 > Math.max(wide, tall) ? [label.split(' ').at(-1).replace(/^./, (c) => c.toUpperCase())] : [label]; g.append(text(cx, cy, words[0], { class: `name${['tall', 'low', 'wide', 'shelf', 'nightstand', 'desk', 'tv'].includes(i.kind) ? ' light' : ''}`, ...(up ? { transform: `rotate(-90 ${cx} ${cy})` } : {}) })); }
      out.push(g);
    }
    for (const t of bad) if (t.place.x1 - t.place.x0 > 0.5 && t.place.y1 - t.place.y0 > 0.5) out.push(rect(t.place, { class: 'bad' }));
    // How far the picked thing is from what is beside it.
    const mine = items.find((i) => i.id === this.picked);
    if (mine) out.push(...this.gaps(mine).map(({ a, b, n, sure }) => { const mx = (a[0] + b[0]) / 2, my = this.y((a[1] + b[1]) / 2); return el('g', { class: `gap${n < WALK && n > 3 ? ' tight' : ''}` }, el('path', { d: `M${a[0]} ${this.y(a[1])}L${b[0]} ${this.y(b[1])}` }), el('rect', { x: mx - (sure ? 10 : 12), y: my - 5, width: sure ? 20 : 24, height: 10, rx: 5 }), text(mx, my + 0.4, (sure ? '' : '≈ ') + feet(n))); }));
    else { out.push(text(w / 2, d + 16, feet(w), { class: 'size' }), text(w + 16, d / 2, feet(d), { class: 'size', transform: `rotate(90 ${w + 16} ${d / 2})` })); }
    svg.replaceChildren(...out);
  }

  /** Straight lines from each side to the nearest thing, curtain or wall, wherever along that side it is. `sure` if both sizes are real. */
  gaps(item) {
    const f = footprint(item), { w, d } = this.room.size, others = [...this.room.items.filter((i) => i !== item && i.kind !== 'tv' && !(item.kind === 'bed' && i.kind === 'nightstand')).map((i) => ({ ...footprint(i), sure: i.real })), ...curtains(this.room).map((c) => ({ ...c, sure: true }))];
    return [0, 1, 2, 3].map((side) => {
      const h = horizontal(side), [p, q] = h ? [f.x0, f.x1] : [f.y0, f.y1]; let n = [f.y0, w - f.x1, d - f.y1, f.x0][side], mid = (p + q) / 2, sure = true;
      for (const o of others) {
        const from = Math.max(p, h ? o.x0 : o.y0), to = Math.min(q, h ? o.x1 : o.y1), g = [f.y0 - o.y1, o.x0 - f.x1, o.y0 - f.y1, f.x0 - o.x1][side];
        if (to - from > 1 && g > -1 && g < n) { n = g; mid = (from + to) / 2; sure = o.sure; }
      }
      const a = [[mid, f.y0], [f.x1, mid], [mid, f.y1], [f.x0, mid]][side], [ix, iy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side];
      return { a, b: [a[0] + ix * n, a[1] + iy * n], n, sure: !!(sure && item.real) };
    }).filter((g) => g.n > 7);
  }

  at(e) { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(this.svg.getScreenCTM().inverse()); return [p.x, this.room.size.d - p.y]; }
  pinch() { const [a, b] = [...this.fingers.values()]; return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], apart: Math.hypot(a[0] - b[0], a[1] - b[1]) }; }
  down = (e) => {
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 2) { // a pinch: whatever the first finger was moving goes back
      const g = this.drag; if (g?.moved) { Object.assign(this.room, structuredClone(g.before)); this.draw(); this.onChange(false); }
      if (g?.was !== undefined && this.picked !== g.was) { this.picked = g.was; const i = this.room.items.find((x) => x.id === g.was), o = this.room.openings.find((x) => x.id === g.was); this.onPick(i ? { item: i } : o ? { opening: o } : null); this.draw(); }
      this.drag = null; this.spread = this.pinch(); this.svg.setPointerCapture(e.pointerId); return;
    }
    if (!e.isPrimary) return;
    const g = e.target.closest('[data-item],[data-opening]'), p = this.at(e);
    if (!g) { this.svg.setPointerCapture(e.pointerId); this.drag = { pan: [e.clientX, e.clientY], from: p }; return; }
    e.preventDefault(); this.svg.setPointerCapture(e.pointerId);
    const item = this.room.items.find((i) => i.id === g.dataset.item), opening = this.room.openings.find((o) => o.id === g.dataset.opening), thing = item ?? opening;
    const f = item && footprint(item);
    this.drag = { item, opening, from: p, moved: false, was: this.picked, before: structuredClone({ items: this.room.items, openings: this.room.openings }), centre: f && [(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2], start: opening && { at: opening.at } };
    this.picked = thing.id; this.onPick(item ? { item } : { opening }); this.draw();
  };
  move = (e) => {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 2 && this.spread) {
      const now = this.pinch(), a = this.at({ clientX: this.spread.at[0], clientY: this.spread.at[1] }), b = this.at({ clientX: now.at[0], clientY: now.at[1] });
      this.pan(a[0] - b[0], b[1] - a[1]); this.zoomBy(now.apart / this.spread.apart, now.at); this.spread = now; return;
    }
    const g = this.drag; if (!g || !e.isPrimary) return;
    const p = this.at(e);
    if (g.pan) { if (!g.moved && Math.hypot(e.clientX - g.pan[0], e.clientY - g.pan[1]) < 6) return; g.moved = true; this.pan(g.from[0] - p[0], p[1] - g.from[1]); return; }
    const dx = p[0] - g.from[0], dy = p[1] - g.from[1];
    if (!g.moved && Math.hypot(dx, dy) < 2.5) return;
    g.moved = true;
    if (g.item) this.place(g.item, [g.centre[0] + dx, g.centre[1] + dy]); else this.slide(g.opening, p, g);
    this.draw(); this.onChange(false);
  };
  up = (e) => {
    this.fingers.delete(e.pointerId); this.spread = null; const g = this.drag; this.drag = null;
    if (g?.pan) { if (!g.moved && this.picked) { this.picked = null; this.onPick(null); this.draw(); } return; }
    if (g?.moved) { this.draw(); this.onChange(true); }
  };

  /** Puts a piece with its middle near `c`. Close to a wall it turns its back to it and stands against it. */
  place(item, c) {
    const room = this.room, { w, d } = room.size, was = item.turn;
    const dist = [c[1], w - c[0], d - c[1], c[0]], near = [0, 1, 2, 3].sort((a, b) => (dist[a] - (a === was ? 5 : 0)) - (dist[b] - (b === was ? 5 : 0)))[0];
    if (dist[near] < item.d / 2 + 15 || item.kind === 'tv') item.turn = near;
    const h = horizontal(item.turn), L = wallLength(room, item.turn); let along = h ? c[0] : c[1];
    if (item.kind === 'bed' && Math.abs(along - L / 2) < 3) along = L / 2; // easy to centre
    let off = [c[1], w - c[0], d - c[1], c[0]][item.turn] - item.d / 2; if (off < 15 || item.kind === 'tv') off = 0; // against the wall
    const stands = item.kind === 'bed' && room.items.some((i) => i.kind === 'nightstand');
    [item.x, item.y] = spotAt(room, item, along, off);
    if (stands) room.items = besideBed(room, room.items, { keepAll: true }); // nightstands go along with their bed
  }
  /** Stands a bed with its head against the wall it is turned to, with its nightstands. */
  back(bed, along) {
    const r = this.room; [bed.x, bed.y] = spotAt(r, bed, along, 0);
    if (r.items.some((i) => i.kind === 'nightstand')) r.items = besideBed(r, r.items, { keepAll: true });
  }
  slide(o, p, g) {
    const { w, d } = this.room.size, dist = [p[1], w - p[0], d - p[1], p[0]], near = dist.indexOf(Math.min(...dist));
    const L = wallLength(this.room, near), at = horizontal(near) ? p[0] : p[1];
    g.hold ??= (horizontal(o.wall) ? g.from[0] : g.from[1]) - g.start.at;
    if (near !== o.wall) g.hold = o.width / 2;
    o.wall = near; o.width = Math.min(o.width, L - 4); o.at = Math.round(Math.max(1, Math.min(L - o.width - 1, at - g.hold)));
  }
}
const box = (a, b) => ({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) });
/** Whether anything keeps a piece from standing where it is. */
export const clash = (room, item) => room.items.some((o) => o !== item && o.kind !== 'tv' && item.kind !== 'tv' && overlap(footprint(o), footprint(item)));
