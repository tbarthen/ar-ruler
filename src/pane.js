// A photo on the screen to mark things in: it zooms and slides, and has grips that drag marks onto edges.
// Shared by measuring one thing in a photo (photo.js) and a whole room (room/look.js).
const OUT = 48; // how far a grip sits from its mark, so the finger stays off the edge being marked
export const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
/** What goes in the element that becomes a pane. */
export const PANE = `<svg class="ip-lines" aria-hidden="true"></svg><canvas class="ip-loupe" width="264" height="264" hidden></canvas>
  <div class="ip-zoom"><button data-a="closer" aria-label="Zoom in">${icon('M12 5v14M5 12h14')}</button><button data-a="farther" aria-label="Zoom out">${icon('M5 12h14')}</button></div>`;
export const middleOf = (list) => [0, 1].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);

/**
 * `area` holds PANE. Marks are places in the photo from 0 to 1. The owner gives:
 * `marks()` the marks now, `move(i, to, slip)` when one is dragged to a new place, `draw(points, spots)` to draw its lines over
 * the photo, `out` how far grips sit from their marks (0: right on them), `edge` the room kept free round the photo, `rest()` once the fingers are off, and `tap(place)`, if tapping the photo means something.
 */
export class Pane {
  constructor(area, owner) {
    Object.assign(this, { area, owner, canvas: null, view: { k: 1, x: 0, y: 0 }, grips: [], touched: false, down: new Map(), held: null, pinch: null });
    this.loupe = area.querySelector('.ip-loupe'); this.lines = area.querySelector('.ip-lines');
    area.addEventListener('pointerdown', (e) => this.press(e)); area.addEventListener('pointermove', (e) => this.drag(e));
    for (const n of ['pointerup', 'pointercancel']) area.addEventListener(n, (e) => this.lift(e));
    area.addEventListener('wheel', (e) => { if (!this.canvas) return; e.preventDefault(); this.zoom(Math.exp(-e.deltaY / 400), this.spot(e)); this.owner.rest(); }, { passive: false });
    this.watch = new ResizeObserver(() => { if (!this.canvas || this.held) return; if (this.touched) this.keepNear(); else this.fit(); this.owner.rest(); }); this.watch.observe(area);
  }

  /** Shows a photo, a canvas, or nothing. */
  show(canvas) { this.area.querySelector('.ip-pic')?.remove(); this.canvas = canvas; this.touched = false; if (canvas) { canvas.className = 'ip-pic'; this.area.prepend(canvas); this.fit(); } else { this.setGrips([]); this.lines.replaceChildren(); } }
  close() { this.watch.disconnect(); }

  at([x, y]) { return [x * this.canvas.width * this.view.k + this.view.x, y * this.canvas.height * this.view.k + this.view.y]; }
  /** How well a mark can be placed: by the photo, and by eye at this zoom. */
  slip() { return [this.canvas.width, this.canvas.height].map((n) => Math.max(1.2, 0.8 / this.view.k) / n); }
  least() { const e = 2 * (this.owner.edge ?? 0); return Math.min((this.area.clientWidth - e) / this.canvas.width, (this.area.clientHeight - e) / this.canvas.height); }
  fit() { const w = this.area.clientWidth, h = this.area.clientHeight, k = this.least(); this.view = { k, x: (w - this.canvas.width * k) / 2, y: (h - this.canvas.height * k) / 2 }; this.touched = false; }
  /** Shows these places as large as they fit, with room for the fingers round them. */
  frame(places, most = 3) {
    const least = this.least(), w = this.area.clientWidth, h = this.area.clientHeight, x = places.map((p) => p[0] * this.canvas.width), y = places.map((p) => p[1] * this.canvas.height);
    const k = Math.max(least, Math.min(least * most, (w - 150) / (Math.max(...x) - Math.min(...x) + 1), (h - 190) / (Math.max(...y) - Math.min(...y) + 1)));
    this.view = { k, x: w / 2 - (Math.max(...x) + Math.min(...x)) / 2 * k, y: h / 2 - (Math.max(...y) + Math.min(...y)) / 2 * k }; this.touched = k > least; if (this.touched) this.keepNear(); else this.fit();
  }
  zoom(by, [x, y] = this.owner.marks().length ? this.at(middleOf(this.owner.marks())) : [this.area.clientWidth / 2, this.area.clientHeight / 2]) {
    const least = this.least(), k = Math.max(least, Math.min(Math.max(4, least * 12), this.view.k * by)), r = k / this.view.k;
    this.view = { k, x: x - (x - this.view.x) * r, y: y - (y - this.view.y) * r }; this.touched = true; this.keepNear(); this.draw();
  }
  /** The photo can be moved until its edge is in the middle, so that marks at its edge can be reached. */
  keepNear() { for (const [key, n, m] of [['x', this.canvas.width, this.area.clientWidth], ['y', this.canvas.height, this.area.clientHeight]]) this.view[key] = Math.max(m / 2 - n * this.view.k, Math.min(m / 2, this.view[key])); }

  setGrips(names) {
    this.grips.forEach((g) => g.remove());
    this.grips = names.map((name, i) => {
      const g = document.createElement('button'); g.className = 'ip-grip'; g.setAttribute('aria-label', name);
      g.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); this.move(i, d.map((v) => v * (e.shiftKey ? 10 : 1))); this.owner.rest(); } };
      this.area.append(g); return g;
    });
  }
  move(i, by) { this.owner.move(i, this.owner.marks()[i].map((v, k) => Math.max(0, Math.min(1, v + by[k] / this.view.k / [this.canvas.width, this.canvas.height][k]))), this.slip()); }

  draw() {
    if (!this.canvas) return; const { canvas, view, area, grips } = this;
    Object.assign(canvas.style, { width: `${canvas.width * view.k}px`, height: `${canvas.height * view.k}px`, transform: `translate(${view.x}px, ${view.y}px)` });
    const p = this.owner.marks().map((q) => this.at(q)), c = p.length ? middleOf(p) : [0, 0], w = area.clientWidth, h = area.clientHeight;
    p.forEach((q, i) => {
      const d = [q[0] - c[0], q[1] - c[1]], l = Math.hypot(...d) || 1, away = p.length === 4 ? [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]][i] : l > 1 ? d.map((v) => v / l) : [i ? 1 : -1, 0]; // corners keep their side, so their grips never meet
      // Straight outwards, or as near to it as stays in view and clear of the zoom buttons, farther out if nothing nearer is free.
      const spots = [1, 2.2].flatMap((far) => [0, 45, -45, 90, -90, 135, -135, 180].map((a) => { const s = Math.sin(a * Math.PI / 180), o = Math.cos(a * Math.PI / 180); return [q[0] + (away[0] * o - away[1] * s) * OUT * far, q[1] + (away[0] * s + away[1] * o) * OUT * far]; }));
      const g = this.owner.out === 0 ? q : spots.find(([x, y]) => x > 24 && y > 24 && x < w - 24 && y < h - 24 && !(x > w - 90 && y > h - 146)) ?? spots[0];
      grips[i].style.left = `${g[0]}px`; grips[i].style.top = `${g[1]}px`; grips[i].spot = g;
    });
    this.owner.draw(p, grips.map((g) => g.spot));
  }

  // ---- fingers, mouse and wheel ----
  spot(e) { const r = this.area.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  two() { const [a, b] = [...this.down.values()]; return { gap: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; }
  look() {
    const { loupe, canvas } = this, g = loupe.getContext('2d'), p = this.owner.marks()[this.held.index], [x, y] = this.at(p), k = Math.max(this.view.k * 3, 0.6), n = 132 / k;
    loupe.hidden = false; loupe.classList.toggle('ip-right', x < this.area.clientWidth / 2 && y < 190);
    g.fillStyle = '#000'; g.fillRect(0, 0, 264, 264); g.drawImage(canvas, p[0] * canvas.width - n / 2, p[1] * canvas.height - n / 2, n, n, 0, 0, 264, 264);
    for (const [color, width] of [['#000a', 5], ['#ffdb40', 2]]) { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.moveTo(132, 60); g.lineTo(132, 204); g.moveTo(60, 132); g.lineTo(204, 132); g.stroke(); }
  }
  press(e) {
    if (!this.canvas || e.target.closest('.ip-zoom')) return;
    this.area.setPointerCapture(e.pointerId); const s = this.spot(e); this.down.set(e.pointerId, s);
    if (this.down.size === 2) { this.held = null; this.loupe.hidden = true; this.pinch = this.two(); return; }
    if (this.down.size > 2) return;
    const closest = (list, within) => { const far = list.map((q) => Math.hypot(q[0] - s[0], q[1] - s[1])), n = far.indexOf(Math.min(...far)); return far[n] < within ? n : -1; };
    const grip = closest(this.grips.map((g) => g.spot), 32), index = grip < 0 ? closest(this.owner.marks().map((q) => this.at(q)), 32) : grip;
    this.held = index < 0 ? { view: { ...this.view }, s, still: true } : { index, s, time: e.timeStamp };
    if (this.held.time) this.look();
  }
  drag(e) {
    if (!this.down.has(e.pointerId)) return;
    const s = this.spot(e), { held } = this; this.down.set(e.pointerId, s);
    if (this.pinch && this.down.size === 2) { const t = this.two(); this.view.x += t.middle[0] - this.pinch.middle[0]; this.view.y += t.middle[1] - this.pinch.middle[1]; this.zoom(t.gap / this.pinch.gap, t.middle); this.pinch = t; return; }
    if (!held) return;
    const by = [s[0] - held.s[0], s[1] - held.s[1]];
    if (held.time) {
      // A slow finger moves the mark a third as far as it goes, so the last pixel can be hit.
      const speed = Math.hypot(...by) / Math.max(1, e.timeStamp - held.time), k = Math.min(1, Math.max(0.33, speed / 0.12));
      held.s = s; held.time = e.timeStamp; this.move(held.index, by.map((v) => v * k)); this.look();
    } else if (!held.still || Math.hypot(...by) > 8) { held.still = false; this.view = { ...held.view, x: held.view.x + by[0], y: held.view.y + by[1] }; this.touched = true; this.keepNear(); this.draw(); }
  }
  lift(e) {
    const tapped = this.held?.still && this.down.size === 1 && e.type === 'pointerup' && this.owner.tap, s = this.held?.s, dragged = this.held?.time ? this.held.index : -1;
    this.down.delete(e.pointerId); this.held = null; this.pinch = null; this.loupe.hidden = true; if (!this.canvas) return;
    if (tapped) { const p = [(s[0] - this.view.x) / this.view.k / this.canvas.width, (s[1] - this.view.y) / this.view.k / this.canvas.height]; if (p.every((v) => v >= 0 && v <= 1)) { this.owner.tap(p); return; } }
    if (dragged >= 0) { // a mark that was dragged out of sight could not be picked up again
      const marks = this.owner.marks(), [x, y] = this.at(marks[dragged] ?? marks[0]); if (x < 0 || y < 0 || x > this.area.clientWidth || y > this.area.clientHeight) this.frame(marks);
    }
    this.owner.rest();
  }
}
