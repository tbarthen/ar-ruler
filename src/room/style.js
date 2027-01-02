// Everything a room can be dressed in. Each part of the room ("slot") has a list of choices; a look is one
// choice per slot. Ids are stored in saved rooms and shared links, so never rename one.

import { apart, colorName, fromLab, inksFrom, toLab } from './colors.js';
import { mineOf } from './mine.js';
import { modelOf, coverStays, coverKey, coverOn, curtainOn, heldCovers, oneByOne, unlock } from './plan.js';

/** '#rrggbb' to the linear colours light works with. */
export const rgb = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

const paint = (id, name, c) => ({ id, name, c });
export const PAINTS = [
  paint('cream', 'Warm cream', '#e6d8c0'), paint('white', 'Soft white', '#ece6da'), paint('sand', 'Sand', '#d9c4a3'), paint('oat', 'Oatmeal', '#cdbda3'),
  paint('blush', 'Blush', '#dfc0ae'), paint('rose', 'Dusty rose', '#c79a8b'), paint('clay', 'Terracotta', '#b9785a'), paint('honey', 'Honey', '#d6ac6b'),
  paint('sage', 'Sage', '#a9b097'), paint('olive', 'Olive', '#7d7d5a'), paint('forest', 'Forest', '#46574a'), paint('mist', 'Misty blue', '#b3bfc4'),
  paint('slate', 'Slate blue', '#6d8093'), paint('navy', 'Navy', '#2f3f5c'), paint('mocha', 'Mocha', '#8b6a51'), paint('cocoa', 'Deep brown', '#5a4032'), paint('plum', 'Plum', '#6b4a55'),
];

/** The wood of one piece: a model's own, else the one picked for this piece alone (`wood_` and its id in `set`), else what all the furniture has. */
export const woodKey = (item) => `wood_${item.id}`, woodOf = (set, item) => choice('wood', modelOf(item)?.wood ?? set[woodKey(item)] ?? set.wood);

const wood = (id, name, c, c2) => ({ id, name, c, c2 });
export const WOODS = [
  wood('walnut', 'Dark walnut', '#472c22', '#331d16'), wood('espresso', 'Espresso', '#2a211d', '#1d1714'), wood('chestnut', 'Chestnut', '#6f452c', '#57331f'), wood('oak', 'Honey oak', '#ad7d4c', '#94643a'),
  wood('pale', 'Pale oak', '#cdb08a', '#b99a72'), wood('white', 'Painted white', '#e9e4d9', '#e9e4d9'), wood('black', 'Black', '#2a2724', '#211e1c'),
];
export const FLOORS = [
  { id: 'oak', name: 'Honey oak', c: '#b48653', c2: '#966a3e' }, { id: 'pale', name: 'Pale oak', c: '#d0b48d', c2: '#bd9d73' }, { id: 'brown', name: 'Brown oak', c: '#86592f', c2: '#6b4322' },
  { id: 'dark', name: 'Dark wood', c: '#4c3124', c2: '#392319' }, { id: 'grey', name: 'Grey wood', c: '#a39a8d', c2: '#8a8175' },
  { id: 'carpet', name: 'Beige carpet', c: '#c9b99e', carpet: true }, { id: 'carpetgrey', name: 'Grey carpet', c: '#a8a49c', carpet: true },
];

/** The wall behind the bed. kind: plain | lime | planks | slats | panels | paper */
export const FEATURES = [
  { id: 'same', name: 'Same as the walls', kind: 'plain' },
  { id: 'planks', name: 'Warm wood planks', kind: 'planks', c: '#a07650', c2: '#855d3b' },
  { id: 'planksdark', name: 'Dark wood planks', kind: 'planks', c: '#5d3a26', c2: '#4a2c1c' },
  { id: 'plankspale', name: 'Pale wood planks', kind: 'planks', c: '#cfae84', c2: '#bd986b' },
  { id: 'plankswhite', name: 'White planks', kind: 'planks', c: '#e6dfd1', c2: '#ddd4c3' },
  { id: 'slats', name: 'Wood slats', kind: 'slats', c: '#8d6442', c2: '#745033' },
  { id: 'slatspale', name: 'Pale wood slats', kind: 'slats', c: '#c4a079', c2: '#b08a61' },
  { id: 'panels', name: 'Classic panels', kind: 'panels' },
  { id: 'vineblue', name: 'Blue flowering vine', kind: 'paper', paper: 'vine', c: '#e4d5bb', c2: '#6e7f9c', c3: '#f6eee0' },
  { id: 'vinesage', name: 'Sage flowering vine', kind: 'paper', paper: 'vine', c: '#ece4d2', c2: '#8a9a78', c3: '#f0d8cc' },
  { id: 'vinenavy', name: 'Vine on navy', kind: 'paper', paper: 'vine', c: '#2f3d58', c2: '#9fb0bf', c3: '#ecd9c2' },
  { id: 'branchgreen', name: 'Leafy branches', kind: 'paper', paper: 'branches', c: '#ebe2cf', c2: '#7c8c6d', c3: '#e2b79f' },
  { id: 'branchrose', name: 'Rose branches', kind: 'paper', paper: 'branches', c: '#ecdccb', c2: '#b58676', c3: '#f7efe3' },
  { id: 'branchdark', name: 'Branches at night', kind: 'paper', paper: 'branches', c: '#3e4a44', c2: '#8d9c84', c3: '#e2c7a6' },
  { id: 'arches', name: 'Soft arches', kind: 'paper', paper: 'arches', c: '#e7d8c0', c2: '#c4a27d', c3: '#e7d8c0' },
  { id: 'stripe', name: 'Fine stripe', kind: 'paper', paper: 'stripe', c: '#ebe2d1', c2: '#a9a08f', c3: '#ebe2d1' },
  { id: 'grass', name: 'Woven grass', kind: 'paper', paper: 'grass', c: '#c9ab7e', c2: '#a98857', c3: '#c9ab7e' },
  ...PAINTS.filter((p) => ['clay', 'rose', 'sage', 'olive', 'forest', 'slate', 'navy', 'mocha', 'cocoa', 'plum'].includes(p.id)).map((p) => ({ id: `lime${p.id}`, name: p.name, kind: 'lime', c: p.c })),
];

const drape = (id, name, fabric, c, hang = 'rod', c2) => ({ id, name, fabric, c, hang, ...(c2 ? { c2 } : {}) });
export const CURTAINS = [
  drape('linen', 'Natural linen', 'linen', '#d6c3a4'), drape('ivory', 'Ivory linen', 'linen', '#e6dcc9'), drape('oat', 'Oatmeal linen', 'linen', '#bda887'), drape('sage', 'Sage linen', 'linen', '#a4ac92'),
  drape('blush', 'Blush linen', 'linen', '#dcbcab'), drape('mist', 'Misty blue linen', 'linen', '#aebbc1'), drape('brown', 'Chocolate velvet', 'velvet', '#5b3a2a'), drape('caramel', 'Caramel velvet', 'velvet', '#a8713f'),
  drape('rust', 'Rust velvet', 'velvet', '#994f2d'), drape('rose', 'Dusty rose velvet', 'velvet', '#a9746a'), drape('green', 'Forest velvet', 'velvet', '#3d5142'), drape('navy', 'Navy velvet', 'velvet', '#2c3b59'),
  drape('glowlinen', 'Linen with hidden light', 'linen', '#cdb48f', 'glow'), drape('glowbrown', 'Brown with hidden light', 'linen', '#8a6549', 'glow'), drape('glownavy', 'Navy with hidden light', 'velvet', '#33435f', 'glow'),
  drape('twotone', 'Linen with a navy hem', 'linen', '#d6c3a4', 'twotone', '#2c3b59'), drape('layers', 'Sheers and drapes', 'linen', '#bda887', 'layers', '#eee7d9'), drape('cornice', 'Padded cornice and drapes', 'linen', '#d6c3a4', 'cornice'),
  drape('panel', 'Sliding fabric panels', 'linen', '#c8b48f', 'panel'), drape('vane', 'Sheer with fabric vanes', 'linen', '#e2d7c2', 'vane'),
  drape('shoji', 'Sliding shoji screens', 'wood', '#8d6442', 'shoji', '#745033'), drape('slat', 'Sliding wood slat screens', 'wood', '#8d6442', 'slat', '#745033'), drape('shutter', 'Full-height shutters', 'wood', '#e9e4d9', 'shutter', '#e9e4d9'),
];
/** Ways to cover a window wall. `base` is the choice each starts from; `why` and `dark` are said under it. */
export const COVERS = [
  { id: 'rod', base: 'linen', name: 'Pleated drapes', why: 'Pinched pleats on rings and a brass rod. The classic.', dark: 'Dark with a blackout lining.' },
  { id: 'glow', base: 'glowlinen', name: 'Hidden light', why: 'Even waves from a ceiling track, washed by a light behind a slim board.', dark: 'Dark with a blackout lining.' },
  { id: 'layers', base: 'layers', name: 'Sheers and drapes', why: 'A soft sheer across the wall, framed by heavier drapes. Airy by day.', dark: 'Needs a blackout shade behind the sheer to be dark.' },
  { id: 'twotone', base: 'twotone', name: 'Two-tone drapes', why: 'A deep band of a second color along the floor. Simple drapes look made for the room.', dark: 'Dark with a blackout lining.' },
  { id: 'cornice', base: 'cornice', name: 'Padded cornice', why: 'A fabric-covered box hides the track, so the wall looks built in, like a big headboard.', dark: 'Dark with a blackout lining. The box also stops light at the top.' },
  { id: 'panel', base: 'panel', name: 'Fabric panels', why: 'Wide, flat panels of woven cloth that slide past each other. Calm and tailored, no folds.', dark: 'Dark if lined, apart from thin lines where panels overlap.' },
  { id: 'vane', base: 'vane', name: 'Sheer with vanes', why: 'The good version of vertical blinds: soft fabric vanes joined by a sheer, so nothing swings or clatters.', dark: 'Darkens the room, but not pitch black.' },
  { id: 'slat', base: 'slat', name: 'Wood slat screens', why: 'Slim strips of real wood on sliding screens. The most texture, and warm like furniture.', dark: 'Dark if the screens have a blackout backing.' },
  { id: 'shoji', base: 'shoji', name: 'Shoji screens', why: 'Wood frames with paper-like panels that glow by day. Very quiet.', dark: 'Needs a blackout shade behind it to be dark.' },
  { id: 'shutter', base: 'shutter', name: 'Tall shutters', why: 'Floor-to-ceiling louvers on folding frames. Crisp, and they look like part of the house.', dark: 'Dim, not dark. Light slips between the louvers.' },
];
const pale = (c) => rgb(c).reduce((t, v) => t + v, 0) > 0.75;
/** A way of covering in a color. */
const covered = (o, c, c2) => { const own = CURTAINS.find((q) => q.hang === o.id && q.c === c && (!c2 || q.c2 === c2)); return own?.id ?? [o.base, c.slice(1), ...(c2 ? [c2.slice(1)] : [])].join('-'); };
/** The colors one way of covering comes in: { id, name, c, c2? }. */
export function coverColors(o) {
  const rod = CURTAINS.filter((q) => q.hang === 'rod'), first = CURTAINS.find((q) => q.id === o.base), list = [];
  if (o.id === 'rod') return rod;
  if (first.fabric === 'wood') { list.push(...(o.id === 'shutter' ? [WOODS.find((q) => q.id === 'white')] : [{ ...first, name: 'Warm oak' }]), ...WOODS); } else if (o.id === 'twotone') for (const [a, b] of [['linen', 'navy'], ['linen', 'rust'], ['linen', 'brown'], ['ivory', 'sage'], ['oat', 'green'], ['navy', 'ivory'], ['brown', 'oat']]) { const [p, q] = [a, b].map((k) => rod.find((r) => r.id === k)); list.push({ ...p, name: `${plainName(p)}, ${plainName(q).toLowerCase()} hem`, c2: q.c }); }
  else list.push(...CURTAINS.filter((q) => q.hang === o.id).map((q) => (o.id === 'glow' ? { ...q, name: q.name.replace(' with hidden light', '') } : { ...q, name: rod.find((r) => r.c === q.c)?.name.replace(' linen', '') ?? 'Warm sand' })), ...rod.map((q) => ({ ...q, name: plainName(q) })));
  const seen = new Set(); return list.map((q) => ({ name: q.name, c: q.c, c2: ['twotone'].includes(o.id) || first.fabric === 'wood' ? q.c2 : undefined, hang: o.id, fabric: first.fabric })).map((q) => ({ ...q, id: covered(o, q.c, q.c2) })).filter((q) => !seen.has(q.c + q.c2) && seen.add(q.c + q.c2));
}
const plainName = (q) => q.name.replace(/ (linen|velvet)$/, '');
/** The same color in another way of covering, as far as it can be. */
export function coverAs(id, to) {
  const now = choice('curtains', id), o = COVERS.find((q) => q.id === to), first = CURTAINS.find((q) => q.id === o.base);
  if (now.hang === to) return id; if (first.fabric !== 'wood' && now.fabric === 'wood') return coverAs('linen', to); // from wood, every cloth starts in the same linen
  if ((now.fabric === 'wood') !== (first.fabric === 'wood') || now.hang === 'shutter' || to === 'shutter') return o.base;
  return covered(o, now.c, to === 'twotone' ? (pale(now.c) ? '#2c3b59' : '#e6dcc9') : first.fabric === 'wood' ? now.c2 : undefined);
}

const bed = (id, name, c, back, front, more = {}) => ({ id, name, c, back, front, ...more });
export const BEDDING = [
  bed('white', 'White', '#efe9de', '#efe9de', '#efe9de'), bed('cream', 'Cream', '#e4d7bf', '#efe7d8', '#e4d7bf'), bed('oat', 'Oatmeal', '#cbb592', '#ede4d3', '#cbb592'),
  bed('navy', 'Navy, brown and white', '#26344f', '#ece6da', '#7d5236'), bed('navywhite', 'White with navy pillows', '#ede7dc', '#7d5236', '#2a3854'),
  bed('navystripe', 'Navy stripe', '#ece5d8', '#ece5d8', '#2a3854', { pattern: 'stripes', c2: '#2f3e5b', c3: '#8a6144', scale: 26 }),
  bed('navyplaid', 'Navy and brown plaid', '#e8dfcf', '#ece5d8', '#7d5236', { pattern: 'plaid', c2: '#33425f', c3: '#8a5d3c', scale: 30 }),
  bed('ticking', 'Blue ticking stripe', '#ebe4d6', '#ebe4d6', '#5e7088', { pattern: 'ticking', c2: '#5e7088', scale: 16 }),
  bed('sprigs', 'Little sprigs', '#ede5d6', '#ede5d6', '#a9b097', { pattern: 'sprigs', c2: '#8a9878', c3: '#d19c88', scale: 23 }),
  bed('sprigsblue', 'Blue sprigs', '#ece6da', '#ece6da', '#7587a0', { pattern: 'sprigs', c2: '#6f819b', c3: '#d8b08c', scale: 23 }),
  bed('quilt', 'Stitched cream quilt', '#ddceb2', '#ede4d3', '#ddceb2', { pattern: 'quilt', scale: 34 }), bed('quiltsage', 'Stitched sage quilt', '#a5ad92', '#ece6da', '#a5ad92', { pattern: 'quilt', scale: 34 }),
  bed('blush', 'Blush', '#d9b5a3', '#efe7da', '#d9b5a3'), bed('clay', 'Terracotta', '#b0714f', '#eadfcc', '#b0714f'), bed('sage', 'Sage', '#9ea88b', '#ece6da', '#9ea88b'),
  bed('mist', 'Misty blue', '#a5b3bd', '#ece8df', '#a5b3bd'), bed('brown', 'Cocoa', '#6d4c39', '#dccab0', '#6d4c39'), bed('plum', 'Plum', '#6f4c57', '#e3d3c6', '#6f4c57'),
];

const mat = (id, name, c, more = {}) => ({ id, name, c, ...more });
export const RUGS = [
  mat('cream', 'Cream', '#d9ccb4'), mat('creamnavy', 'Cream with navy edge', '#d9ccb4', { edge: '#2d3b58' }), mat('creambrown', 'Cream with brown edge', '#d9ccb4', { edge: '#7a5138' }), mat('creamsage', 'Cream with sage edge', '#ddd2bc', { edge: '#8a9678' }),
  mat('oat', 'Thick oatmeal', '#b7a282', { pattern: 'boucle' }), mat('jute', 'Woven jute', '#b8935c', { pattern: 'weave' }), mat('rust', 'Rust', '#a35d3a'), mat('rose', 'Dusty rose', '#bd9184'), mat('sage', 'Sage', '#98a187'),
  mat('navy', 'Navy', '#35435f', { edge: '#d9ccb4' }), mat('grey', 'Soft grey', '#aaa59b'), mat('round', 'Round cream', '#dccfb8', { round: true, pattern: 'boucle' }), { id: 'none', name: 'No rug', none: true },
];
/** kind: table | globe | hang | wall */
export const LAMPS = [
  mat('tablecream', 'Cream table lamps', '#d8c8ac', { kind: 'table' }), mat('tablenavy', 'Navy table lamps', '#2b3b60', { kind: 'table', shiny: true }), mat('tablesage', 'Sage table lamps', '#8b9a7c', { kind: 'table', shiny: true }),
  mat('tableclay', 'Terracotta table lamps', '#a9623f', { kind: 'table' }), mat('tablerose', 'Rose table lamps', '#c08f82', { kind: 'table', shiny: true }), mat('globe', 'Glowing globes', '#f2dfc0', { kind: 'globe' }),
  mat('hang', 'Hanging globes', '#c39a56', { kind: 'hang' }), mat('wall', 'Wall lights', '#c39a56', { kind: 'wall' }), { id: 'none', name: 'No lamps', none: true },
];
export const LIGHTS = [
  mat('woven', 'Big woven light', '#b98a4c', { kind: 'woven', r: 15 }), mat('wovensmall', 'Small woven light', '#b98a4c', { kind: 'woven', r: 10 }), mat('paper', 'Paper lantern', '#f3e6cc', { kind: 'paper' }),
  mat('drum', 'Linen drum', '#efe3cc', { kind: 'drum' }), mat('flush', 'Small flush light', '#f1e7d4', { kind: 'flush' }), { id: 'none', name: 'No ceiling light', none: true },
];
/** inks: sky, low sky, sun or first shape, then front to back. */
export const ARTS = [
  mat('sunset', 'Desert sunset', '#c4703a', { kind: 'hills', inks: ['#efe2c8', '#ecd2ac', '#cf6f30', '#ddbd92', '#c98f5b', '#a9683a', '#6f4227'] }),
  mat('sea', 'Sunset over the sea', '#5e7898', { kind: 'sea', inks: ['#efe3cc', '#ecd4b0', '#d0733a', '#a9b7c4', '#6b83a3', '#40577e', '#26365a', '#d2ab7c'] }),
  mat('mist', 'Misty hills', '#9aa89f', { kind: 'mist', inks: ['#e9e6da', '#e2dccb', '#c3cbc0', '#a3b0a6', '#7e9087', '#56685f', '#3a4942'] }),
  mat('bluemist', 'Blue morning', '#93a5b5', { kind: 'mist', inks: ['#ece9e1', '#ecd9c6', '#c4ced6', '#9fb0bf', '#7690a7', '#50698a', '#33476a'] }),
  mat('leaves', 'Three leaf prints', '#8a9a78', { kind: 'botanical', three: true, inks: ['#efe8d8', '#efe8d8', '#8c9a76', '#6d7d5c', '#b4b795', '#c98f72'] }),
  mat('leavesblue', 'Three blue leaf prints', '#6f819b', { kind: 'botanical', three: true, inks: ['#efe9dc', '#efe9dc', '#7f93ad', '#5a6e8c', '#a9b8c4', '#c79a72'] }),
  mat('shapes', 'Soft shapes', '#c79a82', { kind: 'shapes', inks: ['#efe5d3', '#efe5d3', '#d9b295', '#b9785a', '#e4cda8', '#8c6a55', '#5d4437'] }),
  mat('moon', 'Glowing moon', '#caa06a', { kind: 'moon' }), { id: 'none', name: 'Nothing', none: true },
];
export const TRIMS = [mat('white', 'White', '#ece6da'), mat('match', 'Same as the walls', null, { match: true })];

/** What a tap on each part of the room changes. `object` numbers are what Shapes tags things with. */
export const SLOTS = {
  walls: { object: 1, name: 'Walls', list: PAINTS },
  feature: { object: 2, name: 'Wall behind the bed', list: FEATURES },
  curtains: { object: 3, name: 'Curtains', list: CURTAINS },
  bedding: { object: 4, name: 'Bedding', list: BEDDING },
  rug: { object: 5, name: 'Rug', list: RUGS },
  lamps: { object: 6, name: 'Bedside lamps', list: LAMPS },
  light: { object: 7, name: 'Ceiling light', list: LIGHTS },
  art: { object: 8, name: 'Picture', list: ARTS },
  floor: { object: 9, name: 'Floor', list: FLOORS },
  trim: { object: 10, name: 'Ceiling and trim', list: TRIMS },
  wood: { object: 11, name: 'Furniture wood', list: WOODS },
};
/** Small things on the nightstands that make a room look lived in. `key` in `room.set` is '1' once one was taken away; `stand`: on which nightstand it is. */
export const SMALL = { vase: { object: 12, key: 'no_vase', stand: 0, name: 'Flowers', back: 'Put the flowers back' }, books: { object: 13, key: 'no_books', stand: 1, name: 'Books', back: 'Put the books back' } };
export const hasSmall = (room, k) => room.set?.[SMALL[k].key] !== '1';
/** A choice by id. An id may carry its own colours, as in 'navy-26344f': that is how any colour at all can be asked for. */
export function choice(slot, id = '') {
  const mine = slot === 'rug' && mineOf(id); if (mine) return { id, name: 'Your own rug', c: mine.c, mine };
  const [name, ...own] = String(id).split('-'), { list } = SLOTS[slot], o = list.find((q) => q.id === name) ?? list[0];
  const colours = own.filter((c) => /^[0-9a-f]{6}$/i.test(c)).map((c) => `#${c.toLowerCase()}`);
  if (!colours.length || o.none) return o;
  if (slot === 'feature' && o.kind === 'plain') return { ...o, id, kind: 'lime', name: colorName(colours[0]), c: colours[0] };
  const made = { ...o, id, own: true, name: ownName(slot, o, colorName(colours[0])), c: colours[0] };
  if (slot === 'art') return o.inks ? { ...made, inks: inksFrom(colours, o.inks) } : made;
  if (slot === 'bedding' && o.pattern && colours[3]) return { ...made, c2: colours[1], c3: colours[2], front: colours[3] };
  if (slot === 'feature' && o.paper && colours[1]) made.name = `${KINDS.feature.find((q) => q.id === o.paper).name}, ${colorName(pale(colours[0]) ? colours[1] : colours[0]).toLowerCase()}`;
  if (slot === 'bedding' && !o.pattern) return { ...made, ...(colours[1] ? { front: colours[1] } : {}), ...(colours[2] ? { back: colours[2] } : {}) };
  if (o.edge && colours[1]) return { ...made, edge: colours[1] };
  return { ...made, ...(colours[1] ? { c2: colours[1] } : {}), ...(colours[2] ? { c3: colours[2] } : {}) };
}
// ---- first what kind of thing, then its color ----

const kind = (id, base, name) => ({ id, base, name });
/** The kinds of thing a part of the room can have. Each is shown once, all in one color; its colors come after. `base` is the choice a kind starts from. */
export const KINDS = {
  curtains: COVERS,
  feature: [kind('same', 'same', 'Same as the walls'), kind('lime', 'limesage', 'Painted'), kind('planks', 'planks', 'Wood planks'), kind('slats', 'slats', 'Wood slats'), kind('panels', 'panels', 'Classic panels'), kind('vine', 'vinesage', 'Flowering vine'), kind('branches', 'branchgreen', 'Leafy branches'), kind('arches', 'arches', 'Soft arches'), kind('stripe', 'stripe', 'Fine stripe'), kind('grass', 'grass', 'Woven grass')],
  bedding: [kind('plain', 'cream', 'Plain'), kind('stripes', 'navystripe', 'Stripes'), kind('ticking', 'ticking', 'Ticking stripe'), kind('plaid', 'navyplaid', 'Plaid'), kind('sprigs', 'sprigs', 'Little sprigs'), kind('quilt', 'quilt', 'Stitched quilt')],
  rug: [kind('plain', 'cream', 'Plain'), kind('edge', 'creamnavy', 'With an edge'), kind('boucle', 'oat', 'Thick and looped'), kind('weave', 'jute', 'Woven'), kind('round', 'round', 'Round'), kind('none', 'none', 'No rug')],
  lamps: [kind('table', 'tablecream', 'Table lamps'), kind('globe', 'globe', 'Glowing globes'), kind('hang', 'hang', 'Hanging globes'), kind('wall', 'wall', 'Wall lights'), kind('none', 'none', 'No lamps')],
};
const kindId = { curtains: (o) => o.hang, feature: (o) => (o.kind === 'plain' ? 'same' : o.paper ?? o.kind), bedding: (o) => o.pattern ?? 'plain', rug: (o) => (o.mine ? 'mine' : o.none ? 'none' : o.round ? 'round' : o.pattern ?? (o.edge ? 'edge' : 'plain')), lamps: (o) => (o.none ? 'none' : o.kind) };
/** The kind a choice is of. */
export const kindOf = (slot, id) => { const k = kindId[slot](choice(slot, id)); return KINDS[slot].find((q) => q.id === k) ?? MINE; };
/** A thing from an image of the person's own: a kind of its own, with no colors to choose, and never one the app picks. */
export const MINE = { id: 'mine', name: 'Your own image' }, MINE_HANGING = { id: 'mine', name: 'Your own hanging', door: true };
// Colors that go together, for every wallpaper and every patterned bedding alike, so that none comes in one color only.
const PAPERS = [['Sage', 'vinesage'], ['Blue', 'vineblue'], ['Green', 'branchgreen'], ['Rose', 'branchrose'], ['Navy', 'vinenavy'], ['Night green', 'branchdark']].map(([name, id]) => ({ ...FEATURES.find((o) => o.id === id), name }));
const CLOTHS = [['Navy', '#e8dfcf', '#33425f', '#8a5d3c', '#2a3854'], ['Blue', '#ebe4d6', '#5e7088', '#d8b08c', '#5e7088'], ['Sage', '#ede5d6', '#8a9878', '#d19c88', '#a9b097'], ['Rose', '#eee3d8', '#b9857a', '#8a9878', '#c79a8b'], ['Terracotta', '#ece0cd', '#a9623f', '#c9a06a', '#b0714f'], ['Brown', '#e6dac6', '#6d4c39', '#a8835f', '#7d5236']].map(([name, c, c2, c3, front]) => ({ name, c, c2, c3, front }));
const RUG_DYES = [['Cream', '#d9ccb4'], ['Oatmeal', '#b7a282'], ['Honey', '#b8935c'], ['Soft grey', '#aaa59b'], ['Sage', '#98a187'], ['Dusty rose', '#bd9184'], ['Rust', '#a35d3a'], ['Navy', '#35435f'], ['Brown', '#6d4c39']].map(([name, c]) => ({ name, c }));
const bare = (...l) => l.filter(Boolean).map((c) => c.slice(1)).join('-');
/** The colors one kind comes in, named by color alone: { id, name, c, ... }. Empty where there is nothing to choose. */
export function kindColors(slot, k) {
  if (slot === 'curtains') return coverColors(k);
  if (['same', 'panels', 'none', 'mine'].includes(k.id) || (slot === 'lamps' && k.id !== 'table')) return [];
  const base = SLOTS[slot].list.find((o) => o.id === k.base), listed = SLOTS[slot].list.filter((o) => kindId[slot](o) === k.id), add = (list, id) => list.map((o) => ({ ...base, ...o, id: `${k.base}-${id(o)}` }));
  const hue = (o) => ({ ...o, name: PAPERS.find((q) => q.id === o.id)?.name ?? SHORT[`${slot}.${o.id}`] ?? o.name });
  let more = [];
  if (slot === 'feature' && base.paper) more = add(PAPERS, (o) => bare(o.c, o.c2, o.c3));
  else if (slot === 'feature' && k.id !== 'lime') more = add(WOODS.filter((w) => !listed.some((o) => (o.id.endsWith('white') && w.id === 'white') || (o.id.endsWith('pale') && w.id === 'pale'))), (o) => bare(o.c, o.c2));
  else if (slot === 'bedding' && k.id === 'quilt') more = add(PAINTS.filter((p) => ['white', 'blush', 'mist', 'clay', 'navy', 'mocha'].includes(p.id)).map((p) => ({ name: p.name, c: p.c, front: p.c })), (o) => bare(o.c, o.c, o.c, o.c));
  else if (slot === 'bedding' && base.pattern) more = add(CLOTHS, (o) => bare(o.c, o.c2, o.c3, o.front));
  else if (slot === 'rug' && k.id !== 'edge') more = add(RUG_DYES, (o) => bare(o.c));
  const seen = new Set(), look = (o) => o.name.toLowerCase();
  return [...listed.map(hue), ...more].filter((o) => !seen.has(look(o)) && seen.add(look(o)));
}
const SHORT = {
  'feature.planks': 'Warm oak', 'feature.planksdark': 'Dark brown', 'feature.plankspale': 'Pale', 'feature.plankswhite': 'White', 'feature.slats': 'Warm oak', 'feature.slatspale': 'Pale', 'feature.arches': 'Sand', 'feature.stripe': 'Soft grey', 'feature.grass': 'Straw',
  'bedding.navystripe': 'Navy', 'bedding.navyplaid': 'Navy', 'bedding.ticking': 'Blue', 'bedding.sprigs': 'Sage', 'bedding.sprigsblue': 'Blue', 'bedding.quilt': 'Cream', 'bedding.quiltsage': 'Sage',
  'rug.oat': 'Oatmeal', 'rug.jute': 'Honey', 'rug.round': 'Cream', 'rug.navy': 'Navy with cream edge', 'lamps.tablecream': 'Cream', 'lamps.tablenavy': 'Navy', 'lamps.tablesage': 'Sage', 'lamps.tableclay': 'Terracotta', 'lamps.tablerose': 'Rose',
};
/** Another kind, in the color there is now where it comes in that. */
export function kindAs(slot, id, to) {
  if (slot === 'curtains') return coverAs(id, to);
  const now = kindOf(slot, id), k = KINDS[slot].find((q) => q.id === to); if (now.id === to) return id;
  const was = kindColors(slot, now).find((o) => o.id === id), c = choice(slot, id).c, list = kindColors(slot, k);
  return (list.find((o) => was && o.name === was.name) ?? list.find((o) => c && o.c === c && slot === 'rug'))?.id ?? k.base;
}
/** A kind in the one color that all kinds are shown in, so that only the kind differs. */
export function kindSample(slot, k) {
  const one = '#d6c3a4', deep = '#a58e6a', o = choice(slot, k.base); if (o.none || o.kind === 'plain') return o;
  if (slot === 'curtains') return { ...o, c: one, ...(o.c2 ? { c2: k.id === 'layers' ? '#efe8da' : deep } : {}) };
  return { ...o, c: one, ...(slot === 'bedding' ? { front: one, back: '#efe7d8' } : {}), ...(o.c2 ? { c2: deep } : {}), ...(o.c3 ? { c3: slot === 'bedding' ? '#bfa984' : '#efe8da' } : {}), ...(o.edge ? { edge: deep } : {}) };
}

/** What a choice in a color of its own is called, so that a shopping list says what to look for. */
function ownName(slot, o, color) {
  const small = o.name[0].toLowerCase() + o.name.slice(1);
  if (slot === 'curtains') return ['rod', 'glow'].includes(o.hang) ? `${color} ${o.fabric}${o.hang === 'glow' ? ' with hidden light' : ''}` : `${o.hang === 'twotone' ? 'Two-tone drapes' : o.name}, ${color.toLowerCase()}`;
  if (slot === 'lamps') return o.kind === 'table' ? `${color} table lamps` : small.replace(/^./, (c) => c.toUpperCase());
  if (slot === 'bedding' && o.pattern) return `${color} ${{ stripes: 'with stripes', plaid: 'plaid', ticking: 'ticking stripe', sprigs: 'with sprigs', quilt: 'stitched quilt' }[o.pattern]}`;
  if (slot === 'rug') return o.edge ? `${color} with an edge` : o.round ? `Round, ${color.toLowerCase()}` : color;
  if (slot === 'feature' || slot === 'light') return `${o.name}, ${color.toLowerCase()}`;
  return slot === 'art' ? `${o.name}, in your colors` : color;
}
/** What inspiration can be for. */
export const ABOUT = { room: 'The whole room', bedding: 'Bedding', curtains: 'Curtains', rug: 'Rug', lamps: 'Bedside lamps', light: 'Ceiling light', art: 'Picture', feature: 'Wall behind the bed', walls: 'Walls', wood: 'Furniture' };
export const LIKED = { both: 'Both', color: 'Color', feel: 'Look and feel' };
const known = (slot, id) => SLOTS[slot].list.some((o) => o.id === String(id).split('-')[0]);

const look = (id, name, walls, feature, curtains, bedding, rug, lamps, light, art, trim = 'white') => ({ id, name, set: { walls, feature, curtains, bedding, rug, lamps, light, art, trim } });
/** Complete looks. They leave the floor and furniture alone, since those are usually staying. */
export const LOOKS = [
  look('seasunset', 'Sea sunset', 'cream', 'same', 'linen', 'navy', 'creamnavy', 'tablenavy', 'woven', 'sea'),
  look('vine', 'Garden vine', 'cream', 'vineblue', 'linen', 'navywhite', 'creamnavy', 'tablenavy', 'woven', 'none'),
  look('hideaway', 'Desert hideaway', 'sand', 'same', 'linen', 'cream', 'cream', 'globe', 'woven', 'sunset'),
  look('meadow', 'Meadow', 'white', 'vinesage', 'ivory', 'sprigs', 'creamsage', 'tablesage', 'paper', 'none'),
  look('cocoon', 'Cocoon', 'cocoa', 'same', 'glowbrown', 'oat', 'oat', 'globe', 'flush', 'moon', 'match'),
  look('rose', 'Rose dusk', 'blush', 'limerose', 'blush', 'blush', 'cream', 'tablerose', 'paper', 'shapes'),
  look('cabin', 'Cabin', 'sand', 'planks', 'brown', 'oat', 'cream', 'hang', 'wovensmall', 'none'),
  look('morning', 'Morning coast', 'white', 'plankswhite', 'mist', 'ticking', 'jute', 'globe', 'woven', 'bluemist'),
  look('sagewood', 'Quiet sage', 'oat', 'limesage', 'linen', 'quilt', 'creamsage', 'tablecream', 'paper', 'leaves'),
  look('branches', 'Under the branches', 'cream', 'branchgreen', 'oat', 'white', 'oat', 'tableclay', 'woven', 'none'),
  look('terracotta', 'Warm terracotta', 'cream', 'limeclay', 'linen', 'clay', 'jute', 'tablecream', 'woven', 'moon'),
  look('midnight', 'Midnight garden', 'mist', 'vinenavy', 'glowlinen', 'navy', 'cream', 'hang', 'paper', 'none'),
  look('forest', 'Forest cabin', 'olive', 'branchdark', 'green', 'quilt', 'oat', 'hang', 'wovensmall', 'none'),
  look('classic', 'Soft classic', 'cream', 'panels', 'ivory', 'white', 'creambrown', 'tablecream', 'drum', 'sunset'),
];

/** Which choices go well together, for "Surprise me". Each family shares a mood. */
const FAMILIES = [
  { walls: ['cream', 'white', 'sand'], feature: ['same', 'vineblue', 'panels', 'plankswhite', 'limeslate', 'stripe'], curtains: ['linen', 'ivory', 'mist', 'glowlinen', 'twotone', 'cornice', 'shutter'], bedding: ['navy', 'navystripe', 'navyplaid', 'navywhite', 'ticking', 'sprigsblue', 'mist'], rug: ['creamnavy', 'cream', 'jute'], lamps: ['tablenavy', 'globe', 'tablecream'], light: ['woven', 'paper', 'drum'], art: ['sea', 'bluemist', 'leavesblue'] },
  { walls: ['white', 'cream', 'oat', 'sage'], feature: ['same', 'vinesage', 'branchgreen', 'limesage', 'limeolive', 'plankspale', 'grass'], curtains: ['linen', 'ivory', 'oat', 'sage', 'layers', 'panel', 'shoji'], bedding: ['sprigs', 'quilt', 'quiltsage', 'sage', 'white', 'cream'], rug: ['creamsage', 'cream', 'jute', 'round'], lamps: ['tablesage', 'tablecream', 'globe'], light: ['paper', 'woven', 'wovensmall'], art: ['leaves', 'mist'] },
  { walls: ['cream', 'sand', 'blush'], feature: ['same', 'branchrose', 'limerose', 'limeclay', 'arches', 'planks', 'slatspale'], curtains: ['linen', 'blush', 'oat', 'caramel', 'rose', 'layers', 'panel', 'slat'], bedding: ['cream', 'blush', 'clay', 'oat', 'quilt'], rug: ['cream', 'oat', 'rose', 'creambrown', 'round'], lamps: ['tableclay', 'tablerose', 'tablecream', 'globe'], light: ['woven', 'paper', 'wovensmall'], art: ['sunset', 'shapes', 'moon'] },
  { walls: ['mocha', 'cocoa', 'slate', 'forest', 'plum'], feature: ['same', 'slats', 'planksdark', 'branchdark', 'vinenavy', 'panels'], curtains: ['glowbrown', 'glowlinen', 'glownavy', 'brown', 'green', 'slat', 'panel'], bedding: ['oat', 'cream', 'brown', 'plum', 'navy'], rug: ['oat', 'cream', 'creambrown'], lamps: ['globe', 'hang', 'wall'], light: ['wovensmall', 'flush', 'paper'], art: ['moon', 'sunset', 'mist'], trim: ['match', 'white'] },
];
/** A new mix that hangs together. `keep` lists slots to leave as they are. `random` gives 0..1. */
export function surprise(now, keep = [], random = Math.random) {
  const of = (list) => list[Math.floor(random() * list.length)];
  // A family that already has what is being kept.
  const fits = FAMILIES.filter((f) => keep.every((k) => !f[k] || f[k].includes(now[k])));
  const family = of(fits.length ? fits : FAMILIES), out = { ...now };
  for (const [slot, list] of Object.entries({ trim: ['white'], ...family })) if (!keep.includes(slot)) out[slot] = of(list);
  // A patterned wall is its own picture.
  const busy = ['paper', 'slats'].includes(choice('feature', out.feature).kind);
  if (busy && !keep.includes('art')) out.art = 'none';
  return out;
}

// ---- a window, or a door nobody uses, with a covering of its own ----

/** Ways to cover one opening. `c`, `c2`, `c3`: the colors it starts in. `door`: for doors only, since a window has to open to the day. */
export const OWN = [
  { id: 'drapes', name: 'Drapes', c: '#d6c3a4', why: 'A pair on a brass rod, down to the floor and a little past the trim on both sides.' },
  { id: 'shade', name: 'Fabric shade', c: '#d6c3a4', why: 'A flat Roman shade in one color, mounted over the trim. Neat, and it takes no floor.' },
  { id: 'edge', name: 'Shade with a border', c: '#d6c3a4', c2: '#2c3b59', why: 'A flat Roman shade with a band of a second color down each side.' },
  { id: 'shoji', name: 'Shoji panels', c: '#472c22', c2: '#331d16', why: 'Paper-look panels in a wood frame, over the trim.' },
  { id: 'weave', name: 'Woven hanging', c: '#dccbaa', c2: '#2c3b59', c3: '#a4583a', door: true, why: 'A striped weave on a wood rod, so the door turns into something to look at.' },
  { id: 'bare', name: 'Nothing' },
];
export const ownKinds = (o) => OWN.filter((k) => o.kind === 'blocked' || !k.door);
const ownId = (k, ...c) => [k, ...c.filter(Boolean).map((q) => q.slice(1))].join('-');
/** What `room.set` holds for one opening, such as 'edge-d6c3a4-2c3b59': { id, kind, c, c2, c3, fabric }. */
export function ownCover(id) {
  const mine = mineOf(id); if (mine) return { id, kind: MINE_HANGING, c: mine.c, fabric: 'linen', mine };
  const [name, ...own] = String(id).split('-'), kind = OWN.find((k) => k.id === name) ?? OWN.at(-1), [c, c2, c3] = own.map((q) => (/^[0-9a-f]{6}$/i.test(q) ? `#${q.toLowerCase()}` : null));
  return { id, kind, c: c ?? kind.c, c2: c2 ?? (kind.id === 'shoji' && c ? c : kind.c2), c3: c3 ?? kind.c3, fabric: kind.id === 'drapes' && CURTAINS.find((q) => q.hang === 'rod' && q.c === c)?.fabric === 'velvet' ? 'velvet' : 'linen' };
}
/** The colors one kind comes in: [{ id, name, c, c2, c3 }]. */
export function ownColors(kind) {
  const cloth = CURTAINS.filter((q) => q.hang === 'rod').map((q) => ({ name: plainName(q), c: q.c })), of = (n) => cloth.find((q) => q.name === n).c, put = (list) => list.map((q) => ({ ...q, id: ownId(kind.id, q.c, q.c2, q.c3) }));
  if (kind.id === 'drapes' || kind.id === 'shade') return put(cloth);
  if (kind.id === 'edge') return put([['Natural', 'Navy'], ['Natural', 'Rust'], ['Natural', 'Chocolate'], ['Ivory', 'Sage'], ['Ivory', 'Navy'], ['Oatmeal', 'Forest'], ['Navy', 'Ivory'], ['Chocolate', 'Oatmeal']].map(([a, b]) => ({ name: `${a}, ${b.toLowerCase()} border`, c: of(a), c2: of(b) })));
  if (kind.id === 'shoji') return put(WOODS.map(({ name, c, c2 }) => ({ name, c, c2 })));
  if (kind.id === 'weave') return put([['Navy and rust', '#dccbaa', '#2c3b59', '#a4583a'], ['Sage and clay', '#e2d6bf', '#7f8c6c', '#b9785a'], ['Brown and honey', '#e0d0b2', '#5b3a2a', '#c2924f'], ['Rose and brown', '#eadccb', '#a9746a', '#6d4c39'], ['Cream on navy', '#2f3f5c', '#e2d3b5', '#b9623c']].map(([name, c, c2, c3]) => ({ name, c, c2, c3 })));
  return [];
}
/** Another kind, keeping the cloth's color where both have one. */
export function ownAs(id, to) {
  const now = ownCover(id), k = OWN.find((q) => q.id === to), cloth = ['drapes', 'shade', 'edge']; if (now.kind === k) return id; if (k.id === 'bare') return 'bare';
  if (!cloth.includes(k.id) || !cloth.includes(now.kind.id)) return ownId(k.id, k.c, k.c2, k.c3);
  return ownId(k.id, now.c, k.c2 && (pale(now.c) ? k.c2 : '#e6dcc9'));
}
/** The same covering in any color the person picked. */
export const ownIn = (id, c) => { const o = ownCover(id); return o.kind.id === 'shoji' ? ownId('shoji', c) : ownId(o.kind.id, c, o.c2, o.c3); };
/** What an opening starts with once a wall is no longer covered from end to end: the nearest thing to the curtains there are. */
export function ownFrom(curtains) {
  const q = choice('curtains', curtains); if (['shoji', 'slat', 'shutter'].includes(q.hang)) return ownId('shoji', q.c, q.c2);
  return ownId(['panel', 'vane'].includes(q.hang) ? 'shade' : 'drapes', q.c);
}
/** In words: 'Drapes: Navy'. */
export function ownWords(id) { const o = ownCover(id), n = ownColors(o.kind).find((q) => q.id === id)?.name ?? (o.kind.c ? colorName(o.c) : ''); return n ? `${o.kind.name}: ${n}` : o.kind.name; }
/** The curtains that show in a room, for matching colors: those of single openings where no wall is covered from end to end. */
export function seenCurtains(room) {
  const q = choice('curtains', room.set.curtains), windows = room.openings.filter((o) => o.kind === 'window'); if (!windows.length || windows.some((o) => !oneByOne(room, o.wall))) return q;
  const own = room.openings.map((o) => coverOn(room, o)).filter((id) => id && id !== 'bare').map(ownCover)[0]; return own ? { ...q, c: own.c, fabric: own.fabric } : q;
}

// ---- what stays as it is ----

const NATURAL = '#d6c3a4'; // the cloth that goes with wood screens
/** The strong colors of a look's other things, for borders and stripes. */
const accents = (set) => { const b = choice('bedding', set.bedding), l = choice('lamps', set.lamps), r = choice('rug', set.rug); return [b.c, b.front, b.c2, l.kind === 'table' && l.c, r.edge].filter(Boolean); };
/** The color that stands out most from `from`, or a tone of the first where none does. */
export function standOut(list, ...from) {
  const far = (c) => Math.min(...from.map((f) => apart(toLab(c), toLab(f)))), best = list.reduce((a, c) => (!a || far(c) > far(a) ? c : a), null); if (best && far(best) > 0.12) return best;
  const [L, a, b] = toLab(from[0]), tones = [0.45, 0.65, 1.5, 1.9].map((k) => fromLab([Math.min(0.92, L * k), a, b])); return tones.reduce((p, c) => (far(c) > far(p) ? c : p));
}
/** Single coverings made of cloth, which take a look's color. */
export const CLOTH = ['drapes', 'shade', 'edge', 'weave'];
/** Puts the cloth of single openings (all, or those of one wall) in a color, in `set`, with borders and stripes from `others`. Wood panels, images of the person's own and what stays are left alone. */
export function dye(room, set, c, others = accents(set), wall) {
  for (const o of room.openings) {
    if (wall !== undefined && o.wall !== wall) continue; const k = coverKey(o), { kind } = ownCover(set[k] ?? 'bare'); if (coverStays(room, o) || !CLOTH.includes(kind.id)) continue;
    const c2 = kind.c2 && standOut(others, c); set[k] = ownId(kind.id, c, c2, kind.c3 && standOut(others, c, c2));
  }
}
/** `how`: puts a look on a room. What a look would have changed but for a lock: keys of `room.set`. Walls, floor and furniture are left out, since they are locked from the start in most rooms. */
export function lockedOut(room, set, how = dress) {
  const own = room.openings.filter((o) => coverOn(room, o) && coverStays(room, o)).map(coverKey), wide = [0, 1, 2, 3].some((w) => curtainOn(room, w));
  const keys = [...(room.keep ?? []).filter((k) => SLOTS[k] && !['walls', 'floor', 'wood', 'trim'].includes(k) && (k !== 'curtains' || wide)), ...own], free = { ...room, now: { ...room.now }, keep: [...(room.keep ?? [])] }; if (!keys.length) return [];
  unlock(free, keys); const now = how(room, set), then = how(free, set); return keys.filter((k) => now[k] !== then[k]);
}
const CALLED = { drapes: ['drapes', 1], shade: ['blind'], edge: ['blind'], weave: ['hanging'] }, PARTS = { curtains: ['curtains', 1], bedding: ['bedding'], rug: ['rug'], lamps: ['lamps', 1], light: ['ceiling light'], art: ['picture'], feature: ['wall behind the bed'], walls: ['walls', 1] };
/** What a part of the room is called, by its key: ['blind'], or ['curtains', 1] for more than one. */
export const called = (k, set) => PARTS[k] ?? CALLED[ownCover(set[k]).kind.id] ?? ['window covering'];
/** 'Your blind is locked, so it didn’t change' */
export function lockedWords(room, keys) {
  const l = keys.map((k) => called(k, room.set)), names = [...new Set(l.map((q) => q[0]))], many = keys.length > 1 || l[0][1]; if (keys.length > 1 && names.length === 1 && !l[0][1]) names[0] += 's';
  return `Your ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')} ${many ? 'are' : 'is'} locked, so ${many ? 'they' : 'it'} didn’t change`;
}
/** Whether nothing that covers the windows may change. */
export const coversStay = (room) => { if (room.keep?.includes('curtains')) return true; const own = room.openings.filter((o) => (coverOn(room, o) ?? 'bare') !== 'bare'); return own.length > 0 && own.every((o) => coverStays(room, o)) && !room.openings.some((o) => o.kind === 'window' && !oneByOne(room, o.wall)); };
/** A room's choices as they look: where every window has a covering of its own, the curtains are in that color instead of ones that don't show. */
export function seenSet(room) { const q = seenCurtains(room), was = choice('curtains', room.set.curtains); return q.c === was.c && q.fabric === was.fabric ? room.set : { ...room.set, curtains: `linen-${q.c.slice(1)}` }; }

/**
 * A look on a room where some things stay. Walls that stay unpainted keep their colour on three sides:
 * the look's colour goes on the wall behind the bed alone.
 */
export function dress(room, set) {
  const out = { ...room.set, ...set }, keep = room.keep ?? [];
  if (mineOf(room.set.rug)) out.rug = room.set.rug; // a rug of the person's own was picked by hand: a look doesn't take it away
  for (const k of keep) if (SLOTS[k]) out[k] = room.now?.[k] ?? room.set[k];
  // Coverings of single openings stay what they are, and take the look's colors, also when its curtains are the ones the room has already.
  if (set.curtains && set !== room.set && !keep.includes('curtains')) { const { c, fabric } = choice('curtains', set.curtains); dye(room, out, fabric === 'wood' ? NATURAL : c, accents(out)); }
  const held = heldCovers(room, out); for (const k in out) if (!(k in held)) delete out[k]; Object.assign(out, held);
  if (keep.includes('walls')) {
    out.trim = room.now?.trim ?? 'white';
    const accent = `lime${set.walls}`;
    if (!keep.includes('feature') && set.walls !== out.walls && choice('feature', set.feature).kind === 'plain' && SLOTS.feature.list.some((o) => o.id === accent)) out.feature = accent;
  }
  return out;
}

// ---- ideas from an AI, written as a link it can make by hand ----

export const ORDER = ['walls', 'feature', 'curtains', 'bedding', 'rug', 'lamps', 'light', 'art', 'trim'];
export const writeIdea = ({ name, set }) => `${name.replace(/[^\w '&-]/g, '').trim().replace(/ /g, '_')}:${ORDER.map((k) => (mineOf(set[k]) ? `cream-${mineOf(set[k]).c.slice(1)}` : set[k])).join('.')}`;
/** Reads '#ideas=Name:cream.vineblue.…/Name:…'. Leaves out what makes no sense, and keeps the rest. */
export function readIdeas(text, now) {
  const m = /#ideas=([^\s)"'<>\]]+)/.exec(text); if (!m) return [];
  let raw = m[1]; try { raw = decodeURIComponent(raw); } catch { /* as it is */ }
  return raw.split('/').slice(0, 12).map((part) => {
    const [name, list = ''] = part.split(':'), ids = list.split('.'), set = { ...now }; let found = 0;
    ORDER.forEach((k, i) => { const id = (ids[i] ?? '').trim(); if (id && known(k, id)) { set[k] = id; found++; } });
    return found >= 4 ? { name: name.replace(/[_+]/g, ' ').trim().slice(0, 40) || 'Idea', set } : null;
  }).filter(Boolean);
}

/** Every choice there is, for an AI to pick from. */
export const LISTS = ORDER.map((k) => `${k}: ${SLOTS[k].list.map((o) => `${o.id} (${o.name})`).join(', ')}`).join('\n');
/** The color rules the app holds ideas to (harmony.js), for an AI. */
export const COLOR_RULES = `- What stays comes first: the furniture, floor, walls and anything that is locked. New colors work around them.
- Keep the weight: a dark curtain, blind or rug stays dark and a light one stays light, unless they ask for a change.
- A curtain or blind that stands out from the wall now should go on doing so.
- Things that hang on the same wall share a color.
- Every strong color shows in at least two places, and no strong color is on both the curtains and the bedding.`;
/** What the person would like, and what the room is like. `photosAt`: where the inspiration photos are; `now`: how it looks. */
export function brief({ wish, about, keep = [], inspo = [], photosAt, now }) {
  const photos = inspo.filter((i) => i.photo), what = (i) => `for ${i.of === 'room' ? 'the whole room' : `the ${ABOUT[i.of].toLowerCase()}`}: ${{ color: 'use only its colors, not its style', feel: 'follow its look and feel (style, shapes, materials, mood), not its colors', both: 'follow both its look and feel and its colors' }[i.by]}${i.by !== 'feel' && i.palette?.length ? ` (${i.palette.join(' ')})` : ''}`;
  const liked = inspo.length ? `Things that inspire me${photos.length ? `, with the photos numbered ${photosAt}` : ''}. Every idea should clearly follow them, in different ways:\n${photos.map((i, n) => `- Photo ${n + 1}, ${what(i)}${i.url ? `. From ${i.url}` : ''}`).concat(inspo.filter((i) => !i.photo).map((i) => (i.url && i.by !== 'color' ? `- This page, ${what(i)}: ${i.url} (if you can’t open it, say so)` : `- A color palette, ${what(i)}`))).join('\n')}\n` : '';
  return `What I’d like, or want to know: ${wish || (inspo.length ? 'ideas that follow my inspiration' : 'fresh ideas that suit this room')}
${liked}${about}
${keep.some((k) => SLOTS[k]) ? `These stay exactly as they are, so repeat their ids: ${keep.filter((k) => SLOTS[k]).map((k) => SLOTS[k].name.toLowerCase()).join(', ')}.${keep.includes('walls') ? ' I don’t want to paint the whole room. Paint, wood or wallpaper on just the wall behind the bed (“feature”) is welcome.' : ''}\n` : ''}It looks like this now: ${now}`;
}
/** What to ask an AI in an app of its own. It needs no knowledge of this app. */
export function askText({ set, address, ...rest }) {
  return `Please be my interior designer. The picture shows my room in the Room Ideas app.
${brief({ ...rest, photosAt: 'under the picture of my room', now: writeIdea({ name: 'Now', set }) })}

No building work: never add, move or remove a window or door. The ideas change only what is in the lists below.

Colors:
${COLOR_RULES}

If I only asked a question, just answer it plainly and leave out the ideas and the link. Otherwise give me 4 different ideas. Keep words to one short line each. Then put them all in ONE link that I can tap to see them in my room, in exactly this form:
${address}#ideas=First_name:${ORDER.join('.')}/Second_name:${ORDER.join('.')}

Replace each word after the : with one id from its list below, in that order. Use _ for spaces in names. For any other color, add - and a hex code after an id, such as linen-a4b0b8 for curtains, or same-c9a58f for the wall behind the bed. Bedding takes up to three: cover, front pillows, back pillows. Art takes up to five.

${LISTS}`;
}
