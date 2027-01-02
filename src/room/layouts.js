// The different ways a room can be set up, to choose from: real alternatives, not the same one shifted a little.
import { arrange, atExit, ITEMS, mainOf, spotOf, troubles, wayOut } from './plan.js';
import { cannot, middle } from './moving.js';

const low = (i) => ITEMS[i.kind].name.toLowerCase().replace(/ and chairs?$/, ''), big = (items) => items.filter((i) => !['bed', 'nightstand', 'tv'].includes(i.kind) && !ITEMS[i.kind].loose).sort((a, b) => b.w * b.d - a.w * a.d);
/** Which pieces a room is laid out for. Layouts made for others are of no use to it. */
export const pieces = (room) => JSON.stringify([room.size, room.casing ?? null, room.openings.map(({ kind, wall, at, width }) => [kind, wall, at, width]), wayOut(room), room.pins ?? [], room.items.map((i) => [i.id, i.w, i.d, i.h, ...(i.style ? [i.style] : [])]).sort((a, b) => (a[0] < b[0] ? -1 : 1))]);
/** How different two layouts look: about 1 for a dresser on another wall, 3 for the bed. Pieces of the same kind and size may trade places. */
export function apart(a, b) {
  let sum = 0; const of = (items, k) => items.filter((i) => `${i.kind}${Math.round(i.w)}` === k), kinds = [...new Set(a.filter((i) => i.kind !== 'nightstand').map((i) => `${i.kind}${Math.round(i.w)}`))];
  for (const k of kinds) {
    const left = of(b, k); for (const i of of(a, k)) {
      const far = (q) => (q.turn !== i.turn ? 1 : Math.min(0.6, Math.hypot(...middle(q).map((v, n) => v - middle(i)[n])) / 50)); left.sort((p, q) => far(p) - far(q)); const q = left.shift();
      sum += (q ? far(q) : 1) * (['bed', 'sofa', 'table'].includes(i.kind) ? 3 : ITEMS[i.kind].loose ? 0.15 : 1);
    }
  }
  return sum;
}
// How far a comfort rule may bend: a few inches, once or twice, never more. Below that a layout is not offered, not even when a piece has to stay.
const BEND = { each: 4, all: 5, times: 2 };
/** Whether a layout can be offered. { bent, note }: how many inches it lacks in all, and what is tight, in words. { no }: why not. */
export function verdict(room, items) {
  const t = troubles(room, items), no = t.find(cannot) ?? t.find((q) => q.kind === 'path') ?? t.find((q) => !(q.lack <= BEND.each)); if (no) return { no: no.text };
  const all = t.reduce((n, q) => n + q.lack, 0); if (t.length > BEND.times || all > BEND.all) return { no: t.sort((p, q) => q.lack - p.lack)[0].text };
  const exit = atExit(room, items)[0]; return { bent: all, note: [...t.map((q) => q.text), ...(exit ? [`The ${ITEMS[exit.kind].name.toLowerCase()} is in front of the unused door`] : [])].join('. ') };
}
/** Whether everything the person wants to stay does. */
export const keepsPins = (room, items) => (room.pins ?? []).every((p) => { const i = items.find((q) => q.id === p.id); return !i || (p.how === 'here' ? i.turn === p.turn && Math.hypot(i.x - p.x, i.y - p.y) < 1 : spotOf(room, [i]) === p.wall); });
const each = 3; // so many ways to set up the rest, for each place of the main piece
/**
 * Works out the layouts bit by bit, so that the app stays quick to answer: yields while it works, then returns
 * [{ key, items, aside, spot, bent, note }], the one to begin with first, then by the place of the main piece, best first.
 * A tight one is there only for a place that has no comfortable one. The list also has `why`: for each place without any, the reason.
 */
export function* findLayouts(room, begin = room.items) {
  const main = mainOf(room.items), pins = room.pins ?? [], pinned = pins.length > 0, moves = big(room.items).filter((i) => i !== main && i.kind !== 'coffee' && !pins.some((p) => p.id === i.id)).slice(0, 3);
  const spots = main ? (main.kind === 'table' ? [0, 1, 2, 3, 4] : [0, 1, 2, 3]).filter((k) => !pins.some((p) => p.id === main.id && p.wall !== k)) : [null], wants = [{}, ...moves.flatMap((i) => [0, 1, 2, 3].map((wall) => ({ [i.id]: wall })))];
  const good = [], almost = [], why = {}, seen = [];
  const look = function* (spot, wide) { // `spot`: only there
    let n = 0; const near = {};
    for (const at of wants) {
      for (const l of arrange(room, room.items, { at: spot === undefined || !main ? at : { ...at, [main.id]: spot }, every: true, wide })) {
        const k = main ? spotOf(room, l.items) : null; if (seen.some((o) => apart(o, l.items) < (wide ? 0.05 : 0.3))) continue; seen.push(l.items);
        if (l.left.length) { near[k] ??= { left: l.left[0] }; if (pinned && l.left.length === 1 && !pins.some((p) => p.id === l.left[0].id)) { const v = verdict(room, l.items); if (!v.no) almost.push({ ...l, spot: k, ...v }); } continue; }
        const v = verdict(room, l.items); if (v.no) { if (!near[k]?.no) near[k] = { ...near[k], no: v.no }; } else good.push({ ...l, spot: k, ...v });
        if (++n % 4 === 0) yield;
      }
      yield;
    }
    for (const k of spot === undefined ? spots : [spot]) if (!good.some((l) => l.spot === k)) why[k] = near[k]?.no ?? (near[k]?.left ? `There’s no room for the ${low(near[k].left)}` : why[k] ?? (main ? `The ${low(main)} doesn’t fit there` : 'There’s no other place for everything'));
  };
  for (const k of main ? spots : [undefined]) yield* look(k);
  for (const k of main ? spots : [undefined]) if (!good.some((l) => l.spot === k && !l.bent) && (main || pinned)) yield* look(main ? k : undefined, true);
  if (!good.length) good.push(...almost); // what has to stay may cost one other piece its place
  for (const l of good) delete why[l.spot];
  for (const l of good) if (l.bent) l.score -= 8 * l.bent;
  const out = [{ items: begin, spot: main ? spotOf(room, begin) : null, bent: 0, note: '' }], first = verdict(room, begin); if (!first.no) Object.assign(out[0], first);
  const top = Math.max(-Infinity, ...good.filter((l) => !l.bent).map((l) => l.score)), order = [...new Set([out[0].spot, ...good.sort((a, b) => !!a.bent - !!b.bent || b.score - a.score).map((l) => l.spot)])];
  for (const k of order.slice(0, 4)) { // few plans, each a real choice
    const here = good.filter((l) => l.spot === k), fine = here.filter((l) => !l.bent), from = fine.length ? fine : here, best = Math.max(...from.map((l) => l.score)); if (fine.length && best < top - 90 && !pinned) continue;
    const mine = out.filter((l) => l.spot === k);
    while (mine.length < (main ? each : 5)) {
      let next = null, most = -Infinity;
      for (const l of from) { const d = mine.length ? Math.min(...mine.map((o) => apart(o.items, l.items))) : 4; if (d < 0.9 || l.score < best - 60) continue; const s = l.score + 14 * Math.min(4, d); if (s > most) { most = s; next = l; } }
      if (!next) break; mine.push(next); out.push(next);
    }
  }
  const list = out.map(({ items, spot, bent, note }, n) => ({ key: n ? items.map((i) => `${i.id}${i.turn}${Math.round(i.x)}.${Math.round(i.y)}`).sort().join() : 'start', items, spot, bent, note, aside: room.items.filter((i) => !items.some((q) => q.id === i.id)) }));
  return Object.assign(list, { why });
}
const called = (i) => ITEMS[i.kind].name.replace(/ and chairs?$/, '');
function where(room, k) {
  const on = (q) => room.openings.filter((o) => o.wall === q), has = (q, kind) => on(q).some((o) => o.kind === kind && !o.shut), hidden = (q) => on(q).some((o) => o.shut || o.kind === 'blocked'), over = (k + 2) % 4;
  return hidden(k) ? 'at the covered wall' : has(k, 'window') ? 'at the window' : has(k, 'door') ? 'by the door' : has(k, 'closet') ? 'by the closet' : has(over, 'door') ? 'across from the door' : has(over, 'window') ? 'facing the window' : has(over, 'closet') ? 'facing the closet' : hidden(over) ? 'facing the covered wall' : 'on the open wall';
}
/** The one worked on last comes first. Those never worked on (0) follow in the order they had. */
export const latestFirst = (list, at) => list.map((v, n) => [v, at(v), n]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(([v]) => v);
/** When the `n`th saved layout was last saved. For those from before that was kept, only their order is known, newest first: they come after the ones with a time. */
export const savedWhen = (saved, n) => (n < 0 ? 0 : saved[n].at ?? saved.length - n);
/** What to call each wall, told apart: for walls 0 to 3, and 4 for the middle of the room. `first`: the wall that gets the plainest name. */
export function wallNames(room, first = 0) {
  const names = ['', '', '', '', 'in the middle'], order = [first % 4, ...[0, 1, 2, 3].filter((k) => k !== first % 4)];
  for (const k of order.slice(0, 4)) { // few plans, each a real choice
    const name = where(room, k), twin = names.indexOf(name); names[k] = twin < 0 ? name : name === 'on the open wall' ? (twin === (k + 2) % 4 && !names.includes('on the opposite wall') ? 'on the opposite wall' : 'on the other open wall') : `${name}, ${['far', 'right', 'near', 'left'][k]} side`;
    for (let n = 2; names.indexOf(names[k]) !== k && names.filter((q) => q === names[k]).length > 1; n++) names[k] = `${name} (${n})`;
  }
  return names;
}
/** A few words for each layout: where the main piece is, and for two with it alike, the largest piece that is elsewhere. */
export function namesOf(room, layouts, from) { // `from`: the layout whose wall gets the plainest name
  const main = (items) => mainOf(items) ?? big(items)[0], at = (items) => { const m = main(items); return m === mainOf(items) ? spotOf(room, items) : m.turn; }, lead = from && main(from) ? from : layouts.find((l) => main(l)), walls = wallNames(room, lead ? at(lead) : 0);
  const first = layouts.map((items) => (main(items) ? `${called(main(items))} ${walls[at(items)]}` : 'As it is'));
  return layouts.map((items, n) => {
    const like = layouts.filter((_, k) => k !== n && first[k] === first[n]); if (!like.length) return [first[n], ''];
    // The fewest pieces that tell it from the others: one if that will do, else two.
    const others = big(items).filter((i) => i !== main(items) && i.kind !== 'coffee'), at = (l, id) => { const q = l.find((i) => i.id === id); return q && spotOf(room, [q]); }, tells = (...ids) => like.every((l) => ids.some((id) => at(l, id) !== at(items, id))), say = (i) => `${called(i)} ${walls[spotOf(room, [i])]}`;
    const one = others.find((i) => tells(i.id)); if (one) return [first[n], say(one)];
    for (const i of others) for (const q of others) if (i !== q && tells(i.id, q.id)) return [first[n], `${say(i)}, ${say(q).replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase())}`];
    const differs = others.find((i) => like.some((l) => at(l, i.id) !== at(items, i.id))); return [first[n], differs ? say(differs) : ''];
  });
}
