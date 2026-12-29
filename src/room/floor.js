// The room from above, for moving things: drag furniture, doors and windows with a finger. Beside it is a strip for what is out of the way.
import { INWARD, ITEMS, WALK, CURTAIN, curtains, feet, footprint, horizontal, onWall, troubles, wallLength, curtainOn } from './plan.js';
import { buzz, cannot, carry, judge, middle, setAside } from './moving.js';
import { pictures } from './wallart.js';

const NS = 'http://www.w3.org/2000/svg', M = 26; // margin round the room, in inches
const el = (tag, at = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); e.append(...kids); return e; };
const COLOUR = { bed: '#e9d9bd', nightstand: '#8a624a', tall: '#7a5340', low: '#7a5340', wide: '#7a5340', shelf: '#8a624a', desk: '#9a7050', chair: '#d8c4a4', bench: '#b9aa94', tv: '#3a322d', lamp: '#eacb8f', plant: '#8fa27a', petbed: '#dccbb0', sofa: '#d8c4a4', coffee: '#9a7050', table: '#e6d8c0' };

export class FloorPlan {
  /** `onChange(done)`: things moved; `done` once let go. `onPick(thing)`: something else is picked. `strip`: where pieces can be put aside. */
  constructor(svg, { onChange, onPick, strip }) {
    this.svg = svg; this.side = strip; this.onChange = onChange; this.onPick = onPick; this.picked = null; this.view = { k: 1, x: 0, y: 0 }; this.fingers = new Map();
    svg.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY / 500), [e.clientX, e.clientY]); }, { passive: false });
    svg.addEventListener('pointerdown', this.down); svg.addEventListener('pointermove', this.move);
    for (const e of ['pointerup', 'pointercancel']) { svg.addEventListener(e, this.up); strip.addEventListener(e, this.up); }
    strip.addEventListener('pointerdown', this.lift); strip.addEventListener('pointermove', this.move);
    strip.addEventListener('click', (e) => { const b = e.target.closest('[data-off]'); if (b && !e.detail) this.choose(b.dataset.off); }); // from the keyboard
  }
  /** `aside`: whether pieces can be put aside, for a room that is being rearranged. */
  show(room, picked = this.picked, { aside = false } = {}) {
    this.view = { k: 1, x: 0, y: 0 }; this.fingers.clear(); this.drag = this.says = this.from = this.note = null; this.ghost(null); this.room = room; this.picked = picked;
    this.strip = aside ? this.side : null; this.side.hidden = !aside; if (aside) room.aside ??= []; this.draw();
  }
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
    const { size: { w, d }, openings, items } = this.room, bad = this.bad = this.says?.all ?? troubles(this.room), svg = this.svg;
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
      const f = footprint(i), cx = (f.x0 + f.x1) / 2, cy = this.y((f.y0 + f.y1) / 2), wrong = bad.some((t) => cannot(t) && t.items.includes(i.id)), g = el('g', { 'data-item': i.id, class: `item${this.picked === i.id ? ' picked' : ''}${wrong ? ' wrong' : ''}` });
      g.append(rect(f, { rx: 2.5, fill: COLOUR[i.kind] }));
      const inner = (x0, x1, y0, y1, fill) => { const [ix, iy] = INWARD[i.turn], at = (u, v) => (ix ? [i.x + ix * v, i.y - ix * u] : [i.x + iy * u, i.y + iy * v]); g.append(rect(box(at(x0, y0), at(x1, y1)), { rx: 2, fill })); };
      if (i.kind === 'bed') { inner(-i.w / 2, i.w / 2, 0, 3.5, '#6f4a38'); inner(-i.w / 2 + 5, -2, 6, 20, '#fff9ee'); inner(2, i.w / 2 - 5, 6, 20, '#fff9ee'); inner(-i.w / 2 + 2, i.w / 2 - 2, 24, i.d - 2, '#d3bd98'); }
      if (i.kind === 'chair') { inner(-i.w / 2 + 5, i.w / 2 - 5, 8, i.d - 1, '#efe2ca'); }
      if (i.kind === 'sofa') for (const s of [-1, 1]) inner(s < 0 ? -i.w / 2 + 6 : 1, s < 0 ? -1 : i.w / 2 - 6, 9, i.d - 1, '#efe2ca');
      if (i.kind === 'table') { for (const s of [-1, 1]) for (const v of [1, i.d - 16]) inner(s * i.w / 4 - 9, s * i.w / 4 + 9, v, v + 15, '#c9ae88'); inner(-i.w / 2, i.w / 2, 12, i.d - 12, '#9a7050'); }
      if (i.kind === 'desk') inner(-9, 9, i.d + 1, i.d + 14, '#c9ae88');
      const pad = Math.max(0, 9 - Math.min(f.x1 - f.x0, f.y1 - f.y0) / 2); g.append(rect({ x0: f.x0 - pad, x1: f.x1 + pad, y0: f.y0 - pad, y1: f.y1 + pad }, { class: 'touch' }));
      const wide = f.x1 - f.x0, tall = f.y1 - f.y0, label = i.kind === 'bed' ? 'Bed' : i.kind === 'petbed' ? 'Pets' : ITEMS[i.kind].name.replace(' on the wall', '').replace(/ and chairs?$/, '');
      if (Math.max(wide, tall) > 24 && Math.min(wide, tall) > 9) { const up = tall > wide * 1.3, words = i.kind === 'bed' ? [label] : label.length * 3.6 > Math.max(wide, tall) ? [label.split(' ').at(-1).replace(/^./, (c) => c.toUpperCase())] : [label]; g.append(text(cx, cy, words[0], { class: `name${['tall', 'low', 'wide', 'shelf', 'nightstand', 'desk', 'tv', 'coffee', 'table'].includes(i.kind) ? ' light' : ''}`, ...(up ? { transform: `rotate(-90 ${cx} ${cy})` } : {}) })); }
      out.push(g);
    }
    if (this.strip) { // what hangs on the walls, and in red what will not fit as it was
      const lost = this.says?.hung ?? [], show = [...pictures(this.room).filter((p) => !lost.some((q) => q.key === p.key)), ...lost];
      for (const p of show) {
        const a = onWall(this.room, p.wall, p.at - p.W / 2, -4.2), b = onWall(this.room, p.wall, p.at + p.W / 2, -0.8), mid = onWall(this.room, p.wall, p.at, -13), name = p.what.replace(' over the bed', '').replace(/^./, (c) => c.toUpperCase());
        out.push(el('g', { class: `hung${p.text ? ' wrong' : ''}` }, rect(box(a, b), { rx: 1 }), text(mid[0], this.y(mid[1]), name, horizontal(p.wall) ? { class: 'tag' } : { class: 'tag', transform: `rotate(${p.wall === 1 ? 90 : -90} ${mid[0]} ${this.y(mid[1])})` })));
      }
    }
    for (const t of bad) if (t.place.x1 - t.place.x0 > 0.5 && t.place.y1 - t.place.y0 > 0.5) out.push(rect(t.place, { class: 'bad' }));
    // How far the picked thing is from what is beside it.
    const mine = items.find((i) => i.id === this.picked);
    if (mine) out.push(...this.gaps(mine).map(({ a, b, n, sure }) => { const mx = (a[0] + b[0]) / 2, my = this.y((a[1] + b[1]) / 2); return el('g', { class: `gap${n < WALK && n > 3 ? ' tight' : ''}` }, el('path', { d: `M${a[0]} ${this.y(a[1])}L${b[0]} ${this.y(b[1])}` }), el('rect', { x: mx - (sure ? 10 : 12), y: my - 5, width: sure ? 20 : 24, height: 10, rx: 5 }), text(mx, my + 0.4, (sure ? '' : '≈ ') + feet(n))); }));
    else { out.push(text(w / 2, d + 21, feet(w), { class: 'size' }), text(w + 21, d / 2, feet(d), { class: 'size', transform: `rotate(90 ${w + 21} ${d / 2})` })); }
    svg.replaceChildren(...out); this.drawStrip();
  }
  /** What stands aside, all to one scale. */
  drawStrip() {
    if (!this.strip || (this.drag?.moved && this.drag.out)) return; // while one is taken out, the strip stays as it is
    const { aside } = this.room; this.strip.classList.toggle('empty', !aside.length);
    this.strip.replaceChildren(...(aside.length ? aside.map((i) => { const b = document.createElement('button'); b.dataset.off = i.id; b.className = this.picked === i.id ? 'on' : ''; b.append(this.small(i), ITEMS[i.kind].name.replace(' on the wall', '').replace(/ and chairs?$/, '')); return b; }) : ['Drag pieces here to set them aside']));
    this.strip.classList.toggle('more', this.strip.scrollWidth > this.strip.clientWidth + 1 || this.strip.scrollHeight > this.strip.clientHeight + 1);
  }
  small(i, k = Math.min(60 / i.w, 38 / i.d, 1)) { return el('svg', { viewBox: `-1 -1 ${i.w + 2} ${i.d + 2}`, style: `width: ${Math.max(12, i.w * k)}px; height: ${Math.max(7, i.d * k)}px`, 'aria-hidden': true }, el('rect', { width: i.w, height: i.d, rx: 2.5, fill: COLOUR[i.kind], stroke: '#57463a', 'stroke-width': 1.5 }), ...(i.kind === 'bed' ? [el('rect', { x: 5, y: 6, width: i.w / 2 - 7, height: 14, rx: 2, fill: '#fff9ee' }), el('rect', { x: i.w / 2 + 2, y: 6, width: i.w / 2 - 7, height: 14, rx: 2, fill: '#fff9ee' }), el('rect', { x: 2, y: 24, width: i.w - 4, height: i.d - 26, rx: 2, fill: '#d3bd98' })] : [])); }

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
  /** The room as it is, to go back to. */
  keep() { const { items, openings, aside = [] } = this.room; return structuredClone({ items, openings, aside }); }
  down = (e) => {
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 2) { // a pinch: whatever the first finger was moving goes back
      const g = this.drag; if (g?.moved && !g.pan) { this.letGo(g.before); this.onChange(false); }
      if (g?.was !== undefined && this.picked !== g.was) this.choose(g.was);
      this.drag = null; this.spread = this.pinch(); this.svg.setPointerCapture(e.pointerId); return;
    }
    if (!e.isPrimary) return;
    const g = e.target.closest('[data-item],[data-opening]'), p = this.at(e); this.svg.setPointerCapture(e.pointerId);
    if (!g) { this.drag = { pan: [e.clientX, e.clientY], from: p }; return; }
    e.preventDefault();
    const item = this.room.items.find((i) => i.id === g.dataset.item), opening = this.room.openings.find((o) => o.id === g.dataset.opening);
    this.drag = { id: item?.id, opening, from: p, moved: false, was: this.picked, before: this.keep(), centre: item && middle(item), turn: item?.turn, start: opening && { at: opening.at } };
    this.choose((item ?? opening).id);
  };
  /** Picking up a piece from the strip. */
  lift = (e) => {
    const b = e.target.closest('[data-off]'); if (!b || !e.isPrimary || this.fingers.size) return;
    this.strip.setPointerCapture(e.pointerId); this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    this.drag = { id: b.dataset.off, out: true, at: [e.clientX, e.clientY], moved: false, was: this.picked, before: this.keep() }; this.choose(b.dataset.off);
  };
  choose(id) {
    this.picked = id ?? null; this.note = null; const by = (l) => (l ?? []).find((q) => q.id === id), item = by(this.room.items), opening = by(this.room.openings), aside = by(this.room.aside);
    this.onPick(item ? { item } : opening ? { opening } : aside ? { aside } : null); this.draw(); this.onChange(false);
  }
  move = (e) => {
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 2 && this.spread) {
      const now = this.pinch(), a = this.at({ clientX: this.spread.at[0], clientY: this.spread.at[1] }), b = this.at({ clientX: now.at[0], clientY: now.at[1] });
      this.pan(a[0] - b[0], b[1] - a[1]); this.zoomBy(now.apart / this.spread.apart, now.at); this.spread = now; return;
    }
    const g = this.drag; if (!g || !e.isPrimary) return;
    const p = this.at(e);
    if (g.pan) { if (!g.moved && Math.hypot(e.clientX - g.pan[0], e.clientY - g.pan[1]) < 6) return; g.moved = true; this.pan(g.from[0] - p[0], p[1] - g.from[1]); return; }
    if (!g.moved && (g.out ? Math.hypot(e.clientX - g.at[0], e.clientY - g.at[1]) < 6 : Math.hypot(p[0] - g.from[0], p[1] - g.from[1]) < 2.5)) return;
    g.moved = true;
    if (g.id) this.haul(g, p, e); else this.slide(g.opening, p, g);
    this.draw(); this.onChange(false);
  };
  /** Moves the piece in hand: over the floor, over the strip, or from the strip and not yet over the floor. */
  haul(g, p, e) {
    const { w, d } = this.room.size, near = (r, by) => e.clientX > r.left - by && e.clientX < r.right + by && e.clientY > r.top - by && e.clientY < r.bottom + by;
    const over = !!this.strip && near(this.strip.getBoundingClientRect(), 4), off = g.out && (p[0] < -8 || p[1] < -8 || p[0] > w + 8 || p[1] > d + 8), from = { ...this.room, ...g.before }; this.from ??= from;
    if (over || off) { Object.assign(this.room, over ? setAside(from, g.id) : { items: g.before.items, aside: g.before.aside }); this.says = null; }
    else {
      const next = carry(from, g.id, g.out ? p : [g.centre[0] + p[0] - g.from[0], g.centre[1] + p[1] - g.from[1]], g.turn), had = !!this.says?.hung.length;
      Object.assign(this.room, next); g.turn = next.items.find((i) => i.id === g.id)?.turn; this.says = judge(this.from, next, g.id); if (this.says.hung.length && !had) buzz(35);
    }
    this.strip?.classList.toggle('over', over); this.ghost(g.out && (over || off) ? e : null);
  }
  /** A piece from the strip, following the finger until it is over the floor. */
  ghost(e) {
    if (!e) { this.shade?.remove(); this.shade = null; return; }
    if (!this.shade) { this.shade = document.createElement('div'); this.shade.className = 'inHand'; this.shade.append(this.small(this.room.aside.find((i) => i.id === this.drag.id), this.svg.getScreenCTM().a)); document.body.append(this.shade); }
    this.shade.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -50%)`;
  }
  /** Ends a move, going back to how it was if `before` is given. */
  letGo(before) { if (before) Object.assign(this.room, before); this.says = this.from = null; this.strip?.classList.remove('over'); this.ghost(null); this.draw(); }
  up = (e) => {
    this.fingers.delete(e.pointerId); this.spread = null; const g = this.drag; if (!g || !e.isPrimary) return; this.drag = null;
    if (g.pan) { if (!g.moved && this.picked) this.choose(null); return; }
    if (!g.moved) return;
    const { says } = this, there = this.room.items.find((i) => i.id === g.id), lost = says && !says.no && this.room.aside.find((i) => i.id !== g.id && g.before.items.some((q) => q.id === i.id));
    if (e.type === 'pointercancel') this.letGo(g.before);
    else if (says?.no) { // it cannot stand there: back to where it was
      this.letGo(g.before); this.note = { text: `${says.no.text}. It went back`, bad: true }; buzz(25, 50, 25);
      const back = this.room.items.find((i) => i.id === g.id), a = there && middle(there), b = back && middle(back), el = [...this.svg.querySelectorAll('[data-item]')].find((q) => q.dataset.item === g.id);
      if (a && b && el && !matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ transform: `translate(${a[0] - b[0]}px, ${b[1] - a[1]}px)` }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
    } else { this.letGo(); this.note = lost ? { text: `No room for the ${ITEMS[lost.kind].name.toLowerCase()} there, so it’s in the strip`, bad: false } : says?.hung.length ? { text: says.hung[0].after, bad: false } : null; }
    if (g.id) this.onPick(); this.onChange(true);
  };

  slide(o, p, g) {
    const { w, d } = this.room.size, dist = [p[1], w - p[0], d - p[1], p[0]], near = dist.indexOf(Math.min(...dist));
    const L = wallLength(this.room, near), at = horizontal(near) ? p[0] : p[1];
    g.hold ??= (horizontal(o.wall) ? g.from[0] : g.from[1]) - g.start.at;
    if (near !== o.wall) g.hold = o.width / 2;
    o.wall = near; o.width = Math.min(o.width, L - 4); o.at = Math.round(Math.max(1, Math.min(L - o.width - 1, at - g.hold)));
  }
}
const box = (a, b) => ({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) });
