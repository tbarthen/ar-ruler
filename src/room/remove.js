// Taking something out of a room for good: out of every layout, so that it doesn't come back with another one. A step like any other: it can be undone.
// `designs` is a list of [name, design]: every layout that holds furniture and choices. What was taken from each goes in a record, for undo.
// Undo puts back only the thing itself, since a layout may have been saved again in the meantime.

/** A layout's key names all its pieces with their places. Without the piece it may still be the same layout. */
const without = (key, id) => (key.includes(',') || key.startsWith(id) ? key.split(',').filter((p) => !p.startsWith(id)).join() : key);

/** Takes the piece `id` out of all designs. Gives the record. */
export function strike(designs, id) {
  const was = [];
  for (const [name, d] of designs) {
    const from = ['items', 'aside'].find((k) => d?.[k]?.some((i) => i.id === id)), key = typeof d?.layout === 'string' ? d.layout : null, next = key && without(key, id); if (!from && next === key) continue;
    was.push({ name, ...(from ? { from, item: d[from].find((i) => i.id === id) } : {}), ...(d.dropped?.includes(id) ? { dropped: true } : {}), ...(next !== key ? { key, next } : {}) });
    for (const k of ['items', 'aside']) if (d[k]) d[k] = d[k].filter((i) => i.id !== id); if (d.dropped) d.dropped = d.dropped.filter((v) => v !== id); if (next !== key) d.layout = next;
  }
  return { id, was };
}
/** Sets one choice, such as `no_vase`, in all designs. Gives the record. */
export function setAll(designs, key, value) {
  const was = []; for (const [name, d] of designs) if (d?.set && d.set[key] !== value) { was.push({ name, old: d.set[key] ?? null }); d.set[key] = value; } return { key, value, was };
}
/** Undoes either. A design that is gone by now is left out. */
export function putAll(designs, { id, key, value, was }) {
  const of = new Map(designs);
  for (const w of was) {
    const d = of.get(w.name); if (!d) continue;
    if (key) { if (d.set[key] === value) { if (w.old === null) delete d.set[key]; else d.set[key] = w.old; } continue; }
    if (w.from && ![...(d.items ?? []), ...(d.aside ?? [])].some((i) => i.id === id)) { d[w.from] = [...(d[w.from] ?? []), structuredClone(w.item)]; if (w.dropped) d.dropped = [...(d.dropped ?? []), id]; }
    if (w.key && d.layout === w.next) d.layout = w.key;
  }
}
