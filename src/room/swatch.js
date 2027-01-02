// Small pictures of looks and choices, drawn as SVG and CSS so they show at once.
import { choice, ownCover, SLOTS, woodOf } from './style.js';
import { mineOf } from './mine.js';
import { standing } from './wallart.js';
import { coverOn, footprint, isShut, oneByOne, onWall } from './plan.js';

const shade = (hex, k) => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('')}`;
const LEAVES = [[14, 10, 40], [22, 22, -30], [12, 34, 40], [24, 46, -30], [44, 8, -30], [36, 20, 40], [46, 32, -30], [34, 44, 40], [66, 12, 40], [76, 24, -30], [64, 36, 40], [96, 10, -30], [88, 22, 40], [98, 34, -30], [118, 12, 40], [126, 26, -30]];

function wallArt(f, wall) {
  if (f.kind === 'plain') return `<rect width="160" height="78" fill="${wall}"/>`;
  if (f.kind === 'panels') return `<rect width="160" height="78" fill="${wall}"/><g fill="none" stroke="${shade(wall, 0.86)}" stroke-width="1.5"><path d="M8 8h26v60H8zM42 8h62v60H42z"/></g>`;
  let s = `<rect width="160" height="78" fill="${f.c}"/>`;
  if (f.kind === 'planks') for (let x = 0; x < 116; x += 11) s += `<rect x="${x}" width="10.2" height="78" fill="${x / 11 % 3 === 1 ? f.c2 : shade(f.c, x / 11 % 2 ? 1.05 : 0.95)}"/>`;
  if (f.kind === 'slats') for (let x = 0; x < 116; x += 5) s += `<rect x="${x}" width="1.8" height="78" fill="#1d1713"/>`;
  if (f.kind === 'paper') {
    if (f.paper === 'vine' || f.paper === 'branches') { const k = f.paper === 'vine' ? 1 : 1.7; s += LEAVES.map(([x, y, a], i) => `<ellipse cx="${x}" cy="${y}" rx="${5 * k}" ry="${2 * k}" transform="rotate(${a - 60} ${x} ${y})" fill="${f.c2}"/>${i % 4 === 1 ? `<circle cx="${x + 7}" cy="${y - 4}" r="2.4" fill="${f.c3}"/>` : ''}`).join(''); }
    if (f.paper === 'arches') for (let y = 12; y < 80; y += 13) for (let x = 6; x < 116; x += 14) s += `<path d="M${x - 5} ${y}a5 5 0 0 1 10 0" fill="none" stroke="${f.c2}" stroke-width="1.4"/>`;
    if (f.paper === 'stripe') for (let x = 0; x < 116; x += 12) s += `<rect x="${x}" width="5" height="78" fill="${f.c2}" opacity=".45"/>`;
    if (f.paper === 'grass') for (let y = 1; y < 78; y += 3) s += `<rect y="${y}" width="160" height="1" fill="${f.c2}" opacity=".6"/>`;
  }
  return s;
}

/** What covers a window wall, seen from the front, `w` by `h` from x. */
function cover(o, x, w, h) {
  const { c, c2 } = o, box = (a, b, d, e, fill, more = '') => `<rect x="${a}" y="${b}" width="${d}" height="${e}" fill="${fill}"${more}/>`, folds = (a, b, y, e, f, per = 7) => { let s = box(a, y, b, e, f); for (let i = a + 2; i < a + b - 1; i += per) s += box(i, y, Math.min(3, a + b - i), e, shade(f, 0.84)); return s; };
  const n = Math.max(2, Math.round(w / 24)), each = (draw) => Array.from({ length: n }, (_, i) => draw(x + i * w / n, w / n, i)).join('');
  if (o.hang === 'twotone') return folds(x, w, 0, h * 0.76, c) + folds(x, w, h * 0.76, h * 0.24, c2);
  if (o.hang === 'layers') return folds(x, w, 0, h, c2, 4) + folds(x, w * 0.22, 0, h, c, 5) + folds(x + w * 0.78, w * 0.22, 0, h, c, 5);
  if (o.hang === 'cornice') return folds(x, w, 0, h, c) + box(x, 0, w, h * 0.17, shade(c, 1.04)) + box(x, h * 0.17, w, 1.4, shade(c, 0.72));
  if (o.hang === 'panel') return each((a, b, i) => box(a, 0, b, h, shade(c, i % 2 ? 0.93 : 1.02)) + box(a, h - 2.4, b, 2.4, '#5a3a29') + box(a, 0, 0.8, h, shade(c, 0.7)));
  if (o.hang === 'vane') { let s = box(x, 0, w, h, c); for (let i = x; i < x + w; i += 5) s += box(i, 0, 1.2, h, shade(c, 0.86)) + box(i + 1.2, 0, 1.2, h, shade(c, 0.94)); return s; }
  if (o.hang === 'slat') return each((a, b) => { let s = box(a, 0, b, h, shade(c, 0.45)); for (let i = a + 1; i < a + b - 1.5; i += 2.6) s += box(i, 0, 1.5, h, c); return s + box(a, 0, 1.6, h, shade(c, 0.9)) + box(a, 0, b, 2, c) + box(a, h - 2, b, 2, c); });
  if (o.hang === 'shoji') return each((a, b) => { let s = box(a, 0, b, h, '#f3ead6'); for (let i = 1; i < 3; i++) s += box(a + b * i / 3 - 0.4, 0, 0.8, h, c); for (let i = 1; i < 6; i++) s += box(a, h * i / 6, b, 0.8, c); return `${s}<rect x="${a + 0.9}" y=".9" width="${b - 1.8}" height="${h - 1.8}" fill="none" stroke="${c}" stroke-width="1.800"/>`; });
  if (o.hang === 'shutter') return each((a, b) => { let s = box(a, 0, b, h, c); for (let y = 4; y < h - 4; y += 3.4) if (Math.abs(y - h * 0.55) > 3) s += box(a + 2.4, y, b - 4.8, 1.2, shade(c, 0.8)); return s + box(a, 0, 0.7, h, shade(c, 0.62)); });
  return folds(x, w, 0, h, c) + (o.hang === 'glow' ? box(x, 0, w, h * 0.18, '#ffd9a0', ' opacity=".55"') : box(x, 1.5, w, 1.6, '#b98d4a'));
}
/** One way of covering a window wall, as a card. */
export const coverCard = (room, o) => `<svg viewBox="0 0 100 78" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="78" fill="${choice('walls', room.set.walls).c}"/>${cover(o, 6, 88, 68)}<rect y="68" width="100" height="10" fill="${choice('floor', room.set.floor).c}"/></svg>`;

/** One way of covering a single window or door, as a card. */
export function ownCard(room, o, { id, c, c2, c3 }) {
  const box = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`, door = o.kind === 'blocked', [x, y, w, h] = door ? [33, 9, 34, 59] : [24, 14, 52, 32], a = x - 3, b = w + 6, end = h + 4;
  let s = box(0, 0, 100, 78, choice('walls', room.set.walls).c) + box(0, 68, 100, 10, choice('floor', room.set.floor).c) + box(x - 2, y - 2, w + 4, door ? h + 2 : h + 4, '#f6f0e4') + box(x, y, w, h, door ? '#e4dccb' : '#3c4557');
  s += door ? `<path d="M38 14h10v20H38zM52 14h10v20H52zM38 39h10v24H38zM52 39h10v24H52z" fill="none" stroke="#c9bfab"/><circle cx="36" cy="41" r="1.300" fill="#a89c86"/>` : box(x + w / 2 - 0.7, y, 1.4, h, '#f6f0e4') + box(x, y + h / 2 - 0.7, w, 1.4, '#f6f0e4');
  if (id === 'drapes') { s += box(a - 2, 5, b + 4, 61.5, c); for (let i = a; i < a + b; i += 6) s += box(i, 5, 2.6, 61.5, shade(c, 0.84)); s += box(a - 4, 3.6, b + 8, 1.8, '#b98d4a'); }
  if (id === 'shade' || id === 'edge') { s += box(a, y - 3, b, end - (door ? 3 : 0), c); for (let i = y + 6; i < y + h - 2; i += 9) s += box(a, i, b, 0.8, shade(c, 0.88)); if (id === 'edge') s += box(a + 2.5, y - 3, 2.4, end - (door ? 3 : 0), c2) + box(a + b - 4.9, y - 3, 2.4, end - (door ? 3 : 0), c2); }
  if (id === 'shoji') { const t = end - (door ? 3 : 0), n = door ? 2 : 3; s += box(a, y - 3, b, t, '#f3ead6'); for (let i = 1; i < n * 2; i++) s += box(a + b * i / n / 2 - (i % 2 ? 0.4 : 1), y - 3, i % 2 ? 0.8 : 2, t, c); for (let i = 1; i < (door ? 6 : 3); i++) s += box(a, y - 3 + t * i / (door ? 6 : 3), b, 0.8, c); s += `<rect x="${a + 0.8}" y="${y - 2.2}" width="${b - 1.6}" height="${t - 1.6}" fill="none" stroke="${c}" stroke-width="1.800"/>`; }
  if (id === 'weave') { s += box(a, y - 3, b, 53, c); for (const [p, q, f] of [[2, 1.5, c3], [8, 1, c2], [11, 1, c2], [22, 2.5, c3], [25.5, 4, c2], [30.5, 2.5, c3], [40, 1, c2], [48, 5, c2]]) s += box(a, y - 3 + p, b, q, f); for (let i = a + 0.5; i < a + b; i += 2) s += box(i, y + 50, 1, 4, c); s += box(a - 3, y - 4.500, b + 6, 1.8, '#5a3a29'); }
  return `<svg viewBox="0 0 100 78" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${s}</svg>`;
}
export const ownDye = ({ c, c2, c3 }) => `background:${c2 ? `linear-gradient(90deg, ${c} 0 ${c3 ? 45 : 62}%, ${c2} 0 ${c3 ? 72 : 100}%${c3 ? `, ${c3} 0` : ''})` : stripes(c, 14)}`;

/** One kind of thing for a part of the room, as a card. */
export function kindCard(room, slot, o) {
  if (slot === 'curtains') return coverCard(room, o);
  const wall = choice('walls', room.set.walls).c, svg = (s) => `<svg viewBox="0 0 100 78" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${s}</svg>`, back = (c) => `<rect width="100" height="78" fill="${c}"/>`, no = '<path d="M34 23l32 32M66 23L34 55" stroke="#b4a898" stroke-width="3" stroke-linecap="round"/>';
  if (slot === 'feature') return svg(wallArt(o, wall));
  if (slot === 'bedding') return `<i class="as" style='${swatch(slot, o)}'></i>`;
  if (slot === 'rug') {
    const floor = back(choice('floor', room.set.floor).c), id = `k${o.id}`, dots = o.none ? '' : o.pattern === 'boucle' ? `<circle cx="2.5" cy="2.5" r="1.7" fill="${shade(o.c, 0.86)}"/>` : `<path d="M0 1.2h2.500M2.500 3.700h2.500" stroke="${shade(o.c, 0.76)}" stroke-width="1.300"/>`;
    if (o.none) return svg(floor + no);
    const at = o.round ? 'M50 8a31 31 0 1 0 .01 0z' : 'M10 12h80v54h-80z';
    return svg(`${o.pattern ? `<defs><pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse">${dots}</pattern></defs>` : ''}${floor}<path d="${at}" fill="${o.c}"/>${o.pattern ? `<path d="${at}" fill="url(#${id})"/>` : ''}${o.edge ? `<path d="M16 18h68v42h-68z" fill="none" stroke="${o.edge}" stroke-width="3"/>` : ''}`);
  }
  const stand = `<rect x="28" y="60" width="44" height="18" fill="${choice('wood', room.set.wood).c}"/>`, glow = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r * 1.7}" fill="#ffe2ae" opacity=".55"/><circle cx="${x}" cy="${y}" r="${r}" fill="#fff6e2" stroke="#e6cfa4"/>`, shaded = (x, y, a, b, h) => `<ellipse cx="${x}" cy="${y + h / 2}" rx="${b * 1.7}" ry="${h}" fill="#ffe2ae" opacity=".55"/><path d="M${x - a} ${y}h${a * 2}l${b - a} ${h}h${-b * 2}z" fill="#fff6e2" stroke="#e6cfa4"/>`;
  const lamp = { table: () => `${shaded(50, 14, 10, 14, 19)}<path d="M48.500 33h3q0 4 6 9 5 9-2 18h-11q-7-9-2-18 6-5 6-9z" fill="${o.c}"/>`, globe: () => `<rect x="45" y="56" width="10" height="4" fill="#b98d4a"/>${glow(50, 46, 11)}`, hang: () => `<path d="M50 0v27" stroke="#2a2724" stroke-width="1.200"/>${glow(50, 34, 9)}`, wall: () => `<path d="M50 30v14" stroke="#b98d4a" stroke-width="5"/>${shaded(50, 14, 8, 8, 20)}` }[o.kind];
  return svg(`${back(wall)}${lamp ? lamp() : no}${stand}`);
}

/** A layout seen from above, in the colors the room has in it. */
export function planCard(room, items, set) {
  const { w, d } = room.size, of = (k) => choice(k, set[k]), wood = of('wood').c, b = of('bedding'), r = (x, y, a, e, fill, more = '') => `<rect x="${x}" y="${y}" width="${a}" height="${e}" fill="${fill}"${more}/>`, line = ` stroke="${shade(wood, 0.6)}" stroke-width="1.5"`;
  let s = r(-5, -5, w + 10, d + 10, '#57463a') + r(0, 0, w, d, shade(of('floor').c, 1.12));
  for (const o of room.openings) { const p = onWall(room, o.wall, o.at, -5), q = onWall(room, o.wall, o.at + o.width, 0); s += r(Math.min(p[0], q[0]), d - Math.max(p[1], q[1]), Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), coverOn({ ...room, set }, o) ? ownCover(coverOn({ ...room, set }, o)).c ?? '#fffaf2' : (isShut({ ...room, set }, o) || o.kind === 'blocked') && !oneByOne({ ...room, set }, o.wall) ? of('curtains').c : o.kind === 'blocked' ? '#fffaf2' : { door: '#fffaf2', closet: '#cbb79c', window: '#a9c6d6' }[o.kind]); }
  for (const i of items) {
    const f = footprint(i), a = f.x1 - f.x0, e = f.y1 - f.y0, x = f.x0, y = d - f.y1; if (i.kind === 'table') { const up = i.turn % 2 === 0, W = i.w, D = i.d; s += `<g transform="translate(${x + a / 2} ${y + e / 2}) rotate(${up ? 0 : 90}) translate(${-W / 2} ${-D / 2})">${[W / 4, W * 3 / 4].map((u) => [1, D - 16].map((v) => r(u - 9, v, 18, 15, '#b99a78', ' rx="3"' + line)).join('')).join('')}${r(0, 12, W, D - 24, wood, ' rx="2"' + line)}</g>`; continue; }
    if (i.kind !== 'bed') { s += i.kind === 'plant' ? `<circle cx="${x + a / 2}" cy="${y + e / 2}" r="${a / 2}" fill="#7f9a6c"/>` : r(x, y, a, e, i.kind === 'petbed' ? '#e2d3bb' : ['chair', 'bench', 'sofa'].includes(i.kind) ? '#b99a78' : i.kind === 'lamp' ? '#ffe2b0' : woodOf(set, i).c, `${i.kind === 'petbed' ? ' rx="8"' : ' rx="1.5"'}${line}`); continue; }
    // Drawn with its head at the top, then turned to its wall.
    const W = i.w, D = i.d; s += `<g transform="translate(${x + a / 2} ${y + e / 2}) rotate(${[180, 90, 0, -90][i.turn]}) translate(${-W / 2} ${-D / 2})">${r(0, 0, W, D, '#f3ece0', line)}${r(0, 0, W, 5, wood)}${r(5, 8, W / 2 - 8, 15, b.front, ' rx="4"')}${r(W / 2 + 3, 8, W / 2 - 8, 15, b.front, ' rx="4"')}${r(0, 27, W, D - 27, b.c, ' rx="2"')}</g>`;
  }
  return `<svg viewBox="-9 -9 ${w + 18} ${d + 18}" aria-hidden="true">${s}</svg>`;
}

/** A look as a tiny room. */
export function lookCard(set) {
  const p = Object.fromEntries(Object.keys(SLOTS).map((k) => [k, choice(k, set[k])])), wall = p.walls.c, b = p.bedding;
  let s = wallArt(p.feature, wall);
  if (p.art.kind === 'moon') s += '<circle cx="73" cy="22" r="13" fill="#ffd9a0" opacity=".6"/><circle cx="73" cy="22" r="10.5" fill="#c79d66"/>';
  else if (!p.art.none) { const i = p.art.inks; s += `<rect x="51" y="9" width="44" height="25" fill="#8d6238"/><rect x="52.5" y="10.500" width="41" height="22" fill="${i[0]}"/>${p.art.three ? `<path d="M66 10v23M80 10v23" stroke="${wall}" stroke-width="3"/><path d="M59 30V16M73 30V16M87 30V16" stroke="${i[2]}" stroke-width="4" stroke-linecap="round"/>` : `<circle cx="82" cy="18" r="3.400" fill="${i[2]}"/><path d="M52.500 23q10-4 20 0t21-1v10.500h-41z" fill="${i[3]}"/><path d="M52.500 27.500q12-3 22 0t19-.5v5.500h-41z" fill="${i[5] ?? i[4]}"/>`}`; }
  s += cover(p.curtains, 116, 44, 80);
  s += `<rect y="78" width="160" height="32" fill="${p.floor.c}"/>`;
  if (!p.rug.none) s += `<path d="M18 96h112l12 14H4z" fill="${p.rug.c}"/>${p.rug.edge ? `<path d="M22 98.500h104l8 9.500H12z" fill="none" stroke="${p.rug.edge}" stroke-width="1.600"/>` : ''}`;
  s += `<rect x="42" y="44" width="62" height="24" rx="2" fill="${p.wood.c}"/><rect x="46" y="47" width="54" height="18" rx="2" fill="#cdbb9d"/>
  <rect x="48" y="52" width="23" height="13" rx="4" fill="${b.back}"/><rect x="75" y="52" width="23" height="13" rx="4" fill="${b.back}"/><rect x="50" y="57" width="21" height="11" rx="4" fill="${b.front}"/><rect x="75" y="57" width="21" height="11" rx="4" fill="${b.front}"/>
  <path d="M42 68h62l7 30q-38 5-76 0z" fill="${b.c}"/>`;
  if (b.pattern === 'plaid' || b.pattern === 'stripes' || b.pattern === 'ticking') s += `<path d="M53 68l-5 31M66 68l-2 32M80 68l2 32M93 68l5 31" stroke="${b.c2}" stroke-width="${b.pattern === 'ticking' ? 1.4 : 5}" opacity=".85"/>`;
  if (b.pattern === 'plaid') s += `<path d="M41 76h64M39 88h69" stroke="${b.c2}" stroke-width="5" opacity=".5"/>`;
  if (b.pattern === 'sprigs') s += [[50, 78], [64, 88], [76, 76], [90, 86], [58, 95], [98, 95]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="4" ry="1.600" fill="${b.c2}"/><circle cx="${x + 4}" cy="${y - 1}" r="1.500" fill="${b.c3}"/>`).join('');
  const l = p.lamps; if (!l.none) for (const x of [30, 112]) s += l.kind === 'table' ? `<circle cx="${x}" cy="50" r="13" fill="#ffe2b0" opacity=".45"/><path d="M${x - 5} 44h10l2 9h-14z" fill="#fff1d6"/><ellipse cx="${x}" cy="59" rx="4" ry="6" fill="${l.c}"/>` : `<circle cx="${x}" cy="${l.kind === 'globe' ? 59 : 38}" r="12" fill="#ffe2b0" opacity=".45"/><circle cx="${x}" cy="${l.kind === 'globe' ? 59 : 38}" r="4.500" fill="#fff4de"/>${l.kind === 'hang' ? `<path d="M${x} 0v34" stroke="#2a2320" stroke-width=".8"/>` : ''}`;
  for (const x of [22, 104]) s += `<rect x="${x + (x > 60 ? 2 : 0)}" y="65" width="15" height="16" rx="1" fill="${p.wood.c}"/>`;
  return `<svg viewBox="0 0 160 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${s}</svg>`;
}

/** A place on a wall seen from the front, with an idea hanging there: wall, floor, what stands below, and the pieces, all to scale. */
export function wallCard(room, place, idea, colors) {
  const { h } = room.size, wall = choice('walls', room.set.walls).c, wood = choice('wood', room.set.wood).c, W = Math.max(h * 1.45, (idea?.W ?? 0) + 24), tall = W / 1.45, mid = idea?.at ?? place.mid, x = (at) => (place.wall < 2 ? mid - at : at - mid) + W / 2; // seen facing the wall
  let s = `<rect y="${h - tall}" width="${W}" height="${tall}" fill="${wall}"/><rect y="${h - 5}" width="${W}" height="5" fill="${shade(wall, 0.72)}"/>`;
  for (const { i, a: p, b: q } of standing(room, place.wall)) { if (i.kind === 'tv') continue; const w = q - p, a = x((p + q) / 2) - w / 2; s += `<rect x="${a}" y="${h - i.h}" width="${w}" height="${i.h}" rx="1.500" fill="${['petbed', 'chair', 'plant', 'lamp'].includes(i.kind) ? shade(wall, 0.84) : woodOf(room.set, i).c}"/>${i.kind === 'bed' ? `<rect x="${a + 2}" y="${h - i.h + 12}" width="${w - 4}" height="${i.h - 14}" rx="4" fill="${choice('bedding', room.set.bedding).c}"/>` : ''}`; }
  for (const [n, p] of (idea?.pieces ?? []).entries()) {
    const a = x(p.at) - p.w / 2, y = h - p.z - p.h / 2, c = (k) => colors[k % colors.length], box = (g, fill) => `<rect x="${a + g}" y="${y + g}" width="${p.w - 2 * g}" height="${p.h - 2 * g}" fill="${fill}"/>`;
    const m = mineOf(p.own); if (m) { const g = idea.kind === 'own' ? 1 : Math.min(p.w, p.h) * 0.1; s += idea.kind === 'own' && !m.framed ? box(0, m.c) : `${box(0, '#8d6238')}${box(1.2, '#f3eee3')}${box(g, m.c)}`; continue; }
    if (p.ledge) s += `<rect x="${a}" y="${y}" width="${p.w}" height="2.500" fill="${wood}"/>`;
    else if (p.round) s += `<circle cx="${a + p.w / 2}" cy="${y + p.h / 2}" r="${p.w / 2 - 0.7}" fill="#dfe6e8" stroke="#b98d4a" stroke-width="1.800"/><path d="M${a + p.w * 0.3} ${y + p.h * 0.62}l${p.w * 0.3}-${p.h * 0.3}" stroke="#fff" stroke-width="2"/>`;
    else if (idea.kind === 'mirror') s += `${box(0, '#b98d4a')}${box(1.5, '#dfe6e8')}<path d="M${a + p.w * 0.25} ${y + p.h * 0.5}l${p.w * 0.45}-${p.w * 0.45}" stroke="#fff" stroke-width="2"/>`;
    else if (idea.kind === 'lights') s += `<circle cx="${a + p.w / 2}" cy="${y + 4}" r="13" fill="#ffe2b0" opacity=".5"/><path d="M${a + 2.5} ${y}h4l1.500 7h-7z" fill="#fff1d6"/><path d="M${a + 4.5} ${y + 7}v6" stroke="#b98d4a" stroke-width="1.500"/>`;
    else if (idea.kind === 'cloth') s += `${[[0, 0.3, 0], [0.3, 0.36, 2], [0.36, 0.62, 1], [0.62, 0.68, 2], [0.68, 0.86, 0]].map(([f, t, k]) => `<rect x="${a + 1.5}" y="${y + p.h * f}" width="${p.w - 3}" height="${p.h * (t - f) + 0.2}" fill="${c(k)}"/>`).join('')}<path d="M${a + 2} ${y + p.h * 0.93}h${p.w - 4}" stroke="${c(0)}" stroke-width="${p.h * 0.14}" stroke-dasharray="1.100 .7"/><path d="M${a} ${y}h${p.w}" stroke="${wood}" stroke-width="1.500"/>`;
    else { const g = Math.min(p.w, p.h) * 0.16; s += `${box(0, '#8d6238')}${box(1.2, '#f3eee3')}${box(g, c(n))}<rect x="${a + g}" y="${y + p.h * 0.52}" width="${p.w - 2 * g}" height="${p.h * 0.48 - g}" fill="${c(n + 1)}"/><circle cx="${a + p.w * 0.6}" cy="${y + p.h * 0.45}" r="${Math.min(p.w, p.h) * 0.13}" fill="${c(n + 2)}"/>`; }
  }
  return `<svg viewBox="0 ${h - tall} ${W} ${tall}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${s}</svg>`;
}

const stripes = (c, w = 9) => `repeating-linear-gradient(90deg, ${shade(c, 0.82)} 0, ${c} ${w * 0.45}px, ${shade(c, 1.08)} ${w * 0.6}px, ${shade(c, 0.82)} ${w}px)`;
/** The background of a choice's button. */
export function swatch(slot, o) {
  if (o.none) return 'background:linear-gradient(135deg, transparent 48.500%, #b4a898 48.500% 51.500%, transparent 51.500%), #f4ecdf';
  if (slot === 'feature') return `background:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 78 78">${wallArt(o, '#e6d8c0')}</svg>`)}") center/cover`;
  if (slot === 'curtains' && o.fabric === 'wood') return `background:repeating-linear-gradient(90deg, ${o.c} 0 9px, ${shade(o.c, 0.8)} 9px 11px)`;
  if (slot === 'curtains' && o.hang === 'twotone') return `background:linear-gradient(transparent 68%, ${o.c2} 68%), ${stripes(o.c, 14)}`;
  if (slot === 'curtains') return `background:${o.hang === 'glow' ? 'linear-gradient(#ffe3b3cc, transparent 45%), ' : ''}${stripes(o.c, 14)}`;
  if (slot === 'wood' || (slot === 'floor' && !o.carpet)) return `background:repeating-linear-gradient(${slot === 'floor' ? 0 : 90}deg, ${o.c} 0 11px, ${o.c2} 11px 12px, ${shade(o.c, 0.93)} 12px 23px, ${o.c2} 23px 24px)`;
  if (slot === 'bedding') {
    const base = o.pattern === 'stripes' ? `repeating-linear-gradient(90deg, ${o.c2} 0 9px, ${o.c} 9px 18px)` : o.pattern === 'ticking' ? `repeating-linear-gradient(90deg, ${o.c2} 0 2px, ${o.c} 2px 9px)`
      : o.pattern === 'plaid' ? `repeating-linear-gradient(90deg, ${o.c2}99 0 9px, transparent 9px 22px), repeating-linear-gradient(${o.c2}99 0 9px, transparent 9px 22px), linear-gradient(${o.c}, ${o.c})`
        : o.pattern === 'sprigs' ? `radial-gradient(circle at 30% 35%, ${o.c2} 0 5px, transparent 6px), radial-gradient(circle at 70% 70%, ${o.c3} 0 4px, transparent 5px), linear-gradient(${o.c}, ${o.c})`
          : o.pattern === 'quilt' ? `repeating-linear-gradient(45deg, transparent 0 11px, ${shade(o.c, 0.86)} 11px 12px), repeating-linear-gradient(-45deg, transparent 0 11px, ${shade(o.c, 0.86)} 11px 12px), linear-gradient(${o.c}, ${o.c})` : `linear-gradient(${o.c}, ${o.c})`;
    return `background:linear-gradient(90deg, ${o.back} 50%, ${o.front} 50%) top/100% 34% no-repeat, ${base}`;
  }
  if (slot === 'rug' && o.edge) return `background:${o.c};box-shadow:inset 0 0 0 7px ${o.c}, inset 0 0 0 11px ${o.edge}`;
  if (slot === 'art') return o.kind === 'moon' ? 'background:radial-gradient(circle, #c79d66 38%, #ffd9a0 42%, #5a4032 64%)' : `background:linear-gradient(${o.inks[0]} 0 38%, ${o.inks[3]} 38% 56%, ${o.inks[4]} 56% 74%, ${o.inks[5] ?? o.inks[4]} 74%)`;
  if (slot === 'lamps') return `background:radial-gradient(circle at 50% 34%, #fff6e2 24%, #ffe2ae 27%, transparent 52%), linear-gradient(${shade(o.c, 0.9)}, ${o.c})`;
  if (slot === 'light') return o.kind === 'woven' ? `background:repeating-conic-gradient(${o.c} 0 25%, ${shade(o.c, 0.72)} 0 50%) 0 0/10px 10px` : `background:radial-gradient(circle, #fffaf0 40%, ${o.c} 72%)`;
  if (o.match) return 'background:linear-gradient(135deg, #8b6a51 50%, #a9b097 50%)';
  return `background:${o.c}`;
}

/** A piece of furniture from the front, as it is and as a model: what there is to pick from. `m`: the model, or null for the plain one. */
export function standCard(set, item, m) {
  const c = m ? choice('wood', m.wood).c : woodOf({ ...set }, { ...item, style: undefined }).c, k = '#cfc8bd', line = `fill="none" stroke="${shade(c, c > '#555555' ? 0.75 : 2.1)}" stroke-width=".8"`, r = (x, y, w, h, more) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${more}/>`, dot = (x, y) => `<circle cx="${x}" cy="${y}" r="1.800" fill="${k}"/>`, full = `fill="${c}"`;
  const plain = `${r(25, 15, 50, 4, full)}${r(26.5, 18, 47, 42, full)}${r(28, 58, 4, 9, full)}${r(68, 58, 4, 9, full)}${r(29, 22, 42, 16, line)}${r(29, 41, 42, 16, line)}${dot(50, 30)}${dot(50, 49)}`;
  const door = `${r(26, 11, 48, 2.5, full)}${r(28.500, 13, 43, 47, full)}<path d="M28.500 59v9h2.500q.3-5 2-8zM71.500 59v9h-2.500q-.3-5-2-8z" ${full}/>${r(32, 15.5, 36, 14, line)}${r(32, 32.5, 36, 25, line)}${r(36, 36.5, 28, 17, line)}${dot(50, 22.5)}${dot(34, 45)}`;
  return `<svg viewBox="0 0 100 78" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="78" fill="#efe6d6"/><rect y="66" width="100" height="12" fill="#dccbb0"/>${m ? door : plain}</svg>`;
}
