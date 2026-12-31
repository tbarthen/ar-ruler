// What to hang on a stretch of wall: which kinds of thing suit it, how large, how high and in which colors.
// All of it is worked out from the room each time. The room only remembers what was picked and about where,
// so what hangs there follows when furniture moves or the colors change.
import { curtains, feet, footprint, horizontal, ITEMS, trimOf, veils, wallLength } from './plan.js';
import { apart, chroma, colorName, fromLab, toLab } from './colors.js';
import { choice, seenCurtains } from './style.js';
import { mineOf, sizeWords } from './mine.js';

const EYE = 58, SPACE = 3; // middle of a picture on an empty wall, for people standing; space between the pieces of a set
const inch = (v) => `${Math.round(v)}″`, low = (s) => s[0].toLowerCase() + s.slice(1), clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const LYING = [[60, 40], [48, 32], [40, 30], [36, 24], [30, 20], [24, 18]], UPRIGHT = [[30, 40], [24, 36], [20, 28], [18, 24], [16, 20], [12, 16], [11, 14]]; // prints as sold; a frame adds an inch all round
const ROUND = [36, 32, 30, 28, 24, 20, 18];

const along = (f, wall) => (horizontal(wall) ? [f.x0, f.x1] : [f.y0, f.y1]), offWall = (room, f, wall) => [f.y0, room.size.w - f.x1, room.size.d - f.y1, f.x0][wall];
/** Parts of a wall with nothing in the way from floor to ceiling: [from, to]. */
function stretches(room, wall, high = 50) { // `high`: how tall a thing may be and still have something hang over it
  const L = wallLength(room, wall), own = (f) => along(f, wall), off = (f) => offWall(room, f, wall);
  const cut = [[-9, 2], [L - 2, L + 9], ...veils(room, wall).map((c) => [c.from, c.to]), ...room.openings.filter((o) => o.wall === wall).map((o) => [o.at - trimOf(room) - 1.4, o.at + o.width + trimOf(room) + 1.4]),
    ...curtains(room).filter((q) => q.wall !== wall && off(q) < 4).map(own),
    ...room.items.filter((i) => (i.kind === 'tv' && i.turn === wall) || (i.kind !== 'tv' && i.h > (['lamp', 'plant'].includes(i.kind) ? Math.min(50, high) : high) && off(footprint(i)) < 14)).map((i) => own(footprint(i))).map(([a, b]) => [a - 2, b + 2])];
  let free = [[0, L]]; for (const [a, b] of cut) free = free.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]])).filter(([p, q]) => q - p >= 14);
  return free;
}

/**
 * The places on a wall that something could hang: { wall, from, to, mid, item, wide, base, top }. A place belongs to the
 * bed or piece of furniture below it, or is an empty stretch. `base` is how high things below it reach.
 */
export function places(room, wall) {
  const lit = !choice('lamps', room.set.lamps).none; // a lamp on a nightstand reaches this much higher
  const out = [], top = room.size.h - 9, near = room.items.filter((i) => i.kind !== 'tv' && i.h <= 50 && offWall(room, footprint(i), wall) < 12);
  const span = (i) => along(footprint(i), wall), reach = (a, b, but) => Math.max(0, ...near.filter((i) => i !== but && span(i)[0] < b - 0.5 && span(i)[1] > a + 0.5).map((i) => i.h + (i.kind === 'nightstand' && lit ? 26 : 0)));
  for (const [from, to] of stretches(room, wall)) {
    const own = near.filter((i) => i.turn === wall && ['bed', 'low', 'wide', 'desk', 'bench', 'shelf', 'sofa'].includes(i.kind)).map((i) => ({ i, s: span(i) })).filter(({ s: [a, b] }) => (a + b) / 2 > from && (a + b) / 2 < to).sort((p, q) => p.s[0] - q.s[0]);
    let left = from;
    const blank = (a, b, bed) => { // what else stands there, such as a chair, sets how low things may hang
      if (b - a < (bed ? 44 : 26)) return; const base = reach(a, b);
      out.push({ wall, from: a + 1, to: b - 1, mid: (a + b) / 2, item: null, wide: b - a, base, top });
    };
    own.forEach(({ i, s: [a, b] }, n) => {
      const by = i.kind === 'bed' ? 13 : 0; blank(left, a - by, own[n - 1]?.i.kind === 'bed' || by); left = Math.max(left, b + by); // beside a bed is room for its lights
      const lo = Math.max(from, own[n - 1]?.s[1] ?? from), hi = Math.min(to, own[n + 1]?.s[0] ?? to); out.push({ wall, from: lo, to: hi, mid: (a + b) / 2, item: i, wide: b - a, base: Math.max(i.h, reach(a, b, i)), top });
    });
    blank(left, to, own.at(-1)?.i.kind === 'bed');
  }
  return out;
}
/** What stands against a wall, as { i, a, b }: from a to b along it. */
export const standing = (room, wall) => room.items.filter((i) => offWall(room, footprint(i), wall) < 14).map((i) => { const [a, b] = along(footprint(i), wall); return { i, a, b }; });

// ---- arrangements for a whole wall, over and past the furniture ----
const COLUMNS = { 24: [36, 30, 18], 20: [28, 24, 16], 16: [24, 20, 16] }, AIR = 5; // prints for each width of column in a gallery
const total = (l) => l.reduce((t, v) => t + v, 0);
/** Two large pictures, a row, and a gallery that steps over the furniture; those that fit. Each has `whole`: the part of the wall it is for. */
function wallIdeas(room, place) {
  const { wall, mid } = place, H = room.size.h, top = H - 9, lit = !choice('lamps', room.set.lamps).none, near = standing(room, wall).filter(({ i }) => i.kind !== 'tv'); if (near.some(({ i }) => i.kind === 'bed' && i.turn === wall)) return [];
  const reach = (a, b) => Math.max(0, ...near.filter((q) => q.a < b + 1 && q.b > a - 1).map(({ i }) => i.h + (i.kind === 'nightstand' && lit ? 26 : 0))), region = (high) => stretches(room, wall, high).find(([a, b]) => mid > a - 1 && mid < b + 1 && b - a >= 72);
  const out = [], flat = region(44), steps = region(H - 31), put = (o, [from, to], pieces) => {
    const x0 = Math.min(...pieces.map((p) => p.at - p.w / 2)), x1 = Math.max(...pieces.map((p) => p.at + p.w / 2)), z0 = Math.min(...pieces.map((p) => p.z - p.h / 2)), z1 = Math.max(...pieces.map((p) => p.z + p.h / 2));
    out.push({ kind: 'frame', shape: 'wide', ...o, pieces, whole: [from, to], W: x1 - x0, T: z1 - z0, at: (x0 + x1) / 2, z: (z0 + z1) / 2, size: `${inch(x1 - x0)} × ${inch(z1 - z0)}` });
  };
  /** `n` alike, side by side over two thirds of a stretch: enough to fill it, with wall left to rest the eye, middles on one line. The largest that fit. */
  const row = ([from, to], n, sizes) => {
    const goal = Math.min((to - from) * 0.7, 130); let best = null;
    for (const [pw, ph] of sizes) {
      const w = pw + 2, h = ph + 2, gap = clamp((goal - n * w) / (n - 1), 0, Math.min(12, w * 0.45)), T = n * w + (n - 1) * gap; if (gap < SPACE || T < goal * 0.7) continue;
      const pieces = Array.from({ length: n }, (_, k) => ({ at: (from + to) / 2 - T / 2 + w / 2 + k * (w + gap), w, h, print: [pw, ph] })), base = reach(pieces[0].at - w / 2, pieces.at(-1).at + w / 2), z = Math.max(EYE, base + 6 + h / 2); if (z > 66 || z + h / 2 > top) continue;
      const area = T * h; if (!best || area > best.area) best = { area, gap, pieces: pieces.map((p) => ({ ...p, z })) };
    }
    return best;
  };
  if (flat) {
    const duo = row(flat, 2, [...UPRIGHT.slice(0, 3), ...LYING.slice(1)]), more = [3, 4, 5].map((n) => row(flat, n, UPRIGHT)).filter(Boolean).sort((a, b) => b.area - a.area)[0], pct = (r) => Math.round((r.pieces.at(-1).at - r.pieces[0].at + r.pieces[0].w) / (flat[1] - flat[0]) * 100);
    if (duo) put({ id: 'duo', gap: duo.gap, name: 'Large pair', what: `Two framed pictures, ${duo.pieces[0].print.join(' × ')}″ prints`, why: `Two large pieces take up ${pct(duo)}% of the free width. The wall looks finished, and stays calm.` }, flat, duo.pieces);
    if (more) put({ id: 'row', gap: more.gap, name: `Row of ${COUNT[more.pieces.length].toLowerCase()}`, what: `${COUNT[more.pieces.length]} framed pictures, ${more.pieces[0].print.join(' × ')}″ prints`, why: `Evenly spaced on one line, they take up ${pct(more)}% of the free width. The line ties the furniture and the empty part of the wall together.` }, flat, more.pieces);
  }
  if (steps) {
    const [from, to] = steps, wide = to - from, high = Math.max(0, ...near.map(({ i }) => i.h).filter((h) => h <= H - 31)), line = clamp(high + 28, 78, top); let best = null;
    const stack = (w, room2) => { let got = []; for (const a of COLUMNS[w]) { if (a + 2 <= room2 && a + 2 > total(got.map((v) => v + 2))) got = [a]; for (const b of COLUMNS[w]) if (b <= a && a + b + 4 + AIR <= room2 && a + b + 4 > total(got.map((v) => v + 2))) got = [a, b]; } return got; };
    const look = (cols) => {
      const T = total(cols) + cols.length * (2 + AIR) - AIR; if (T > wide * 0.8) return;
      if (cols.length >= 3 && T >= Math.min(wide * 0.55, 95)) {
        let x = (from + to) / 2 - T / 2, area = 0; const pieces = [];
        for (const [n, c] of cols.entries()) {
          const w = c + 2, hs = stack(c, line - Math.max(30, reach(x, x + w) + 6)); if (!hs.length) return; if (n % 2) hs.reverse();
          let z = line; for (const p of hs) { pieces.push({ at: x + w / 2, z: z - (p + 2) / 2, w, h: p + 2, print: [c, p], col: n }); z -= p + 2 + AIR; area += w * (p + 2); } x += w + AIR;
        }
        const score = area * (1 - 0.05 * cols.filter((c, n) => c === cols[n - 1]).length); if (pieces.length > 3 && pieces.length < 7 && (!best || score > best.score)) best = { score, pieces };
      }
      if (cols.length < 5) for (const c of [24, 20, 16]) look([...cols, c]);
    };
    look([]);
    if (best) { const under = near.filter(({ i }) => i.h > 20 && i.kind !== 'chair').map(({ i }) => low(ITEMS[i.kind].name)), n = best.pieces.length; put({ id: 'gallery', line, gap: AIR, name: 'Gallery wall', what: `${COUNT[n]} frames in ${new Set(best.pieces.map((p) => p.print.join())).size} sizes`, why: `It uses the whole wall${under.length ? ` and steps over the ${list([...new Set(under)])}` : ''}, with room to breathe between the frames. The tops line up, which keeps it tidy. Good for your own photos.` }, steps, best.pieces); }
  }
  return out;
}
const COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];

/** The place at, or else nearest to, a spot along a wall. */
export function placeAt(room, wall, at) {
  const far = (p) => { const [a, b] = p.item ? [p.mid - p.wide / 2, p.mid + p.wide / 2] : [p.from, p.to]; return Math.max(a - at, at - b, 0); };
  return places(room, wall).sort((p, q) => far(p) - far(q))[0] ?? null;
}

/** Three color schemes for what hangs here, from what the room already has: [{ id, name, colors, why }]. */
export function schemes(room) {
  const p = (k) => choice(k, room.set[k]), wall = p('walls').c, bed = room.items.some((i) => i.kind === 'bed'), have = [...(bed ? [['bedding', p('bedding').c], ['pillows', p('bedding').front]] : []), ['rug’s edge', p('rug').edge], ['curtains', seenCurtains(room).c], ['rug', p('rug').none ? null : p('rug').c], ['furniture', p('wood').c]].filter(([, c]) => c);
  const pick = []; for (const [n, c] of have) if (!pick.some(([, q]) => apart(toLab(q), toLab(c)) < 0.09)) pick.push([n, c]);
  const lively = [...have].sort((a, b) => chroma(toLab(b[1])) - chroma(toLab(a[1])))[0] ?? ['walls', wall], pale = (hex, l) => { const c = toLab(hex); return fromLab([l, c[1] * 0.5, c[2] * 0.5]); };
  const near = pick.slice(0, 3), blue = have.some(([, c]) => { const q = toLab(c); return chroma(q) > 0.03 && q[2] < 0; }), other = blue ? ['#b9623c', '#dcae78'] : ['#3f5f80', '#93a9b8'];
  return [
    { id: 'match', name: 'Matches the room', colors: near.map(([, c]) => c), why: `These repeat your ${list(near.map(([n]) => n))}, so it looks chosen for this room.` },
    { id: 'quiet', name: 'Quiet', colors: [pale(seenCurtains(room).c, 0.9), seenCurtains(room).c, p('wood').c], why: 'Soft, light colors with one dark line. It stays in the background, which suits a room to sleep in.' },
    { id: 'bold', name: 'Stands out', colors: [...other, lively[1]], why: `${blue ? 'Warm rust next to the blue you already have' : 'Blue, which nothing else here has'}. This becomes the thing you notice first.` },
  ];
}
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
export const named = (colors) => list([...new Set(colors.map((c) => low(colorName(c))))]).replace(/^./, (c) => c.toUpperCase());

/**
 * What could hang in a place, best first. Each: { id, name, kind, what, size, pieces, why, pitch }, with pieces as
 * { at, z, w, h, round? }: middle along the wall, middle off the floor, and outer size.
 */
export function hangIdeas(room, place) {
  if (!place) return [];
  const { item, mid, from, to, base, wide } = place, bed = item?.kind === 'bed', out = [], room2 = to - from - 6, name = item && low(ITEMS[item.kind].name), paper = room.items.find((i) => i.kind === 'bed')?.turn === place.wall && choice('feature', room.set.feature).kind === 'paper';
  const gap = bed ? 8 : 7, floor = base ? base + (item ? gap : 6) : 24, tall = place.top - floor, target = item ? wide * 0.74 : Math.min(room2 * 0.72, 62), least = item ? wide * 0.55 : 0; if (tall < 14) return [];
  // A set of pieces, side by side in rows, centred over the furniture, or at eye level on an empty stretch.
  const hang = (cols, rows, w, h, more = {}) => {
    const W = cols * w + (cols - 1) * SPACE, T = rows * h + (rows - 1) * SPACE; if (W > room2 || T > tall) return null;
    const at = clamp(mid, from + 3 + W / 2, to - 3 - W / 2); if (item && Math.abs(at - mid) > 4) return null; // off centre over furniture looks like a mistake
    const z = item ? floor + T / 2 : clamp(more.eye ?? EYE, floor + T / 2, place.top - T / 2), pieces = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pieces.push({ at: at + (c - (cols - 1) / 2) * (w + SPACE), z: z + ((rows - 1) / 2 - r) * (h + SPACE), w, h, ...(more.round ? { round: true } : {}) });
    return { pieces, W, T, z, at };
  };
  const best = (sizes, cols, rows, goal = target, edge = 2) => { for (const [w, h] of sizes) { const W = cols * (w + edge) + (cols - 1) * SPACE; if (W > goal * 1.08 || W < least) continue; const g = hang(cols, rows, w + edge, h + edge); if (g) return { ...g, print: [w, h] }; } return null; };
  const put = (g, score, o) => { if (g) out.push({ score, ...o, ...g, size: `${inch(g.W)} × ${inch(g.T)}` }); };
  const share = (g) => (item ? ` It spans ${Math.round(g.W / wide * 100)}% of the ${name}. Anywhere from 60 to 80% looks right.` : ` It leaves ${inch((to - from - g.W) / 2)} of wall free on each side.`);
  const lit = choice('lamps', room.set.lamps), stands = room.items.filter((i) => i.kind === 'nightstand').length, closet = room.openings.some((o) => o.kind === 'closet' && !o.plain), window = room.openings.find((o) => o.kind === 'window');
  if (!paper) {
    const lying = best(LYING, 1, 1), up = best(UPRIGHT, 1, 1), one = lying ?? up;
    if (one) put(one, bed ? 10 : lying ? 8 : 7, { id: 'one', kind: 'frame', name: one.W > 30 ? 'One large picture' : 'One picture', what: `One framed picture, ${one.print[0]} × ${one.print[1]}″ print`, shape: lying ? 'wide' : 'tall', why: `One large piece is calmer than several small ones.${share(one)}` });
    const two = best(UPRIGHT, 2, 1); if (two) put(two, wide < 44 && item ? 4 : 7.5, { id: 'two', kind: 'frame', name: 'A pair', what: `Two framed pictures, ${two.print[0]} × ${two.print[1]}″ prints`, shape: 'tall', why: `Two tall pieces make the ceiling look higher. Pick two that clearly belong together.${share(two)}` });
    const three = best(UPRIGHT, 3, 1); if (three) put(three, bed ? 8 : 6.5, { id: 'three', kind: 'frame', name: 'Three in a row', what: `Three framed pictures, ${three.print[0]} × ${three.print[1]}″ prints`, shape: 'tall', why: `A row follows the line of the ${item ? name : 'wall'}, and smaller frames cost less than one large one.${share(three)}` });
    const four = item ? null : best(UPRIGHT.slice(3), 3, 2) ?? best(UPRIGHT.slice(3), 2, 2); if (four) put(four, 7, { id: 'grid', kind: 'frame', name: 'A wall of frames', what: `${['', '', '', '', 'Four', '', 'Six'][four.pieces.length]} matching frames, ${four.print[0]} × ${four.print[1]}″ prints`, shape: 'tall', why: `Good for your own photos. Same frames, same spacing of ${SPACE}″, and it looks like one piece.${share(four)}` });
    const cloth = best([[56, 38], [48, 34], [42, 30], [36, 28], [28, 36], [22, 30]], 1, 1, target, 0); if (cloth) put(cloth, bed ? 9 : 6, { id: 'cloth', kind: 'cloth', name: 'Woven hanging', what: `A woven wall hanging on a wood rod, ${inch(cloth.W)} × ${inch(cloth.T)}`, shape: cloth.W > cloth.T ? 'wide' : 'tall', why: `Cloth softens the sound of the room and feels warmer than glass.${bed ? ' It weighs almost nothing, which is good over a pillow.' : ''}${share(cloth)}` });
  }
  if (!bed) {
    const size = ROUND.find((d) => d <= target * 1.05 && hang(1, 1, d, d)), disc = size && size >= least && hang(1, 1, size, size, { round: true });
    if (disc) put(disc, (item ? 9 : 5) - (closet ? 2.5 : 0), { id: 'mirror', kind: 'mirror', name: 'Round mirror', what: `A round mirror, ${inch(size)} across`, shape: 'round', why: `${item && ['low', 'wide', 'desk'].includes(item.kind) ? `Useful over a ${name}, and a circle softens all the straight edges.` : 'A circle softens all the straight edges.'}${window && (window.wall + 2) % 4 === place.wall ? ' It faces your window, so it gives you a second one by day.' : ''}${closet ? ' You may have enough mirror already if your closet doors are mirrored.' : ''}` });
    const long = !item && !base && [[26, 66], [22, 60], [18, 54]].map(([w, h]) => (w <= room2 ? { W: w, T: h, z: 5 + h / 2, at: mid, pieces: [{ at: mid, z: 5 + h / 2, w, h }] } : null)).find((g) => g && g.T + 5 < place.top); if (long) put(long, closet ? 3 : 6.8, { id: 'long', kind: 'mirror', name: 'Full-length mirror', what: `A tall mirror, ${inch(long.W)} × ${inch(long.T)}, starting 5″ off the floor`, shape: 'tall', why: `You see yourself head to toe, and the wall seems to open up.${closet ? ' Skip it if your closet doors are mirrored.' : ''}` });
  }
  if (bed ? !stands || lit.none : item && ['low', 'wide', 'desk'].includes(item.kind)) {
    const x = bed ? wide / 2 + 7 : Math.min(wide / 2 - 4, 26), z = bed ? Math.max(54, base + 14) : base + 26; if (mid - x - 5 > from && mid + x + 5 < to && z + 8 < place.top) out.push({ id: 'lights', kind: 'lights', name: 'Two wall lights', score: bed ? 9.5 : 5.5, what: 'Two plug-in wall lights with warm bulbs (2700K)', shape: 'pair', W: x * 2 + 9, T: 13, z, at: mid, size: `${inch(x * 2)} apart`, pieces: [-1, 1].map((k) => ({ at: mid + k * x, z, w: 9, h: 13 })), why: bed ? `You have no ${stands ? 'bedside lamps' : 'nightstands'}, so these give each of you a reading light without taking any floor. Plug-in ones need no electrician.` : `Light on both sides of the ${name} is kinder than light from above. Plug-in ones need no electrician.` });
  }
  if (!paper && (!item || !bed) && wide >= 30) {
    const w = [60, 48, 36, 30].find((v) => v <= target * 1.05 && v <= room2); const z = item ? base + 14 : Math.max(50, base + 8); if (w && w >= least && z + 26 < place.top) { const at = clamp(mid, from + 3 + w / 2, to - 3 - w / 2), n = w >= 48 ? 3 : 2, sizes = w < 36 ? [[12, 16], [9, 12]] : [[15, 21], [11, 14], [13, 17]].slice(0, n), sum = sizes.reduce((t, [a]) => t + a, 0), free = (w - 4 - sum) / (n - 1); let x = at - w / 2 + 2; put({ W: w, T: 23, z, at, pieces: [{ at, z, w, h: 1.6, ledge: true }, ...sizes.map(([a, b]) => { const q = { at: x + a / 2, z: z + 0.8 + b / 2, w: a, h: b, lean: true }; x += a + free; return q; })] }, 5.8, { id: 'ledge', kind: 'ledge', name: 'Picture ledge', what: `A shelf ${inch(w)} wide and 4″ deep, with ${n === 3 ? 'three' : 'two'} frames leaning on it`, shape: 'wide', why: 'Swap or move the pictures any time without new holes.' }); }
  }
  // On an empty stretch of a long wall what is spread over all of it comes first. Small sets, which would bunch up in one part of it, are left out.
  const all = paper ? [] : wallIdeas(room, place), spread = all.filter((o) => o.id !== 'gallery'), busy = all.filter((o) => o.id === 'gallery'), few = out.filter((o) => item || !spread.length || !['two', 'three', 'grid'].includes(o.id)).sort((a, b) => b.score - a.score).map(({ score, ...o }) => o);
  const n = item ? 2 : 0, m = item ? 3 : 2; return [...few.slice(0, n), ...spread, ...few.slice(n, m), ...busy, ...few.slice(m)];
}

/** How much wider and taller a frame makes a picture. */
export const FRAMED = 1.9;
/**
 * A picture or hanging of the person's own in a place, at its real size: an idea like the others, or { no } with the reason it doesn't fit.
 * Cloth may reach down behind the furniture. What is framed stays clear of it. `behind`: what hides its lower part.
 */
export function ownIdea(room, place, ref) {
  const m = mineOf(ref); if (!m || !place) return { no: 'There’s no place for it here.' };
  const { item, mid, from, to, base } = place, more = m.framed ? FRAMED : 0, W = m.w + more, T = m.h + more, most = room.size.h - 4, free = to - from + 1, name = item ? (item.kind === 'bed' ? 'headboard' : low(ITEMS[item.kind].name)) : 'furniture';
  if (W > free) return { no: `It’s too wide. This part of the wall is ${inch(free)}.` }; if (T > most - (m.cloth ? 2 : 0)) return { no: `It’s too tall. The room is ${feet(room.size.h)} high.` };
  const at = clamp(mid, from - 0.5 + W / 2, to + 0.5 - W / 2), usual = item?.kind === 'bed' ? 8 : item ? 7 : base ? 6 : 0; let z;
  if (item) { z = base + usual + T / 2; if (z + T / 2 > most) z = most - T / 2; } else z = clamp(EYE, Math.min(base + usual + T / 2, most - T / 2), Math.max(most - T / 2, 0));
  const bottom = z - T / 2, behind = base && bottom < base + 1; if (behind && !m.cloth) return { no: `It’s too tall to go over the ${name}. ${inch(Math.max(0, most - base - 2 - more))} fits.` };
  const what = `${m.cloth ? 'A hanging' : m.framed ? 'A framed picture' : 'A picture'} from your own image, ${sizeWords(m.w, m.h)}`;
  return { id: 'own', kind: 'own', name: m.cloth ? 'Your own hanging' : 'Your own picture', what, shape: Math.abs(W / T - 1) < 0.03 ? '' : W > T ? 'wide' : 'tall', W, T, z, at, size: sizeWords(m.w, m.h), pieces: [{ at, z, w: W, h: T, own: ref }], ...(behind ? { behind: name } : {}), why: 'You picked it, at its real size.' };
}
/** The numbers of the pieces of an idea that show a picture: those that an image of the person's own can go in. In the order someone facing the wall reads them. */
export const framesOf = (idea, wall) => (['frame', 'ledge'].includes(idea?.kind) ? idea.pieces.flatMap((p, n) => (p.ledge ? [] : [n])).sort((a, b) => { const [p, q] = [idea.pieces[a], idea.pieces[b]]; return Math.abs(p.at - q.at) > 2 ? (p.at - q.at) * (wall < 2 ? -1 : 1) : q.z - p.z; }) : []);
/** An idea with the person's own images in its frames, the first in the first frame. */
const filled = (idea, own, wall) => { if (!idea || !own?.some(Boolean)) return idea; const at = framesOf(idea, wall); return { ...idea, pieces: idea.pieces.map((p, n) => (own[at.indexOf(n)] ? { ...p, own: own[at.indexOf(n)] } : p)) }; };

/** How to put it up, in words with numbers: where its middle goes and how far it is from what is near. */
export function whereTo(room, place, idea) {
  if (idea.whole) {
    const L = wallLength(room, place.wall), from = (at) => (place.wall < 2 ? L - at : at), cols = [...new Set(idea.pieces.map((p) => p.at))].sort((a, b) => from(a) - from(b)), start = Math.min(...idea.pieces.map((p) => from(p.at) - p.w / 2));
    const out = [`Spread over ${feet(idea.W)} of the wall, starting ${feet(start)} from the left corner`, idea.line ? `Top edges ${inch(idea.line)} off the floor` : `Middles ${inch(idea.z)} off the floor`, `${inch(idea.gap ?? SPACE)} between frames`];
    return idea.line ? [...out, ...cols.map((at) => `${feet(from(at))} from the left corner: ${idea.pieces.filter((p) => p.at === at).map((p) => `${p.print.join(' × ')}″`).join(', then below it ')}`)] : [...out, `Middles ${list(cols.map((at) => feet(from(at))))} from the left corner`];
  }
  const out = [], bottom = Math.min(...idea.pieces.map((p) => p.z - p.h / 2)), L = wallLength(room, place.wall), left = place.wall < 2 ? L - idea.at : idea.at; // from the left, for someone facing the wall
  out.push(`Middle ${feet(left)} from the left corner${place.item && Math.abs(idea.at - place.mid) < 1 ? `, centered on the ${low(ITEMS[place.item.kind].name)}` : ''}`);
  if (idea.kind === 'ledge') out.push(`Shelf ${inch(idea.z)} off the floor`); else out.push(`${idea.pieces.length > 1 && idea.kind === 'lights' ? 'Middles' : 'Middle'} ${inch(idea.z)} off the floor${idea.behind ? `. Its lower part hangs behind the ${idea.behind}` : place.item && idea.kind !== 'lights' ? `, bottom edge ${inch(bottom - place.base)} above the ${place.item.kind === 'bed' ? 'headboard' : low(ITEMS[place.item.kind].name)}` : ''}`);
  if (idea.kind === 'frame' && idea.pieces.length > 1) out.push(`${SPACE}″ between frames`);
  return out;
}

/** The same in one line, for the panel. */
export function inShort(room, place, idea) {
  if (idea.whole) { const [a, b, c] = whereTo(room, place, idea); return `${a}. ${b}, ${c}`; }
  const it = place.item && Math.abs(idea.at - place.mid) < 1 ? low(ITEMS[place.item.kind].name) : null, z = Math.round(idea.z), under = Math.min(...idea.pieces.map((p) => p.z - p.h / 2)) - place.base;
  const side = `with ${idea.pieces.length > 1 ? 'the middle' : 'its middle'} ${whereTo(room, place, idea)[0].replace(/^Middle /, '').replace(/,.*/, '')}`;
  if (idea.kind === 'lights') return `One on each side of the ${low(ITEMS[place.item.kind].name)}, middles ${z}″ off the floor`;
  if (idea.kind === 'ledge') return `${it ? `Centered over the ${it}` : `On the free stretch, ${side}`}. Shelf ${z}″ off the floor`;
  if (idea.behind) return `${it ? `Centered over the ${it}` : `On the free stretch, ${side}`}. Its lower part hangs behind the ${idea.behind}`;
  return it ? `Centered over the ${it}, bottom edge ${Math.round(under)}″ above the ${place.item.kind === 'bed' ? 'headboard' : 'top'}. Middle ${z}″ off the floor` : `On the free stretch, ${side} and ${z}″ off the floor`;
}

/** What takes the place of a pick that no longer fits after furniture moves: the same, smaller. Never something larger. */
const ALIKE = { duo: 'two', row: 'three', gallery: 'grid' };
/** Whether a pick is for this place, on its own or as part of the wall. */
const covers = ({ place, idea }, q) => place.wall === q.wall && (Math.abs(place.mid - q.mid) < 1 || (!!idea?.whole && q.mid > idea.whole[0] && q.mid < idea.whole[1]));
/** Everything that hangs in the room now: [{ place, idea, scheme, pick }]. What no longer has room is left out. `idea` is null for a bed whose wall was picked to stay bare. */
function picked(room) { // a pick for a whole wall and one for a part of it do not go together: the first counts
  const out = [];
  for (const pick of room.hung ?? []) {
    const place = placeAt(room, pick.wall, pick.at), bare = pick.id === 'none' && place?.item?.kind === 'bed', ideas = place && !bare && pick.id !== 'own' ? hangIdeas(room, place) : [], mine = pick.id === 'own' && place ? ownIdea(room, place, pick.own?.[0]) : null, idea = mine ? (mine.no ? null : mine) : filled(ideas.find((i) => i.id === pick.id) ?? ideas.find((i) => i.id === ALIKE[pick.id]) ?? null, pick.own, pick.wall); if ((!idea && !bare) || out.some((o) => covers(o, place) || (idea?.whole && covers({ place, idea }, o.place)))) continue;
    const all = schemes(room); out.push({ place, idea, scheme: all.find((q) => q.id === pick.colors) ?? all[0], pick });
  }
  return out;
}
export const hanging = (room) => picked(room).filter((o) => o.idea);
/** What was picked for one place, or undefined. */
export const hungAt = (room, place) => picked(room).find((o) => covers(o, place));
/** Whether what was picked for the wall behind the bed takes the place of the picture that a look puts there. */
export const overBed = (room) => picked(room).some((o) => o.place.item?.kind === 'bed');
const CALLED = { frame: 'picture', mirror: 'mirror', cloth: 'wall hanging', lights: 'wall light', ledge: 'picture shelf' };
/** Whether the picture that comes with a look hangs over the bed: not where a window is, or something picked. */
export function lookArt(room) {
  const bed = room.items.find((i) => i.kind === 'bed');
  return !!bed && !choice('art', room.set.art).none && !overBed(room) && !(room.openings.some((o) => o.wall === bed.turn && o.kind === 'window'));
}
/** All that hangs on the walls, simply: [{ key, what, many, wall, at, W, T }], in the order of `hanging`. `key` stays the same when furniture moves. */
export function pictures(room) {
  const out = hanging(room).map(({ idea, pick }) => { const many = idea.pieces.length > 1 && idea.kind !== 'ledge'; return { key: `${pick.wall}.${pick.at}`, what: (idea.kind === 'own' && mineOf(idea.pieces[0].own).cloth ? 'wall hanging' : CALLED[idea.kind] ?? 'picture') + (many ? 's' : ''), many, wall: pick.wall, at: idea.at, W: idea.W, T: idea.T }; });
  if (lookArt(room)) { const bed = room.items.find((i) => i.kind === 'bed'); out.push({ key: 'bed', what: 'picture over the bed', many: false, wall: bed.turn, at: horizontal(bed.turn) ? bed.x : bed.y, W: Math.min(bed.w * 0.86, 62), T: 30 }); }
  return out;
}
/** The room's picks with this one for a place, or without any if `id` is null. `own`: images of the person's own for its frames, or for 'own' the one image. Left out, those there are stay, as far as there are frames for them. */
export function hangUp(room, place, id, colors, own) {
  const old = hungAt(room, place), all = id && id !== 'own' ? hangIdeas(room, place) : [], idea = all.find((i) => i.id === id), n = id === 'own' ? 1 : framesOf(idea).length, images = (own ?? old?.pick.own ?? []).slice(0, n), gone = picked(room).filter((o) => o === old || o.pick === old?.pick || (idea?.whole && covers({ place, idea }, o.place))).map((o) => o.pick), rest = (room.hung ?? []).filter((p) => !gone.includes(p));
  return id ? [...rest, { wall: place.wall, at: Math.round(place.mid), id, colors: colors ?? old?.pick.colors ?? 'match', ...(images.some(Boolean) ? { own: images } : {}) }] : rest;
}
/** How many other walls have something on them already. With two, one more would be too much. */
export function dressed(room, wall) {
  const on = new Set(hanging(room).map((o) => o.place.wall)), bed = room.items.find((i) => i.kind === 'bed'); if (bed && !overBed(room) && !choice('art', room.set.art).none) on.add(bed.turn);
  on.delete(wall); return on.size;
}
/** What a new room starts with, besides the picture over the bed: one calm piece on its emptiest wall. */
export function startWith(room) {
  const bed = room.items.find((i) => i.kind === 'bed')?.turn, all = [0, 1, 2, 3].filter((w) => w !== bed).flatMap((w) => places(room, w)).filter((p) => hangIdeas(room, p).length).sort((a, b) => !!a.item - !!b.item || (b.to - b.from) - (a.to - a.from));
  return all.length ? hangUp({ ...room, hung: [] }, all[0], hangIdeas(room, all[0])[0].id) : [];
}
/** Why nothing is suggested for a wall. */
export function bareWhy(room, wall, place) {
  if (place) return room.items.find((i) => i.kind === 'bed')?.turn === wall && choice('feature', room.set.feature).kind === 'paper' ? 'The wallpaper is already the picture here. Leave this wall bare.' : 'Too little height is left above what stands here. Leave it bare.';
  return veils(room, wall).length ? 'Curtains cover most of this wall. Leave the rest bare, so they stand out.' : 'There’s no free stretch here wide enough for anything. Leave it bare.';
}
