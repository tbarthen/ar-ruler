// Advice on one thing in the room, worked out from this room: its sizes, what stands near, and the colors in use.
// Every tip must hold a number or a name from the room. If there is nothing of that kind to say, it says nothing.
import { BEDS, curtainOn, feet, footprint, gapBeside, horizontal, ITEMS, keepClear, openDrawers, overlap, rugPlace, STAND, WALK, wallLength } from './plan.js';
import { apart, chroma, colorName, toLab } from './colors.js';
import { choice, COVERS, seenCurtains, SLOTS } from './style.js';

const inch = (v) => `${Math.round(v)}″`, low = (s) => s[0].toLowerCase() + s.slice(1), L = (hex) => toLab(hex)[0], alike = (a, b, d = 0.1) => apart(toLab(a), toLab(b)) < d;
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);
export const THIS = { walls: 'these walls', feature: 'this wall', curtains: 'this window wall', bedding: 'this bedding', rug: 'this rug', lamps: 'these lamps', light: 'this light', art: 'this picture', floor: 'this floor' };
const EYES = 42; // how high the eyes are of someone sitting up in bed

/** Where else in the room a color shows, leaving out the thing itself. */
function echoes(p, hex, not) {
  const seen = [['bedding', 'the bedding', p.bedding.c], ['bedding', 'the pillows', p.bedding.front], ['curtains', 'the curtains', p.curtains.c], ['rug', 'the rug', p.rug.c], ['rug', 'the rug’s edge', p.rug.edge], ['lamps', 'the lamps', p.lamps.kind === 'table' ? p.lamps.c : null], ['feature', 'the wall behind the bed', p.feature.kind === 'plain' ? null : p.feature.c2 ?? p.feature.c], ...(p.art.inks ?? []).slice(2).map((c) => ['art', 'the picture', c])];
  return [...new Set(seen.filter(([slot, , c]) => c && slot !== not && alike(c, hex)).map(([, name]) => name))];
}

const ABOUT = {
  rug({ room, p, bed, idea, good }) {
    const r = rugPlace(room), rug = p.rug, floor = p.floor;
    if (rug.mine && !r.fits) { idea(`At ${r.name} it’s larger than this floor, so it isn’t shown. Tap Change its size and check it.`); return; }
    if (rug.mine) {
      const side = bed && (r.w - bed.w) / 2, end = bed && r.y1 - r.foot; if (bed) (side >= 18 || end >= 18 ? good : idea)(side > 1 ? `At ${r.name}, about ${inch(side)} shows on each side of the bed${end > 3 ? ` and ${inch(end)} past the foot` : ''}.` : `At ${r.name} it’s narrower than the bed, so it only shows ${end > 3 ? `${inch(end)} past the foot` : 'a little'}.`);
      if (r.under.length) idea(`Its far end lies under the ${and([...new Set(r.under)].map((k) => low(ITEMS[k].name)))}. That’s fine for a flat rug. A thick one makes furniture lean.`);
    } else if (bed && !rug.round) {
      const side = (r.w - bed.w) / 2, end = r.y1 - r.foot;
      (r.fits ? good : idea)(`A ${r.name} rug fits here, with its long side across the bed. About ${inch(side)} shows on each side${end > 3 ? ` and ${inch(end)} past the foot` : ''}, so you step out onto it.${r.next ? ` The next size, ${r.next.name}, would ${r.next.why}.` : ''}`);
      good(`Start it ${inch(r.y0)} from the wall behind the bed, so the nightstands stand flat on the floor.`);
    }
    const door = bed && keepClear(room).find((c) => c.opening.kind === 'door' && overlap(r.place, c, 2)); if (door) idea('This rug reaches where your door swings. If the door opens inward, keep rug and pad under ½″ thick, or it will catch.');
    const pets = room.items.filter((i) => i.kind === 'petbed').length, thick = rug.pattern === 'boucle' || rug.pattern === 'weave';
    if (pets && thick) idea(`With ${pets > 1 ? 'pets' : 'a pet'} in the room, ${rug.pattern === 'weave' ? 'woven jute stains and claws catch in it' : 'a thick, looped rug holds hair'}. A low, plain pile cleans up more easily.`, { rug: 'cream' });
    const edge = rug.edge && echoes(p, rug.edge, 'rug'), main = echoes(p, rug.c, 'rug'), accent = [p.bedding.c, p.bedding.front].find((c) => chroma(toLab(c)) > 0.035 && !alike(c, rug.c));
    if (rug.mine) { if (main.length) good(`Its main color, ${low(colorName(rug.c))}, comes back in ${and(main.slice(0, 2))}.`); return; }
    if (alike(rug.c, floor.c, 0.09)) idea(`It’s close in color to your ${low(floor.name)} floor, so its edges get lost. A lighter one would frame the bed.`, { rug: L(floor.c) > 0.7 ? 'navy' : 'cream' });
    else good(`${colorName(rug.c)} stands out from your ${low(floor.name)} floor, so it frames the bed.`);
    if (edge?.length) good(`Its ${low(colorName(rug.edge))} edge picks up ${and(edge.slice(0, 2))}. That’s what ties it in.`);
    else if (!main.length && accent) idea(`Nothing in it repeats the ${low(colorName(accent))} of your bedding. An edge in that color would tie the two together.`, { rug: `creamnavy-${L(accent) > 0.75 ? 'b7a282' : 'd9ccb4'}-${accent.slice(1)}` });
    if (!thick && !pets && !door && !rug.edge && !p.bedding.pattern && p.curtains.fabric === 'linen') idea('Your bedding and linen curtains are both smooth and plain. A thick, looped rug would add the soft texture.', { rug: 'oat' });
  },
  curtains({ room, p, idea, good }) {
    const k = [0, 1, 2, 3].find((w) => curtainOn(room, w)); if (k === undefined) return;
    const c = curtainOn(room, k), wide = c.to - c.from, len = wallLength(room, k), win = room.openings.find((o) => o.wall === k && o.kind === 'window'), hidden = room.openings.find((o) => o.wall === k && o.kind === 'blocked' && o.at < c.to && o.at + o.width > c.from), H = room.size.h;
    const how = COVERS.find((q) => q.id === p.curtains.hang), flat = !['rod', 'glow', 'twotone', 'cornice'].includes(how.id);
    if (flat) (/^Needs|^Dim|^Darkens/.test(how.dark) ? idea : good)(how.dark);
    if (wide > len - 6) good(`Your window is ${inch(win.width)} wide on a wall of ${feet(len)}. Curtains from wall to wall ${hidden ? 'hide the door you never use too, and ' : ''}leave no gaps at the sides for light to come in.`);
    else idea(`They cover ${feet(wide)} of this ${feet(len)} wall and stop at the ${room.openings.some((o) => o.wall === k && o.kind === 'door') ? 'door' : 'closet'}. Let them reach at least 8″ past the window, or morning light comes in at the side.`);
    if (!flat) good(`Hung ${inch(H - 8)} up, ${feet(H - 8 - win.top)} above the window, they make your ${feet(H)} ceiling look higher. Order ${inch(Math.ceil(wide * 2 / 52 / 2) * 2 * 52)} of fabric width in all, twice the ${feet(wide)} they cover, for folds this full.`);
    const near = room.items.filter((i) => i.turn === k && !['tv', 'petbed'].includes(i.kind)); if (near.length) idea(`The ${and(near.map((i) => low(ITEMS[i.kind].name)))} ${near.length > 1 ? 'stand' : 'stands'} against them. Leave 7″ behind, so they can open.`);
    const d = L(p.walls.c) - L(p.curtains.c), other = horizontal(k) ? room.size.d : room.size.w;
    if (Math.abs(d) < 0.12) good(`They’re close to your ${low(p.walls.name)} walls, so ${feet(wide)} of fabric looks calm, not heavy.`);
    else if (d > 0.3) idea(`This dark, against ${low(p.walls.name)} walls, a whole wall of it seems to come forward, and the room is ${feet(other)} deep that way. A lighter linen keeps it open.`, { curtains: 'linen' });
  },
  bedding({ room, p, bed, idea, good }) {
    if (!bed) return; const b = p.bedding, size = BEDS[bed.bed], cover = { twin: 68, full: 90, queen: 90, king: 106 }[bed.bed], next = { twin: ['full or queen', 90], full: ['king', 106], queen: ['king', 106] }[bed.bed], drop = (cover - size.w) / 2;
    if (next && drop < 17) idea(`A ${low(size.name)} duvet is about ${inch(cover)} wide, so it hangs ${inch(drop)} over each side of your ${inch(size.w)} mattress. A ${next[0]} one hangs ${inch((next[1] - size.w) / 2)} and covers it fully, like in this picture.`);
    const bold = [b.c, b.front].filter((c) => chroma(toLab(c)) > 0.035), found = bold.map((c) => [c, echoes(p, c, 'bedding')]), alone = found.find(([, e]) => !e.length), tied = found.find(([, e]) => e.length);
    if (tied) good(`The ${low(colorName(tied[0]))} comes back in ${and(tied[1].slice(0, 3))}, so it looks planned.`);
    if (alone) idea(`The ${low(colorName(alone[0]))} shows up nowhere else. Once more in the room, such as on the lamps, would make it look planned.`, { lamps: `tablecream-${alone[0].slice(1)}` });
    if (b.pattern && b.pattern !== 'quilt' && p.feature.kind === 'paper') idea(`Your ${low(p.feature.name)} wallpaper is right behind it, and two patterns compete. Plain bedding lets the wall be the star.`, { bedding: 'white' });
    else if (!b.pattern && p.feature.kind === 'paper') good(`Plain bedding is right in front of your ${low(p.feature.name)} wallpaper. The wall already has the pattern.`);
    if (alike(b.c, p.rug.none ? p.floor.c : p.rug.c, 0.05) && alike(b.c, p.walls.c, 0.09)) idea('Bed, walls and floor covering are nearly one color. Pillows in a deeper shade give the eye a place to land.', { bedding: 'navywhite' });
  },
  lamps({ room, p, idea, good }) {
    const stands = room.items.filter((i) => i.kind === 'nightstand'), l = p.lamps; if (!stands.length) return;
    const { h, w } = stands[0], slim = Math.min(...stands.map((s) => s.w)), up = Math.max(9, Math.min(22, EYES - h));
    if (l.kind === 'table') good(`Your nightstands are ${inch(h)} tall. Look for lamps about ${inch(up)} from the foot to the bottom of the shade: that lights a book, and the bulb stays out of your eyes when you sit up.`);
    if (l.kind === 'hang' || l.kind === 'wall') good(`Hang them so the bottom is about ${inch(EYES)} from the floor, ${inch(up)} above your nightstands. That lights a book without shining in your eyes.`);
    if (l.kind === 'globe') idea(`Globes this size sit low, about ${inch(h + 5)} from the floor, so they glow more than they light. For reading, lamps with a shade ${inch(up)} up work better.`, { lamps: 'tablecream' });
    if (l.kind === 'table' && slim < 19) idea(`A nightstand of ${inch(slim)} is nearly filled by a lamp with a 15″ shade. Hanging or wall lights leave the top free.`, { lamps: 'hang' }); else if (l.kind === 'table') good(`A 15″ shade leaves about ${inch(w - 15)} free on your ${inch(w)} nightstand, enough for a phone and a glass.`);
    if (stands.length === 1) idea('There’s a lamp on one side only. For the other side, a wall light needs no nightstand.');
    if (l.kind === 'table' && chroma(toLab(l.c)) > 0.03) { const e = echoes(p, l.c, 'lamps'); if (e.length) good(`Their ${low(colorName(l.c))} repeats ${and(e.slice(0, 2))}.`); }
  },
  light({ room, p, bed, idea, good }) {
    const { w, d, h } = room.size, l = p.light, wide = { woven: l.r * 2, paper: 19, drum: 19, flush: 13 }[l.kind], drop = { woven: 1.6 + l.r * 0.82, paper: 21, drum: 10, flush: 4 }[l.kind]; if (!wide) return;
    const best = (w + d) / 12, under = h - drop, over = bed && overlap({ x0: w / 2 - 6, x1: w / 2 + 6, y0: d / 2 - 6, y1: d / 2 + 6 }, footprint(bed));
    if (wide < best * 0.72) idea(`For a room of ${feet(w)} × ${feet(d)}, a light about ${inch(best)} across looks right. This one is ${inch(wide)}, a bit small.`, { light: 'woven' });
    else good(`It’s ${inch(wide)} across. For a room of ${feet(w)} × ${feet(d)}, ${inch(best * 0.8)} to ${inch(best * 1.35)} looks right.`);
    if (under < 80 && !over) idea(`It hangs down to ${feet(under)}, in the middle of the room where you walk. Your ${feet(h)} ceiling suits one that hangs ${inch(h - 80)} or less.`, { light: 'drum' });
    else good(over ? `It hangs over the bed, ${feet(under)} up, so no one walks into it.` : `Its lowest point is ${feet(under)} up, so there’s room to walk under it.`);
  },
  art({ room, p, bed, idea, good }) {
    if (!bed || p.art.none) return; const moon = p.art.kind === 'moon', wide = moon ? Math.min(34, bed.w * 0.54) : Math.min(bed.w * 0.86, 62);
    good(`Your bed is ${inch(bed.w)} wide. ${p.art.three ? 'All three together' : 'A piece'} from ${inch(bed.w * 0.6)} to ${inch(bed.w * 0.9)} wide belongs to it, not to the wall.${moon ? ` A round one can be smaller: this is ${inch(wide)}.` : ` This is ${inch(wide)}.`}`);
    good(`Hang it with the bottom ${inch(bed.h + 6)} to ${inch(bed.h + 10)} from the floor. That’s 6 to 10″ above your ${inch(bed.h)} headboard, clear of your heads.`);
    if (p.feature.kind === 'paper') idea(`Your ${low(p.feature.name)} wallpaper is already a picture. Without this one, both look better.`, { art: 'none' });
    else if (p.art.inks) { const seen = [...new Set([p.bedding.c, p.bedding.front, p.curtains.c].filter((c) => chroma(toLab(c)) > 0.035 && p.art.inks.slice(2).some((i) => alike(i, c))).map((c) => low(colorName(c))))]; if (seen.length) good(`It holds the ${and(seen)} of the bed and curtains, so it brings them together.`); else idea('None of its colors are in your bedding or curtains. In their colors, it would tie the room together.', { art: `${String(p.art.id).split('-')[0]}-${[p.bedding.c, p.bedding.front, p.curtains.c, p.walls.c].map((c) => c.slice(1)).join('-')}` }); }
  },
  walls({ room, p, idea, good }) {
    const { w, d, h } = room.size, area = w * d / 144, light = L(p.walls.c), lab = toLab(p.walls.c), warm = toLab(p.floor.c)[2] > 0.04;
    if (light < 0.6) idea(`In ${Math.round(area)} square feet, four walls this dark feel close and cozy${p.trim.match ? '' : `, but your white trim cuts them off at ${feet(h)}. Paint the trim and ceiling the same color, or paint one wall only`}.`, p.trim.match ? null : { trim: 'match' });
    else good(`At ${feet(w)} × ${feet(d)}, light walls help it feel bigger. That leaves room for one bold wall, behind the bed.`);
    if (warm && lab[2] < 0) idea(`Your ${low(p.floor.name)} floor is warm and this color is cool, so the walls can look cold in the evening. A warm cream sits better with the wood.`, { walls: 'cream' });
    else if (warm && lab[2] > 0.015) good(`Its warm tone goes with your ${low(p.floor.name)} floor.`);
  },
  feature({ room, p, bed, idea, good }) {
    if (!bed) return; const f = p.feature, wide = wallLength(room, bed.turn), area = Math.round(wide * room.size.h / 144), accent = [p.bedding.c, p.bedding.front].find((c) => { const q = toLab(c); return q[0] < 0.7 && chroma(q) > 0.03; });
    if (f.kind === 'plain') { idea(`This is the wall you see first. At ${feet(wide)} × ${feet(room.size.h)} it takes ${f.kind === 'paper' ? '' : 'one gallon of paint, or '}about ${Math.ceil(area * 1.15 / 28)} rolls of wallpaper, and the other three stay as they are.`, { feature: accent ? `same-${accent.slice(1)}` : 'vineblue' }); if (p.art.none) idea(`It’s bare above the bed. A picture about ${inch(bed.w * 0.75)} wide would fill it.`, { art: 'sea' }); return; }
    good(`It’s one wall of ${feet(wide)} × ${feet(room.size.h)}, about ${area} square feet, so the room changes without repainting the rest.`);
    if (f.kind === 'paper' && !p.art.none) idea('The pattern and the picture over the bed compete. Without the picture, the wallpaper stands out.', { art: 'none' });
    if (f.c && f.kind !== 'paper' && L(f.c) < 0.5 && L(p.bedding.c) < 0.5) idea('Dark wall and dark bedding run together. Lighter bedding would stand out in front of it.', { bedding: 'cream' });
    else if (f.c && L(f.c) < 0.6 && L(p.bedding.c) > 0.75) good(`Your light bedding stands out against the ${low(colorName(f.c))}.`);
    if (['planks', 'planksdark', 'plankspale', 'slats', 'slatspale'].includes(String(f.id)) && alike(f.c, p.floor.c, 0.06)) idea(`The wood nearly matches your ${low(p.floor.name)} floor, but not quite. A clearly lighter or darker one looks more on purpose.`, { feature: 'planksdark' });
  },
  floor({ room, p, bed, idea, good }) {
    if (p.rug.none && bed) { const r = rugPlace(room); idea(`There’s no rug. A ${r.name} one would show about ${inch((r.w - bed.w) / 2)} on each side of the bed, so your feet land on something soft.`, { rug: 'cream' }); }
    const d = Math.abs(L(p.floor.c) - L(p.wood.c)); if (d > 0.15) good(`Your ${low(p.wood.name)} furniture stands out against the ${low(p.floor.name)} floor. A clear difference looks better than a near match.`); else if (!p.rug.none) good(`Your furniture and floor are close in color. The ${low(colorName(p.rug.c))} rug keeps them apart.`); else idea('Your furniture and floor are close in color, so they run together. A light rug keeps them apart.', { rug: 'cream' });
  },
};

const PIECE = {
  bed({ room, item, idea, good }) {
    const sides = [(item.turn + 1) % 4, (item.turn + 3) % 4].map((s) => gapBeside(room, item, s)), foot = gapBeside(room, item, (item.turn + 2) % 4), [a, b] = sides.map((s) => s.gap);
    if (Math.min(a, b) < WALK) idea(`One side has ${inch(Math.min(a, b))} to walk and the other ${inch(Math.max(a, b))}. 24″ is the least that’s comfortable${a + b >= 2 * WALK ? '. Moving the bed over a little fixes it' : ''}.`); else good(`You have ${inch(a)} and ${inch(b)} to walk beside it. 24″ is the least that’s comfortable${Math.min(a, b) >= 30 ? ', and 30″ is roomy' : ''}.`);
    (foot.gap < 30 ? idea : good)(`Between the foot and the ${foot.thing} there’s ${inch(foot.gap)}.${foot.gap < 30 ? ' A bench there would block the way.' : foot.gap < 54 ? ' Keep it open: a bench would leave too little to pass.' : ' There’s room for a bench and still a way past.'}`);
    if (room.openings.some((o) => o.wall === item.turn && o.kind === 'window')) idea('A window is behind the headboard. It can be drafty, and curtains are hard to reach. A wall without one is better, if it fits.');
  },
  nightstand({ item, bed, idea, good }) { const top = bed?.top ?? 24, d = item.h - top; (Math.abs(d) <= 4 ? good : idea)(`It’s ${inch(item.h)} tall. ${bed?.top ? `Your bed is ${inch(top)} high` : `A mattress is often about ${inch(top)} high`}, and level with it is easiest to reach${Math.abs(d) <= 4 ? '' : `. This one is ${inch(Math.abs(d))} ${d > 0 ? 'higher' : 'lower'}`}.`); },
  chest({ room, item, idea, good }) {
    const front = gapBeside(room, item, (item.turn + 2) % 4), name = low(ITEMS[item.kind].name);
    if (['tall', 'low', 'wide'].includes(item.kind)) { const o = openDrawers(room, item); (o.left < STAND ? idea : good)(`With a drawer open, there’s ${inch(o.left)} to stand in between it and the ${o.thing}. ${STAND}″ is comfortable.`); }
    if (item.h >= 48) idea(`At ${inch(item.h)} tall and ${inch(item.d)} deep it can tip forward when drawers are open. Strap it to the wall.`);
    if (item.h < 40 && item.h > 25 && item.kind !== 'desk') good(`At ${inch(item.h)} its top is free for a lamp, and a mirror about ${inch(item.w * 0.7)} wide above it makes the room look bigger.`);
    const mate = room.items.find((i) => i !== item && i.turn === item.turn && ['tall', 'low', 'wide'].includes(i.kind)); if (mate && Math.abs(mate.h - item.h) > 6) good(`The ${low(ITEMS[mate.kind].name)} beside it is ${inch(Math.abs(mate.h - item.h))} ${mate.h > item.h ? 'taller' : 'lower'}. Something ${inch(Math.abs(mate.h - item.h))} high on the lower one, like a lamp or plant, evens them out.`);
    if (item.kind === 'desk') (front.gap < 14 ? idea : good)(`Behind the chair there’s ${inch(front.gap)}. You need about 14″ more than the chair takes to get up easily.`);
    return name;
  },
  tv({ room, item, bed, idea, good }) { if (!bed) return; const [f, t] = [footprint(bed), footprint(item)], away = [t.y0 - f.y0, t.x0 - f.x0, t.y0 - f.y0, t.x0 - f.x0].map(Math.abs)[item.turn] - 14, diag = item.w / 0.87, best = away / 1.7; if (item.turn !== (bed.turn + 2) % 4) return idea('It isn’t opposite the bed, so you’d watch with your head turned. The wall at the foot is better.'); (diag < best * 0.75 ? idea : good)(`From your pillow to the screen is about ${feet(away)}. That suits a TV of about ${inch(best)}, measured corner to corner. This one is ${inch(diag)}.`); },
  bench({ room, item, bed, idea, good }) { if (!bed) return; const front = gapBeside(room, item, (item.turn + 2) % 4); (front.gap < WALK ? idea : good)(`There’s ${inch(front.gap)} to walk between it and the ${front.thing}.${front.gap < WALK ? ' That’s tight. The room works better without it.' : ''}`); (item.w > bed.w * 0.85 || item.w < bed.w * 0.55 ? idea : good)(`It’s ${inch(item.w)} wide. At the foot of your ${inch(bed.w)} bed, ${inch(bed.w * 0.65)} to ${inch(bed.w * 0.8)} looks right.`); },
  plant({ room, item, idea, good }) {
    const f = footprint(item), spots = room.openings.filter((o) => o.kind === 'window').map((o) => { const m = o.at + o.width / 2, { w, d } = room.size, [x, y] = [[m, 0], [w, m], [m, d], [0, m]][o.wall]; return Math.hypot((f.x0 + f.x1) / 2 - x, (f.y0 + f.y1) / 2 - y); }), far = Math.min(...spots);
    if (!spots.length) idea('There’s no window in this room. Only a good fake one will last.'); else (far > 60 ? idea : good)(`It’s about ${feet(far)} from the window${far > 60 ? '. That’s dim, so pick one that takes it, like a snake plant or a ZZ plant' : ', which most house plants like. Open the curtains in the day'}.`);
    if (room.items.some((i) => i.kind === 'petbed')) idea('You have a pet in here, and many house plants are poisonous to cats and dogs, snake and ZZ plants too. A parlor palm or a cast iron plant is safe and takes low light.');
  },
  petbed({ room, item, bed, idea, good }) { const blocks = keepClear(room).find((c) => overlap(footprint(item), c, 1)); if (blocks) idea(`It’s in the way of the ${blocks.opening.kind}.`); if (bed) { const f = footprint(item), b = footprint(bed), away = Math.max(f.x0 - b.x1, b.x0 - f.x1, f.y0 - b.y1, b.y0 - f.y1, 0); (away < WALK ? idea : good)(`It’s ${inch(away)} from your bed.${away < WALK ? ' That’s where you step out at night. A corner is safer.' : ' That leaves your way out of bed free at night.'}`); } },
  chair({ room, item, idea, good }) { const near = room.items.find((i) => i.kind === 'lamp' && Math.hypot(i.x - item.x, i.y - item.y) < 50), front = gapBeside(room, item, (item.turn + 2) % 4); (front.gap < 18 ? idea : good)(`In front of it there’s ${inch(front.gap)} to the ${front.thing}. 18″ is enough for your legs.`); if (!near) idea('There’s no lamp near it, so it’s hard to read there. A floor lamp beside it fixes that: Move things, then Add something.'); },
  sofa({ room, item, idea, good }) {
    const table = room.items.find((i) => i.kind === 'coffee'), front = gapBeside({ ...room, items: room.items.filter((i) => i.kind !== 'coffee') }, item, (item.turn + 2) % 4), tv = room.items.find((i) => i.kind === 'tv');
    if (!table) (front.gap < WALK ? idea : good)(`In front of it there’s ${inch(front.gap)} to the ${front.thing}.${front.gap >= 66 ? ' There’s room for a coffee table, about 16″ from the seat.' : ''}`);
    else { const f = footprint(item), t = footprint(table), away = Math.max(t.x0 - f.x1, f.x0 - t.x1, t.y0 - f.y1, f.y0 - t.y1); (away >= 13 && away <= 19 ? good : idea)(`The coffee table is ${inch(Math.max(0, away))} away. 14″ to 18″ is close enough to reach and leaves room for your legs.`); }
    if (tv && tv.turn !== (item.turn + 2) % 4) idea('The TV isn’t across from it, so you’d watch with your head turned.');
    if (room.openings.some((o) => o.wall === item.turn && o.kind === 'window')) good('A window behind a sofa gives good light to read by. Leave a hand’s width so the curtains hang free.');
  },
  coffee({ item, good, idea }) { (item.h >= 14 && item.h <= 19 ? good : idea)(`It’s ${inch(item.h)} tall. A little lower than the sofa’s seat, about 16″ to 18″, is easiest to reach.`); },
  table({ room, item, idea, good }) {
    const [a, b] = [item.turn, (item.turn + 2) % 4].map((s) => gapBeside(room, item, s).gap), least = Math.min(a, b); (least < 30 ? idea : good)(`Behind the chairs there’s ${inch(a)} on one side and ${inch(b)} on the other. You need about 26″ to pull one out, and 36″ if people walk behind it.`);
    good(`At ${inch(item.w)} wide it seats ${Math.max(1, Math.floor((item.w - 8) / 24)) * 2 + 2} with the two ends. Each person needs about 24″.`);
  },
  lamp({ room, item, idea, good }) { const seat = room.items.find((i) => ['chair', 'sofa'].includes(i.kind) && Math.hypot(i.x - item.x, i.y - item.y) < i.w / 2 + 34); if (seat) good(`It’s beside the ${low(ITEMS[seat.kind].name)}. With its shade ${inch(item.h - 12)} up, it lights your lap and not your eyes.`); else idea('It isn’t next to anything you sit in. Beside a chair it lights a book. In a corner, it only glows.'); },
};

/** [{ good, text, set }], ideas first. `set` holds choices to show the idea with. Things that stay are not advised away. */
export function tipsFor(room, slot, item) {
  const p = Object.fromEntries(Object.keys(SLOTS).map((k) => [k, choice(k, room.set[k])])), bed = room.items.find((i) => i.kind === 'bed'), ideas = [], fine = [], keep = room.keep ?? [];
  p.curtains = { ...p.curtains, ...(slot === 'curtains' ? {} : seenCurtains(room)) };
  const idea = (text, set) => { if (set && Object.keys(set).some((k) => keep.includes(k))) { if (!keep.includes(slot)) return; set = null; } ideas.push({ good: false, text, set: set ?? null }); }, good = (text) => fine.push({ good: true, text, set: null });
  const tell = item ? PIECE[item.kind] ?? PIECE.chest : ABOUT[slot]; if (!tell || (!item && p[slot]?.none)) return [];
  tell({ room, p, bed, item, idea, good });
  return [...ideas.slice(0, 3), ...fine.slice(0, Math.max(2, 4 - ideas.length))];
}
