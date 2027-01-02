// What a look takes to do for real, with sizes worked out from the room. Shopping words only: no shop is favoured.
import { choice, ownCover, ownWords } from './style.js';
import { colorName } from './colors.js';
import { hanging, named, overBed } from './wallart.js';
import { mineOf } from './mine.js';
import { BEDS, coverOn, coverSpan, coverStays, curtainOn, feet, gapsRound, ITEMS, modelOf, MODELS, rugPlace, wallLength } from './plan.js';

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
    const screens = (each) => { const n = Math.max(3, Math.round(wide / each)); return `${n} panels, each about ${Math.ceil(wide / n + 1)}″ wide and ${Math.floor(size.h - 2)}″ tall, on a ceiling track ${feet(wide)} long`; };
    const special2 = {
      panel: () => add(`Window wall: ${cu.name}`, `${screens(25)}. Ask for a blackout lining`, 'custom sliding panel track blinds woven fabric blackout'),
      vane: () => add(`Window wall: ${cu.name}`, `${feet(wide)} wide and ${Math.floor(size.h - 2)}″ tall. Ask for the room-darkening fabric`, 'vertical sheer shades fabric vanes room darkening'),
      slat: () => add(`Window wall: ${cu.name}`, `${screens(34)}. Made to order, with a blackout backing`, 'custom sliding wood slat screen ceiling track'),
      shoji: () => add(`Window wall: ${cu.name}`, `${screens(35)}. Made to order`, 'custom sliding shoji screens ceiling track'),
      shutter: () => add(`Window wall: ${cu.name}`, `${Math.max(2, 2 * Math.round(wide / 46))} panels to cover ${feet(wide)}, ${Math.floor(size.h - 6)}″ tall, on a folding track`, 'custom full height plantation shutters bifold track'),
    }[cu.hang]; if (special2) { special2(); if (cu.hang === 'shoji') add('Blackout shade behind the screens', `For the ${Math.round(openings.find((o) => o.wall === k && o.kind === 'window').width)}″ window`, 'inside mount blackout roller shade'); continue; }
    if (cu.hang === 'layers') { add('Sheer curtains', `${feet(wide)} of wall, ${long}″ long, twice as wide for folds`, `sheer linen curtains ${long} inch`); add(`Side drapes: ${colorName(cu.c)}`, `2 to 4 panels, each 52″ wide and ${long}″ long`, `${colorName(cu.c)} linen curtains ${long} inch`); add('Blackout shade behind the sheer', `For the ${Math.round(openings.find((o) => o.wall === k && o.kind === 'window').width)}″ window`, 'inside mount blackout roller shade'); add('Double curtain rod', `${feet(wide)} long`, `${Math.round(wide)} inch double curtain rod`); continue; }
    if (cu.hang === 'cornice') add('Padded cornice', `${feet(wide)} long, 15″ tall and 8″ deep, in the same fabric`, 'custom upholstered window cornice');
    add(`Curtains: ${cu.name}`, `${panels} panels, each 52″ wide and ${long}″ long, blackout lined. Hem to ${Math.round(size.h - 8.5)}″`, `${cu.name} blackout curtains ${long} inch`);
    if (cu.hang === 'glow') add('Hidden light and track above the curtains', `${feet(wide)} of ceiling track and warm white LED strip`, 'ceiling curtain track and warm white led strip'); else if (cu.hang === 'cornice') add('Curtain track', `${feet(wide)}, hidden in the cornice`, 'ceiling curtain track'); else add('Curtain rod', `${feet(wide)} long, with rings`, `${Math.round(wide)} inch curtain rod with rings`);
  }
  if (!have.has('curtains')) for (const o of openings) {
    if (coverStays(room, o)) continue;
    const z = coverSpan(room, o); if (!z) continue; const id = coverOn(room, o), q = ownCover(id), wide = Math.round(z.to - z.from), tall = Math.round(z.hi - z.lo), what = o.kind === 'window' ? 'window' : 'unused door', color = colorName(q.c), name = `${ownWords(id)}, for the ${what}`;
    if (q.mine && o.kind === 'window') { add('Your own window covering', `${wide}″ wide and ${tall}″ long, mounted over the trim`, `window shade ${wide} x ${tall} inches outside mount`); continue; }
    if (q.mine) { add(name, `${wide}″ wide and ${tall}″ long, on a rod about ${wide + 2}″ long`, `tapestry wall hanging ${wide} x ${tall} inches`); continue; }
    if (q.kind.id === 'drapes') { const long = upTo([63, 72, 84, 90, 96, 108, 120, 144], z.hi - 2); add(name, `2 panels, each about ${Math.ceil(wide * 2 / 2 / 10) * 10}″ wide and ${long}″ long. Hem to ${Math.round(z.hi - 2)}″`, `${color} ${q.fabric} curtains ${long} inch`); add(`Curtain rod for the ${what}`, `${wide}″ long, with rings, ${Math.round(z.hi)}″ up`, `${wide} inch curtain rod with rings`); }
    else if (q.kind.id === 'weave') add(name, `About ${wide}″ wide and ${tall}″ long, on a rod ${wide + 2}″ long`, `large woven wall hanging ${wide} inch wide`);
    else add(name, `${wide}″ wide and ${tall}″ tall, mounted outside the trim${o.kind === 'window' ? '' : '. Set it about 3½″ off the wall, so it clears the knob'}`, q.kind.id === 'shoji' ? `custom shoji ${what === 'window' ? 'window' : 'door'} panels` : `custom flat roman shade ${color} linen${q.c2 ? ' with border' : ''} outside mount`);
  }
  for (const [k, m] of Object.entries(MODELS)) { const n = items.filter((i) => i.style === k).length; if (n) add(`${ITEMS[m.kind].name}: ${m.name}, ${choice('wood', m.wood).name.toLowerCase()}`, `${n}, each ${m.w}″ wide, ${m.d}″ deep and ${m.h}″ tall`, `${m.name} ${ITEMS[m.kind].name.toLowerCase()} ${m.wood}`); }
  const r = p('rug'); if (r.mine && !have.has('rug')) { const { name, fits } = rugPlace(room); add('Your own rug', `${name}${fits ? '' : '. Too large for this floor'}`, `rug ${name.replace(/[′″]/g, '').replace('×', 'x')}`); } else if (!r.none && bed && !have.has('rug')) { const place = rugPlace(room), fit = place.name; add(`Rug: ${r.name}`, r.round ? `Round, about ${feet(Math.min(place.w, place.y1 - place.y0))} across` : `${fit}, long side across the bed`, `${r.name} rug ${r.round ? 'round' : fit.replace(/′/g, '').replace('×', 'x')}`); }
  const b = p('bedding'); if (bed && !have.has('bedding')) add(`Bedding: ${b.name}`, `${BEDS[bed.bed].name} duvet cover and pillow covers`, `${b.name} duvet cover ${BEDS[bed.bed].name}`);
  const l = p('lamps'), stands = items.filter((i) => i.kind === 'nightstand').length; if (!l.none && stands && !have.has('lamps')) add(`Bedside lamps: ${l.name}`, `${stands}, with warm bulbs (2700K)`, `${l.name} bedside lamp`);
  const c = p('light'); if (!c.none && !have.has('light')) add(`Ceiling light: ${c.name}`, c.r ? `About ${c.r * 2}″ across` : 'About 18″ across', `${c.name} ceiling light`);
  const a = p('art'); if (!a.none && bed && !have.has('art') && !overBed(room)) add(`Over the bed: ${a.name}`, a.three ? 'Three, each about 18″ × 26″' : a.kind === 'moon' ? `About ${Math.round(Math.min(34, bed.w * 0.54))}″ across` : `About ${Math.round(Math.min(bed.w * 0.86, 62))}″ wide`, `${a.name} wall art`);
  for (const { idea, scheme, place } of hanging(room)) {
    if (idea.kind === 'own') { const { cloth, w, h } = mineOf(idea.pieces[0].own); add(`${idea.name} ${place.item ? `over the ${ITEMS[place.item.kind].name.toLowerCase()}` : 'on the free wall'}`, idea.what, cloth ? `tapestry wall hanging ${w} x ${h} inches` : `picture frame ${w} x ${h} inches`); continue; }
    const own = idea.pieces.filter((p) => p.own).length;
    const n = named(scheme.colors), sizes = Object.entries(idea.pieces.reduce((t, p) => { if (p.print) { const k = p.print.join(' × '); t[k] = (t[k] ?? 0) + 1; } return t; }, {})), over = idea.whole ? 'across the wall' : place.item ? `over the ${ITEMS[place.item.kind].name.toLowerCase()}` : 'on the free wall';
    add(`${idea.name} ${over}`, `${idea.what}${idea.id === 'gallery' ? `: ${sizes.map(([k, c]) => `${c} of ${k}″`).join(', ')}` : ''}${['mirror', 'lights'].includes(idea.kind) ? '' : own ? `, ${own} with ${own > 1 ? 'images' : 'an image'} of your own` : `. Colors: ${n.toLowerCase()}`}`, idea.kind === 'lights' ? 'plug-in wall sconce set of 2' : idea.kind === 'mirror' ? idea.what.replace(/, starting.*/, '') : idea.kind === 'cloth' ? `woven wall hanging ${idea.size}` : idea.kind === 'ledge' ? `picture ledge shelf ${Math.round(idea.W)} inch` : idea.id === 'gallery' ? `gallery wall frame set of ${idea.pieces.length}` : `framed wall art ${sizes[0]?.[0] ?? idea.what.match(/\d+ × \d+/)[0]} ${idea.pieces.length > 1 ? `set of ${idea.pieces.length} ` : ''}${n}`);
  }
  return out;
}

/** What a thing to buy has to fit into, for Claude: the furniture's sizes, the free floor round each piece, the windows and doors, and the sizes on the shopping list. Inches. */
export function fitFacts(room) {
  const n = (v) => +v.toFixed(1), name = (i) => ITEMS[i.kind].name.toLowerCase(), sides = (i) => {
    const gaps = gapsRound(room, i), free = (side) => { const g = gaps.find((q) => q.side === side % 4), to = g?.to && room.items.find((q) => q.id === g.to); return g ? `${n(g.n)} to the ${to ? name(to) : 'wall or curtain'}` : 'under 7'; };
    return `free floor to its left ${free(i.turn + 1)}, to its right ${free(i.turn + 3)}, in front ${free(i.turn + 2)}${i.kind === 'bed' && room.items.some((q) => q.kind === 'nightstand') ? ' (as if the nightstands weren’t there)' : ''}`;
  };
  const list = shopping(room);
  return `Sizes in inches, for anything to buy. Left and right are as seen from in front of a piece.
${room.items.map((i) => `- ${ITEMS[i.kind].name}${i.bed ? ` (${BEDS[i.bed].name} mattress; the size is the whole frame)` : ''}: ${n(i.w)} wide, ${n(i.d)} deep, ${n(i.h)} high${i.real || modelOf(i) ? '' : ' (a usual size, not measured)'}${i.kind === 'tv' ? '' : `; ${sides(i)}`}`).join('\n')}
${room.openings.map((o) => `- ${{ window: 'Window', closet: 'Closet', blocked: 'Door never used' }[o.kind] ?? 'Door'}: ${n(o.width)} wide, ${n(o.top - o.bottom)} high${o.bottom > 0 ? `, ${n(o.bottom)} above the floor` : ''}`).join('\n')}${list.length ? `
Sizes the app worked out for this design:
${list.map((l) => `- ${l.what}: ${l.size}`).join('\n')}` : ''}`;
}
