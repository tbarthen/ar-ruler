import test from 'node:test';
import assert from 'node:assert/strict';
import { putAll, setAll, strike } from '../src/room/remove.js';
const item = (id, x = 1) => ({ id, kind: 'petbed', x, y: 2, turn: 0 }), ids = (l) => l.map((i) => i.id);
const make = () => { const d = { base: { set: {}, items: [item('a'), item('b')], aside: [] }, one: { set: { no_vase: '0' }, layout: 'a01.2,b01.2', items: [item('b')], aside: [item('a', 9)], dropped: ['a'] }, two: { set: {}, layout: 'start', items: [item('a', 5)] }, colors: { set: {} } }; return [d, Object.entries(d)]; };
test('a piece leaves every layout, and undo puts it back where it was in each', () => {
  const [d, list] = make(), before = structuredClone(d), rec = JSON.parse(JSON.stringify(strike(list, 'a')));
  for (const k of ['base', 'one', 'two']) assert.ok(![...d[k].items, ...(d[k].aside ?? [])].some((i) => i.id === 'a')); assert.deepEqual(d.one.dropped, []); assert.equal(d.one.layout, 'b01.2'); assert.equal(d.two.layout, 'start');
  putAll(list, rec); for (const k of ['base', 'one', 'two']) { assert.deepEqual(ids(d[k].items).sort(), ids(before[k].items).sort()); assert.equal(d[k].layout, before[k].layout); } assert.deepEqual(d.one.aside, before.one.aside); assert.deepEqual(d.one.dropped, ['a']);
});
test('undo keeps what was saved in a layout since, and skips one that was deleted', () => {
  const [d, list] = make(), rec = strike(list, 'a'); d.two.items = [item('c')]; d.two.set.rug = 'navy'; putAll(list.filter(([n]) => n !== 'base'), rec); assert.deepEqual(ids(d.two.items), ['c', 'a']); assert.equal(d.two.set.rug, 'navy'); assert.deepEqual(ids(d.base.items), ['b']);
});
test('a small thing leaves every layout, and comes back', () => {
  const [d, list] = make(), before = structuredClone(d), rec = setAll(list, 'no_vase', '1'); for (const q of Object.values(d)) assert.equal(q.set.no_vase, '1'); putAll(list, JSON.parse(JSON.stringify(rec))); assert.deepEqual(d, before);
});
