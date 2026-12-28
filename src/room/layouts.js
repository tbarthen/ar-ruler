// The different ways a room can be set up, to choose from: real alternatives, not the same one shifted a little.
import { arrange, ITEMS, troubles } from './plan.js';
import { cannot, middle } from './moving.js';

const MOST = 6, big = (items) => items.filter((i) => !['bed', 'nightstand', 'tv'].includes(i.kind) && !ITEMS[i.kind].loose).sort((a, b) => b.w * b.d - a.w * a.d);
/** Which pieces a room is laid out for. Layouts made for others are of no use to it. */
export const pieces = (room) => JSON.stringify([room.size, room.openings.map(({ kind, wall, at, width }) => [kind, wall, at, width]), room.items.map((i) => [i.id, i.w, i.d, i.h]).sort((a, b) => (a[0] < b[0] ? -1 : 1))]);
/** How different two layouts look: about 1 for a dresser on another wall, 3 for the bed. Pieces of the same kind and size may trade places. */
export function apart(a, b) {
  let sum = 0; const of = (items, k) => items.filter((i) => `${i.kind}${Math.round(i.w)}` === k), kinds = [...new Set(a.filter((i) => i.kind !== 'nightstand').map((i) => `${i.kind}${Math.round(i.w)}`))];
  for (const k of kinds) {
    const left = of(b, k); for (const i of of(a, k)) {
      const far = (q) => (q.turn !== i.turn ? 1 : Math.min(0.6, Math.hypot(...middle(q).map((v, n) => v - middle(i)[n])) / 50)); left.sort((p, q) => far(p) - far(q)); const q = left.shift();
      sum += (q ? far(q) : 1) * (i.kind === 'bed' ? 3 : ITEMS[i.kind].loose ? 0.15 : 1);
    }
  }
  return sum;
}
/** Works out the layouts bit by bit, so that the app stays quick to answer: yields while it works, then returns [{ key, items, aside }], best first. */
export function* findLayouts(room, begin = room.items) {
  const wants = [{}, ...big(room.items).slice(0, 3).flatMap((i) => [0, 1, 2, 3].map((wall) => ({ [i.id]: wall })))], bad = (items) => troubles(room, items), found = [], usual = bad(begin).length;
  for (const at of wants) {
    for (const l of arrange(room, room.items, { at, every: true })) { if (!l.left.length && !found.some((o) => apart(o.items, l.items) < 0.3)) found.push(l); }
    yield;
  }
  const good = []; let n = 0; for (const l of found.sort((a, b) => b.score - a.score)) { const t = bad(l.items); if (!t.some((q) => cannot(q) || q.stand || q.kind === 'path') && t.length <= usual) good.push(l); if (++n % 4 === 0) yield; }
  const out = [{ items: begin }], best = good[0]?.score ?? 0;
  const wall = (l) => l.items.find((i) => i.kind === 'bed')?.turn, full = (l) => wall(l) !== undefined && out.filter((o) => wall(o) === wall(l)).length > 1; // two with the bed on the same wall are plenty
  while (out.length < MOST) {
    let next = null, most = -Infinity;
    for (const l of good) { const d = Math.min(...out.map((o) => apart(o.items, l.items))); if (d < 0.9 || full(l) || l.score < best - 70) continue; const s = l.score + 14 * Math.min(4, d); if (s > most) { most = s; next = l; } }
    if (!next) break; out.push(next);
  }
  return out.map(({ items }, n) => ({ key: n ? items.map((i) => `${i.id}${i.turn}${Math.round(i.x)}.${Math.round(i.y)}`).sort().join() : 'start', items, aside: room.items.filter((i) => !items.some((q) => q.id === i.id)) }));
}
const called = (i) => (i.kind === 'bed' ? 'Bed' : ITEMS[i.kind].name);
function where(room, k) {
  const on = (q) => room.openings.filter((o) => o.wall === q), has = (q, kind) => on(q).some((o) => o.kind === kind && !o.shut), hidden = (q) => on(q).some((o) => o.shut || o.kind === 'blocked'), over = (k + 2) % 4;
  return hidden(k) ? 'at the covered wall' : has(k, 'window') ? 'at the window' : has(k, 'door') ? 'by the door' : has(k, 'closet') ? 'by the closet' : has(over, 'door') ? 'across from the door' : has(over, 'window') ? 'facing the window' : has(over, 'closet') ? 'facing the closet' : hidden(over) ? 'facing the covered wall' : 'on the open wall';
}
/** A few words for each layout: where the bed is, and for two with the bed alike, the largest piece that is elsewhere. */
export function namesOf(room, layouts) {
  const main = (items) => items.find((i) => i.kind === 'bed') ?? big(items)[0], first = layouts.map((items) => { const m = main(items); if (!m) return 'As it is'; const at = where(room, m.turn), open = 'on the open wall', before = at === open && layouts.map(main).find((q) => where(room, q.turn) === open);
    return `${called(m)} ${before && before.turn !== m.turn ? 'on the opposite wall' : at}`; });
  return layouts.map((items, n) => {
    const like = layouts.filter((_, k) => k !== n && first[k] === first[n]); if (!like.length) return [first[n], ''];
    const other = big(items).filter((i) => i !== main(items)).find((i) => like.some((l) => l.find((q) => q.id === i.id)?.turn !== i.turn)); return [first[n], other ? `${called(other)} ${where(room, other.turn)}` : ''];
  });
}
