// The room on screen: looking around, tapping things, and the light settling in.
import { Painter } from './light.js';
import { build, loadDuvet, ITEM } from './build.js';
import { SLOTS, choice } from './style.js';
import { curtainOn, footprint, horizontal, onWall } from './plan.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Studio {
  /** `onTap({ slot, item })`; either may be missing. `onSettled()` when the light is done. */
  constructor(canvas, { onTap, onSettled, onProblem, onLook }) {
    this.canvas = canvas; this.on = { onTap, onSettled, onProblem, onLook }; this.under = 0; this.free = 0; this.freed = 0;
    this.yaw = 0; this.pitch = 0; this.zoom = 1; this.speed = 6; this.picked = 0; this.pick = -1; this.running = false;
    this.fingers = new Map();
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
    this.room = room;
    this.scene = build(room);
    this.painter.setScene(this.scene, Studio.quality);
    this.ring = roundTheRoom(room);
    if (moved) { this.spots = standpoints(room); this.stand(0); }
    this.told = false; this.pick = -1; this.picked = 0; this.dirty = true;
    if (!this.running) { this.running = true; requestAnimationFrame(this.frame); }
  }
  stop() { this.running = false; }

  stand(i) {
    this.spot = i % this.spots.length; const s = this.spots[this.spot];
    this.yaw = s.yaw; this.pitch = s.pitch; this.zoom = 1; this.dirty = true;
  }
  /** Zooms in a few small steps, so it is clear what happened. */
  glide(k) { let n = 8; const go = () => { this.zoomBy(k ** (1 / 8)); if (--n) requestAnimationFrame(go); }; go(); }
  /** Turns to a spot on a wall if it is near the edge of the view or out of it. Zoomed out, all of the room shows anyway. */
  lookAt(wall, along, z) {
    if (this.out) return; const [x, y] = onWall(this.room, wall, along, 0), { eye, fov } = this.camera(), wide = Math.atan(Math.tan(fov * Math.PI / 360) * this.canvas.width / this.canvas.height);
    let turn = turned(Math.atan2(y - eye[1], x - eye[0]) - this.yaw); const up = Math.atan2(z - eye[2], Math.hypot(x - eye[0], y - eye[1])) - this.pitch;
    if (Math.abs(turn) > wide * 0.45) for (let i = 0; i < 24; i++) { const e = this.eyeAt(this.yaw + turn); turn += 0.4 * turned(Math.atan2(y - e[1], x - e[0]) - this.yaw - turn); } // the eye moves along while turning
    const by = Math.abs(turn) > wide * 0.45 ? turn - Math.sign(turn) * wide * 0.15 : 0, tilt = up > 0.25 ? up - 0.2 : up < -0.45 ? up + 0.4 : 0; if (!by && !tilt) return;
    const start = performance.now(); let done = 0; const step = () => { const t = Math.min(1, (performance.now() - start) / 500), e = t * t * (3 - 2 * t); if (this.fingers.size) return; this.turnBy(by * (e - done), tilt * (e - done)); done = e; if (t < 1) requestAnimationFrame(step); }; step();
  }
  /** Turns by an angle. */
  turnBy(x, y) { this.yaw += x; this.pitch = clamp(this.pitch + y, -1.2, 0.9); this.dirty = true; }
  next() { this.stand(this.spot + 1); }

  /** Where the eye is when looking some way. It starts from the spot chosen, and moves round as the view turns, so that every wall is seen from across the room. */
  eyeAt(yaw) {
    const s = this.spots[this.spot], from = this.ring(s.yaw), to = this.ring(yaw), t = Math.max(0, 1 - Math.abs(turned(yaw - s.yaw)) / 1.2), k = t * t * (3 - 2 * t);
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
      if (p.bake(Math.round(holding ? Math.max(1, this.speed / 2) : this.speed)) && p.rounds > 1) this.dirty = true;
      if (this.picked > 0) { this.picked = Math.max(0, this.picked - took / 900); this.dirty = true; }
      if (this.free !== this.freed) { const by = Math.min(took, 50) / 260; this.free = this.free < this.freed ? Math.min(this.freed, this.free + by) : Math.max(this.freed, this.free - by); this.dirty = true; }
      if (this.dirty && (p.rounds > 1 || p.settled)) { this.fit(); p.render(this.camera(), { pick: this.pick, picked: Math.min(1, this.picked * 1.6) }); this.dirty = false; this.rest = time; }
      // Nothing moves: the picture develops into a finer one.
      else if (p.settled && !holding && this.picked === 0 && p.stills < Studio.stills && time - this.rest > 120) p.still(this.camera());
      if (p.settled && !this.told && this.picked === 0 && !holding) { this.told = true; this.on.onSettled?.(); }
    } catch (e) { this.running = false; console.error(e); this.on.onProblem?.(e); }
  };

  // ---- fingers ----
  down = (e) => {
    this.canvas.setPointerCapture(e.pointerId);
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 1) this.tap = { x: e.clientX, y: e.clientY, at: performance.now() }; else { if (this.tap) this.on.onLook?.(); this.tap = null; this.spread = this.apart(); }
  };
  apart() { const [a, b] = [...this.fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  move = (e) => {
    const old = this.fingers.get(e.pointerId); if (!old) return;
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.fingers.size === 2) { const now = this.apart(); this.zoomBy(now / this.spread); this.spread = now; this.drag(e, old, 0.5); return; } // each finger does half of the turning
    if (this.tap && Math.hypot(e.clientX - this.tap.x, e.clientY - this.tap.y) < 9) return;
    if (this.tap) { this.tap = null; this.on.onLook?.(); }
    this.drag(e, old, 1);
  };
  /** Turns the view so that the room follows the finger, however close it is. A mouse looks toward the side it moves to. */
  drag(e, old, part) { const k = part * (1 + this.out) * this.camera().fov * Math.PI / 180 / this.canvas.clientHeight; this.turnBy((e.clientX - old[0]) * (e.pointerType === 'mouse' ? -k : k), (e.clientY - old[1]) * k); }
  up = (e) => {
    this.fingers.delete(e.pointerId);
    if (e.type === 'pointerup' && this.tap && performance.now() - this.tap.at < 600) this.touch(this.tap.x, this.tap.y);
    this.tap = null; if (this.fingers.size === 2) this.spread = this.apart();
  };
  zoomBy(k) { this.zoom = clamp(this.zoom * k, FARTHEST, 4); this.dirty = true; }

  touch(x, y) {
    if (!this.painter.rounds) return;
    const r = this.canvas.getBoundingClientRect(), { object } = this.painter.find(this.camera(), (x - r.x) / r.width, (y - r.y) / r.height);
    this.dirty = true;
    const slot = Object.keys(SLOTS).find((k) => SLOTS[k].object === object), item = this.room.items[object - ITEM];
    if (!slot && !item) return;
    this.highlight(object); this.on.onTap?.({ slot, item, at: ['walls', 'feature', 'art'].includes(slot) ? this.wallAt((x - r.x) / r.width, (y - r.y) / r.height) : null });
  }
  /** Which wall is behind a point of the picture, and how far along it: { wall, along }. */
  wallAt(x, y) {
    const { eye, dir, fov, shift = 0 } = this.camera(), { w, d } = this.room.size, t = Math.tan(fov * Math.PI / 360), l = Math.hypot(dir[0], dir[1]), right = [dir[1] / l, -dir[0] / l], up = [right[1] * dir[2], -right[0] * dir[2]]; // `up` only along the floor: how high does not matter
    const a = (x * 2 - 1) * t * this.canvas.width / this.canvas.height, b = (1 - y * 2 - shift) * t, ray = [0, 1].map((k) => dir[k] + right[k] * a + up[k] * b);
    // The line leaves the room through the wall that is seen, whether the eye is inside or out.
    const [far, wall] = [[ray[1] < 0 ? -eye[1] / ray[1] : Infinity, 0], [ray[0] > 0 ? (w - eye[0]) / ray[0] : Infinity, 1], [ray[1] > 0 ? (d - eye[1]) / ray[1] : Infinity, 2], [ray[0] < 0 ? -eye[0] / ray[0] : Infinity, 3]].sort((p, q) => p[0] - q[0])[0];
    return { wall, along: horizontal(wall) ? eye[0] + ray[0] * far : eye[1] + ray[1] * far };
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
    const c = this.canvas, w = c.width, h = c.height, { yaw, pitch, zoom, spot, under, free } = this, s = this.spots[0], out = new OffscreenCanvas(480, 330);
    Object.assign(this, { yaw: s.yaw, pitch: s.pitch, zoom: 1, spot: 0, under: 0, free: 0 });
    try { c.width = 960; c.height = 660; this.painter.render(this.camera()); out.getContext('2d').drawImage(c, 0, 0, 480, 330); } finally { Object.assign(this, { yaw, pitch, zoom, spot, under, free }); c.width = w; c.height = h; this.painter.render(this.camera()); }
    return out.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
  }
  async small() {
    const c = this.canvas, out = new OffscreenCanvas(480, 330), k = Math.max(480 / c.width, 330 / c.height), w = 480 / k, h = 330 / k;
    this.painter.render(this.camera());
    out.getContext('2d').drawImage(c, (c.width - w) / 2, (c.height - h) / 2, w, h, 0, 0, 480, 330);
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

/** Good places to stand, best first: across from the head of the bed, on the side that shows the curtains too. */
function standpoints(room) {
  const { w, d, h } = room.size, z = Math.min(62, h - 24), bed = room.items.find((i) => i.kind === 'bed'), m = 12;
  const corners = [[m, m], [w - m, m], [w - m, d - m], [m, d - m]], hung = [0, 1, 2, 3].filter((k) => curtainOn(room, k));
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
  return list.sort((a, b) => b.score - a.score);
}
export const nameOf = (slot, id) => choice(slot, id).name;
