// The room on screen: looking around, tapping things, and the light settling in.
import { Painter } from './light.js';
import { build, loadDuvet, ITEM, HUNG } from './build.js';
import { SLOTS, SMALL, choice } from './style.js';
import { footprint, horizontal, onWall, veils } from './plan.js';
import { carry, judge, middle } from './moving.js';
import { pictures } from './wallart.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Studio {
  /** `onTap({ slot, item })`; either may be missing. `onPress()` comes before it, for a tap anywhere on the room; if it gives true, that was all. `onSettled()` when the light is done. While furniture can be moved (`arranging`) and a piece is dragged: `onMove(what it does)`, then `onMoved(how all stands, what it does)`. `onDrawn()` whenever the view or what stands in it changed. */
  constructor(canvas, { onTap, onPress, onSettled, onProblem, onLook, onMove, onMoved, onDrawn }) {
    this.canvas = canvas; this.on = { onTap, onPress, onSettled, onProblem, onLook, onMove, onMoved, onDrawn }; this.grab = null; this.movable = false; this.under = 0; this.free = 0; this.freed = 0;
    this.yaw = 0; this.pitch = 0; this.zoom = 1; this.speed = 6; this.picked = 0; this.pick = -1; this.running = false;
    this.fingers = new Map(); this.open = new Set(); // the pieces whose drawers are out
    canvas.addEventListener('pointerdown', this.down); canvas.addEventListener('pointermove', this.move);
    for (const e of ['pointerup', 'pointercancel']) canvas.addEventListener(e, this.up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY / 600)); }, { passive: false });
    new ResizeObserver(() => { this.dirty = true; }).observe(canvas);
  }

  async start(progress) {
    build.mapSize = Studio.mapSize;
    this.painter = new Painter(this.canvas, { mapSize: Studio.mapSize, onLost: () => this.on.onProblem?.() });
    await Promise.all([this.painter.load(progress), loadDuvet()]);
  }

  /** Shows a room. `stay` keeps looking from the same place. */
  show(room, { stay = true } = {}) {
    const moved = !this.room || this.room.id !== room.id || !stay;
    this.room = room; this.grab = this.gliding = null;
    this.scene = build(room, this.open);
    this.painter.setScene(this.scene, Studio.quality);
    this.ring = roundTheRoom(room);
    if (moved) this.seenFrom = standpoint(room);
    this.spot = clearSpot(room, this.seenFrom, this.ring); if (moved) this.stand();
    this.told = false; this.pick = -1; this.picked = 0; this.dirty = true;
    if (!this.running) { this.running = true; requestAnimationFrame(this.frame); }
  }
  stop() { this.running = false; }

  /** Looks from where the room is first seen. */
  stand() { this.yaw = this.spot.yaw; this.pitch = this.spot.pitch; this.zoom = 1; this.turning = null; this.dirty = true; }
  /** Turns the room a quarter clockwise, as seen from above, or with `way` -1 the other way round: the eye goes round it the opposite way. Asked again while it turns, it goes on to the next quarter. */
  rotate(way = 1) {
    if (this.grab) return; const back = this.gliding?.view, from = this.turning ? this.turning.to : back ? back.to[0] : this.yaw; if (back) { this.gliding.view = null; this.pitch = back.to[1]; }
    this.turning = { from: this.yaw, to: from + way * Math.PI / 2, t: 0 };
  }
  turnOn(took) { const g = this.turning, t = g.t = Math.min(1, g.t + Math.min(100, took) / 700); this.yaw = g.from + (g.to - g.from) * t * t * (3 - 2 * t); if (t === 1) this.turning = null; this.dirty = true; }
  /** Zooms in a few small steps, so it is clear what happened. */
  glide(k) { let n = 8; const go = () => { this.zoomBy(k ** (1 / 8)); if (--n) requestAnimationFrame(go); }; go(); }
  /** Turns to a spot on a wall if it is near the edge of the view or out of it. Zoomed out, all of the room shows anyway. */
  lookAt(wall, along, z) {
    if (this.out) return; const [x, y] = onWall(this.room, wall, along, 0), { eye, fov } = this.camera(), wide = Math.atan(Math.tan(fov * Math.PI / 360) * this.canvas.width / this.canvas.height);
    let turn = turned(Math.atan2(y - eye[1], x - eye[0]) - this.yaw); const up = Math.atan2(z - eye[2], Math.hypot(x - eye[0], y - eye[1])) - this.pitch;
    if (Math.abs(turn) > wide * 0.45) for (let i = 0; i < 24; i++) { const e = this.eyeAt(this.yaw + turn); turn += 0.4 * turned(Math.atan2(y - e[1], x - e[0]) - this.yaw - turn); } // the eye moves along while turning
    const by = Math.abs(turn) > wide * 0.45 ? turn - Math.sign(turn) * wide * 0.15 : 0, tilt = up > 0.25 ? up - 0.2 : up < -0.45 ? up + 0.4 : 0; if (!by && !tilt) return;
    this.turning = null; const start = performance.now(); let done = 0; const step = () => { const t = Math.min(1, (performance.now() - start) / 500), e = t * t * (3 - 2 * t); if (this.fingers.size || this.turning) return; this.turnBy(by * (e - done), tilt * (e - done)); done = e; if (t < 1) requestAnimationFrame(step); }; step();
  }
  /** Turns to the nearest way of looking for which `good(sight)` is highest, unless this one is as good. */
  turnTo(good) {
    this.fit(); const { yaw, pitch } = this, from = this.turning?.to ?? yaw, ways = Array.from({ length: 25 }, (_, n) => (n % 2 ? 1 : -1) * Math.ceil(n / 2) * Math.PI / 12).flatMap((a) => [0, -0.3, -0.55].map((p) => [a, p ? Math.min(p, pitch) : pitch])); let best = -1, to;
    for (const [a, p] of ways) { this.yaw = from + a; this.pitch = p; const n = good(this.sight()); if (n > best) { best = n; to = [from + a, p]; } }
    this.yaw = yaw; this.pitch = pitch; if (to[0] === yaw && to[1] === pitch) return; this.turning = null;
    const start = performance.now(); let done = 0; const step = () => { const t = Math.min(1, (performance.now() - start) / 700), e = t * t * (3 - 2 * t); if (this.fingers.size || this.turning) return; this.turnBy((to[0] - yaw) * (e - done), (to[1] - pitch) * (e - done)); done = e; if (t < 1) requestAnimationFrame(step); }; step();
  }
  /** Turns by an angle. */
  turnBy(x, y) { this.turning = null; this.yaw += x; this.pitch = clamp(this.pitch + y, -1.2, 0.9); this.dirty = true; }

  /** Where the eye is when looking some way. It starts from the first spot, and moves round as the view turns, so that every wall is seen from across the room. */
  eyeAt(yaw) {
    const s = this.spot, from = this.ring(s.yaw), to = this.ring(yaw), t = Math.max(0, 1 - Math.abs(turned(yaw - s.yaw)) / 1.2), k = t * t * (3 - 2 * t);
    return [to[0] + (s.eye[0] - from[0]) * k, to[1] + (s.eye[1] - from[1]) * k, s.eye[2]];
  }

  camera() {
    const at = this.eyeAt(this.yaw), aspect = this.canvas.width / this.canvas.height, half = (a) => Math.tan(a * Math.PI / 360);
    // Wide enough to take in the room, also when the picture is tall and narrow. `part` is the share of the canvas's height it is for.
    const closer = Math.max(1, this.zoom), q = this.out, lens = (a) => half(a) * (1 - q) + half(56) * q;
    const depth = (part, most) => part / 2 / Math.min(lens(84) / closer / (aspect / part), lens(most) / closer, half(104));
    // As the panel slides away the view grows from the part above it to the whole canvas, without a jump.
    const above = 1 - Math.min(0.8, this.under / (this.canvas.clientHeight || 1)), t = this.free * this.free * (3 - 2 * this.free), near = depth(above, 86), far = above < 1 ? depth(1, 98) : near;
    const f = near * (far / near) ** t, middle = (above + (1 - above) * t) / 2, fov = 2 * Math.atan(0.5 / f) * 180 / Math.PI;
    const pitch = Math.max(-1.4, this.pitch - 0.35 * q), c = Math.cos(pitch), dir = [Math.cos(this.yaw) * c, Math.sin(this.yaw) * c, Math.sin(pitch)], shift = 1 - 2 * middle;
    if (!q) return { eye: at, dir, fov, shift };
    // Zoomed out past what fits from inside: step back out of the room and look round it, until all of it is in view.
    const { w, d, h } = this.room.size, back = q * Math.hypot(w, d, h) / 2 / Math.sin(Math.atan(Math.min(aspect / 2, middle) / f));
    const eye = [w / 2, d / 2, h * 0.42].map((v, k) => at[k] + (v - at[k]) * q - dir[k] * back); eye[2] = Math.max(10, eye[2]);
    let hide = 0; // furniture right in front of the eye
    this.room.items.forEach((i, n) => { const b = footprint(i); for (let r = 0; n < 31 && r <= 30; r += 5) { const p = eye.map((v, k) => v + dir[k] * r); if (p[0] > b.x0 - 5 && p[0] < b.x1 + 5 && p[1] > b.y0 - 5 && p[1] < b.y1 + 5 && p[2] < i.h + 5) hide |= 1 << n; } });
    return { eye, dir, fov, shift, open: true, hide };
  }
  /** How far out of the room the eye is: 0 inside, 1 with all of the room in view. */
  get out() { return this.zoom < 1 ? Math.log(this.zoom) / Math.log(FARTHEST) : 0; }
  /** The canvas now reaches `under` pixels below where the panel starts. Eases to using all of it (`to` 1) or only the part above (0). */
  slide(under, to, from = 1 - to) { this.under = under; this.free = from; this.freed = to; this.dirty = true; }

  fit() {
    const r = this.canvas.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 2, Math.sqrt(Studio.dots / Math.max(1, r.width * r.height)));
    const w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k));
    if (w !== this.canvas.width || h !== this.canvas.height) { this.canvas.width = w; this.canvas.height = h; this.dirty = true; }
  }

  frame = (time) => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    const p = this.painter; if (p.lost || this.busy) return;
    try {
      // As many tiny lights per frame as this phone can do smoothly.
      const took = time - (this.last ?? time); this.last = time;
      if (!p.settled) { if (took > 45) this.speed = Math.max(1, this.speed * 0.7); else if (took < 24) this.speed = Math.min(24, this.speed + 0.5); }
      const holding = this.fingers.size > 0;
      if (this.turning) this.turnOn(took); this.turnAtEdge(took); if (this.grab?.to) this.haul(); else if (this.gliding) this.glideBack(took);
      if (p.bake(Math.round(holding ? Math.max(1, this.speed / 2) : this.speed)) && p.rounds > 1) this.dirty = true;
      if (this.picked > 0) { this.picked = Math.max(0, this.picked - took / 900); this.dirty = true; }
      if (this.free !== this.freed) { const by = Math.min(took, 50) / 260; this.free = this.free < this.freed ? Math.min(this.freed, this.free + by) : Math.max(this.freed, this.free - by); this.dirty = true; }
      if (this.dirty && (p.rounds > 1 || p.settled)) { this.fit(); p.render(this.camera(), { pick: this.pick, picked: Math.min(1, this.picked * 1.6), outline: this.outline }); this.dirty = false; this.rest = time; this.on.onDrawn?.(); }
      // Nothing moves: the picture develops into a finer one.
      else if (p.settled && !holding && this.picked === 0 && p.stills < Studio.stills && time - this.rest > 120) p.still(this.camera(), { outline: this.outline });
      if (p.settled && !this.told && this.picked === 0 && !holding) { this.told = true; this.on.onSettled?.(); }
    } catch (e) { this.running = false; console.error(e); this.on.onProblem?.(e); }
  };

  // ---- fingers ----
  down = (e) => {
    this.canvas.setPointerCapture(e.pointerId);
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 1) { this.tap = { x: e.clientX, y: e.clientY, at: performance.now() }; this.reach(e); } else { this.putDown(false); if (this.tap) this.on.onLook?.(); this.tap = null; this.spread = this.apart(); }
  };
  apart() { const [a, b] = [...this.fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  move = (e) => {
    const old = this.fingers.get(e.pointerId); if (!old) { if (this.movable && e.pointerType === 'mouse') this.point(e); return; }
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 2) { const now = this.apart(); this.zoomBy(now / this.spread); this.spread = now; this.drag(e, old, 0.5); return; } // each finger does half of the turning
    if (this.tap && Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) < 9) return;
    if (this.grab) { this.tap = null; this.grab.to = this.grab.at = [e.clientX, e.clientY]; return; }
    if (this.tap) { this.tap = null; this.on.onLook?.(); }
    this.drag(e, old, 1);
  };
  /** Turns the view so that the room follows the finger, however close it is. The same for a mouse: pull a wall left and it goes left. */
  drag(e, old, part) { const k = part * (1 + this.out) * this.camera().fov * Math.PI / 180 / this.canvas.clientHeight; this.turnBy((e.clientX - old[0]) * k, (e.clientY - old[1]) * k); }
  up = (e) => {
    this.fingers.delete(e.pointerId); if (this.grab) this.putDown(e.type === 'pointerup');
    if (e.type === 'pointerup' && this.tap && performance.now() - this.tap.at < 600) this.touch(this.tap.x, this.tap.y);
    this.tap = null; if (this.fingers.size === 2) this.spread = this.apart();
  };
  zoomBy(k) { this.zoom = clamp(this.zoom * k, FARTHEST, 4); this.dirty = true; }

  touch(x, y) {
    if (this.on.onPress?.() || !this.painter.rounds) return;
    const r = this.canvas.getBoundingClientRect(), { object } = this.painter.find(this.camera(), (x - r.x) / r.width, (y - r.y) / r.height);
    this.dirty = true;
    const slot = Object.entries({ ...SLOTS, ...SMALL }).find(([, s]) => s.object === object)?.[0], item = this.room.items[object - ITEM];
    if (!slot && !item) return;
    this.highlight(object); this.on.onTap?.({ slot, item, at: ['walls', 'feature', 'art', 'curtains'].includes(slot) ? this.wallAt((x - r.x) / r.width, (y - r.y) / r.height) : null });
  }
  /** Which wall is behind a point of the picture, and how far along it: { wall, along }. */
  wallAt(x, y) {
    const { w, d } = this.room.size, { eye, ray } = this.ray(x, y);
    // The line leaves the room through the wall that is seen, whether the eye is inside or out.
    const [far, wall] = [[ray[1] < 0 ? -eye[1] / ray[1] : Infinity, 0], [ray[0] > 0 ? (w - eye[0]) / ray[0] : Infinity, 1], [ray[1] > 0 ? (d - eye[1]) / ray[1] : Infinity, 2], [ray[0] < 0 ? -eye[0] / ray[0] : Infinity, 3]].sort((p, q) => p[0] - q[0])[0];
    return { wall, along: horizontal(wall) ? eye[0] + ray[0] * far : eye[1] + ray[1] * far };
  }
  /** How the picture lies in the room: the eye, its directions, and how much of them half the picture takes in. */
  lens() {
    const { eye, dir, fov, shift = 0, hide = 0 } = this.camera(), t = Math.tan(fov * Math.PI / 360), l = Math.hypot(dir[0], dir[1]), right = [dir[1] / l, -dir[0] / l, 0];
    return { eye, dir, right, up: [right[1] * dir[2], -right[0] * dir[2], l], wide: t * this.canvas.width / this.canvas.height, tall: t, shift, hide };
  }
  /** The line of sight through a point of the picture. */
  ray(x, y) { const { eye, dir, right, up, wide, tall, shift } = this.lens(), a = (x * 2 - 1) * wide, b = (1 - y * 2 - shift) * tall; return { eye, ray: dir.map((v, k) => v + right[k] * a + up[k] * b) }; }
  /** What is on show, for drawing over it: { room, view }, the room with a piece in hand where it is held, and `view` as `placeSizes` in sizes.js takes it. */
  sight() {
    const lens = this.lens(), next = this.grab?.next, room = next ? { ...this.room, items: next.items } : this.room;
    return { room, view: { open: this.open, eye: lens.eye, hide: lens.hide, seen: (p) => this.seen(p, lens), width: this.canvas.clientWidth, height: this.canvas.clientHeight } };
  }
  /** Where in the picture a point of the room is: [x, y, how far off]. */
  seen(p, { eye, dir, right, up, wide, tall, shift } = this.lens()) { const v = p.map((q, k) => q - eye[k]), on = (d) => v[0] * d[0] + v[1] * d[1] + v[2] * d[2], far = on(dir); return [(on(right) / far / wide + 1) / 2, (1 - shift - on(up) / far / tall) / 2, far]; }

  // ---- moving furniture ----
  /** Whether a drag that starts on a piece moves it. Everything that can be moved then has an outline. */
  get arranging() { return this.movable; }
  set arranging(on) { if (on === this.movable) return; this.movable = on; this.dirty = true; if (!on) { this.putDown(false); this.canvas.style.cursor = ''; } }
  get outline() { return this.movable ? 2 * this.canvas.width / (this.canvas.clientWidth || this.canvas.width) : 0; }
  /** The piece something seen belongs to, as its number in the room, or -1. Rugs and pictures go along with a piece, but nobody drags it by them. */
  pieceOf({ object, group }) { return group > 0 && group <= this.room.items.length && !['rug', 'art'].some((k) => SLOTS[k].object === object) ? group - 1 : -1; }
  /** The mouse says what can be dragged. */
  point(e) { const r = this.canvas.getBoundingClientRect(); this.canvas.style.cursor = this.pieceOf(this.painter.marked((e.clientX - r.x) / r.width, (e.clientY - r.y) / r.height)) >= 0 ? 'move' : ''; }
  /** A finger comes down: if it is on a piece while furniture can be moved, dragging moves that. */
  reach(e) {
    if (!this.movable || !this.room || !this.painter.rounds || this.gliding) return;
    const r = this.canvas.getBoundingClientRect(), at = [(e.clientX - r.x) / r.width, (e.clientY - r.y) / r.height], item = this.room.items[this.pieceOf(this.painter.find(this.camera(), ...at))]; this.dirty = true; if (!item) return;
    // It is dragged by a spot on the floor: its middle, or if that is under or behind the eye, its farthest corner.
    const c = middle(item), f = footprint(item), spots = [c, [f.x0, f.y0], [f.x0, f.y1], [f.x1, f.y0], [f.x1, f.y1]].map((p) => ({ p, s: this.seen([...p, 0]) })), by = spots[0].s[2] > 20 ? spots[0] : spots.sort((p, q) => q.s[2] - p.s[2])[0]; if (by.s[2] < 4) return;
    const { items, aside = [] } = this.room, wall = item.kind === 'tv' && this.wallAt(...at);
    this.turning = null; this.grab = { id: item.id, view: [this.yaw, this.pitch], open: {}, start: [e.clientX, e.clientY], box: r, s: by.s, off: [c[0] - by.p[0], c[1] - by.p[1]], turn: item.turn, from: { ...this.room, items: structuredClone(items), aside: structuredClone(aside) }, slip: wall && wall.wall === item.turn ? (horizontal(item.turn) ? c[0] : c[1]) - wall.along : 0 };
  }
  /** Where the floor is behind a point of the picture. Above the floor's far edge that is at the foot of the wall. */
  floorAt(x, y) {
    const { w, d } = this.room.size, { eye, ray } = this.ray(x, y), far = ray[2] < -1e-3 ? eye[2] / -ray[2] : 1e4, inside = eye[0] > 0 && eye[0] < w && eye[1] > 0 && eye[1] < d;
    const most = inside ? Math.min(...[w, d].map((L, k) => (ray[k] > 1e-6 ? (L - eye[k]) / ray[k] : ray[k] < -1e-6 ? -eye[k] / ray[k] : 1e4))) : 1e4, t = Math.min(far, most); return [eye[0] + ray[0] * t, eye[1] + ray[1] * t];
  }
  /** While a piece is held at the edge of the picture the view turns that way, so that it can go anywhere in the room. */
  turnAtEdge(took) {
    const g = this.grab; if (!g?.at || this.out > 0.6) return;
    const { x, y, width: w, height: h } = g.box, [a, b] = g.at, wide = Math.min(70, w * 0.17), tall = Math.min(70, h * 0.13);
    // Picked up near an edge, it first has to go towards that edge or away from it.
    const pull = (side, deep, toward) => { if (deep <= 0 || toward > 20) g.open[side] = true; const k = g.open[side] ? clamp(deep, 0, 1) : 0; return k * (0.3 + 0.7 * k); };
    const left = pull('left', 1 - (a - x) / wide, g.start[0] - a), right = pull('right', 1 - (x + w - a) / wide, a - g.start[0]), up = pull('up', 1 - (b - y) / tall, g.start[1] - b), down = pull('down', 1 - (y + h - b) / tall, b - g.start[1]);
    const by = Math.min(took, 100) / 1000 / Math.max(1, this.zoom), tilt = clamp(this.pitch + (up - down) * by, Math.min(this.pitch, -0.95), Math.max(this.pitch, g.view[1])) - this.pitch; // down to one's feet, and back up again
    if (left === right && !tilt) return; this.turnBy((left - right) * 1.5 * by, tilt); g.to = g.at;
  }
  /** Moves the piece to where the finger is now. */
  haul() {
    const g = this.grab, { w, d } = this.room.size, dx = (g.to[0] - g.start[0]) / g.box.width, dy = (g.to[1] - g.start[1]) / g.box.height, item = g.from.items.find((i) => i.id === g.id); let c;
    if (item.kind === 'tv') { const { wall, along } = this.wallAt((g.to[0] - g.box.x) / g.box.width, (g.to[1] - g.box.y) / g.box.height); c = onWall(this.room, wall, along + g.slip, item.d / 2); } else {
      const p = this.floorAt(g.s[0] + dx, g.s[1] + dy); c = [clamp(p[0] + g.off[0], 0, w), clamp(p[1] + g.off[1], 0, d)];
    }
    g.to = null; g.next = carry(g.from, g.id, c, g.turn); g.turn = g.next.items.find((i) => i.id === g.id).turn; g.does = judge(g.from, g.next, g.id);
    g.moves = g.from.items.flatMap((i, n) => { const q = g.next.items.find((o) => o.id === i.id); return !q ? [{ group: n + 1, from: [0, 0], to: [1e5, 1e5], turn: 0, was: footprint(i) }] : q.x !== i.x || q.y !== i.y || q.turn !== i.turn ? [{ group: n + 1, from: [i.x, i.y], to: [q.x, q.y], turn: q.turn - i.turn, was: footprint(i) }] : []; });
    const { no, tight, hung } = g.does, bad = pictures(g.from).findIndex((p) => p.key === hung[0]?.key && p.key !== 'bed');
    this.painter.shift(g.moves, [...(no || tight ? [{ group: g.from.items.findIndex((i) => i.id === g.id) + 1, red: !!no }] : []), ...(bad >= 0 ? [{ group: HUNG + bad, red: true }] : [])]);
    this.dirty = true; this.on.onMove?.(g.does);
  }
  /** Lets go of the piece. It stays, or if it cannot stand there it goes back. */
  putDown(stay) {
    if (this.grab?.to && stay) this.haul(); const g = this.grab; this.grab = null; if (!g?.moves) return;
    if (stay && !g.does.no) { if (g.moves.length) this.on.onMoved?.(g.next, g.does); else { this.painter.shift(); this.dirty = true; this.on.onMove?.(null); } return; }
    this.gliding = { t: 0, moves: g.moves.filter((m) => m.to[0] < 1e4), view: Math.abs(this.yaw - g.view[0]) + Math.abs(this.pitch - g.view[1]) > 0.02 && !this.fingers.size ? { to: g.view, by: [this.yaw - g.view[0], this.pitch - g.view[1]] } : null }; if (stay) this.on.onMoved?.(null, g.does); else this.on.onMove?.(null);
  }
  glideBack(took) {
    const g = this.gliding, t = g.t = Math.min(1, g.t + Math.min(50, took) / (g.view ? 600 : 220)), k = (1 - t) ** 2; if (t === 1) this.gliding = null;
    if (this.fingers.size) g.view = null; if (g.view) [this.yaw, this.pitch] = g.view.to.map((v, i) => v + g.view.by[i] * k); // back to where it stands, if the view turned meanwhile
    this.painter.shift(t === 1 ? [] : g.moves.map((m) => { const turn = ((m.turn + 6) % 4) - 2; return { ...m, to: m.from.map((v, i) => v + (m.to[i] - v) * k), turn: turn * k }; })); this.dirty = true;
  }

  highlight(object) { this.pick = object; this.picked = 1; this.dirty = true; }
  showSlot(slot) { this.highlight(SLOTS[slot].object); }

  /** Draws a view in its finest form. */
  async develop(cam, n) {
    this.painter.render(cam);
    for (let i = 0; i < Math.round(n * Math.min(1, Studio.quality * 1.2)); i++) { this.painter.still(cam); await new Promise((r) => setTimeout(r)); } // the app stays quick to answer meanwhile
  }
  /** A picture of what is on screen, or of the room at a size asked for. */
  async picture({ width, height, quality = 0.92, type = 'image/jpeg' } = {}) {
    const c = this.canvas, w = c.width, h = c.height;
    this.busy = true;
    try {
      if (width) { c.width = width; c.height = height; }
      await this.develop({ ...this.camera() }, 24);
      return await new Promise((resolve) => c.toBlob(resolve, type, quality));
    } finally { if (width) { c.width = w; c.height = h; } this.painter.render(this.camera()); this.busy = false; this.dirty = true; }
  }
  /** The room's small picture for the list: always as it looks when first opened, wherever the view is now. */
  async first() {
    const c = this.canvas, w = c.width, h = c.height, { yaw, pitch, zoom, under, free, spot } = this, s = clearSpot(this.room, standpoint(this.room), this.ring), out = new OffscreenCanvas(480, 330);
    Object.assign(this, { spot: s, yaw: s.yaw, pitch: s.pitch, zoom: 1, under: 0, free: 0 });
    try { c.width = 960; c.height = 660; this.painter.render(this.camera()); out.getContext('2d').drawImage(c, 0, 0, 480, 330); } finally { Object.assign(this, { spot, yaw, pitch, zoom, under, free }); c.width = w; c.height = h; this.painter.render(this.camera(), { outline: this.outline }); }
    return out.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  }
  async small() {
    const c = this.canvas, out = new OffscreenCanvas(480, 330), k = Math.max(480 / c.width, 330 / c.height), w = 480 / k, h = 330 / k;
    this.painter.render(this.camera());
    out.getContext('2d').drawImage(c, (c.width - w) / 2, (c.height - h) / 2, w, h, 0, 0, 480, 330); this.dirty = true;
    return out.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  }
}
Studio.mapSize = 1280; Studio.quality = 0.9; try { Studio.quality = +localStorage.roomQuality || 0.9; } catch { /* private window */ } Studio.dots = 1.5e6; Studio.stills = Math.round(56 * Studio.quality);

const FARTHEST = 0.35;
const turned = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** For each way of looking, the place farthest back that still has the middle of the room straight ahead: `yaw` to [x, y]. Tall furniture is kept behind the eye. */
export function roundTheRoom(room) {
  const { w, d } = room.size, m = 12, N = 120, tall = room.items.filter((i) => i.kind !== 'bed' && i.kind !== 'tv' && i.h > 48).map((i) => footprint(i));
  const raw = Array.from({ length: N }, (_, n) => {
    const a = n / N * 2 * Math.PI, x = -Math.cos(a), y = -Math.sin(a); let far = Math.min((w / 2 - m) / Math.max(1e-6, Math.abs(x)), (d / 2 - m) / Math.max(1e-6, Math.abs(y)));
    for (let r = far; r > 0; r -= 2) { const p = [w / 2 + x * r, d / 2 + y * r]; if (r > far * 0.45 && tall.some((f) => p[0] > f.x0 - 5 && p[0] < f.x1 + 5 && p[1] > f.y0 - 5 && p[1] < f.y1 + 5)) far = r - 2; }
    return far;
  });
  // Evened out, so that turning glides past corners and furniture.
  const near = (n, k) => raw[(n + k + N) % N], W = 5, around = Array.from({ length: 2 * W + 1 }, (_, k) => k - W);
  const low = raw.map((_, n) => Math.min(...around.map((k) => near(n, k)))), even = low.map((_, n) => around.reduce((t, k) => t + low[(n + k + N) % N], 0) / around.length);
  return (yaw) => { const q = ((yaw / (2 * Math.PI)) % 1 + 1) % 1 * N, i = Math.floor(q) % N, t = q - Math.floor(q), r = even[i] * (1 - t) + even[(i + 1) % N] * t; return [w / 2 - Math.cos(yaw) * r, d / 2 - Math.sin(yaw) * r]; };
}

/** The spot to look from, once the furniture has moved: the same one, unless something tall now stands on it or right in front. Then it is farther in, looking the same way. */
export function clearSpot(room, spot, ring) {
  const [x, y, z] = spot.eye, tall = room.items.filter((i) => i.kind !== 'bed' && i.kind !== 'tv' && i.h > 48).map((i) => footprint(i)), c = Math.cos(spot.yaw), s = Math.sin(spot.yaw);
  for (let r = 0; r <= 44; r += 2) { const p = [x + c * r, y + s * r]; if (tall.some((f) => p[0] > f.x0 - 5 && p[0] < f.x1 + 5 && p[1] > f.y0 - 5 && p[1] < f.y1 + 5)) return { ...spot, eye: [...ring(spot.yaw), z] }; }
  return spot;
}

/** The best corner to first see the room from: across from the head of the bed, on the side that shows the curtains too. */
function standpoint(room) {
  const { w, d, h } = room.size, z = Math.min(62, h - 24), bed = room.items.find((i) => i.kind === 'bed') ?? room.items.find((i) => i.kind === 'sofa'), m = 12;
  const corners = [[m, m], [w - m, m], [w - m, d - m], [m, d - m]], hung = [0, 1, 2, 3].filter((k) => veils(room, k).length);
  const away = ([x, y], wall) => [y, w - x, d - y, x][wall]; // how far a spot is from a wall
  const head = bed?.turn ?? 0, aim = bed ? [bed.x + [0, -1, 0, 1][head] * 24, bed.y + [1, 0, -1, 0][head] * 24] : [w / 2, d / 2];
  const tall = room.items.filter((i) => i.kind !== 'bed' && i.kind !== 'tv' && i.h > 22).map((i) => footprint(i));
  const list = corners.map((c) => {
    const score = away(c, head) * 2 + hung.reduce((t, k) => t + away(c, k), 0);
    const front = away(c, head) > 40, side = hung[0];
    let t = front ? aim : [w - c[0], d - c[1]];
    if (front && side !== undefined && side !== head && away(c, side) > 40) { const s = side % 2 ? [side === 1 ? w : 0, aim[1] + (d / 2 - aim[1]) * 0.6] : [aim[0], side === 2 ? d : 0]; t = [aim[0] * 0.72 + s[0] * 0.28, aim[1] * 0.72 + s[1] * 0.28]; }
    // Not behind a dresser: step forward until nothing stands right in front.
    const line = Math.hypot(t[0] - c[0], t[1] - c[1]), step = [(t[0] - c[0]) / line, (t[1] - c[1]) / line], start = [...c]; let on = 0;
    for (let s = 0; s <= 44; s += 2) { const q = [start[0] + step[0] * s, start[1] + step[1] * s]; if (tall.some((f) => q[0] > f.x0 - 5 && q[0] < f.x1 + 5 && q[1] > f.y0 - 5 && q[1] < f.y1 + 5)) on = s + 2; }
    c = [start[0] + step[0] * on, start[1] + step[1] * on];
    const eye = [c[0], c[1], z], to = [t[0] - c[0], t[1] - c[1]], l = Math.hypot(...to);
    return { eye, yaw: Math.atan2(to[1], to[0]), pitch: Math.atan2(36 - z, l), score };
  });
  return list.sort((a, b) => b.score - a.score)[0];
}
export const nameOf = (slot, id) => choice(slot, id).name;
