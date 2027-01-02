// Turns a room and its choices into shapes, materials and lamps.
import { Shapes, dice, smooth } from './shapes.js';
import { FLAG } from './light.js';
import { ARTS, choice, hasSmall, ownCover, rgb, SLOTS, SMALL, PAINTS, woodOf } from './style.js';
import { hanging, lookArt } from './wallart.js';
import { inksFrom } from './colors.js';
import { modelOf, onWall, drawerRows, openDrawers, trimOf, wallLength, coverOn, coverSpan, curtainOn, oneByOne, daylight, isShut, horizontal, mainOf, rugPlace } from './plan.js';
import { drawPaper, drawArt } from './textures.js';
import { mineOf } from './mine.js';
import { atSize } from './images.js';

const O = Object.fromEntries(Object.entries(SLOTS).map(([k, v]) => [k, v.object]));
export const ITEM = 20; // furniture item i is tagged ITEM + i
export const HUNG = 200; // furniture item i, with all that goes along when it moves, is group i + 1; what hangs on the walls is group HUNG + n
const WARM = [1, 0.79, 0.56], SOFT = [1, 0.85, 0.68], SKY = [0.86, 0.95, 1.12];
const times = (c, k) => c.map((v) => v * k);
const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

let duvet; // { nx, ny, at: Float32Array } for a 60 inch wide bed, from a cloth simulation
export async function loadDuvet(url = new URL('../../assets/duvet.bin', import.meta.url)) {
  const d = new Int16Array(await (await fetch(url)).arrayBuffer());
  duvet = { nx: d[0], ny: d[1], at: Float32Array.from(d.subarray(2), (v) => v / 200) };
}

/**
 * How pillows lie: y is how far from the wall, z how high the seam is. `tilt` turns one up from lying flat;
 * past a quarter turn its top leans back, towards the headboard or the back of the chair. `sag` is how far
 * the edges of a pillow sink that lies on another.
 */
export const PILLOWS = {
  back: { h: 18.5, t: 6.2, y: 13.4, z: 24.9, tilt: 0, sag: 0 },
  front: { h: 17.5, t: 5.4, y: 13.2, z: 30.5, tilt: 0, sag: 2.7 },
  cushion: { h: 16, t: 5.5, y: 12.4, z: 25, tilt: 1.85, sag: 0 },
};

/** Smooth bumps between 0 and 1. */
function ripple(seed) {
  const r = dice(seed), t = Array.from({ length: 1024 }, () => r()), at = (i, j) => t[((j & 31) << 5) | (i & 31)];
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(x - i), v = smooth(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
}

// Scanned surfaces at their true size: `size` is how many inches one scan covers, `tilt` how strongly its relief shows.
const WOOD = { scan: 'wood', size: 39, mixes: true }, LINEN = { scan: 'linen', size: 10.7 }, WOVEN = { scan: 'burlap', size: 12.5, tilt: 1.3 }, TEDDY = { scan: 'teddy', size: 13.2, tilt: 1.6 }, WEAVE = { scan: 'burlap', size: 10.6, tilt: 1.2 }, PILE = { scan: 'pile', size: 38, tilt: 1.3 }, VELVET = { scan: 'velvet', size: 11.2, tilt: 1.5 };

const cached = {};
const once = (kind, key, make) => { if (cached[kind]?.key !== key) cached[kind] = { key, value: make() }; return cached[kind].value; };

/** All the pictures of a room on one sheet, since the painter takes one: rows of them, each drawn a little past its edge. */
const drawn = new Map(), WIDE = 2048, RIM = 6;
function layPictures(high) { // the sheet's height is set beforehand, as it says where every picture's points are
  let x = 0, y = 0, tall = 0; const list = []; list.high = high; list.used = 0;
  /** Puts a picture on the sheet. Returns where its points are: at(u, v), from 0 to 1. */
  const picture = (kind, inks, w, h, seed = 8) => {
    if (x + w + RIM * 2 > WIDE) { x = 0; y += tall; tall = 0; }
    const e = { key: `${kind},${inks.join()},${w},${h},${seed}`, kind, inks, w, h, seed, x: x + RIM, y: y + RIM }; x += w + RIM * 2; tall = Math.max(tall, h + RIM * 2); list.used = Math.max(list.used, y + tall); list.push(e);
    return (u, v) => [(e.x + u * w) / WIDE, 1 - (e.y + (1 - v) * h) / list.high];
  };
  /** The same for an image of the person's own, already at the size it is drawn in. */
  const place = (image, key, w, h) => { const at = picture('mine', [key], w, h); Object.assign(list.at(-1), { image }); return at; };
  return [list, picture, place];
}
/** How long the longer side of each of `n` images of the person's own is on the sheet, in dots: all of them in at most half of it. */
const longest = (n) => (n < 2 ? 1400 : Math.floor(WIDE / ([2, 3, 4].find((k) => n <= k * k) ?? 5)) - 2 * RIM);
function hangAll(list) {
  return once('art', list.map((e) => `${e.x},${e.y},${e.key}`).join(';'), () => {
    const sheet = new OffscreenCanvas(WIDE, list.high), c = sheet.getContext('2d');
    for (const e of list) {
      if (e.image) { if (!e.key.includes('-shape')) c.drawImage(e.image, e.x - RIM, e.y - RIM, e.w + 2 * RIM, e.h + 2 * RIM); c.clearRect(e.x, e.y, e.w, e.h); c.drawImage(e.image, e.x, e.y); continue; }
      if (!drawn.has(e.key)) { if (drawn.size > 40) drawn.clear(); drawn.set(e.key, drawArt(e.kind, e.inks.map(rgb), e.w, e.h, e.seed)); }
      const p = drawn.get(e.key); c.drawImage(p, e.x - RIM, e.y - RIM, e.w + 2 * RIM, e.h + 2 * RIM); c.drawImage(p, e.x, e.y);
    }
    return sheet;
  });
}
const INKS = ARTS.find((a) => a.id === 'sunset').inks;

/** `open`: the ids of the pieces whose drawers are out. */
export function build(room, open = new Set()) {
  const up = hanging(room), own = [...new Set([mineOf(room.set.rug), ...room.openings.filter((o) => coverSpan(room, o)).map((o) => mineOf(coverOn(room, o))), ...up.flatMap((o) => o.idea.pieces.map((p) => mineOf(p.own)))].filter(Boolean))].slice(0, 25), [pictures, picture, place] = layPictures(own.length ? 4096 : up.length ? 2048 : 640), fine = up.reduce((t, o) => t + o.idea.pieces.length, 0) > 12 ? 9 : 14; // `fine`: dots for an inch of picture
  const s = new Shapes(), { w: W, d: D, h: H } = room.size, day = !!room.day && daylight(room);
  const pick = Object.fromEntries(Object.keys(SLOTS).map((k) => [k, choice(k, room.set[k])]));
  const materials = [], names = new Map();
  /** The number of a material, made the first time it is asked for. */
  const mat = (name, spec) => { if (!names.has(name)) { names.set(name, materials.length); materials.push(spec()); } return names.get(name); };
  const sheet = new Map(); // image of the person's own → where it is on the sheet, and how many dots an inch of it has
  for (const m of own) { const k = longest(own.length) / Math.max(m.w, m.h), w = Math.max(8, Math.round(m.w * k)), h = Math.max(8, Math.round(m.h * k)), image = atSize(m.image, w, h, m.shape); if (image) sheet.set(m.ref, { at: place(image, `${m.image}${m.shape ? '-shape' : ''}`, w, h), dense: k }); }
  const lamps = [], wallColour = rgb(pick.walls.c), trimColour = pick.trim.match ? times(wallColour, 1.08) : rgb('#eee8dc');
  let wood = pick.wood; const floor = pick.floor; // the wood of what is being built: a piece can have its own

  // These three come first: the light tracer knows them as 0, 1 and 2.
  const wall = mat('wall', () => ({ colour: wallColour, scan: 'plaster', size: 84, tilt: 0.3, stain: 0.18, rough: 1 }));
  const ceiling = mat('ceiling', () => ({ colour: pick.trim.match ? mixed(wallColour, [1, 1, 1], 0.06) : rgb('#efe9de'), rough: 1 }));
  const ground = mat('floor', () => (floor.carpet ? { colour: rgb(floor.c), scan: 'pile', size: 30, tilt: 1.3, rough: 0.95, sheen: 0.2 }
    : { colour: rgb(floor.c), second: rgb(floor.c2), scan: 'boards', size: 54, mixes: true, rough: 0.34 }));
  const trim = mat('trim', () => ({ colour: trimColour, rough: 0.68 }));
  const M = {
    wood: () => mat(`wood${wood.id === pick.wood.id ? '' : wood.id}`, () => ({ colour: rgb(wood.c), second: rgb(wood.c2), ...WOOD, rough: 0.36 })),
    inside: () => mat('inside', () => ({ colour: rgb('#c9a77c'), second: rgb('#b8925f'), ...WOOD, rough: 0.7 })), hollow: () => mat('hollow', () => ({ colour: [0.012, 0.01, 0.008], rough: 1 })),
    nickel: () => mat('nickel', () => ({ colour: [0.75, 0.7, 0.63], rough: 0.28, flags: FLAG.metal })),
    brass: () => mat('brass', () => ({ colour: rgb('#c49a55'), rough: 0.3, flags: FLAG.metal })),
    black: () => mat('black', () => ({ colour: [0.02, 0.018, 0.016], rough: 0.45 })),
    linen: () => mat('linen', () => ({ colour: rgb('#cdbb9d'), ...TEDDY, rough: 0.95, sheen: 0.3 })),
    cream: () => mat('creamfabric', () => ({ colour: rgb('#e6dac5'), ...TEDDY, rough: 0.95, sheen: 0.35 })),
    ceramic: () => mat('ceramic', () => ({ colour: rgb('#e3d6c0'), pattern: 'plaster', scale: 30, rough: 0.6 })),
    shade: () => mat('shade', () => ({ colour: [1, 0.8, 0.57], glow: day ? 0 : 1, rough: 0.9 })), drum: () => mat('drum', () => ({ colour: day ? rgb('#efe6d6') : [1, 0.64, 0.34], ...LINEN, tilt: 1.4, glow: day ? 0 : 0.8, rough: 0.95, flags: FLAG.lampshade })), // glow is set at the end
    bloom: () => mat('bloom', () => ({ colour: rgb('#f3e8d8'), rough: 0.9, sheen: 0.3 })),
    stem: () => mat('stem', () => ({ colour: rgb('#8a6b48'), rough: 0.9 })),
    leaf: () => mat('leaf', () => ({ colour: rgb('#5d7347'), pattern: 'leaf', scale: 6, rough: 0.55, sheen: 0.2 })),
    art: () => mat('art', () => ({ colour: rgb('#b9a68c'), flags: FLAG.art, rough: 0.7 })),
    /** An image of the person's own as it lies or hangs, with threads that catch the light if it is `cloth`; its plain color where the image isn't on this device. */
    mine: (m, cloth, rug) => { const i = sheet.get(m.ref), weave = rug ? { ...WEAVE, size: 13, tilt: 0.9, stain: 0.3 } : { ...WOVEN, tilt: 0.8, stain: 0.25 }; return mat(`mine${m.ref}${cloth}`, () => ({ colour: rgb(m.c), ...(cloth ? { ...weave, ...(i ? { size: weave.size * i.dense } : {}), rough: 0.97, sheen: i ? 0.12 : 0.3 } : { rough: 0.7 }), ...(i ? { flags: FLAG.art | (m.shape ? FLAG.shape : 0) } : {}) })); },
    frame: () => mat('frame', () => ({ colour: rgb('#9a6d42'), second: rgb('#7d5431'), ...WOOD, rough: 0.5 })),
    mount: () => mat('mount', () => ({ colour: rgb('#f3eee3'), rough: 0.9 })),
    basket: () => mat('basket', () => ({ colour: rgb('#b08a55'), pattern: 'weave', scale: 9, rough: 0.9, bump: 0.12 })),
  };
  /** Rounded, or plain for thin strips: keeps the number of points down. */
  const strip = (...a) => s.box(...a.slice(0, 7), { light: false, ...(a[7] ?? {}) });

  const bed = room.items.find((i) => i.kind === 'bed'), headWall = bed ? bed.turn : 0;
  /** A box against a wall: from..to along it, off0..off1 out from it. */
  const wallBox = (k, from, to, off0, off1, z0, z1, m, o) => {
    const a = onWall(room, k, from, off0), b = onWall(room, k, to, off1);
    s.box(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), z0, z1, m, { light: false, ...o });
  };

  // ---- the shell ----
  s.as({ casts: false }, () => {
    s.as({ object: O.floor }, () => s.quad([0, 0, 0], [W, 0, 0], [0, D, 0], ground, { detail: 1.3 }));
    s.as({ object: O.trim }, () => s.quad([0, 0, H], [0, D, 0], [W, 0, 0], ceiling, { detail: 0.8 }));
  });
  const feature = pick.feature, trimW = trimOf(room);
  const front = (wall) => (feature.kind === 'slats' && bed && wall === headWall ? 1.2 : 0); // how far out from a wall pictures hang
  let paper = null;
  const featureMat = () => {
    const c = feature.c && rgb(feature.c), c2 = feature.c2 && rgb(feature.c2);
    if (feature.kind === 'lime') return mat('feature', () => ({ colour: c, second: times(c, 0.8), pattern: 'plaster', scale: 110, scan: 'plaster', size: 78, tilt: 0.9, rough: 1 }));
    if (feature.kind === 'planks') return mat('feature', () => ({ colour: c, second: c2, scan: 'planks', size: 48, mixes: true, rough: 0.6 }));
    if (feature.kind === 'slats') return mat('feature', () => ({ colour: c, second: c2, ...WOOD, rough: 0.55 }));
    if (feature.kind === 'paper') { paper = once('paper', feature.paper, () => drawPaper(feature.paper)); return mat('feature', () => ({ colour: c, second: c2, third: rgb(feature.c3), flags: FLAG.paper, rough: 1, average: mixed(c, c2, 0.2) })); }
    return wall;
  };
  for (let k = 0; k < 4; k++) {
    const L = wallLength(room, k), head = k === headWall && bed && feature.kind !== 'plain', m = head ? featureMat() : wall, behind = head && feature.kind === 'slats' ? M.black() : m;
    const a = onWall(room, k, 0), b = onWall(room, k, L), flip = k === 0 || k === 1 ? 1 : -1; // normals face the room
    const from = flip > 0 ? b : a, to = flip > 0 ? a : b;
    s.as({ casts: false, object: head ? O.feature : O.walls }, () => s.quad([...from, 0], [to[0] - from[0], to[1] - from[1], 0], [0, 0, H], behind, { detail: 0.9 }));
    if (!head) continue;
    const holes = room.openings.filter((o) => o.wall === k).map((o) => [o.at - trimW - 0.4, o.at + o.width + trimW + 0.4, o.bottom ? o.bottom - trimW - 0.4 : 0, o.top + trimW + 0.4]);
    s.as({ object: O.feature }, () => {
      if (feature.kind === 'slats') {
        for (let x = 0.4; x < L - 1.6; x += 2.3) {
          const cut = holes.filter(([p, q]) => x + 1.5 > p && x < q).sort((p, q) => p[2] - q[2]); let z = 0;
          for (const [, , lo, hi] of [...cut, [0, 0, H - 4.4, H]]) { if (lo > z + 2) wallBox(k, x, x + 1.5, 0, 1.2, z, lo, m, { grain: 2, detail: 0.7 }); z = Math.max(z, hi); }
        }
      }
      if (feature.kind === 'panels') {
        const bw = bed.w + 14, mid = horizontal(k) ? bed.x : bed.y, spans = [[5, mid - bw / 2 - 4], [mid - bw / 2, mid + bw / 2], [mid + bw / 2 + 4, L - 5]].filter(([p, q]) => q - p > 9 && !holes.some(([x, y]) => x < q && y > p));
        const mould = mat('mould', () => ({ colour: times(wallColour, 1.05), rough: 0.6 }));
        for (const [p, q] of spans) for (const [x0, x1, z0, z1] of [[p, p + 1.3, 9, H - 11], [q - 1.3, q, 9, H - 11], [p + 1.3, q - 1.3, 9, 10.3], [p + 1.3, q - 1.3, H - 12.3, H - 11]]) wallBox(k, x0, x1, 0, 0.8, z0, z1, mould, { r: 0.3 });
      }
    });
  }

  // Crown and skirting, with gaps at doors.
  s.as({ object: O.trim }, () => {
    for (let k = 0; k < 4; k++) {
      const L = wallLength(room, k), at = (u) => onWall(room, k, u * L), n = [[0, 1], [-1, 0], [0, -1], [1, 0]][k];
      const profile = [[0, -4.3], [0.5, -4.2], [0.55, -3.6], [1.0, -3.2], [1.9, -2.5], [2.9, -1.4], [3.3, -0.8], [3.9, -0.7], [4, 0]];
      s.as({ casts: false }, () => s.grid(1, profile.length - 1, (u, v, i, j) => { const [x, y] = at(u); return { p: [x + n[0] * profile[j][0], y + n[1] * profile[j][0], H + profile[j][1]] }; }, trim, { side: k === 0 || k === 1 ? -1 : 1, detail: 0.8 }));
      const gaps = room.openings.filter((o) => o.wall === k && !o.bottom).map((o) => [o.at - trimW - 0.4, o.at + o.width + trimW + 0.4]).sort((p, q) => p[0] - q[0]); let x = 0;
      for (const [p, q] of [...gaps, [L, L]]) { if (p > x + 1) wallBox(k, x, p, 0, 0.6, 0, 3.6, trim, { skip: '-z', detail: 0.8 }); x = Math.max(x, q); }
    }
  });

  // ---- doors, closets, windows ----
  let mirror = null, sky = 0;
  for (const o of room.openings) {
    const { wall: k, at: a, width: w, top, bottom } = o, b = a + w, sunny = day && !isShut(room, o);
    s.as({ object: ['window', 'blocked'].includes(o.kind) ? O.curtains : O.trim }, () => {
      const c = trimW;
      wallBox(k, a - c, a, 0, 1, bottom ? bottom - c : 0, top + c, trim, { r: 0.25 }); wallBox(k, b, b + c, 0, 1, bottom ? bottom - c : 0, top + c, trim, { r: 0.25 }); wallBox(k, a, b, 0, 1, top, top + c, trim, { r: 0.25 });
      if (o.kind === 'window') {
        wallBox(k, a - c - 0.6, b + c + 0.6, 0, sunny ? 2.4 : 1, bottom - 1.4, bottom, trim, { r: 0.3 });
        const glass = () => mat('sky', () => ({ colour: [0.5, 0.6, 0.8], flags: FLAG.sky, rough: 0.1 })), p = onWall(room, k, a, 0.25), q = onWall(room, k, b, 0.25), flip = k === 0 || k === 1, [f, t] = flip ? [q, p] : [p, q];
        s.as({ casts: false }, () => s.quad([...f, bottom], [t[0] - f[0], t[1] - f[1], 0], [0, 0, top - bottom], sunny ? glass() : mat('night', () => ({ colour: [0.01, 0.013, 0.025], rough: 0.05 })), { uv: (u, v) => [u, v] }));
        for (const x of w > 40 ? [a + w / 2] : []) wallBox(k, x - 0.7, x + 0.7, 0.2, 0.9, bottom, top, trim);
        wallBox(k, a, b, 0.2, 0.9, (bottom + top) / 2 - 0.7, (bottom + top) / 2 + 0.7, trim);
        if (sunny) {
          const [x, y] = onWall(room, k, a + w / 2, 1.6), n = [[0, 1, 0], [-1, 0, 0], [0, -1, 0], [1, 0, 0]][k];
          lamps.push({ kind: 'sheet', at: [x, y, (bottom + top) / 2], a: horizontal(k) ? [w, 0, 0] : [0, w, 0], b: [0, 0, top - bottom], axis: n, flux: times(SKY, w * (top - bottom) * 9), often: 4, near: 60 }); sky = 3.2;
        }
      } else if (o.kind === 'closet') {
        const glass = !mirror && mat('mirror', () => ({ colour: [0.9, 0.9, 0.9], rough: 0.05, flags: FLAG.mirror })), mid = (a + b) / 2, white = mat('door', () => ({ colour: rgb('#ece6da'), rough: 0.68 }));
        wallBox(k, a, mid + 1, 0, 0.5, 0.8, top, o.plain || !glass ? white : M.black(), { detail: 0.5 }); wallBox(k, mid - 1, b, 0, 0.9, 0.8, top, white, { detail: 0.6 });
        const face = (p, q, off) => {
          const e = onWall(room, k, p, off), g = onWall(room, k, q, off), flip = k === 0 || k === 1, [f, t] = flip ? [g, e] : [e, g];
          if (!o.plain && glass) s.quad([...f, 1.8], [t[0] - f[0], t[1] - f[1], 0], [0, 0, top - 3], glass, { detail: 0.1 });
          for (const [u, v, z0, z1] of [[p, p + 0.9, 0.8, top], [q - 0.9, q, 0.8, top], [p, q, 0.8, 1.9], [p, q, top - 1.3, top]]) wallBox(k, u, v, off, off + 0.35, z0, z1, o.plain ? trim : M.brass());
        };
        face(a, mid + 1, 0.95); face(mid - 1, b, 0.95);
        if (!o.plain && glass) { const [ix, iy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][k], [px, py] = onWall(room, k, a, 1); mirror = [ix, iy, 0, -(ix * px + iy * py)]; }
      } else {
        const white = mat('door', () => ({ colour: rgb('#ece6da'), rough: 0.68 }));
        wallBox(k, a, b, 0, 0.5, 0, top, white, { detail: 0.8 });
        for (const [z0, z1] of [[0.07, 0.4], [0.46, 0.8], [0.85, 0.955]]) for (const [u, v] of [[0.1, 0.46], [0.54, 0.9]]) wallBox(k, a + w * u, a + w * v, 0.4, 0.95, top * z0, top * z1, white, { r: 0.4 });
        const [kx, ky] = onWall(room, k, a + 2.6, 2.2); s.ball(kx, ky, 36, 1.15, M.nickel(), { n: 12 });
      }
    });
  }

  // ---- a covering of its own, for one window or one door that is never used ----
  const OFF = 3.6; // clear of the trim and a door knob
  /** A cloth of the person's own on a wall, with a slight wave in it so that light plays over it. `at(u, v)`: a place on it, u from the left as one looks at it. */
  function drapery(m, at, side) {
    const i = sheet.get(m.ref); s.as({ casts: !(i && m.shape) }, () => s.grid(Math.max(8, Math.round(m.w / 3)), 10, (u, v) => ({ p: at(u, v, Math.sin(u * m.w / 7.5 + 1) * Math.sin(u * m.w / 17) * (0.35 + 0.65 * (1 - v))), ...(i ? { uv: i.at(u, v) } : {}) }), M.mine(m, true), { side, su: m.w, sv: m.h }));
  }
  function coverOne(o, { kind, c, c2, c3, fabric, mine }, { from, to, lo, hi }, sunny, { k, hang, lit }) {
    const cloth = (h) => mat(`own${h}${fabric}`, () => (fabric === 'velvet' ? { colour: rgb(h), ...VELVET, rough: 0.9, sheen: 1.1 } : { colour: rgb(h), ...LINEN, tilt: 1.3, rough: 0.95, sheen: 0.25 })), timber = (a, b) => mat(`frame${a}`, () => ({ colour: rgb(a), second: rgb(b), ...WOOD, rough: 0.5 }));
    const pole = (z, r, m) => { const p = onWall(room, k, from - 0.4, 4), q = onWall(room, k, to + 0.4, 4); s.tube([[...p, z], [...q, z]], r, m, { n: 10 }); for (const e of [p, q]) s.ball(...e, z, r * 1.8, m, { n: 12 }); }, wide = to - from;
    if (kind.id === 'drapes') {
      const mid = (from + to) / 2, side = Math.max(9, wide * 0.17), seed = Math.round(o.at) + k; // by day pulled to the sides
      hang(from + 0.6, sunny ? from + side : mid + 0.3, 3 + seed, 3.7, { cloth: cloth(c), wave: false, top: hi - 1.4, full: sunny ? 0.55 : 1 }); hang(sunny ? to - side : mid - 0.3, to - 0.6, 8 + seed, 4, { cloth: cloth(c), wave: false, top: hi - 1.4, full: sunny ? 0.55 : 1 }); pole(hi, 0.62, M.brass());
    } else if (kind.id === 'shade' || kind.id === 'edge') {
      const m = cloth(c), low = sunny ? Math.max(lo, hi - Math.max(11, (hi - lo) * 0.24)) : lo, n = Math.max(2, Math.round((hi - low) / (sunny ? 3 : 9.5))), out = sunny ? 0.9 : 0.35; // by day drawn up into folds
      const face = (a, b, m2, more) => s.grid(2, n * 8, (u, v, i, j) => { const [x, y] = onWall(room, k, a + (b - a) * u, OFF + 0.3 + more + out * Math.sin(Math.PI * (j % 8) / 8) ** 0.6); return { p: [x, y, low + (hi - low) * v] }; }, m2, { side: k < 2 ? -1 : 1 });
      wallBox(k, from, to, 0.2, OFF + 0.5, hi - 1.6, hi, m, { r: 0.3 }); face(from, to, m, 0); if (kind.id === 'edge') for (const [a, b] of [[from + 2, from + 3.6], [to - 3.6, to - 2]]) face(a, b, cloth(c2), 0.07);
      for (const a of [from, to - 0.3]) wallBox(k, a, a + 0.3, 0.2, OFF + 0.3, low, hi, m); wallBox(k, from, to, OFF - 0.1, OFF + 0.7, low - 0.2, low + 1.1, m, { r: 0.3 });
    } else if (kind.id === 'shoji') {
      const m = timber(c, c2), paper = sunny ? lit('paper', '#eee5d2') : mat('shojipaper', () => ({ colour: rgb('#eee5d2'), ...LINEN, stain: 0.5, tilt: 0.6, rough: 0.95 })), f = from + 0.8, t = to - 0.8, top = hi - 1.8, n = Math.max(1, Math.round((t - f) / 21)), w = (t - f) / n, rows = Math.max(2, Math.round((top - lo) / 11));
      wallBox(k, from, to, 0.2, OFF + 1.3, top, hi, m, { r: 0.2, grain: 1 }); for (const a of [from, t]) wallBox(k, a, a + 0.8, 0.2, OFF + 1.3, lo, top, m, { grain: 2 });
      s.as({ casts: !sunny }, () => { for (let l = 0; l < n; l++) {
        const p = f + l * w, q = p + w, a = p + 1.5, b = q - 1.5, x = (a + b) / 2;
        wallBox(k, p, q, OFF, OFF + 0.25, lo, top, paper); for (const [e, g] of [[p, a], [b, q]]) wallBox(k, e, g, OFF, OFF + 1.1, lo, top, m, { grain: 2, r: 0.12 }); for (const [e, g] of [[lo, lo + 2.4], [top - 2, top]]) wallBox(k, a, b, OFF, OFF + 1.1, e, g, m, { r: 0.12 });
        wallBox(k, x - 0.25, x + 0.25, OFF, OFF + 0.65, lo + 2.4, top - 2, m, { grain: 2, detail: 0.6 }); for (let i = 1; i < rows; i++) { const z = lo + 2.4 + (top - lo - 4.4) * i / rows; wallBox(k, a, b, OFF, OFF + 0.6, z - 0.25, z + 0.25, m, { detail: 0.6 }); }
      } });
    } else if (mine && o.kind === 'window') { // a shade: flat, with its own head rail in the image. By day drawn up, so only its upper part shows
      const low = sunny ? Math.max(lo, hi - Math.max(11, (hi - lo) * 0.24)) : lo, part = (hi - low) / (hi - lo), i = sheet.get(mine.ref), m = M.mine(mine, true), off = OFF + 0.4;
      s.as({ casts: !(i && mine.shape) }, () => s.grid(2, 10, (u, v) => { const [x, y] = onWall(room, k, k < 2 ? to - wide * u : from + wide * u, off); return { p: [x, y, low + (hi - low) * v], ...(i ? { uv: i.at(u, 1 - (1 - v) * part) } : {}) }; }, m, { side: 1, su: wide, sv: hi - low }));
      if (!mine.shape) { const edge = cloth(c); for (const a of [from, to - 0.3]) wallBox(k, a, a + 0.3, 0.2, off - 0.05, low, hi, edge); wallBox(k, from, to, 0.2, off - 0.05, hi - 0.3, hi, edge); if (sunny) wallBox(k, from, to, off - 0.6, off + 0.7, low - 1.2, low + 0.4, edge, { r: 0.3 }); }
    } else if (mine) { // cut out along its own edge it comes with the rod it had in the photo, if any
      if (!mine.shape) pole(hi, 0.6, M.wood()); drapery(mine, (u, v, wave) => { const [x, y] = onWall(room, k, k < 2 ? to - wide * u : from + wide * u, OFF + 0.8 + wave * 0.35); return [x, y, lo + (hi - lo) * v]; }, 1);
    } else if (kind.id === 'weave') {
      const woven = (h) => mat(`woven${h}`, () => ({ colour: rgb(h), pattern: 'weave', scale: 7, rough: 0.96, bump: 0.18 })), low = lo + 7, high = hi - 0.6, H2 = high - low; pole(hi, 0.6, M.wood());
      for (const [a, b, h] of [[0, 0.08, c2], [0.08, 0.1, c], [0.1, 0.12, c3], [0.12, 0.26, c], [0.26, 0.272, c2], [0.272, 0.298, c], [0.298, 0.31, c2], [0.31, 0.49, c], [0.49, 0.53, c3], [0.53, 0.545, c], [0.545, 0.595, c2], [0.595, 0.61, c], [0.61, 0.65, c3], [0.65, 0.8, c], [0.8, 0.812, c2], [0.812, 0.838, c], [0.838, 0.85, c2], [0.85, 0.92, c], [0.92, 0.94, c3], [0.94, 1, c]]) wallBox(k, from, to, OFF, OFF + 0.4, low + H2 * a, low + H2 * b, woven(h), { detail: 0.8 });
      const n = Math.round(wide / 1.1); for (let i = 0; i < n; i++) { const x = from + (i + 0.5) * wide / n; wallBox(k, x - 0.3, x + 0.3, OFF + 0.05, OFF + 0.35, low - 4.6 + (i % 3) * 0.25, low, woven(c), { detail: 0.3 }); }
      for (const x of [from, to - 0.3]) wallBox(k, x, x + 0.3, 0.4, OFF + 0.3, low, high, woven(c));
    }
  }

  // ---- curtains ----
  const cu = pick.curtains, glow = cu.hang === 'glow';
  s.as({ object: O.curtains, finer: 1.15 }, () => {
    for (let k = 0; k < 4; k++) {
      const own = oneByOne(room, k), c = own ? { from: 0, to: wallLength(room, k) } : curtainOn(room, k); if (!c) continue;
      const sunny = day && room.openings.some((o) => o.wall === k && o.kind === 'window' && !isShut(room, o)) && !own; // a window kept covered stays so by day
      const cloth = (name, colour, more) => mat(name, () => (cu.fabric === 'velvet' ? { colour: rgb(colour), ...VELVET, rough: 0.9, sheen: 1.1 } : { colour: rgb(colour), ...LINEN, tilt: 1.3, rough: 0.95, sheen: 0.25, ...more }));
      const lit = (name, colour) => mat(`${name}lit`, () => ({ colour: mixed(rgb(colour), [1, 1, 1], 0.45), glow: 1.5, rough: 0.95 })); // thin cloth or paper with the day behind it
      const timber = () => mat('screen', () => ({ colour: rgb(cu.c), second: rgb(cu.c2 ?? cu.c), ...WOOD, rough: 0.5 }));
      const m = cu.fabric === 'wood' ? timber() : cloth('curtain', cu.c), board = () => mat('board', () => ({ colour: pick.trim.match ? times(wallColour, 0.9) : trimColour, rough: 0.6 }));
      const wide = c.to - c.from, mid = (c.from + c.to) / 2, sash = room.openings.filter((o) => o.wall === k && o.kind === 'window' && !isShut(room, o)).map((o) => [o.at - 1, o.at + o.width + 1]);
      const rolled = sunny ? Math.min(0.17, 20 / wide + 0.04) : 0.5; // how much of the wall each side takes
      const rod = (z) => { const p = onWall(room, k, c.from + 0.5, 4), q = onWall(room, k, c.to - 0.5, 4); s.tube([[...p, z], [...q, z]], 0.62, M.brass(), { n: 10 }); for (const e of [p, q]) s.ball(...e, z, 1.2, M.brass(), { n: 12 }); };
      /** Cloth in folds from `lo` to `hi` off the floor. `wave`: even ones from a track, or else pinched pleats. */
      const hang = (from, to, seed, off, { cloth: made = m, wave = glow, top = wave ? H - 1.5 : H - 8.4, lo = 0.4, hi = top, full = sunny ? 0.55 : 1, deep = 1 } = {}) => {
        const r = dice(seed), per = (wave ? 6.2 : 6.6) * full, folds = Math.max(3, Math.round((to - from) / per)), amp = (wave ? 1.9 : 2.1) * (sunny ? 1.15 : 1) * deep;
        const e = [0]; for (let i = 0; i < folds; i++) e.push(e[i] + (wave ? 0.95 + r() * 0.1 : 0.84 + r() * 0.32));
        const strength = e.map(() => (wave ? 0.95 + r() * 0.1 : 0.78 + r() * 0.36)), phase = e.map(() => r() * 6.28), per2 = 14, rows = Math.max(6, Math.round(26 * (hi - lo) / top)), total = e.at(-1);
        s.grid(folds * per2, rows, (u, v, i, j) => {
          const z = lo + (hi - lo) * (j / rows) ** 0.9, down = top - z, q = Math.min(folds - 1, Math.floor(i / per2)), f = i / per2 - q, t = smooth(f), width = (e[q + 1] - e[q]) / total * (to - from);
          const open = wave ? 1 : smooth((down - 2) / 22), wander = Math.sin(z * 0.05 + phase[q] * (1 - t) + phase[q + 1] * t) * (wave ? 0.01 : 0.06) * smooth(down / 60) * Math.sin(Math.PI * f);
          const ph = 2 * Math.PI * (f + wander - 0.5);
          let x = off + amp * (strength[q] * (1 - t) + strength[q + 1] * t) * Math.cos(ph) * open * (0.74 + 0.26 * smooth(down / 80)), y = from + e[q] / total * (to - from) + f * width + 0.075 * width * Math.sin(2 * ph) * open;
          if (!wave) { const g = 1 - smooth((down - 2) / 16), h = f - 0.5; x += g * (1.5 * Math.exp(-((Math.abs(h) / 0.13) ** 4)) * (0.72 + 0.28 * Math.cos(2 * Math.PI * h / 0.085)) - 0.4); if (z < 5) x += 1.1 * ((5 - z) / 5) ** 2; }
          const [px, py] = onWall(room, k, y, Math.max(0.7, x)); return { p: [px, py, z] };
        }, made, { side: k < 2 ? -1 : 1 });
      };
      if (own) { for (const o of room.openings) if (o.wall === k && coverSpan(room, o)) coverOne(o, ownCover(coverOn(room, o)), coverSpan(room, o), day && o.kind === 'window' && !isShut(room, o), { k, hang, lit }); continue; }
      // By day they open just for the window: a door that is never used stays behind them.
      const hidden = room.openings.filter((o) => o.wall === k && o.kind === 'blocked'), lo = Math.min(...sash.map((q) => q[0])), hi = Math.max(...sash.map((q) => q[1]));
      const left = !sunny ? mid + 2 : hidden.some((o) => o.at + o.width <= lo + 4 && o.at + o.width > c.from) ? lo - 1 : c.from + wide * rolled, right = !sunny ? mid - 2 : hidden.some((o) => o.at >= hi - 4 && o.at < c.to) ? hi + 1 : c.to - wide * rolled;
      const both = (more) => { hang(c.from, left, 3 + k, 3.7, { ...(sunny && left > c.from + wide * rolled + 4 ? { full: 0.9 } : {}), ...more }); hang(right, c.to, 8 + k, 4.4, { ...(sunny && right < c.to - wide * rolled - 4 ? { full: 0.9 } : {}), ...more }); };
      /** A stretch of wall in parts: over a window, by day, or not. */
      const parts = (from, to) => { const out = []; let x = from; if (sunny) for (const [p, q] of sash) { const a = Math.max(x, p), b = Math.min(to, q); if (b - a < 2) continue; if (a > x + 0.5) out.push([x, a]); out.push([a, b, true]); x = b; } if (to > x + 0.5) out.push([x, to]); return out; };
      /** Flat screens side by side on tracks. By day the ones over a window slide in front of their neighbours, unless light comes through them. */
      const screens = (size, through, draw) => {
        const n = Math.max(3, Math.round(wide / size)), w = wide / n, over = (i) => sunny && sash.some(([p, q]) => Math.min(q, c.from + (i + 1) * w) - Math.max(p, c.from + i * w) > w * 0.2), clear = Array.from({ length: n }, (_, i) => i).filter((i) => !over(i)), used = new Set();
        for (let i = 0; i < n; i++) {
          const away = over(i) && !through, to = !away ? i : clear.length ? clear.reduce((p, q) => (Math.abs(q - i) < Math.abs(p - i) ? q : p)) : i < n / 2 ? 0 : n - 1; if (away && used.has(to)) continue; if (away) used.add(to);
          const x = c.from + to * w; draw(Math.max(c.from, x - 0.6), Math.min(c.to, x + w + 0.6), away ? 5.2 : i % 2 ? 3.6 : 2, over(i));
        }
        wallBox(k, c.from, c.to, 0.4, 6.4, H - 1.6, H, board());
      };
      if (cu.hang === 'layers') {
        const side = Math.max(16, wide * (sunny ? 0.13 : 0.2)), sheer = cloth('sheer', cu.c2, { rough: 1, sheen: 0.4, bump: 0.02 });
        s.as({ casts: !sunny }, () => { for (const [p, q, bright] of parts(c.from + side * 0.7, c.to - side * 0.7)) hang(p, q + 0.4, 5 + k + Math.round(p), 3.9, { cloth: bright ? lit('sheer', cu.c2) : sheer, wave: true, top: H - 9, full: 0.62, deep: 0.62 }); });
        hang(c.from, c.from + side, 3 + k, 5.2, { full: 0.75, deep: 0.85 }); hang(c.to - side, c.to, 8 + k, 5.2, { full: 0.75, deep: 0.85 }); rod(H - 6.9);
      } else if (cu.hang === 'twotone') {
        const hem = Math.round(H * 0.24), second = cloth('hem', cu.c2); both({ lo: hem }); both({ cloth: second, hi: hem }); rod(H - 6.9);
      } else if (cu.hang === 'cornice') {
        const z = H - 15.5; both({ top: H - 9 });
        wallBox(k, c.from - 0.6, c.to + 0.6, 0.2, 7.6, z, H - 0.6, m, { r: 1.1 });
        for (const e of [z + 0.5, H - 1.2]) { const p = onWall(room, k, c.from, 7.5), q = onWall(room, k, c.to, 7.5); s.tube([[...p, e], [...q, e]], 0.32, m, { n: 8 }); }
      } else if (cu.hang === 'panel') {
        const weave = mat('grasscloth', () => ({ colour: rgb(cu.c), ...WEAVE, rough: 0.95, sheen: 0.15 }));
        screens(25, false, (p, q, off) => { wallBox(k, p, q, off, off + 0.35, 1.4, H - 1.4, weave, { grain: 0 }); wallBox(k, p, q, off - 0.1, off + 0.6, 0.6, 2, M.wood(), { r: 0.15 }); });
      } else if (cu.hang === 'slat') {
        const back = mat('backing', () => ({ colour: times(rgb(cu.c2 ?? cu.c), 0.3), rough: 0.95 }));
        screens(34, false, (p, q, off) => {
          const n = Math.max(6, Math.round((q - p - 3) / 2.1)), step = (q - p - 3) / n;
          wallBox(k, p, q, off - 0.1, off + 0.1, 0.8, H - 1.6, back); for (const [a, b] of [[p, p + 1.5], [q - 1.5, q]]) wallBox(k, a, b, off, off + 1.1, 0.6, H - 1.6, m, { grain: 2, r: 0.12 });
          for (let i = 0; i < n; i++) wallBox(k, p + 1.5 + (i + 0.2) * step, p + 1.5 + (i + 0.8) * step, off, off + 0.85, 2.4, H - 3.2, m, { grain: 2, detail: 0.7 });
          for (const [a, b] of [[0.6, 2.6], [H - 3.4, H - 1.6]]) wallBox(k, p, q, off, off + 1.1, a, b, m, { r: 0.12 });
        });
      } else if (cu.hang === 'shoji') {
        const paper = mat('shojipaper', () => ({ colour: rgb('#eee5d2'), ...LINEN, stain: 0.5, tilt: 0.6, rough: 0.95 }));
        s.as({ casts: !sunny }, () => screens(35, true, (p, q, off, bright) => {
          const lo = 0.6, hi = H - 1.6, cols = 3, rows = 7, a = p + 1.7, b = q - 1.7;
          wallBox(k, p, q, off, off + 0.25, lo, hi, bright ? lit('paper', '#eee5d2') : paper);
          for (const [x, y] of [[p, a], [b, q]]) wallBox(k, x, y, off, off + 1.2, lo, hi, m, { grain: 2, r: 0.12 }); for (const [x, y] of [[lo, lo + 5], [hi - 2, hi]]) wallBox(k, a, b, off, off + 1.2, x, y, m, { r: 0.12 });
          for (let i = 1; i < cols; i++) { const x = a + (b - a) * i / cols; wallBox(k, x - 0.28, x + 0.28, off, off + 0.7, lo + 5, hi - 2, m, { grain: 2, detail: 0.6 }); }
          for (let i = 1; i < rows; i++) { const z = lo + 5 + (hi - lo - 7) * i / rows; wallBox(k, a, b, off, off + 0.65, z - 0.28, z + 0.28, m, { detail: 0.6 }); }
        }));
      } else if (cu.hang === 'shutter') {
        const n = Math.max(2, 2 * Math.round(wide / 46)), w = wide / n, lo = 0.8, hi = H - 5.5, tilt = sunny ? 0.35 : 1.3, inward = [[0, 1], [-1, 0], [0, -1], [1, 0]][k], paint = cu.c === cu.c2 ? mat('shutter', () => ({ colour: rgb(cu.c), rough: 0.45 })) : m;
        wallBox(k, c.from, c.to, 0.3, 4.6, hi, hi + 2.6, paint, { r: 0.3 });
        s.as({ casts: !sunny }, () => { for (let i = 0; i < n; i++) {
          const p = c.from + i * w + 0.12, q = c.from + (i + 1) * w - 0.12, rails = [[lo, lo + 4.5], [H * 0.42, H * 0.42 + 3], [hi - 3.6, hi - 0.2]];
          for (const [a, b] of [[p, p + 2], [q - 2, q]]) wallBox(k, a, b, 2, 3.4, lo, hi - 0.2, paint, { grain: 2, r: 0.15 }); for (const [a, b] of rails) wallBox(k, p + 2, q - 2, 2, 3.4, a, b, paint, { r: 0.15 });
          for (const [a, b] of [[rails[0][1], rails[1][0]], [rails[1][1], rails[2][0]]]) { const m2 = Math.round((b - a) / 3.1), gap = (b - a) / m2; for (let j = 0; j < m2; j++) { const z = a + (j + 0.5) * gap;
            s.grid(8, 1, (u, v) => { const t = u * 2 * Math.PI, x = Math.cos(t) * 1.75, y = Math.sin(t) * 0.22, [px, py] = onWall(room, k, p + 2 + v * (q - p - 4), 2.7 + x * Math.cos(tilt) - y * Math.sin(tilt)); const nx = Math.cos(t) * 0.12, ny = Math.sin(t), l = Math.hypot(nx, ny), out = (nx * Math.cos(tilt) - ny * Math.sin(tilt)) / l; return { p: [px, py, z - x * Math.sin(tilt) - y * Math.cos(tilt)], n: [inward[0] * out, inward[1] * out, (-nx * Math.sin(tilt) - ny * Math.cos(tilt)) / l] }; }, paint, { detail: 0.7 }); } }
        } });
      } else if (cu.hang === 'vane') {
        const top = H - 1.6, vane = 4.2;
        s.as({ casts: !sunny }, () => { for (const [p, q, bright] of parts(c.from, c.to)) {
          const n = Math.max(1, Math.round((q - p) / vane)), fine = 10; s.grid(n * fine, 4, (u, v, i) => { const f = i % fine / fine, saw = f < 0.72 ? f / 0.72 : 1 - smooth((f - 0.72) / 0.28), [px, py] = onWall(room, k, p + u * (q - p), 3 + 1.9 * saw + 0.35 * Math.sin(Math.PI * Math.min(1, f / 0.72))); return { p: [px, py, 0.5 + v * (top - 0.5)] }; }, bright ? lit('vane', cu.c) : m, { side: k < 2 ? -1 : 1 });
        } });
        wallBox(k, c.from, c.to, 0.4, 6.4, H - 1.8, H, board());
      } else {
        both();
        if (glow) { // light hidden behind a board along the ceiling
          wallBox(k, c.from - 1, c.to + 1, 8.2, 9, H - 9, H, board());
          const [x, y] = onWall(room, k, mid, 6.8), L = wide - 4;
          if (!sunny) lamps.push({ kind: 'sheet', at: [x, y, H - 1.2], a: horizontal(k) ? [L, 0, 0] : [0, L, 0], b: horizontal(k) ? [0, 1, 0] : [1, 0, 0], axis: [0, 0, -1], flux: times(WARM, 90 * wide), often: 3, near: 6 });
        } else rod(H - 6.9);
      }
    }
  });

  // ---- furniture ----
  const goes = (item) => room.items.indexOf(item) + 1;
  function legs(w, d, h, m, inset = 2, size = 1) { for (const x of [-w / 2 + inset, w / 2 - inset]) for (const y of [inset, d - inset]) strip(x - size, x + size, y - size, y + size, 0, h, m, { grain: 2 }); }
  function drawers(item, m) {
    const { w, d, h } = item, pull = open.has(item.id) ? openDrawers(room, item).pull : 0, foot = Math.min(4.5, h * 0.16), deep = d - 1.1;
    s.box(-w / 2 + 0.6, w / 2 - 0.6, 0.4, deep, foot, h - 1.2, m, { r: 0.3, grain: 0 }); s.box(-w / 2, w / 2, 0, d, h - 1.3, h, m, { r: 0.45, grain: 0 });
    legs(w - 1.2, deep, foot + 0.5, m);
    for (const { n, z0: z, z1, out: share } of drawerRows(item)) {
      const tall = z1 - z + 0.7, wide = (w - 2.4) / n, out = pull * share, face = deep + out;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 1.2 + i * wide; s.box(x + 0.35, x + wide - 0.35, face - 0.4, face + 0.75, z, z1, m, { r: 0.35, grain: 0, light: false });
        if (out > 0.5) { // the empty drawer behind its front, and the dark it came out of
          const l = x + 0.9, r = x + wide - 0.9, top = z + (z1 - z) * 0.8; s.quad([r, deep + 0.04, z + 0.2], [l - r, 0, 0], [0, 0, z1 - z - 0.4], M.hollow(), { detail: 0.3 });
          strip(l, r, deep, face - 0.3, z + 0.7, z + 1.1, M.inside(), { grain: 1 }); for (const q of [l, r - 0.5]) strip(q, q + 0.5, deep, face - 0.3, z + 0.4, top, M.inside(), { grain: 1 });
        }
        if (wide > 26 && w > 38) for (const c of n === 1 ? [-w * 0.22, w * 0.22] : [x + wide / 2]) { strip(c - 2.4, c + 2.4, face + 1.35, face + 1.75, z + tall / 2 - 0.5, z + tall / 2 - 0.1, M.nickel(), { r: 0.18 }); for (const g of [-2, 2]) strip(c + g - 0.2, c + g + 0.2, face + 0.7, face + 1.5, z + tall / 2 - 0.5, z + tall / 2 - 0.1, M.nickel()); }
        else s.ball(x + wide / 2, face + 1.35, z + tall / 2 - 0.3, 0.72, M.nickel(), { n: 12 });
      }
    }
  }
  /**
   * The Winsome Eugene: a top that reaches past the body all round, four square posts that run down into feet curving outward, a drawer with a fine line
   * round it, and below it a door with a flat, set-in panel. Seen from the front its hinges are on the right and its knob on the left.
   */
  function cabinet(item) {
    const { w, d, h } = item, m = modelOf(item), out = open.has(item.id) ? openDrawers(room, item).pull / m.door : 0, post = 1.15, a = w / 2 - 0.95, y0 = 0.55, y1 = d - 0.85, low = 2.9, top = h - 0.6, [{ z0: dz0, z1: dz1 }] = drawerRows(item), in2 = a - post, doorTop = 16.2, doorLow = 3.8;
    const dark = (k) => ({ colour: rgb(wood.c).map((v) => v * k), second: rgb(wood.c2).map((v) => v * k), ...WOOD, rough: 0.34 }), body = mat('eugene', () => dark(0.72)), panel = mat('eugenepanel', () => dark(1.15)), groove = mat('eugeneline', () => ({ colour: rgb('#0b0807'), rough: 0.8 }));
    s.box(-w / 2, w / 2, 0, d, top, h, body, { r: 0.24, grain: 0, light: false });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { // post and foot
      const x = sx * a, y = sy > 0 ? y1 : y0, x2 = x - sx * post, y2 = y - sy * post; strip(Math.min(x, x2), Math.max(x, x2), Math.min(y, y2), Math.max(y, y2), low, top, body, { grain: 2, r: 0.06 });
      const at = (z) => { const t = (1 - z / low) ** 2; return [[x + sx * 0.18 * t, x2 + sx * 0.45 * t], [y + sy * 0.18 * t, y2 + sy * 0.45 * t]]; }, n = 6, face = (p, side) => s.grid(1, n, (u, v) => ({ p: p(u, v * low) }), body, { side, detail: 0.6 }), q = sx * sy;
      for (const e of [0, 1]) { const o = e ? -1 : 1; face((u, z) => { const [X, Y] = at(z); return [X[e], Y[0] + (Y[1] - Y[0]) * u, z]; }, -o * q); face((u, z) => { const [X, Y] = at(z); return [X[0] + (X[1] - X[0]) * u, Y[e], z]; }, o * q); }
      for (const z of [top - 1, low + 0.5]) s.ball(x + sx * 0.01, y - sy * post / 2, z, 0.17, groove, { n: 8, squash: 1 }); // the caps over its screws
    }
    for (const sx of [-1, 1]) { // the sides: a panel set in between the posts, with a narrow rail above and below
      const x = sx * (a - 0.35), x2 = sx * (a - 0.75), r = sx * (a - 0.12); strip(Math.min(x, x2), Math.max(x, x2), y0 + post, y1 - post, low, top, panel, { grain: 2 });
      for (const [lo, hi] of [[low, low + 0.9], [top - 0.9, top]]) strip(Math.min(x2, r), Math.max(x2, r), y0 + post, y1 - post, lo, hi, body, { grain: 1 });
    }
    strip(-in2, in2, y0 + 0.1, y0 + 0.5, low, top, panel, { grain: 2 }); for (const [lo, hi] of [[low, doorLow - 0.12], [doorTop + 0.12, dz0 - 0.1], [dz1 + 0.1, top]]) strip(-in2, in2, y1 - 0.9, y1 - 0.08, lo, hi, body, { grain: 0 });
    const shelf = (z) => strip(-in2 - 0.3, in2 + 0.3, y0 + 0.5, y1 - 0.9, z, z + 0.5, panel, { grain: 0 }); shelf(low + 0.3); shelf(doorTop + 0.2);
    if (out) { s.block(-a, a, y0, y0 + 1.3, low, top, body); for (const sx of [-1, 1]) s.block(Math.min(sx * a, sx * (a - 1.3)), Math.max(sx * a, sx * (a - 1.3)), y0, y1, low, top, body); } else s.block(-a, a, y0, y1, low, top, body);
    s.block(-w / 2, w / 2, 0, d, top - 0.7, h, body);
    const knob = (x, y, z) => { s.tube([[x, y, z], [x, y + 0.8, z]], 0.24, M.nickel(), { n: 10, detail: 0.2 }); s.ball(x, y + 1.05, z, 0.62, M.nickel(), { n: 16 }); };
    const pull = m.drawer * out, face = y1 - 0.02 + pull, l = -in2 + 0.1, r = in2 - 0.1, line = 0.95;
    s.box(l, r, face - 0.7, face, dz0, dz1, body, { r: 0.07, grain: 0, light: false }); for (const [p, q, lo, hi] of [[l + line, r - line, dz0 + line, dz0 + line + 0.09], [l + line, r - line, dz1 - line - 0.09, dz1 - line], [l + line, l + line + 0.09, dz0 + line, dz1 - line], [r - line - 0.09, r - line, dz0 + line, dz1 - line]]) strip(p, q, face - 0.1, face + 0.012, lo, hi, groove, { detail: 0.3 });
    knob(0, face, (dz0 + dz1) / 2);
    if (pull > 0.5) { s.quad([in2, y1 - 0.85, dz0], [-2 * in2, 0, 0], [0, 0, dz1 - dz0], M.hollow(), { detail: 0.3 }); strip(l + 0.4, r - 0.4, y1 - 0.84, face - 0.6, dz0 + 0.3, dz0 + 0.6, panel, { grain: 1 }); for (const x of [l + 0.3, r - 0.8]) strip(x, x + 0.5, y1 - 0.84, face - 0.6, dz0 + 0.2, dz1 - 1.1, panel, { grain: 1 }); }
    const [hx, hy] = s.world([-in2 + 0.1, y1 - 0.02, 0]), wide = 2 * (in2 - 0.1), rim = 1.45; // the door, turned on its hinges
    s.at(hx, hy, item.turn * 90 + 90 * out, () => {
      for (const [p, q, lo, hi, grain] of [[0, rim, doorLow, doorTop, 2], [wide - rim, wide, doorLow, doorTop, 2], [rim, wide - rim, doorLow, doorLow + rim, 0], [rim, wide - rim, doorTop - rim, doorTop, 0]]) strip(p, q, -0.75, 0, lo, hi, body, { grain, r: 0.05 });
      strip(rim - 0.1, wide - rim + 0.1, -0.6, -0.34, doorLow + rim - 0.1, doorTop - rim + 0.1, panel, { grain: 0 }); knob(wide - rim / 2, 0, (doorLow + doorTop) / 2);
    });
  }
  function pillow(w, { h, t, y, z, tilt, sag }, m, x, seed) {
    const r = dice(seed), p = [r() * 6, r() * 6, r() * 6], c = Math.cos(tilt), q = Math.sin(tilt), yaw = (r() - 0.5) * 0.09, cy = Math.cos(yaw), sy = Math.sin(yaw), N = 26;
    for (const side of [1, -1]) s.grid(N, N, (u, v) => {
      const a = Math.sin((u - 0.5) * Math.PI), b = Math.sin((v - 0.5) * Math.PI), e = Math.max(0, (1 - Math.abs(a) ** 3.2) * (1 - Math.abs(b) ** 3.2)) ** 0.55;
      const rim = Math.max(Math.abs(a), Math.abs(b)), along = Math.abs(a) > Math.abs(b) ? b : a, wr = 0.13 * Math.sin(3.2 * a + p[0] + 2 * b) * Math.sin(2.8 * b + p[1]) + 0.05 * Math.sin(8 * a * b + p[2]) + 0.07 * Math.sin(along * 21 + p[1] + 3 * Math.sin(along * 5 + p[0])) * smooth((rim - 0.55) / 0.3) * smooth((1 - rim) / 0.12);
      const px = a * w / 2 * (1 - 0.07 * (1 - b * b) * a ** 6), py = b * h / 2 * (1 - 0.09 * (1 - a * a) * b ** 6), pz = (tilt ? side * t / 2 : side > 0 ? t * 0.78 : -t * 0.22) * e * (1 + wr) - sag * (1 - e) ** 0.8, // lying down, its underside is nearly flat
        y1 = py * c - pz * q, z1 = py * q + pz * c;
      return { p: [x + px * cy - y1 * sy, y + px * sy + y1 * cy, z + z1], uv: [px + 40 + seed * 17, py + 40 + seed * 29] };
    }, m, { side });
  }
  const FURNITURE = {
    bed(item) {
      const { w, d } = item, m = M.wood(), hw = w / 2, mw = hw - 3, long = d - 3, lift = item.top ? Math.max(-7, Math.min(16, item.top - 26)) : 0, rail = 12.5 + Math.max(0, lift * 0.4); // the mattress is mw either side, up to `long`; `lift` makes it as high as the real one
      s.box(-hw + 0.6, hw - 0.6, 2, d - 0.6, 6.5, rail, m, { r: 0.4, grain: 1 });
      for (const x of [-hw + 1.6, hw - 1.6]) { strip(x - 1.6, x + 1.6, d - 4.4, d - 0.8, 0, 6.8, m, { r: 0.3 }); s.box(x - 1.7, x + 1.7, 0, 3.4, 0, item.h, m, { r: 0.6, grain: 2, light: false }); }
      s.box(-hw + 3.2, hw - 3.2, 0.4, 3.6, 17, item.h - 1.2, M.linen(), { r: 1.4 }); strip(-hw + 2, hw - 2, 0.6, 2.6, 13, 17.4, m, { r: 0.3 });
      const b = pick.bedding;
      s.as({ object: O.bedding, finer: 1.25 }, () => {
        const plain = (name, c) => mat(name, () => ({ colour: rgb(c), ...LINEN, tilt: 1.5, rough: 1, sheen: 0.16 }));
        const cover = mat('duvet', () => ({ colour: rgb(b.c), second: b.c2 && rgb(b.c2), third: b.c3 && rgb(b.c3), pattern: b.pattern, scale: b.scale ?? 7, ...WOVEN, rough: 0.95, bump: b.pattern === 'quilt' ? 0.9 : 0, sheen: 0.16 }));
        s.box(-mw, mw, 3.8, long, rail, 23.6 + lift, plain('sheet', '#eee8dd'), { r: 2.4 });
        // The simulated duvet was laid on a bed 61 wide and 79 long. Its hanging edges keep their size; the middle stretches.
        const { nx, ny, at } = duvet, X = (x) => (Math.abs(x) < 26 ? x * (mw - 4.5) / 26 : Math.sign(x) * (mw - 30.5 + Math.abs(x))), Y = (y) => (y < 30 ? y : y > 76 ? y + long - 83 : 30 + (y - 30) * (long - 7 - 30) / 46);
        const lies = (i, j) => { const k = (j * (nx + 1) + i) * 3; return [X(at[k]), Y(at[k + 1]), at[k + 2] - 0.4 + lift]; }, C = 15;
        // The cloth bunches at the two corners of the foot. There, the usual hang of the side turns into that of the foot, in one soft round fold.
        const usual = (get) => Array.from({ length: C + 1 }, (_, deep) => { let a = 0, z = 0; for (let n = 0; n < 12; n++) { const [p, q] = get(deep, n); a += Math.abs(q[0] - p[0]); z += q[2] - p[2]; } return [a / 12, z / 12]; });
        const sideHang = [false, true].map((r) => usual((deep, n) => [lies(r ? nx - C : C, 22 + n), lies(r ? nx - C + deep : C - deep, 22 + n)])), footHang = Array.from({ length: C + 1 }, (_, deep) => { let a = 0, z = 0; for (let n = 0; n < 12; n++) { const p = lies(nx / 2 - 6 + n, ny - C), q = lies(nx / 2 - 6 + n, ny - C + deep); a += q[1] - p[1]; z += q[2] - p[2]; } return [a / 12, z / 12]; });
        const mix = (a, b, w) => a.map((v, k) => v + (b[k] - v) * w), near = (v) => smooth((v + 18) / 18);
        const sideAt = (r, deep, j) => { const o = lies(r ? nx - C : C, j), [a, z] = sideHang[+r][deep]; return [o[0] + (r ? a : -a), o[1], o[2] + z]; }, footAt = (i, deep) => { const o = lies(i, ny - C), [a, z] = footHang[deep]; return [o[0], o[1] + a, o[2] + z]; };
        // At the corners it has to hang outside the bed's frame. It eases out toward them, so there is no step in the cloth.
        const low = (z) => smooth((22 + lift - z) / (22 + lift - rail)), out = (at, edge) => Math.max(0, edge - at);
        const flareSide = (p, w) => { const x = Math.abs(p[0]); return [Math.sign(p[0]) * (x + out(x, hw - 0.2) * low(p[2]) * w), p[1], p[2]]; }, flareFoot = (p, w) => [p[0], p[1] + out(p[1], d - 0.2) * low(p[2]) * w, p[2]];
        const spot = (i, j) => {
          const right = i > nx / 2, di = C - (right ? nx - i : i), dj = j - (ny - C);
          if (di <= 0 && dj <= 0) return lies(i, j);
          if (dj <= 0) return dj < -18 ? lies(i, j) : flareSide(mix(lies(i, j), sideAt(right, di, j), near(dj)), near(dj));
          if (di <= 0) return di < -18 ? lies(i, j) : flareFoot(mix(lies(i, j), footAt(i, dj), near(di)), near(di));
          const deep = Math.max(di, dj), t = dj / (di + dj), a = t * Math.PI / 2, side = sideAt(right, deep, ny - C), foot = footAt(right ? nx - C : C, deep), o = lies(right ? nx - C : C, ny - C), bend = Math.sin(2 * a), down = deep / C;
          const q = Math.abs(side[0] - o[0]) * (1 - t) + (foot[1] - o[1]) * t + down ** 2 * bend * (0.25 * Math.cos(6 * a) + 0.4), z = side[2] * (1 - t) + foot[2] * t - down ** 3 * 0.8 * bend;
          const clear = Math.min((hw - 0.2 - Math.abs(o[0])) / Math.max(1e-6, Math.cos(a)), (d - 0.2 - o[1]) / Math.max(1e-6, Math.sin(a))), wide = q + Math.max(0, clear - q) * low(z); // it hangs outside the corner of the bed
          return [o[0] + (right ? 1 : -1) * Math.cos(a) * wide, o[1] + Math.sin(a) * wide, z];
        }, T = 1.5, clampI = (i) => Math.max(0, Math.min(nx, i)), clampJ = (j) => Math.max(0, Math.min(ny, j));
        const normal = (i, j) => { const a = spot(clampI(i - 1), j), c = spot(clampI(i + 1), j), e = spot(i, clampJ(j - 1)), f = spot(i, clampJ(j + 1)), u = c.map((v, q) => v - a[q]), g = f.map((v, q) => v - e[q]), n = [u[1] * g[2] - u[2] * g[1], u[2] * g[0] - u[0] * g[2], u[0] * g[1] - u[1] * g[0]], l = Math.hypot(...n) || 1; return n.map((v) => v / l); };
        const E = 3, soft = ripple(9), fine = ripple(23), thick = (i, j) => { const e = Math.min(i, nx - i, j, ny - j), full = Math.sqrt(1 - (1 - Math.min(1, e / 4)) ** 2 * 0.75); return full * (T + 1.5 * soft(i / 9, j / 9) + 0.12 * fine(i / 4.2 + j / 9, j / 3.6)); };
        s.grid(nx + 2 * E, ny + 2 * E, (u, v, i, j) => {
          const a = clampI(i - E), c = clampJ(j - E), p = spot(a, c), n = normal(a, c), over = Math.max(E - i, i - E - nx, E - j, j - E - ny, 0);
          if (!over) { const t = thick(a, c); return { p: p.map((q, k) => q + n[k] * t), uv: [a / nx * 86, c / ny * 72] }; }
          // Past the edge it curls round and under.
          const inner = spot(Math.max(2, Math.min(nx - 2, a)), Math.max(2, Math.min(ny - 2, c))), turn = over / E, out = p.map((q, k) => q - inner[k]), l = Math.hypot(...out) || 1, bulge = Math.sin(turn * Math.PI) * 0.55, t = T * 0.5 * Math.cos(turn * Math.PI);
          return { p: p.map((q, k) => q + n[k] * (t * 0.98) + out[k] / l * (bulge - (turn > 0.9 ? 1.2 : 0))), uv: [a / nx * 86, c / ny * 72] };
        }, cover, { side: 1 });
        const two = mw > 24, xs = two ? [-mw / 2 - 0.3, mw / 2 + 0.3] : [0], pw = two ? Math.min(34, mw - 2.5) : 28;
        xs.forEach((x, i) => { const up = (p) => ({ ...p, z: p.z + lift }); pillow(pw, up(PILLOWS.back), plain('back', b.back), x, 11 + i); pillow(pw - 1.5, up(PILLOWS.front), plain('front', b.front), x * 0.98, 21 + i); });
      });
    },
    nightstand(item) { if (modelOf(item)) cabinet(item); else drawers(item, M.wood()); }, tall(item) { drawers(item, M.wood()); }, low(item) { drawers(item, M.wood()); }, wide(item) { drawers(item, M.wood()); },
    shelf({ w, d, h }) {
      const m = M.wood(), n = Math.max(2, Math.round(h / 14)), r = dice(4);
      s.box(-w / 2, -w / 2 + 0.9, 0, d, 0, h, m, { grain: 2, light: false }); s.box(w / 2 - 0.9, w / 2, 0, d, 0, h, m, { grain: 2, light: false }); strip(-w / 2, w / 2, 0, 0.4, 0, h, m, { grain: 2 });
      s.block(-w / 2, w / 2, 0, d, 0, h, m);
      for (let i = 0; i <= n; i++) { const z = 1.5 + (h - 2.4) * i / n; strip(-w / 2 + 0.9, w / 2 - 0.9, 0.3, d - 0.2, z, z + 0.9, m); }
      for (let i = 0; i < n; i++) {
        const z = 2.4 + (h - 2.4) * i / n, room2 = (h - 2.4) / n - 2; let x = -w / 2 + 1.6; const end = i % 2 ? w * 0.05 : w / 2 - 9;
        while (x < end) { const t = 0.8 + r() * 1.1, tall = Math.min(room2, 7 + r() * 3.4), c = ['#7d5236', '#d9cbb1', '#33425f', '#9ea88b', '#b9785a', '#efe7d8', '#5a4032'][Math.floor(r() * 7)]; strip(x, x + t - 0.06, 2 + r(), d - 2.4, z, z + tall, mat(`book${c}`, () => ({ colour: rgb(c), rough: 0.75 })), { grain: 2 }); x += t; }
        if (i % 2) s.lathe(w / 4, d / 2, [[0, z], [2, z], [2.7, z + 2.6], [2, z + 5], [1.1, z + 6], [1.3, z + 6.6]], M.ceramic(), { n: 18 });
      }
    },
    desk({ w, d, h }) {
      const m = M.wood(); s.box(-w / 2, w / 2, 0, d, h - 1.3, h, m, { r: 0.4, grain: 0 }); s.box(-w / 2 + 1, w / 2 - 1, 1, d - 1.6, h - 5, h - 1.2, m, { r: 0.2, grain: 0, light: false }); legs(w, d, h - 1, m, 1.8, 0.8); s.ball(0, d - 1, h - 3.2, 0.6, M.nickel(), { n: 10 });
      const c = d + 1; // the chair, half pushed in
      s.box(-9, 9, c - 6, c + 11, 16.5, 18.6, M.cream(), { r: 0.9 }); for (const x of [-7.8, 7.8]) { strip(x - 0.6, x + 0.6, c - 5, c - 3.8, 0, 17, m, { grain: 2 }); strip(x - 0.6, x + 0.6, c + 9.4, c + 10.6, 0, 33, m, { grain: 2 }); }
      s.box(-8.6, 8.6, c + 9, c + 10.8, 23.5, 33.5, M.cream(), { r: 0.8, light: false });
    },
    chair({ w, d, h }) {
      const f = M.cream(), a = w / 2; s.box(-a + 4, a - 4, 4, d - 1, 9, 17.4, f, { r: 2.6 }); s.box(-a + 1.5, a - 1.5, 0, 8.5, 7, h, f, { r: 3.6 });
      for (const q of [-1, 1]) s.box(Math.min(q * a, q * (a - 5.6)), Math.max(q * a, q * (a - 5.6)), 1.5, d - 2, 7, 23, f, { r: 2.6 }); legs(w, d, 8.5, M.wood(), 4, 0.8);
      pillow(16, PILLOWS.cushion, mat('cushion', () => ({ colour: rgb(pick.bedding.front), ...LINEN, rough: 0.95, sheen: 0.25 })), 0, 31);
    },
    sofa({ w, d, h }) {
      const f = M.cream(), a = w / 2, n = w > 66 ? 3 : 2, in2 = a - 6.4, each = in2 * 2 / n; s.box(-a + 3, a - 3, 3, d - 1.5, 6.5, 12.5, f, { r: 1.6 }); s.box(-a + 1.5, a - 1.5, 0, 8, 6.5, h, f, { r: 3.2 });
      for (const q of [-1, 1]) s.box(Math.min(q * a, q * (a - 6.6)), Math.max(q * a, q * (a - 6.6)), 1, d - 1, 6.5, 24, f, { r: 2.8 });
      for (let i = 0; i < n; i++) { const x = -in2 + i * each; s.box(x + 0.15, x + each - 0.15, 7, d - 0.6, 12.2, 18.6, f, { r: 2 }); s.box(x + 0.3, x + each - 0.3, 6.4, 12.4, 17.6, h - 1.5, f, { r: 2.4 }); }
      legs(w, d, 7, M.wood(), 4.5, 0.9); [-1, 1].forEach((q, i) => pillow(17, { ...PILLOWS.cushion, y: 15.4 }, mat('cushion', () => ({ colour: rgb(pick.bedding.front), ...LINEN, rough: 0.95, sheen: 0.25 })), q * (in2 - 9.5), 41 + i));
    },
    coffee({ w, d, h }) { const m = M.wood(); s.box(-w / 2, w / 2, 0, d, h - 1.4, h, m, { r: 0.4, grain: 0 }); s.box(-w / 2 + 2, w / 2 - 2, 2, d - 2, 5, 5.9, m, { r: 0.2, grain: 0 }); legs(w, d, h - 1, m, 2, 0.8); s.lathe(w * 0.18, d / 2, [[0, h], [2.6, h], [5.2, h + 2.2], [5, h + 2.4], [2.4, h + 0.5], [0, h + 0.5]], M.ceramic(), { n: 28 }); },
    table({ w, d, h }) { // the chairs stand along both long sides, pushed in
      const m = M.wood(), y0 = 12, y1 = d - 12; s.box(-w / 2, w / 2, y0, y1, h - 1.4, h, m, { r: 0.4, grain: 0 }); s.box(-w / 2 + 3, w / 2 - 3, y0 + 3, y1 - 3, h - 4.6, h - 1.3, m, { r: 0.2, grain: 0, light: false });
      for (const x of [-w / 2 + 3, w / 2 - 3]) for (const y of [y0 + 3, y1 - 3]) strip(x - 1.2, x + 1.2, y - 1.2, y + 1.2, 0, h - 1.2, m, { grain: 2 });
      const n = Math.max(1, Math.floor((w - 8) / 24)), room2 = (w - 8) / n;
      for (const q of [-1, 1]) for (let i = 0; i < n; i++) {
        const x = -w / 2 + 4 + room2 * (i + 0.5), at = (v) => d / 2 + q * (d / 2 - v), box = (a, b, z0, z1, mt, o) => s.box(x - 8.6, x + 8.6, Math.min(at(a), at(b)), Math.max(at(a), at(b)), z0, z1, mt, o); // v: how far in from the back of the chair
        box(1.4, 17.4, 16.4, 18.4, M.cream(), { r: 0.9 }); box(0.6, 2.2, 24, 34, M.cream(), { r: 0.7, light: false });
        for (const u of [-7.6, 7.6]) { const leg = (v, z) => strip(x + u - 0.6, x + u + 0.6, Math.min(at(v), at(v + 1.2)), Math.max(at(v), at(v + 1.2)), 0, z, m, { grain: 2 }); leg(0.8, 33.4); leg(15.6, 16.8); }
      }
      s.lathe(0, d / 2, [[0, h], [2.6, h], [3.4, h + 3], [2.6, h + 7], [1.7, h + 8.4], [2, h + 9.2]], M.ceramic(), { n: 24 });
    },
    bench({ w, d, h }) { s.box(-w / 2, w / 2, 0, d, h * 0.42, h, M.linen(), { r: 1.9 }); legs(w, d, h * 0.45, M.wood(), 2.6, 0.75); },
    tv({ w, h }) { const m = mat('screen', () => ({ colour: [0.008, 0.008, 0.01], rough: 0.12 })); s.box(-w / 2, w / 2, 0.3, 2.2, 38, 38 + h, m, { r: 0.3, light: false }); },
    lamp({ h, d }) {
      const b = M.brass(), y = d / 2; s.lathe(0, y, [[0, 0], [5.4, 0], [5.4, 0.7], [0.6, 1.2]], b); s.tube([[0, y, 1], [0, y, h - 11]], 0.42, b); shade(0, y, h - 12, 7.4, 5.4, 11); glowAt(0, y, h - 6, 1700);
    },
    plant({ w, h, d }) {
      const y = d / 2, r = dice(15), p = w * 0.36; s.lathe(0, y, [[0, 0], [p * 0.8, 0], [p, 4], [p, p * 1.55], [p * 0.86, p * 1.5], [0, p * 1.35]], M.basket(), { n: 24 });
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + r(), lean = 0.1 + r() * 0.3, tall = (h - p * 1.4) * (0.5 + r() * 0.5), top = [Math.cos(a) * lean * tall * 0.45, y + Math.sin(a) * lean * tall * 0.45, p * 1.4 + tall * 0.82], bottom = [Math.cos(a) * 1.4, y + Math.sin(a) * 1.4, p * 1.3];
        const mid = bottom.map((v, k) => (v + top[k]) / 2 + (k === 2 ? 2 : -(top[k] - bottom[k]) * 0.15)); s.tube([bottom, mid, top], 0.26, M.stem(), { n: 5 });
        for (let q = 0; q < 4; q++) leafAt(q ? mid.map((v, k) => v + (top[k] - v) * q / 3.2) : top, a + (q ? q * 2.2 : 0), 7.5 + r() * 3.5, 4.4, 0.55 - q * 0.25);
      }
      function leafAt(o, a, l, wide, rise) {
        const c = Math.cos(a), q = Math.sin(a);
        s.grid(4, 6, (u, v) => { const t = (u - 0.5) * 2, b = wide * Math.sin(Math.PI * v ** 0.8) ** 0.8 * 0.5, out = v * l, z = rise * out - out * out * 0.055 + Math.abs(t) * b * 0.3; return { p: [o[0] + c * out - q * t * b, o[1] + q * out + c * t * b, o[2] + z], uv: [(u + 0) * 6, v * 6] }; }, M.leaf(), { side: 1, detail: 0.8 });
      }
    },
    petbed({ w, d, h }) { const R = Math.min(w, d) / 2, f = M.cream(); s.lathe(0, d / 2, [[R * 0.88, 0.2], [R, h * 0.36], [R * 0.99, h * 0.72], [R * 0.9, h], [R * 0.78, h * 0.92], [R * 0.66, h * 0.55], [R * 0.55, 2], [0, 2]], f, { n: 36 }); s.block(-R, R, 0, d, 0, h * 0.7, f); },
  };

  room.items.forEach((item, index) => {
    s.as({ object: ITEM + index, group: index + 1 }, () => s.at(item.x, item.y, item.turn * 90, () => { wood = woodOf(room.set, item); FURNITURE[item.kind](item); wood = pick.wood; }));
  });

  // ---- rug ----
  const goesWith = mainOf(room.items);
  if (pick.rug.mine) {
    const m = pick.rug.mine, i = sheet.get(m.ref), r = rugPlace(room), { w, y0, y1, turned, along: c } = r, [x, y] = onWall(room, r.turn ?? 0, c, 0);
    // The top of the image is towards the wall behind the bed, or its left side if the rug is turned.
    const lie = (z, of) => s.quad([w / 2, y1, z], [-w, 0, 0], [0, y0 - y1, 0], of, { ...(i ? { uv: (u, v) => (turned ? i.at(v, 1 - u) : i.at(u, v)) } : {}) });
    if (r.fits) s.as({ object: O.rug, group: goes(goesWith), finer: 1.2 }, () => s.at(x, y, (r.turn ?? 0) * 90, () => {
      if (i && m.shape) s.as({ casts: false }, () => { for (const z of [0.14, 0.3, 0.46]) lie(z, M.mine(m, true, true)); });
      else { const side = mat(`side${m.c}`, () => ({ colour: rgb(m.c), ...WEAVE, rough: 0.98, sheen: 0.2 })); s.box(-w / 2, w / 2, y0, y1, 0, 0.42, side, { r: 0.2, skip: '-z', light: false }); s.as({ casts: false }, () => lie(0.47, M.mine(m, true, true))); }
      s.block(-w / 2, w / 2, y0, y1, 0, 0.4, M.mine(m, true, true));
    }));
  } else if (!pick.rug.none) {
    const p = pick.rug, f = goesWith;
    const m = mat('rug', () => ({ colour: rgb(p.c), ...(p.pattern === 'weave' ? { ...WEAVE, size: 16, tilt: 1.6 } : p.pattern ? { pattern: p.pattern, scale: 20, bump: 0.32 } : PILE), rough: 0.98, sheen: 0.3 }));
    const { w, y0, y1, along: c } = rugPlace(room);
    /** Tufts standing above a pile: thin layers, each with only what reaches that high. */
    const tufts = (name, colour, x0, x1, a, b, z) => { if (p.pattern) return; s.as({ casts: false }, () => [0.3, 0.52, 0.72].forEach((q, k) => s.quad([x0, a, z + 0.13 * (k + 1)], [x1 - x0, 0, 0], [0, b - a, 0], mat(`${name}tuft${k}`, () => ({ colour: rgb(colour), ...PILE, pile: q, rough: 0.98, sheen: 0.3 })), { detail: 0.45, uv: (u, v) => [x0 + (x1 - x0) * u + 200, a + (b - a) * v + 200] }))); };
    s.as({ object: O.rug, group: goes(f), finer: 1.2 }, () => {
      const put = () => {
        if (p.round) { const R = Math.min(w, y1 - y0) / 2; const y = (y0 + y1) / 2 + 6, q = R - 0.3; s.lathe(0, y, [[R, 0.05], [q, 0.7]], m, { n: 72, flat: true }); s.grid(24, 24, (u, v) => { const a = u * 2 - 1, b = v * 2 - 1, p = [a * Math.sqrt(1 - b * b / 2) * q, y + b * Math.sqrt(1 - a * a / 2) * q, 0.7]; return { p, uv: [p[0], p[1]], n: [0, 0, 1] }; }, m); return; }
        s.box(-w / 2, w / 2, y0, y1, 0, 0.6, m, { r: 0.3, skip: '-z', light: false }); s.block(-w / 2, w / 2, y0, y1, 0, 0.6, m); tufts('rug', p.c, -w / 2, w / 2, y0, y1, 0.6);
        if (p.edge) { const e = mat('edge', () => ({ colour: rgb(p.edge), ...PILE, rough: 0.98, sheen: 0.2 })), i = 4, b = 1.7, x = w / 2 - i; for (const [a, q, g, z] of [[-x, x, y0 + i, y0 + i + b], [-x, x, y1 - i - b, y1 - i], [-x, -x + b, y0 + i + b, y1 - i - b], [x - b, x, y0 + i + b, y1 - i - b]]) { s.quad([a, g, 1.0], [q - a, 0, 0], [0, z - g, 0], e); tufts('edge', p.edge, a, q, g, z, 0.92); } }
      };
      if (f) { const [x, y] = onWall(room, f.turn, c, 0); s.at(x, y, f.turn * 90, put); } else s.at(W / 2, 0, 0, put);
    });
  }

  // ---- lamps ----
  function shade(x, y, z, r0, r1, h) { s.as({ casts: false }, () => { const tall = [0, 1, 2, 3, 4].map((k) => [r0 + (r1 - r0) * k / 4, z + h * k / 4]); s.lathe(x, y, tall, M.drum(), { n: 40, detail: 0.3 }); s.lathe(x, y, tall.map(([a, b]) => [a - 0.12, b]).reverse(), M.drum(), { n: 40, detail: 0.3 }); for (const [a, b] of [tall[0], tall[4]]) s.lathe(x, y, [[a + 0.06, b - 0.16], [a + 0.12, b], [a + 0.06, b + 0.16]], M.drum(), { n: 40, detail: 0.3 }); }); }
  function glowAt(x, y, z, power, r = 1.8, colour = WARM) { if (day) return; const p = s.world([x, y, z]); lamps.push({ kind: 'ball', at: p, r, flux: times(colour, power), near: Math.max(9, r * r * 2) }); }
  function globe(x, y, z, r, power) { s.as({ casts: false }, () => s.ball(x, y, z, r, M.shade())); glowAt(x, y, z, power, r); }
  const lp = pick.lamps;
  if (!lp.none && bed) {
    const stands = room.items.filter((i) => i.kind === 'nightstand'), base = () => mat('lampbase', () => ({ colour: rgb(lp.c), second: times(rgb(lp.c), 0.75), pattern: 'plaster', scale: 26, rough: lp.shiny ? 0.16 : 0.62 }));
    const spots = stands.length ? stands : [];
    s.as({ object: O.lamps }, () => spots.forEach((n) => s.as({ group: goes(n) }, () => s.at(n.x, n.y, n.turn * 90, () => {
      const y = n.d * 0.5, z = n.h, k = 0.95;
      if (lp.kind === 'table') { s.lathe(0, y, [[0, z], [2.8 * k, z], [3 * k, z + 0.6], [4.4 * k, z + 3.6 * k], [4.8 * k, z + 6 * k], [4 * k, z + 9 * k], [2 * k, z + 11.4 * k], [1 * k, z + 12.6 * k], [0.8, z + 14 * k]], base(), { n: 36 }); shade(0, y, z + 13 * k, 7.6 * k, 5.6 * k, 10 * k); glowAt(0, y, z + 17.5 * k, 1500); }
      if (lp.kind === 'globe') { s.lathe(0, y, [[0, z], [2.6, z], [2.6, z + 0.7], [0, z + 0.7]], M.brass(), { n: 20 }); globe(0, y, z + 5.1, 4.6, 1350); }
      if (lp.kind === 'hang') { const q = z + 25; s.tube([[0, y, q + 3], [0, y, H]], 0.13, M.black(), { n: 5, detail: 0.2 }); s.lathe(0, y, [[1.1, q + 3.2], [1.1, q + 5], [0, q + 5.2]], M.brass(), { n: 16 }); globe(0, y, q, 3.7, 1350); }
      if (lp.kind === 'wall') { const q = z + 33; s.box(-1.5, 1.5, -0.4, 0.7, q - 4, q + 4, M.brass(), { r: 0.4, light: false }); s.tube([[0, 0.5, q], [0, 5, q]], 0.35, M.brass()); shade(0, 5.4, q - 4, 3.4, 3.4, 9); glowAt(0, 5.4, q + 0.5, 1250); }
    }))));
  }
  const cl = pick.light;
  if (!cl.none) {
    // Over the open middle of the room, not over a face in bed.
    const x = W / 2, y = D / 2; s.as({ object: O.light }, () => {
      const power = (cl.kind === 'flush' ? 1500 : 2500);
      if (cl.kind === 'woven') {
        const m = mat('cane', () => ({ colour: rgb(cl.c), pattern: 'cane', scale: 16, rough: 0.8, bump: 0.1, flags: FLAG.cutout })), r = cl.r, h = r * 0.82, z = H - 1.6 - h, dome = []; for (let i = 0; i <= 14; i++) { const t = i / 14; dome.push([Math.max(1.4, r * Math.cos(t * Math.PI / 2) ** 0.62), z + h * Math.sin(t * Math.PI / 2)]); }
        s.as({ casts: false }, () => { s.lathe(x, y, dome, m, { n: 48 }); s.lathe(x, y, dome.map(([a, b]) => [a - 0.12, b - 0.05]).reverse(), m, { n: 48 }); }); s.lathe(x, y, [[r - 0.4, z - 0.3], [r + 0.3, z], [r - 0.1, z + 0.6]], mat('cane2', () => ({ colour: times(rgb(cl.c), 0.8), rough: 0.8 })), { n: 48 });
        s.lathe(x, y, [[0, H - 1.7], [2.6, H - 1.7], [2.6, H]], M.brass(), { n: 20 }); globe(x, y, z + h * 0.45, 2.5, power);
      }
      if (cl.kind === 'paper') { const r = 9.5, z = H - 5 - r * 0.86; s.as({ casts: false }, () => { s.ball(x, y, z, r, mat('lantern', () => ({ colour: [1, 0.86, 0.66], glow: 1 })), { n: 32, squash: 0.86 }); for (let i = 1; i < 12; i++) { const a = (i / 12 - 0.5) * Math.PI, q = Math.cos(a) * r + 0.06, h = z + Math.sin(a) * r * 0.86, ring = []; for (let k = 0; k <= 32; k++) ring.push([x + q * Math.cos(k / 16 * Math.PI), y + q * Math.sin(k / 16 * Math.PI), h]); s.tube(ring, 0.09, mat('rib', () => ({ colour: [0.9, 0.7, 0.48], glow: 0.62 })), { n: 4, detail: 0.1 }); } }); s.tube([[x, y, z + r * 0.8], [x, y, H]], 0.14, M.black(), { n: 5 }); glowAt(x, y, z, power, 7, SOFT); }
      if (cl.kind === 'drum') { const z = H - 10; s.as({ casts: false }, () => { s.lathe(x, y, [[0, z + 0.4], [9.4, z + 0.4], [9.6, z], [9.6, z + 8]], mat('lantern', () => ({ colour: [1, 0.86, 0.66], glow: 1 })), { n: 40 }); }); s.lathe(x, y, [[1, z + 8], [1, H]], M.brass(), { n: 12 }); glowAt(x, y, z - 0.5, power, 6, SOFT); }
      if (cl.kind === 'flush') { const z = H - 4; s.as({ casts: false }, () => s.lathe(x, y, [[0, z], [4, z + 0.2], [6, z + 1.2], [6.4, z + 2.6]], mat('lantern', () => ({ colour: [1, 0.86, 0.66], glow: 1 })), { n: 32 })); s.lathe(x, y, [[6.6, z + 2.4], [6.6, H]], M.brass(), { n: 32 }); glowAt(x, y, z - 1, power, 4, SOFT); }
    });
  }

  // ---- picture over the bed ----
  const ar = pick.art;
  if (lookArt(room)) {
    s.as({ object: O.art, group: goes(bed) }, () => s.at(...onWall(room, headWall, horizontal(headWall) ? bed.x : bed.y, front(headWall)), headWall * 90, () => {
      const zc = Math.min(H - 26, bed.h + 26);
      if (ar.kind === 'moon') {
        const R = Math.min(17, bed.w * 0.27), m = mat('moon', () => ({ colour: rgb('#c79d66'), second: rgb('#a87c48'), ...WOOD, rough: 0.6 }));
        s.lathe(0, 0, [[R, 1.4], [R, 2.2], [R - 0.4, 2.6], [0, 2.6]], m, { n: 64, flat: true, tilt: ([x, y, z], dir) => (dir ? [-x, z, y] : [-x, z, y + zc]) });
        const c = s.world([0, 0.9, zc]), e = s.world([1, 0.9, zc]); if (!day) lamps.push({ kind: 'ring', at: c, r: R - 1.6, a: [e[0] - c[0], e[1] - c[1], 0], b: [0, 0, 1], flux: times([1, 0.7, 0.42], 2600), often: 5, near: 5 });
      } else {
        const three = ar.three, wide = Math.min(bed.w * 0.86, 62), tall = three ? 27 : Math.min(32, wide * 0.54), n = three ? 3 : 1, w = three ? Math.min(19, (wide - 8) / 3) : wide;
        const at = picture(ar.kind, ar.inks, 1024, three ? 480 : 552), pic = M.art(), frame = M.frame();
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * (w + 4), a = w / 2, b = tall / 2, g = 1.1; s.quad([x + a, 1.1, zc - b], [-w, 0, 0], [0, 0, tall], pic, { uv: (u, v) => at((n - 1 - i + u) / n, v) });
          for (const [p, q, r, t] of [[x - a - g, x - a, zc - b - g, zc + b + g], [x + a, x + a + g, zc - b - g, zc + b + g], [x - a, x + a, zc - b - g, zc - b], [x - a, x + a, zc + b, zc + b + g]]) strip(p, q, 0, 1.5, r, t, frame, { r: 0.15 });
        }
      }
    }));
  }

  // ---- what was picked for the other walls ----
  for (const [k, { place, idea, scheme }] of up.entries()) for (const [n, p] of idea.pieces.entries()) s.as({ object: O.art, group: HUNG + k }, () => s.at(...onWall(room, place.wall, p.at, front(place.wall)), place.wall * 90, () => {
    const a = p.w / 2, b = p.h / 2, z = p.z, c = scheme.colors, border = (g, off, m) => { for (const [x0, x1, z0, z1] of [[-a, -a + g, z - b, z + b], [a - g, a, z - b, z + b], [-a + g, a - g, z - b, z - b + g], [-a + g, a - g, z + b - g, z + b]]) strip(x0, x1, off, off + 1.4, z0, z1, m, { r: 0.15 }); };
    if (p.ledge) { strip(-a, a, 0, 4, z - 0.8, z, M.wood(), { r: 0.15 }); strip(-a, a, 3.6, 4, z, z + 0.8, M.wood(), { r: 0.1 }); s.block(-a, a, 0, 4, z - 0.8, z, M.wood()); return; }
    const m = mineOf(p.own), shown = m && sheet.get(m.ref);
    if (idea.kind === 'own') {
      const w = m.w / 2, h = m.h / 2, face = (off) => s.quad([w, off, z - h], [-m.w, 0, 0], [0, 0, m.h], M.mine(m, false), { detail: 0.8, ...(shown ? { uv: shown.at } : {}) });
      if (m.cloth) { if (!m.shape) s.tube([[-w - 0.8, 1.1, z + h], [w + 0.8, 1.1, z + h]], 0.5, M.wood(), { n: 10, detail: 0.3 }); drapery(m, (u, v, wave) => [w - m.w * u, 0.75 + wave * 0.3, z - h + m.h * v], 1); }
      else if (m.framed) { face(0.7); border(0.95, 0, M.frame()); } else if (shown && m.shape) s.as({ casts: false }, () => face(0.6));
      else { s.box(-w, w, 0, 1.1, z - h, z + h, mat(`side${m.c}`, () => ({ colour: rgb(m.c), rough: 0.9 })), { skip: '-y', light: false, detail: 0.6 }); face(1.14); }
      return;
    }
    if (idea.kind === 'mirror') {
      // The first mirror in a room shows it truly. A second one shows the room as seen from its middle.
      const w = place.wall; if (!mirror) { const [ix, iy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][w], [px, py] = onWall(room, w, p.at, 1); mirror = Object.assign([ix, iy, 0, -(ix * px + iy * py)], { wall: w }); }
      const glass = mirror.wall === w ? mat('mirror', () => ({ colour: [0.9, 0.9, 0.9], rough: 0.05, flags: FLAG.mirror })) : mat('glass', () => ({ colour: [0.86, 0.87, 0.87], rough: 0.02, flags: FLAG.metal }));
      if (p.round) {
        const up = ([x, y, h], dir) => (dir ? [-x, h, y] : [-x, h, y + z]);
        s.grid(24, 24, (u, v) => { const x = u * 2 - 1, y = v * 2 - 1, k = a - 0.9; return { p: [-k * x * Math.sqrt(1 - y * y / 2), 0.9, z + k * y * Math.sqrt(1 - x * x / 2)], n: [0, 1, 0], uv: [u, v] }; }, glass, { su: p.w, sv: p.w, detail: 0.2 }); /* a square pressed round, so it has no seam */ s.lathe(0, 0, [[a, 0], [a, 1.3], [a - 0.9, 1.3], [a - 0.9, 0.8]], M.brass(), { n: 56, tilt: up, detail: 0.4 });
      } else { s.quad([a - 0.8, 0.9, z - b + 0.8], [-p.w + 1.6, 0, 0], [0, 0, p.h - 1.6], glass, { detail: 0.1 }); border(0.8, 0, M.brass()); }
    } else if (idea.kind === 'cloth') {
      const cloth = (h) => mat(`woven${h}`, () => ({ colour: rgb(h), pattern: 'weave', scale: 7, rough: 0.96, bump: 0.18 })), fringe = Math.min(5, p.h * 0.16), low = z - b + fringe, top = z + b - 1, H2 = top - low, w = a - 1.5, tone = [c[0], c[1] ?? c[0], c[2] ?? c[1] ?? c[0]];
      s.tube([[-a, 1.6, top + 0.4], [a, 1.6, top + 0.4]], 0.5, M.wood(), { n: 10, detail: 0.3 });
      for (const [f, t, h] of [[0, 0.14, tone[0]], [0.14, 0.2, tone[2]], [0.2, 0.46, tone[1]], [0.46, 0.52, tone[2]], [0.52, 0.86, tone[0]], [0.86, 0.91, tone[1]], [0.91, 1, tone[0]]]) strip(-w, w, 0.7, 1.3, low + H2 * f, low + H2 * t, cloth(h), { detail: 0.6 });
      const m = Math.round(w * 2 / 1.5); for (let i = 0; i < m; i++) { const x = -w + (i + 0.5) * w * 2 / m; strip(x - 0.42, x + 0.42, 0.75, 1.2, low - fringe + (i % 3) * 0.25, low, cloth(tone[0]), { detail: 0.3 }); }
      s.tube([[-a + 0.6, 1.4, top + 0.6], [0, 0.5, top + Math.min(5, a * 0.3)], [a - 0.6, 1.4, top + 0.6]], 0.09, M.black(), { n: 4, detail: 0.1 });
    } else if (idea.kind === 'lights') {
      strip(-1.6, 1.6, 0, 0.7, z - 5.5, z + 0.5, M.brass(), { r: 0.3 }); s.tube([[0, 0.6, z - 3.5], [0, 3, z - 4.4], [0, 4.6, z - 3.4], [0, 4.6, z - 0.5]], 0.28, M.brass(), { n: 8, detail: 0.3 }); shade(0, 4.6, z - 0.6, 3.4, 2.4, 6.2); glowAt(0, 4.6, z + 2.4, 620, 1.6);
    } else { // a framed picture, with a pale border round it if it is large enough to have one
      const lean = p.lean ? 1.2 : 0, off = lean + 0.6, g = p.h > 18 || p.w > 18 ? 0.95 : 0.7, edge = p.lean || Math.min(p.w, p.h) < 14 ? 1.4 : Math.min(3.2, p.w * 0.09), iw = p.w - 2 * (g + edge), ih = p.h - 2 * (g + edge), kind = scheme.id === 'quiet' ? 'mist' : idea.id === 'one' && p.w > p.h ? (scheme.id === 'bold' ? 'shapes' : 'hills') : idea.id === 'gallery' && p.w > p.h ? 'hills' : ['grid', 'gallery'].includes(idea.id) || p.lean ? ['shapes', 'botanical', 'hills'][n % 3] : scheme.id === 'bold' || p.w < 15 ? 'shapes' : 'botanical';
      if (shown) { const k = Math.min(iw / m.w, ih / m.h), w = m.w * k, h = m.h * k; s.quad([a - g, off, z - b + g], [-(p.w - 2 * g), 0, 0], [0, 0, p.h - 2 * g], M.mount(), { detail: 0.4 }); s.quad([w / 2, off + 0.08, z - h / 2], [-w, 0, 0], [0, 0, h], M.mine(m, false), { uv: shown.at, detail: 0.6 }); border(g, lean, M.frame()); return; } // all of it shows, with the pale border taking up the rest
      const uv = picture(kind, inksFrom(c, INKS), Math.round(iw * fine), Math.round(ih * fine), 8 + n);
      s.quad([a - g, off, z - b + g], [-(p.w - 2 * g), 0, 0], [0, 0, p.h - 2 * g], M.mount(), { detail: 0.4 }); s.quad([iw / 2, off + 0.08, z - ih / 2], [-iw, 0, 0], [0, 0, ih], M.art(), { uv, detail: 0.6 }); border(g, lean, M.frame());
    }
  }));
  const art = pictures.length ? hangAll(pictures) : null;

  // ---- small things that make it lived in ----
  const stand = room.items.filter((i) => i.kind === 'nightstand');
  if (stand[0] && hasSmall(room, 'vase')) s.as({ object: SMALL.vase.object, group: goes(stand[0]) }, () => s.at(stand[0].x, stand[0].y, stand[0].turn * 90, () => {
    const { w, h: z } = stand[0], x = w / 2 - 4, y = 5, r = dice(3);
    s.lathe(x, y, [[0, z], [1.5, z], [2.2, z + 2], [1.8, z + 4.8], [0.95, z + 6.4], [1.15, z + 7.2]], M.ceramic(), { n: 20 });
    for (let k = 0; k < 8; k++) { const a = r() * 6.28, t = 0.12 + r() * 0.26, l = 8 + r() * 5, e = [x + Math.cos(a) * t * l, y + Math.abs(Math.sin(a)) * t * l, z + 7 + l]; s.tube([[x, y, z + 6.5], e], 0.06, M.stem(), { n: 4, detail: 0.2 }); for (let q = 0; q < 7; q++) { const f = 0.42 + q * 0.09; s.ball(x + (e[0] - x) * f + (r() - 0.5) * 1.1, y + (e[1] - y) * f + (r() - 0.5) * 1.1, z + 6.5 + (e[2] - z - 6.5) * f, 0.4, M.bloom(), { n: 6 }); } }
  }));
  if (stand[1] && hasSmall(room, 'books')) s.as({ object: SMALL.books.object, group: goes(stand[1]) }, () => s.at(stand[1].x, stand[1].y, stand[1].turn * 90, () => {
    const { w, d, h } = stand[1]; let z = h; [[7.4, 5.2, 1, '#8c6a4c'], [6.8, 4.9, 0.9, '#e3d8c4'], [6, 4.4, 0.8, pick.bedding.front]].forEach(([a, b, t, c], i) => { const x = w / 2 - 5 + i * 0.2; strip(x - a / 2, x + a / 2, d - b - 1 + i * 0.2, d - 1 - i * 0.1, z, z + t, mat(`book${c}`, () => ({ colour: rgb(c), rough: 0.75 })), { r: 0.08 }); z += t; });
  }));

  // A little light from everywhere, as from the hallway, so no corner is black.
  const lit = lamps.reduce((t, l) => t + l.flux[1], 0) || 1500;
  lamps.push({ kind: 'sheet', at: [W / 2, D / 2, H - 1], a: [W * 0.7, 0, 0], b: [0, D * 0.7, 0], axis: [0, 0, -1], flux: times(day ? SKY : [1, 0.88, 0.74], lit * (day ? 0.1 : 0.2)), often: 2, near: 60 });

  // How bright glowing shades look, next to the room they light.
  const total = lamps.reduce((t, l) => t + l.flux[1], 0), area = 2 * (W * D + W * H + D * H), usual = total * 4 * Math.PI / area * 2.2, dim = pick.trim.match || PAINTS.findIndex((p) => p.id === pick.walls.id) > 13;
  for (const m of materials) if (m.glow) m.glow *= usual * (day ? 1 : 7);
  if (materials.length > 128) materials.length = 128;
  return { shape: s.pack(build.mapSize ?? 1536), materials, lamps, size: [W, D, H], mirror, sky, paper, art, sheet: pictures, key: day ? 0.6 : dim ? 0.62 : 0.56 };
}
