// The rules for spreading colors over a room that is there already. A look says which colors it would like where; `wear` puts
// it on the room and then puts right what breaks a rule. In this order, since the later ones work around the earlier ones:
// 1. What stays comes first: locked things, furniture, floor, walls and images of the person's own are never touched, only matched.
// 2. Weight: a dark thing stays dark and a light one light, measured from how the room was when the colors were asked for.
// 3. Contrast: a large thing that stood out from the wall (or floor) behind it goes on doing so.
// 4. Neighbors: coverings on one wall share a color, also with one that stays.
// 5. Balance: every strong color shows in two places, and none is on both the coverings and the bed if there is another.
import { apart, chroma, colorName, fromLab, paletteLooks, toLab } from './colors.js';
import { called, choice, CLOTH, dress, dye, ownCover, standOut } from './style.js';
import { coverKey, coverOn, coverStays, curtainOn } from './plan.js';

const BAND = { dark: [0, 0.5], mid: [0.4, 0.76], light: [0.66, 1] }, LOOSE = { dark: [0, 0.62], mid: [0.3, 0.86], light: [0.56, 1] }, CLEAR = 0.14, SAME = 0.1, L = (c) => toLab(c)[0], bare = (c) => c.slice(1);
export const weight = (c) => (L(c) < BAND.dark[1] ? 'dark' : L(c) >= BAND.light[0] ? 'light' : 'mid');
export const alike = (a, b) => apart(toLab(a), toLab(b)) < SAME, standsOut = (a, b) => apart(toLab(a), toLab(b)) >= CLEAR;
/** Whether a color is noticed: dark or lively, rather than a pale or plain one. */
export const strong = (c) => L(c) < BAND.dark[1] || (chroma(toLab(c)) > 0.05 && L(c) < 0.8);
/** A lighter or darker tone of a color. Both ways it gets calmer, as cloth does. */
const atL = (c, l) => { const [was, a, b] = toLab(c), k = Math.min(1, l < was ? l / was : (1 - l) / Math.max(0.01, 1 - was)); return fromLab([l, a * k, b * k]); };

/**
 * The color for one thing. `want`: what the look has for it, which it gets unless that breaks a rule. `was`: its color before, or null
 * where weight doesn't count; `darker`: it may get darker, but not lighter. `back`: what is behind it, if it has to stand out from that.
 * `near`: colors beside it to share. `never`: colors that would take over. `avoid`: colors to use only if nothing else will do.
 * `loose`: something dark or light may also become something in between.
 * A color of the palette as it is goes before a lighter or darker tone of one, even one that would match a neighbor better.
 * Returns { c, why }, with `why` null if it is what the look wanted.
 */
export function pick({ want, list, was, darker, back, near = [], never = [], avoid = [], loose = false }) {
  const [lo, hi] = was ? (loose ? LOOSE : BAND)[weight(was)] : [0, 1], low = darker ? 0 : lo, off = (l) => Math.max(0, low - l, l - hi);
  const broken = (c) => ({ weight: off(L(c)) > 0.001, fade: !!back && !standsOut(c, back), near: near.length > 0 && !near.some((n) => alike(n, c)), over: never.some((n) => alike(n, c)) });
  const why = Object.entries(broken(want)).find(([, v]) => v)?.[0]; if (!why) return { c: want, why: null };
  const tones = [0.3, 0.36, 0.42, 0.48, 0.55, 0.62, 0.68, 0.74, 0.8, 0.86]; let best = null;
  const tried = [[want, 0], ...list.map((c, n) => [c, 0.1 + n * 0.03]), ...near.map((c) => [c, 0.25])].map(([c, k]) => [L(c) < 0.27 ? atL(c, 0.27) : c, k]);
  for (const [base, order] of tried) for (const l of [null, ...tones]) {
    const c = l === null ? base : atL(base, l), b = broken(c), cost = order + (l === null ? 0 : 0.6) + 2 * Math.abs(L(c) - L(base)) + (b.weight ? 2 + 10 * off(L(c)) : 0) + (b.fade ? 2 + 10 * (CLEAR - apart(toLab(c), toLab(back))) : 0) + (b.near ? 0.5 : 0) + (b.over || avoid.some((n) => alike(n, c)) ? 1 : 0) + (chroma(toLab(c)) < 0.02 && L(c) < 0.66 ? 0.12 : 0);
    if (!best || cost < best.cost - 1e-9) best = { c, cost };
  }
  return { c: best.c, why: best.c === want ? null : why };
}

const bedWall = (room) => room.items.find((i) => i.kind === 'bed')?.turn;
/** The color of the wall that things on it are seen against. */
export function wallColor(room, set, wall) { const f = choice('feature', set.feature); return wall === bedWall(room) && f.c && f.kind !== 'plain' ? f.c : choice('walls', set.walls).c; }
/** What covers an opening in a set of choices: its color, or null. */
function coverColor(room, set, o) {
  const there = { ...room, set }, own = coverOn(there, o); if (own) return own === 'bare' ? null : ownCover(own).c;
  return o.kind === 'window' && curtainOn(there, o.wall) ? choice('curtains', set.curtains).c : null;
}
/** The cloth that hangs in a room, as groups that share a color: all curtains from wall to wall, and the single coverings of each wall. The largest one speaks for its group. */
export function hangings(room, set) {
  const there = { ...room, set }, size = (o) => -o.width * (o.top - o.bottom), sorted = (list) => list.sort((a, b) => size(a) - size(b)), out = [];
  const wide = sorted(room.openings.filter((o) => o.kind === 'window' && curtainOn(there, o.wall))); if (wide.length && choice('curtains', set.curtains).fabric !== 'wood' && !room.keep?.includes('curtains')) out.push({ wide: true, list: wide, near: [] });
  for (const w of [0, 1, 2, 3]) {
    const here = room.openings.filter((o) => o.wall === w && coverOn(there, o)), kind = (o) => ownCover(coverOn(there, o)).kind.id, list = sorted(here.filter((o) => CLOTH.includes(kind(o)) && !coverStays(room, o)));
    if (list.length) out.push({ wall: w, list, near: here.filter((o) => !list.includes(o) && (CLOTH.includes(kind(o)) || kind(o) === 'mine')).map((o) => coverColor(room, set, o)) });
  }
  return out;
}

/** Where each strong color shows, by thing: [[thing, [colors]]]. */
export function places(room, set) {
  const b = choice('bedding', set.bedding), r = choice('rug', set.rug), l = choice('lamps', set.lamps), f = choice('feature', set.feature), a = choice('art', set.art), there = { ...room, set };
  const list = [['bedding', [b.c, b.front, b.back, b.c2, b.c3]], ['rug', r.none ? [] : [r.c, r.edge]], ['lamps', l.kind === 'table' ? [l.c] : []], ['walls', [choice('walls', set.walls).c]], ['feature', f.kind === 'plain' ? [] : [f.c, f.c2]], ['art', a.none ? [] : [a.c, ...(a.inks ?? [])]], ['wood', [choice('wood', set.wood).c]], ['floor', [choice('floor', set.floor).c]]];
  if (room.openings.some((o) => o.kind === 'window' && curtainOn(there, o.wall))) list.push(['curtains', [choice('curtains', set.curtains).c]]);
  for (const o of room.openings) { const id = coverOn(there, o); if (id && id !== 'bare') { const q = ownCover(id); list.push([coverKey(o), [q.c, q.c2, q.c3]]); } }
  return list.map(([k, l2]) => [k, l2.filter(Boolean)]);
}
export const shownIn = (room, set, c) => places(room, set).filter(([, l]) => l.some((q) => alike(q, c))).map(([k]) => k);

/** Puts right what breaks a rule in `set`, which is a look as `dress` puts it on the room. Returns { set, notes: [{ part, c, why }] }. */
export function settle(room, given, { palette, was = room.set, hold = [], darker = false }) {
  const set = { ...given }, notes = [], free = (k) => !room.keep?.includes(k), own = (k) => choice(k, set[k]), note = (part, { c, why }) => { if (why) notes.push({ part, c, why }); };
  const before = (k) => (hold.includes(k) ? choice(k, was[k]).c ?? null : null), name = (k) => String(set[k]).split('-')[0];
  const plainBed = own('bedding'), list = palette ?? [...new Set([choice('curtains', set.curtains).c, plainBed.c, plainBed.front, plainBed.c2, own('rug').edge, own('lamps').kind === 'table' && own('lamps').c, own('feature').kind === 'lime' && own('feature').c, own('rug').c].filter(Boolean))];
  const from = (k) => (hold.includes(k) ? list : []); // where a look means to change the weight, its own color only gets a tone lighter or darker
  // Walls, where a look may paint them.
  if (hold.includes('walls')) {
    if (free('walls')) { const p = pick({ want: own('walls').c, list, was: before('walls'), darker }); if (p.why) set.walls = `${name('walls')}-${bare(p.c)}`; note('walls', p); }
    const old = choice('feature', was.feature); if (free('feature') && old.kind === 'lime' && own('feature').kind === 'plain') { const p = pick({ want: own('walls').c, list, was: old.c, back: standsOut(old.c, choice('walls', was.walls).c) && own('walls').c }); set.feature = `same-${bare(p.c)}`; }
  }
  // What hangs at the windows, and on a door nobody uses.
  const cloth = hangings(room, set).map((g) => {
    const lead = g.list.find((o) => coverColor(room, was, o)) ?? g.list[0], old = coverColor(room, was, lead) ?? coverColor(room, room.set, lead), back = wallColor(room, set, lead.wall), want = choice('curtains', set.curtains);
    const p = pick({ want: want.fabric === 'wood' ? coverColor(room, set, lead) : want.c, list: from('curtains'), was: hold.includes('curtains') ? old : null, darker, loose: !alike(back, wallColor(room, was, lead.wall)), // on a wall that is painted anew, standing out takes a little of the weight
      back: old && standsOut(old, wallColor(room, was, lead.wall)) ? back : null, near: g.near });
    note(g.wide ? 'curtains' : coverKey(lead), p); return { ...g, c: p.c, changed: !!p.why };
  }), hung = cloth.map((g) => g.c).filter(strong);
  const main = cloth.find((g) => g.wide) ?? cloth[0]; if (main?.changed && free('curtains')) set.curtains = `${choice('curtains', set.curtains).fabric === 'wood' ? 'linen' : name('curtains')}-${bare(main.c)}`;
  const others = (c) => list.some((q) => strong(q) && !alike(q, c)), takes = hung.filter(others);
  // The wall behind the bed, painted not in the color that hangs elsewhere, unless the look is meant to be dark all over.
  if (!darker && free('feature') && own('feature').kind === 'lime') { const p = pick({ want: own('feature').c, list: list.filter(strong), never: takes }); if (p.why) set.feature = `same-${bare(p.c)}`; note('feature', p); }
  const rug = own('rug');
  if (free('rug') && !rug.none && !rug.mine) {
    const old = choice('rug', was.rug), floor = own('floor').c, p = pick({ want: rug.c, list: from('rug'), was: old.none ? null : before('rug'), darker, back: old.c && floor && standsOut(old.c, choice('floor', was.floor).c) ? floor : null, avoid: hung });
    if (p.why) set.rug = [name('rug'), bare(p.c), ...(rug.edge ? [bare(standsOut(rug.edge, p.c) ? rug.edge : standOut([...list, choice('walls', set.walls).c], p.c))] : [])].join('-'); note('rug', p);
  }
  const putBed = (c, front, back) => { set.bedding = [name('bedding'), c, front, back].map((v, n) => (n ? bare(v) : v)).join('-'); };
  if (free('bedding') && !plainBed.pattern) {
    const p = pick({ want: plainBed.c, list, was: before('bedding'), loose: true, darker, never: takes });
    if (p.why) { const pillow = !alike(plainBed.front, p.c) ? plainBed.front : [plainBed.c, ...list].find((q) => strong(q) && !alike(q, p.c)) ?? standOut(list, p.c); putBed(p.c, pillow, alike(plainBed.back, p.c) ? standOut(list, p.c, pillow) : plainBed.back); } note('bedding', p);
  }
  const hang = () => { for (const g of cloth) if (!g.wide) dye(room, set, g.c, undefined, g.wall); }; hang();
  // Strong colors on large things come back somewhere, on what is easiest to change.
  const large = () => [...new Set([...cloth.map((g) => g.c), own('bedding').c, own('rug').c, own('feature').kind === 'lime' && own('feature').c].filter((c) => c && strong(c)))], lonely = () => large().filter((c) => shownIn(room, set, c).length < 2);
  for (const c of lonely()) {
    const b = own('bedding'), r = own('rug'), l = own('lamps'), ways = [['lamps', free('lamps') && l.kind === 'table' && (() => { set.lamps = `${name('lamps')}-${bare(c)}`; })], ['bedding', free('bedding') && !b.pattern && !alike(b.c, c) && (() => putBed(b.c, c, b.back))], ['rug', free('rug') && r.edge && standsOut(r.c, c) && (() => { set.rug = [name('rug'), bare(r.c), bare(c)].join('-'); })]].filter(([, f]) => f);
    for (const [k, put] of ways) { const old = set[k], n = lonely().length; put(); hang(); if (lonely().length < n) { notes.push({ part: k, c, why: 'twice' }); break; } set[k] = old; hang(); }
  }
  return { set, notes };
}

/** A look on a room: { set, notes }. Those with `rules` follow the ones above; ready-made looks were put together by hand. */
export const wear = (room, look) => (look.rules ? settle(room, dress(room, look.set), look.rules) : { set: dress(room, look.set), notes: [] });
export const worn = (room, look) => wear(room, look).set;

const WAYS = { 'Its colors': { hold: ['walls', 'curtains', 'rug', 'bedding'] }, Bolder: { hold: ['curtains', 'rug'] }, Darker: { hold: ['curtains', 'rug'], darker: true } };
/** Three ways to spread a palette over this room. Each remembers how the room was, so that trying one doesn't change the others. */
export const looksFrom = (palette, room) => { const was = { ...room.set }; return paletteLooks(palette).map((l) => ({ ...l, rules: { palette, was, ...WAYS[l.name] } })); };
/** An AI's ideas, held to the same rules. Weight only where it says that it means to keep it: somebody may have asked for something lighter. */
export const ideasFor = (ideas, room) => { const was = { ...room.set }; return ideas.map(({ weight: w, ...i }) => ({ ...i, rules: { was, hold: w === 'keep' ? ['curtains', 'rug'] : [] } })); };
/** Palette looks from before these rules get them too. */
export function renew(room) { const f = room.fresh; if (f?.length !== 3 || f.some((l) => l.rules || !WAYS[l.name])) return; const colors = String(f[0].set.art).split('-').slice(1).map((c) => `#${c}`); if (colors.length) room.fresh = looksFrom(colors, room); }

const BECAUSE = { weight: { dark: 'so it stays as dark as it was', light: 'so it stays as light as it was', mid: 'so it stays about as dark as it was' }, fade: 'so it doesn’t fade into what’s behind it', near: 'to match what hangs beside it', over: 'so one color doesn’t take over', twice: 'so that color shows up twice' };
/** What the rules changed in somebody's idea, in words: 'The app made the blind navy, so …'. '' if nothing. */
export function notesWords(room, notes, set) {
  const n = notes[0]; if (!n) return ''; const part = n.why === 'twice' && n.part === 'bedding' ? 'pillows' : n.why === 'twice' && n.part === 'rug' ? 'rug’s edge' : called(n.part, set)[0], because = n.why === 'weight' ? BECAUSE.weight[weight(n.c)] : BECAUSE[n.why], many = /s$/.test(part) && part !== 'rug’s edge';
  return `The app made the ${part} ${colorName(n.c).toLowerCase()}, ${many ? because.replace('so it stays', 'so they stay').replace('as it was', 'as they were').replace('so it doesn’t', 'so they don’t').replace('behind it', 'behind them').replace('beside it', 'beside them') : because}.`;
}
/** For an AI: what is dark and what is light in the room now. */
export function weights(room) {
  const s = room.set, list = [...hangings({ ...room, keep: [] }, s).map((g) => [called(g.wide ? 'curtains' : coverKey(g.list[0]), s)[0], coverColor(room, s, g.list[0])]), ['bedding', choice('bedding', s.bedding).c], ['rug', choice('rug', s.rug).c]].filter(([, c]) => c), by = (w) => [...new Set(list.filter(([, c]) => weight(c) === w).map(([n]) => n))];
  return ['dark', 'mid', 'light'].map((w) => [w === 'mid' ? 'In between' : w[0].toUpperCase() + w.slice(1), by(w)]).filter(([, l]) => l.length).map(([w, l]) => `${w} now: ${l.join(', ')}.`).join(' ');
}
