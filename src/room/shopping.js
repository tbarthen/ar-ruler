// What a look takes to do for real, with sizes worked out from the room. Shopping words only: no shop is favoured.
import { choice } from './style.js';
import { hanging, named, overBed } from './wallart.js';
import { BEDS, curtainOn, feet, ITEMS, rugPlace, wallLength } from './plan.js';

const upTo = (list, v) => list.find((n) => n >= v) ?? list.at(-1);
export function shopping(room) {
  const { size, openings, items, set } = room, p = (k) => choice(k, set[k]), out = [], have = new Set(room.keep ?? []), add = (what, size2, find) => out.push({ what, size: size2, find });
  if (set.walls === room.now?.walls) have.add('walls'); // already that color
  const bed = items.find((i) => i.kind === 'bed'), head = bed?.turn ?? 0, holes = (k) => openings.filter((o) => k === undefined || o.wall === k).reduce((t, o) => t + o.width * (o.top - o.bottom), 0) / 144;
  const wall = (k) => wallLength(room, k) * size.h / 144, f = p('feature'), special = bed && f.kind !== 'plain' && f.kind !== 'panels';
  const area = [0, 1, 2, 3].reduce((t, k) => t + (special && k === head ? 0 : wall(k) - holes(k)), 0), gallons = Math.ceil(area * 2 / 375);
  if (!have.has('walls')) add(`Wall paint: ${p('walls').name}`, `${gallons} gallon${gallons > 1 ? 's' : ''} for two coats on ${Math.round(area)} sq ft`, `${p('walls').name} matte interior wall paint`);
  if (have.has('feature')) { /* nothing to buy */ } else if (special) {
    const own = Math.max(0, wall(head) - holes(head)), rolls = Math.ceil(own * 1.15 / 28);
    if (f.kind === 'paper') add(`Wallpaper: ${f.name}`, `${rolls} rolls of 28 sq ft, for the wall behind the bed (${feet(wallLength(room, head))} wide)`, `${f.name} wallpaper`);
    else if (f.kind === 'lime') add(`Paint behind the bed: ${f.name}`, `${Math.ceil(own * 2 / 375)} gallon for ${Math.round(own)} sq ft`, `${f.name} limewash paint`);
    else add(`Wall behind the bed: ${f.name}`, `${Math.round(own * 1.1)} sq ft of boards`, `${f.name} wall panels wood`);
  } else if (f.kind === 'panels') add('Wall moulding', `About ${feet(wallLength(room, head) * 4)} of strips for the wall behind the bed`, 'picture frame wall moulding kit');
  const cu = p('curtains');
  for (let k = 0; k < 4; k++) {
    const c = curtainOn(room, k); if (!c || have.has('curtains')) continue;
    const wide = c.to - c.from, long = upTo([63, 72, 84, 90, 96, 108, 120, 144], size.h - 9), panels = Math.ceil(wide * 2 / 52 / 2) * 2;
    add(`Curtains: ${cu.name}`, `${panels} panels, each 52″ wide and ${long}″ long, blackout lined. Hem to ${Math.round(size.h - 8.5)}″`, `${cu.name} blackout curtains ${long} inch`);
    if (cu.hang === 'glow') add('Hidden light and track above the curtains', `${feet(wide)} of ceiling track and warm white LED strip`, 'ceiling curtain track and warm white led strip'); else add('Curtain rod', `${feet(wide)} long, with rings`, `${Math.round(wide)} inch curtain rod with rings`);
  }
  const r = p('rug'); if (!r.none && bed && !have.has('rug')) { const place = rugPlace(room), fit = place.name; add(`Rug: ${r.name}`, r.round ? `Round, about ${feet(Math.min(place.w, place.y1 - place.y0))} across` : `${fit}, long side across the bed`, `${r.name} rug ${r.round ? 'round' : fit.replace(/′/g, '').replace('×', 'x')}`); }
  const b = p('bedding'); if (bed && !have.has('bedding')) add(`Bedding: ${b.name}`, `${BEDS[bed.bed].name} duvet cover and pillow covers`, `${b.name} duvet cover ${BEDS[bed.bed].name}`);
  const l = p('lamps'), stands = items.filter((i) => i.kind === 'nightstand').length; if (!l.none && stands && !have.has('lamps')) add(`Bedside lamps: ${l.name}`, `${stands}, with warm bulbs (2700K)`, `${l.name} bedside lamp`);
  const c = p('light'); if (!c.none && !have.has('light')) add(`Ceiling light: ${c.name}`, c.r ? `About ${c.r * 2}″ across` : 'About 18″ across', `${c.name} ceiling light`);
  const a = p('art'); if (!a.none && bed && !have.has('art') && !overBed(room)) add(`Over the bed: ${a.name}`, a.three ? 'Three, each about 18″ × 26″' : a.kind === 'moon' ? `About ${Math.round(Math.min(34, bed.w * 0.54))}″ across` : `About ${Math.round(Math.min(bed.w * 0.86, 62))}″ wide`, `${a.name} wall art`);
  for (const { idea, scheme, place } of hanging(room)) {
    const n = named(scheme.colors), sizes = Object.entries(idea.pieces.reduce((t, p) => { if (p.print) { const k = p.print.join(' × '); t[k] = (t[k] ?? 0) + 1; } return t; }, {})), over = idea.whole ? 'across the wall' : place.item ? `over the ${ITEMS[place.item.kind].name.toLowerCase()}` : 'on the free wall';
    add(`${idea.name} ${over}`, `${idea.what}${idea.id === 'gallery' ? `: ${sizes.map(([k, c]) => `${c} of ${k}″`).join(', ')}` : ''}${['mirror', 'lights'].includes(idea.kind) ? '' : `. Colors: ${n.toLowerCase()}`}`, idea.kind === 'lights' ? 'plug-in wall sconce set of 2' : idea.kind === 'mirror' ? idea.what.replace(/, starting.*/, '') : idea.kind === 'cloth' ? `woven wall hanging ${idea.size}` : idea.kind === 'ledge' ? `picture ledge shelf ${Math.round(idea.W)} inch` : idea.id === 'gallery' ? `gallery wall frame set of ${idea.pieces.length}` : `framed wall art ${sizes[0]?.[0] ?? idea.what.match(/\d+ × \d+/)[0]} ${idea.pieces.length > 1 ? `set of ${idea.pieces.length} ` : ''}${n}`);
  }
  return out;
}
