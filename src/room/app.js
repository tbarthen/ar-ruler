// Room Ideas: the screens and what the buttons do.
import { arrange, BEDS, besideBed, feet, fitIn, ITEMS, makeBed, makeItem, makeRoom, newId, OPENINGS, onWall, wallLength } from './plan.js';
import { askText, choice, dress, LOOKS, readIdeas, SLOTS, surprise } from './style.js';
import { lookCard, swatch } from './swatch.js';
import * as keep from './keep.js';
import { FloorPlan } from './floor.js';
import { shopping } from './shopping.js';
import { canScan, scan } from './scan.js';

const $ = (q, root = document) => root.querySelector(q);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const SAMPLE = { name: 'Sample room', size: { w: 156, d: 144, h: 96 }, openings: [{ kind: 'window', wall: 3, at: 48, width: 54, bottom: 36, top: 82 }, { kind: 'door', wall: 2, at: 6, width: 32, bottom: 0, top: 80 }, { kind: 'closet', wall: 2, at: 78, width: 60, bottom: 0, top: 80 }], bed: 'queen', things: ['nightstand', 'nightstand', 'wide', 'plant'] };
const NOW = { walls: 'cream', floor: 'oak', wood: 'walnut', trim: 'white' };

let room = null, studio = null, plan = null, slot = null, past = [], draft = null, tipTimer, scannable = false;

// ---- moving between screens. Android's back button goes one screen back. ----
let here = 'home';
function go(name, replace) {
  document.querySelectorAll('.screen').forEach((e) => { e.hidden = e.id !== name; });
  if (name !== here) history[replace ? 'replaceState' : 'pushState']({ screen: name }, '', location.pathname + location.search);
  here = name; scrollTo(0, 0); $('#toast').hidden = true; $('meta[name=theme-color]').content = name === 'studio' ? '#1c1714' : '#f7f0e6';
  if (name !== 'studio') studio?.stop();
}
addEventListener('popstate', () => {
  if ($('#sheet').open) { $('#sheet').close(); history.pushState({ screen: here }, ''); return; }
  if (here === 'plan' && plan.done && !draft) { finishPlan(); return; }
  if (here === 'ask' && draft && draft.step > 0) { history.pushState({ screen: here }, ''); askBack(); return; }
  home();
});
async function home() {
  const worked = here === 'studio'; if (worked) await keepPicture();
  draft = null; slot = null; go('home', true);
  const rooms = await keep.listRooms().catch(() => []), html = [];
  for (const r of rooms) {
    const p = await keep.getPicture(r.id).catch(() => null);
    html.push(`<div class="room"><button data-room="${esc(r.id)}">${p ? `<img alt="" src="${URL.createObjectURL(p)}">` : lookCard(r.set)}<b>${esc(r.name)}</b><small>${feet(r.size.w)} × ${feet(r.size.d)}${r.saved.length ? ` · ${r.saved.length} idea${r.saved.length > 1 ? 's' : ''} saved` : ''}</small></button><button class="round bin" data-delete="${esc(r.id)}" aria-label="Delete ${esc(r.name)}">${icon('bin')}</button></div>`);
  }
  $('#rooms').innerHTML = (rooms.length > 1 ? '<h2>Pick up where you left off</h2>' : '') + html[0] + (rooms.length > 1 ? `<h2>Your other rooms</h2>${html.slice(1).join('')}` : '');
  if (!rooms.length) $('#rooms').innerHTML = '';
  const known = await keep.knownFolder().catch(() => null); $('[data-do=folders] small').textContent = known ? (known.allowed ? 'Up to date in your Room Ideas folder' : 'Tap to update your Room Ideas folder') : 'A Room Ideas folder, with a folder for each room';
  if (worked && known?.allowed) keep.saveFolders(rooms, listText, { quiet: true }).catch((e) => console.warn(e));
  const begin = scannable ? '<button class="NEW" data-do="scan">Scan my room</button><button class="outline" data-do="type">Type the size instead</button>' : '<button class="NEW" data-do="type">Start with my room</button>';
  $('#start').innerHTML = rooms.length ? begin.replace('NEW', 'outline').replace('Scan my room', 'Scan another room').replace('Start with my room', 'Add another room') : `<img class="hero" src="assets/hero.jpg" alt="A cozy bedroom made with this app">${begin.replace('NEW', 'primary')}<button class="plain" data-do="sample">Look around a sample room</button>`;
  $('[data-do=backup]').hidden = !rooms.length; $('[data-do=folders]').hidden = !rooms.length || !keep.canUseFolders();
}

let toastTimer;
function toast(text, ms = 3500) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms); }
function tip(text, ms = 5000) { const t = $('#tip'); t.textContent = text; t.hidden = false; clearTimeout(tipTimer); tipTimer = setTimeout(() => { t.hidden = true; }, ms); }
function sheet(html) { const s = $('#sheet'); s.innerHTML = `${html}<button class="outline" data-do="closeSheet">Close</button>`; if (!s.open) s.showModal(); s.scrollTop = 0; }
const closeSheet = () => $('#sheet').close();
$('#sheet').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeSheet(); });

// ---- a new room, one question at a time ----
const SHOWN = ['nightstand', 'low', 'tall', 'wide', 'shelf', 'desk', 'chair', 'bench', 'tv', 'lamp', 'plant', 'petbed'];
const counter = (key, label, value, { wide, has } = {}) => `<div class="count${has ? ' has' : ''}"><b>${label}</b><button data-less="${key}" aria-label="Less: ${label}">−</button><span class="${wide ? 'wide' : ''}">${value}</span><button data-more="${key}" aria-label="More: ${label}">+</button></div>`;
const switcher = (key, on, label) => `<button class="switch" role="switch" aria-checked="${on}" data-keep="${key}"><i></i>${label}</button>`;
const chips = (k, now) => { const list = SLOTS[k].list, own = choice(k, now); return `${(own.own || String(now).includes('-') ? [{ ...own, id: now }] : []).concat(list).map((o) => `<button class="chip${o.id === now ? ' on' : ''}" data-slot="${k}" data-choice="${esc(o.id)}"><i style='${swatch(k, o).replace(/'/g, '%27')}'></i>${esc(o.name)}</button>`).join('')}${['walls', 'feature', 'curtains', 'bedding', 'rug', 'wood', 'floor'].includes(k) ? `<label class="chip"><i class="any"><input type="color" data-any="${k}" value="${/^#[0-9a-f]{6}$/i.test(own.c ?? '') ? own.c : '#c8b090'}" aria-label="Any color"></i>Any color</label>` : ''}`; };
const STEPS = {
  size: { html: () => `<h2>How big is the room?</h2><p>About right is fine. You can fix it later.</p><div style="margin-top:14px">${[['w', 'Wide'], ['d', 'Deep'], ['h', 'Ceiling height']].map(([k, n]) => counter(`size.${k}`, n, feet(draft.size[k]), { wide: true })).join('')}</div>`, next: () => planScreen({ title: 'Doors and windows', text: 'Drag each one to where it is. Tap one to change it.', room: draft, done: () => ask('name') }) },
  name: { html: () => `<h2>Which room is it?</h2><div class="tiles">${['My bedroom', 'Guest room', 'Kid’s room', 'Vacation place'].map((n) => `<button data-name="${n}" class="${draft.name === n ? 'on' : ''}">${n}</button>`).join('')}</div><input id="roomName" maxlength="40" aria-label="Or type a name" placeholder="Or type a name" value="${['My bedroom', 'Guest room', 'Kid’s room', 'Vacation place'].includes(draft.name) ? '' : esc(draft.name)}">`, next: () => ask('bed') },
  bed: { html: () => `<h2>What size is the bed?</h2><div class="tiles">${Object.entries(BEDS).map(([k, b]) => `<button data-bed="${k}" class="${draft.bed === k ? 'on' : ''}">${b.name}<small>${b.w}″ × ${b.l}″</small></button>`).join('')}</div>`, next: () => ask('things') },
  things: { html: () => `<h2>What are you keeping?</h2><p>The furniture you have now that stays in the room.</p><div style="margin-top:12px">${SHOWN.map((k) => { const n = draft.things.filter((t) => t === k).length; return counter(`thing.${k}`, ITEMS[k].name, n, { has: n }); }).join('')}</div>`, next: () => ask(draft.things.length ? 'sizes' : 'now') },
  sizes: { html: () => `<h2>How big are they?</h2><p>So everything really fits. ${scannable ? 'Measure with the camera, or type it.' : 'A rough size is fine.'}</p>${[...new Set(draft.things)].map((k) => sizeCard(k)).join('')}`, next: () => ask('now') },
  now: { last: true, html: () => `<h2>What’s it like now?</h2><p>Pick the closest color. Whatever you keep stays that way in every idea.</p>${[['walls', 'Walls', 'Don’t repaint the room', 'Ideas may still use the one wall behind the bed'], ['floor', 'Floor', 'Keep it', ''], ['wood', 'Furniture', 'Keep it', '']].map(([k, n, keepIt, more]) => `<div class="now"><div><b>${n}</b>${switcher(k, draft.keep.includes(k), keepIt)}</div><div class="strip">${chips(k, draft.now[k])}</div>${more ? `<small style="padding:0 16px">${more}</small>` : ''}</div>`).join('')}`, next: finishAsking },
};
const ORDER = ['size', 'name', 'bed', 'things', 'sizes', 'now'];
function sizeCard(k) {
  const n = draft.things.filter((t) => t === k).length, z = { ...ITEMS[k], ...draft.sizes[k] }, open = draft.typing === k;
  return `<div class="now size"><div><b>${ITEMS[k].name}${n > 1 ? ` × ${n}` : ''}</b><small>${draft.sizes[k] ? '✓ ' : 'About '}${z.w}″ wide, ${z.d}″ deep, ${z.h}″ tall</small></div>${open ? ['w', 'd', 'h'].map((q) => counter(`piece.${k}.${q}`, { w: 'Wide', d: 'Deep', h: 'Tall' }[q], `${z[q]}″`)).join('') : ''}<div class="two">${scannable && k !== 'tv' ? `<button data-measure="${k}">Measure it</button>` : ''}<button data-type="${k}">${open ? 'OK' : 'Type it'}</button></div></div>`;
}
async function measurePiece(kind) {
  let z; try { z = await scan($('#scan'), ITEMS[kind].name.toLowerCase()); } catch (e) { console.error(e); return toast('Measuring didn’t start. You can type the size instead', 6000); }
  if (!z) return; for (const [q, lo] of [['w', 6], ['d', 2], ['h', 4]]) z[q] = Math.max(lo, Math.min(q === 'h' ? 96 : 120, z[q]));
  if (here === 'plan') { toast(`${z.w}″ wide, ${z.d}″ deep, ${z.h}″ tall`); const i = plan.room.items.find((q) => q.id === plan.picked); if (i) Object.assign(i, z); redraw(); } else { draft.sizes[kind] = z; drawAsk(); }
}
const begin = (more = {}) => { draft = { step: 0, name: 'My bedroom', size: { w: 144, d: 144, h: 96 }, openings: [], bed: 'queen', things: ['nightstand', 'nightstand', 'low'], sizes: {}, now: { ...NOW }, keep: ['walls', 'floor', 'wood'], items: [], set: {}, ...more }; };
function ask(name) { draft.step = ORDER.indexOf(name); drawAsk(); go('ask'); $('#askBody').scrollTop = 0; }
function drawAsk() {
  const s = STEPS[ORDER[draft.step]], body = $('#askBody'), top = body.scrollTop, sides = [...body.querySelectorAll('.strip')].map((e) => e.scrollLeft);
  body.innerHTML = s.html(); $('#askNext').textContent = s.last ? 'See my room' : 'Next'; body.scrollTop = top; body.querySelectorAll('.strip').forEach((e, i) => { e.scrollLeft = sides[i] ?? 0; });
}
function askBack() { if (draft.step <= (draft.scanned ? 1 : 0)) home(); else if (draft.step === 1) ask('size'); else if (draft.step === 5 && !draft.things.length) ask('things'); else ask(ORDER[draft.step - 1]); }
async function finishAsking() {
  const { name, size, openings, bed, things, sizes, now, keep: stay } = draft;
  const made = makeRoom({ name, size, openings, bed, things, sizes, set: { ...NOW }, now, keep: stay });
  made.set = dress(made, { ...NOW, ...LOOKS[0].set }); if (made.set.floor === undefined) made.set.floor = now.floor;
  for (const k of ['floor', 'wood']) made.set[k] = now[k];
  draft = null; await open(made, true);
  const left = things.length + 1 - made.items.length; if (left > 0) toast(`${left} thing${left > 1 ? 's don’t' : ' doesn’t'} fit well. Add ${left > 1 ? 'them' : 'it'} back under Move things`, 6000);
}
async function startScan() {
  let found; try { found = await scan($('#scan')); } catch (e) { console.error(e); return toast(e.name === 'NotAllowedError' ? 'The camera needs your OK. Tap Allow next time' : 'Scanning didn’t start. You can type the size instead', 6000); }
  if (!found) return;
  begin({ ...found, scanned: true }); draft.openings = found.openings.map((o) => ({ id: newId(), ...o }));
  planScreen({ title: 'Is this your room?', text: 'Drag anything that’s off. Tap a door you never use to say so.', room: draft, done: () => ask('name') });
}

// ---- the design screen ----
async function open(r, fresh) {
  if (!fresh) keep.saveRoom(r).catch(() => {}); // the last one worked on comes first
  room = r; room.keep ??= []; room.now ??= {}; past = []; slot = null;
  go('studio', here === 'ask' || here === 'plan'); drawPanel();
  if (fresh) await keep.saveRoom(room).catch(() => toast('This phone won’t let the app save. Free up some space'));
  if (!studio) {
    $('#cover').classList.remove('gone');
    try {
      const { Studio } = await import('./studio.js');
      const made = new Studio($('#view'), { onTap, onSettled: keepPicture, onProblem: trouble });
      await made.start((p) => { $('#cover b').style.width = `${Math.round(p * 100)}%`; });
      studio = made;
    } catch (e) { console.error(e); return trouble(e); }
  }
  show(false); $('#cover').classList.add('gone');
  if (here !== 'studio') { studio.stop(); return; }
  let seen; try { seen = localStorage.roomTip; localStorage.roomTip = '1'; } catch { /* private window */ }
  if (!seen) { tip(keep.onPhone() ? 'Drag to look around, pinch to zoom' : 'Drag to look around, scroll to zoom'); setTimeout(() => { if (here === 'studio') tip('Tap anything to change it', 6000); }, 5200); }
}
function trouble() { $('#cover').classList.remove('gone'); $('#cover').innerHTML = '<p>Your phone stopped drawing the room.</p><button class="primary" onclick="location.reload()">Open it again</button>'; }
function show(stay = true) { studio.show(room, { stay }); $('[data-do=undo]').hidden = !past.length; $('[data-do=day] use').setAttribute('href', room.day ? '#i-moon' : '#i-sun'); }
const snapshot = () => JSON.stringify({ set: room.set, items: room.items, keep: room.keep, now: room.now });
function change(action) { past.push(snapshot()); if (past.length > 60) past.shift(); action(); changed(); }
function changed() { show(); drawPanel(); keep.saveRoom(room).catch(() => {}); }
async function keepPicture() { const r = room; try { if (studio?.painter.rounds) await keep.savePicture(r.id, await studio.small()); } catch { /* the old picture will do */ } }
const same = (a, b) => ['walls', 'feature', 'curtains', 'bedding', 'rug', 'lamps', 'light', 'art'].every((k) => a[k] === b[k]);
const sets = () => [...(room.fresh ?? []).map((i, n) => ({ ...i, key: `fresh.${n}` })), ...LOOKS.map((l) => ({ name: l.name, set: l.set, key: `look.${l.id}` }))].map((l) => ({ ...l, set: dress(room, l.set) }));

function drawPanel() {
  const p = $('#panel'), left = $('.strip', p)?.dataset.of === (slot ?? 'looks') ? [$('.strip', p).scrollLeft, $('.strip', p).scrollTop] : null;
  if (slot) {
    const s = SLOTS[slot], stay = room.keep.includes(slot);
    p.innerHTML = `<div class="head"><div><h3>${slot === 'wood' && picked ? esc(ITEMS[picked.kind].name) : s.name}</h3><small>${stay ? 'Stays like this in every idea' : esc(choice(slot, room.set[slot]).name)}</small></div>${switcher(slot, stay, slot === 'walls' ? 'Don’t repaint' : 'Keep')}<button class="round" data-do="closeSlot" aria-label="Done">${icon('close')}</button></div><div class="strip wrap" data-of="${slot}">${chips(slot, room.set[slot])}</div>${slot === 'wood' && picked ? `<div class="bar" style="grid-template-columns:1fr"><button data-do="move">Move or resize it</button></div>` : ''}`;
  } else {
    p.innerHTML = `<div class="head"><h3>${room.guest ? 'Pick what you love' : room.fresh ? 'New ideas first' : 'Try a look'}</h3>${switcher('walls', room.keep.includes('walls'), 'Don’t repaint the room')}</div><div class="strip" data-of="looks">${sets().map((l) => `<button class="look${same(l.set, room.set) ? ' on' : ''}" data-look="${l.key}">${lookCard(l.set)}<span>${esc(l.name)}</span></button>`).join('')}</div>
    <div class="bar"><button class="ask" data-do="ai">${icon('ask')}Ask Claude</button><button data-do="surprise">${icon('dice')}Surprise me</button><button data-do="move">${icon('move')}Move things</button><button data-do="ideas">${icon('heart')}${room.saved.length ? `Saved (${room.saved.length})` : 'Save this'}</button></div>`;
  }
  const strip = $('.strip', p); if (left) [strip.scrollLeft, strip.scrollTop] = left; else { const on = $('.on', strip); if (on) { strip.scrollLeft = on.offsetLeft - 80; strip.scrollTop = on.offsetTop - strip.offsetTop - 60; } }
}
let picked = null;
function onTap({ slot: s, item }) {
  $('#tip').hidden = true; picked = item ?? null;
  slot = item ? (['chair', 'bench', 'plant', 'petbed', 'lamp', 'tv'].includes(item.kind) ? null : 'wood') : s;
  if (item && !slot) { room.pointed = item.id; delete room.pointed; tip(`${ITEMS[item.kind].name}: use Move things to move or remove it`, 3500); }
  drawPanel();
}
function choose(k, id) {
  if (draft) { draft.now[k] = id; return drawAsk(); }
  change(() => { room.set[k] = id; if (room.keep.includes(k)) room.now[k] = id; });
}
function toggleKeep(k) {
  const r = draft ?? room, on = !r.keep.includes(k), act = () => { r.keep = on ? [...r.keep, k] : r.keep.filter((q) => q !== k); };
  if (draft) { act(); return drawAsk(); }
  change(() => {
    act(); if (!on) return;
    if (k !== 'walls' || !room.now.walls) room.now[k] = room.set[k]; // what is there now, unless we know the real walls
    if (k === 'walls') room.set = dress(room, room.set);
  });
  if (k === 'walls') toast(on ? 'Your walls stay as they are. Ideas may use the one behind the bed' : 'Ideas may paint every wall');
}

// ---- moving things ----
function planScreen({ title, text, room: r, done, button = 'Looks right' }) {
  plan ??= new FloorPlan($('#floor'), { onChange: () => status(), onPick: () => tools() });
  plan.done = done; plan.layouts = null; $('#plan h2').textContent = title; $('#plan header p').textContent = text; $('#plan > .primary').textContent = button;
  go('plan'); plan.show(r, null); status(); tools();
}
function status() {
  const t = plan.bad, e = $('#fits'); if (!plan.room.items.length) { e.textContent = ''; return; }
  e.textContent = t.length ? `${t[0].text}${t.length > 1 ? ` (+${t.length - 1} more)` : ''}` : 'Everything fits, with room to walk'; e.className = t.length ? 'bad' : '';
}
function tools() {
  const r = plan.room, item = r.items.find((i) => i.id === plan.picked), o = r.openings.find((q) => q.id === plan.picked), t = $('#tools');
  if (item) t.innerHTML = `${item.kind === 'bed' ? `<div class="two">${Object.entries(BEDS).map(([k, b]) => `<button data-bedsize="${k}" class="${item.bed === k ? 'on' : ''}">${b.name}</button>`).join('')}</div>` : `<div class="two">${counter('item.w', 'Wide', `${Math.round(item.w)}″`)}${counter('item.d', 'Deep', `${Math.round(item.d)}″`)}</div>`}<div class="two">${scannable && !['bed', 'tv'].includes(item.kind) ? `<button data-measure="${item.kind}">Measure</button>` : ''}<button class="act" data-do="turn">${icon('turn')}Turn</button><button class="act" data-do="remove">${icon('bin')}Remove</button></div>`;
  else if (o) t.innerHTML = `<div class="two">${Object.entries(OPENINGS).map(([k]) => `<button data-kind="${k}" class="${o.kind === k ? 'on' : ''}">${{ door: 'Door', closet: 'Closet', window: 'Window', blocked: 'Never used' }[k]}</button>`).join('')}</div><div class="two">${counter('open.width', 'Wide', `${Math.round(o.width)}″`)}<button class="act" data-do="remove">${icon('bin')}Remove</button></div>`;
  else t.innerHTML = `<div class="two">${r.items.length ? `<button class="act" data-do="layout">${icon('dice')}Try another layout</button>` : ''}<button data-do="add">+ Add something</button></div>`;
}
const redraw = () => { plan.draw(); status(); tools(); };
function finishPlan() {
  const { done } = plan; plan.done = null; plan.picked = null; done?.();
}
function moveThings() {
  const before = snapshot(), start = JSON.stringify([room.items, room.openings, room.size]);
  planScreen({ title: 'Move things', text: `Drag anything. ${keep.onPhone() ? 'Pinch' : 'Scroll'} to zoom. Red means it’s too tight.`, room, button: 'Done', done: () => { if (start !== JSON.stringify([room.items, room.openings, room.size])) past.push(before); go('studio', true); slot = null; show(start === JSON.stringify([room.items, room.openings, room.size])); drawPanel(); keep.saveRoom(room).catch(() => {}); } });
}
function layout() {
  const r = plan.room; plan.layouts ??= arrange(r).filter((l) => l.left.length === 0 || r.items.length > 8); plan.nth = (plan.nth ?? 0) + 1;
  const now = JSON.stringify(r.items.map((i) => [i.id, Math.round(i.x), Math.round(i.y)]).sort()), other = plan.layouts.filter((l) => JSON.stringify(l.items.map((i) => [i.id, Math.round(i.x), Math.round(i.y)]).sort()) !== now);
  if (!other.length) return toast('This is the only way it all fits');
  r.items = structuredClone(other[plan.nth % other.length].items); plan.picked = null; redraw();
}
function addSheet() {
  const beds = !plan.room.items.some((i) => i.kind === 'bed') && plan.room.items.length;
  sheet(`<h2>Add something</h2><div class="tiles">${(draft && !plan.room.items.length ? [] : [...(beds ? ['bed'] : []), ...SHOWN]).map((k) => `<button data-add="${k}">${ITEMS[k].name}</button>`).join('')}${Object.keys(OPENINGS).filter((k) => k !== 'blocked').map((k) => `<button data-hole="${k}">${OPENINGS[k]}</button>`).join('')}</div><button class="outline" data-do="roomSize">Change the room’s size</button>`);
}
function addItem(kind) {
  const r = plan.room, item = kind === 'bed' ? makeBed('queen') : makeItem(kind);
  const spot = kind === 'bed' ? arrange(r, [item])[0]?.items[0] : fitIn(r, item); r.items = [...r.items, spot ?? { ...item, x: r.size.w / 2, y: r.size.d / 2 - item.d / 2, turn: 0 }];
  if (kind === 'nightstand') r.items = besideBed(r, r.items, { keepAll: true }); if (!spot) toast('There’s no free spot for it. Move something first'); plan.picked = item.id; closeSheet(); redraw();
}
function addHole(kind) {
  const w = { door: 32, closet: 60, window: 40 }[kind], r = plan.room, o = { id: newId(), kind, wall: 2, width: w, at: Math.round(r.size.w / 2 - w / 2), bottom: kind === 'window' ? 36 : 0, top: 80 }; r.openings.push(o); plan.picked = o.id; closeSheet(); redraw();
}
function sizeSheet() { sheet(`<h2>Room size</h2><div>${[['w', 'Wide'], ['d', 'Deep'], ['h', 'Ceiling height']].map(([k, n]) => counter(`room.${k}`, n, feet(plan.room.size[k]), { wide: true })).join('')}</div>`); }
function resize(r) { // keep everything inside when the walls move
  for (const o of r.openings) { const L = wallLength(r, o.wall); o.width = Math.min(o.width, L - 4); o.at = Math.max(1, Math.min(o.at, L - o.width - 1)); o.top = Math.min(o.top, r.size.h - 3); }
  if (r.items.length) { const best = arrange(r)[0]; if (best && !best.left.length) r.items = best.items; else for (const i of r.items) { i.x = Math.min(i.x, r.size.w); i.y = Math.min(i.y, r.size.d); } }
}
const STEP = { size: [60, 480, 3], item: [6, 120, 1], open: [12, 144, 1] };
function step(key, by) {
  const [group, k, side] = key.split('.');
  if (group === 'piece') { const z = draft.sizes[k] ??= { w: ITEMS[k].w, d: ITEMS[k].d, h: ITEMS[k].h }; z[side] = Math.max(side === 'd' ? 2 : side === 'h' ? 4 : 6, Math.min(96, z[side] + by)); return drawAsk(); }
  if (group === 'thing') { if (by > 0) { if (draft.things.filter((t) => t === k).length < 4) draft.things.push(k); } else { const i = draft.things.lastIndexOf(k); if (i >= 0) draft.things.splice(i, 1); } return drawAsk(); }
  if (group === 'size' || group === 'room') { const s = (group === 'size' ? draft : plan.room).size, [lo, hi] = k === 'h' ? [80, 168] : STEP.size; s[k] = Math.max(lo, Math.min(hi, Math.round(s[k] + by))); if (group === 'size') { draft.openings.forEach(() => {}); resize(draft); return drawAsk(); } resize(plan.room); redraw(); return sizeSheet(); }
  const r = plan.room, thing = group === 'item' ? r.items.find((i) => i.id === plan.picked) : r.openings.find((o) => o.id === plan.picked); if (!thing) return;
  const [lo, hi] = STEP[group]; thing[k] = Math.max(k === 'd' ? 2 : lo, Math.min(hi, thing[k] + by));
  if (group === 'open') { const L = wallLength(r, thing.wall); thing.width = Math.min(thing.width, L - 2); thing.at = Math.min(thing.at, L - thing.width - 1); }
  redraw();
}

// ---- ideas: saved, from an AI, and from someone else ----
function ideas() {
  if (!room.saved.length) return saveIdea();
  sheet(`<h2>Saved ideas</h2><button class="primary" data-do="save">Save what’s on screen</button><div class="grid">${room.saved.map((i) => `<div class="idea"><button class="look" data-idea="${esc(i.id)}"><img alt="" data-pic="${esc(i.id)}"><span>${esc(i.name)}</span></button>${i.loved ? '<span class="loved">♥ Loved</span>' : ''}<button class="round bin" data-unsave="${esc(i.id)}" aria-label="Delete ${esc(i.name)}">${icon('bin')}</button></div>`).join('')}</div><button class="outline" data-do="sendRoom">${room.guest ? 'Send my picks back' : 'Send these to someone to pick from'}</button>`);
  $('#sheet').querySelectorAll('[data-pic]').forEach(async (e) => { const i = room.saved.find((q) => q.id === e.dataset.pic), p = await keep.getPicture(i.id).catch(() => null); if (p) e.src = URL.createObjectURL(p); else e.outerHTML = lookCard({ ...room.set, ...i.set }); });
}
async function saveIdea() {
  const already = room.saved.find((i) => same(i.set, room.set) && JSON.stringify(i.items ?? room.items) === JSON.stringify(room.items)); if (already) { closeSheet(); return toast('Already saved'); }
  const match = sets().find((l) => same(l.set, room.set)), base = match?.name ?? 'My idea', n = room.saved.filter((i) => i.name.startsWith(base)).length, idea = { id: newId(), name: n ? `${base} ${n + 1}` : base, set: { ...room.set }, items: structuredClone(room.items) };
  await keep.savePicture(idea.id, await studio.small()).catch(() => {}); room.saved.unshift(idea); await keep.saveRoom(room).catch(() => {}); closeSheet(); drawPanel(); toast('Saved ♥');
}
let wish = '';
function aiSheet() {
  sheet(`<h2>What would you like?</h2><p>This sends a picture of your room to Claude, using your own account. ChatGPT and Gemini work too.</p><textarea id="wish" placeholder="Like: a getaway for the two of us">${esc(wish)}</textarea><div class="words">${['Cozier', 'Lighter', 'Uses navy', 'Softer, more romantic', 'Surprise us'].map((w) => `<button data-word="${w}">${w}</button>`).join('')}</div><button class="primary" data-do="aiSend">Send to Claude</button><button class="outline" data-do="paste">Paste Claude’s answer</button>`);
}
async function aiSend() {
  wish = $('#wish').value.trim(); const s = room.size, text = askText({ wish, set: room.set, keep: room.keep, address: location.origin + location.pathname, about: `It is ${feet(s.w)} by ${feet(s.d)}, ${feet(s.h)} high. Furniture that stays: ${room.items.map((i) => ITEMS[i.kind].name.toLowerCase()).join(', ')}.` });
  // The share menu must open right after the tap, so the picture was made when the sheet opened.
  const file = aiSend.file; navigator.clipboard?.writeText(text).catch(() => {});
  const how = await keep.send({ title: 'My room', text, file }); if (!how) return;
  sheet(`<h2>${how === 'sent' ? 'Now look at Claude’s answer' : 'Almost there'}</h2><p>${how === 'sent' ? 'Your question was copied too. If only the picture arrived, paste it in Claude and send.' : 'The picture is in your downloads and your question is copied. In Claude, paste, drop the picture in, and send.'}</p>${how === 'sent' ? '' : '<a class="primary link" target="_blank" rel="noreferrer" href="https://claude.ai/new">Open Claude</a>'}<p>Then tap the link in Claude’s answer, and the ideas show up here in your room.</p><button class="primary" data-do="paste">Paste Claude’s answer instead</button>`);
}
async function paste() {
  let text = ''; try { text = await navigator.clipboard.readText(); } catch { /* ask below */ }
  if (takeIdeas(text)) return closeSheet();
  sheet('<h2>Paste Claude’s answer</h2><p>In Claude, hold your finger on the answer, tap Copy, then paste it here.</p><textarea id="answer"></textarea><button class="primary" data-do="useAnswer">Show the ideas</button>');
}
function takeIdeas(text) {
  const list = readIdeas(text ?? '', room.set); if (!list.length) return false;
  room.fresh = list; change(() => { room.set = dress(room, list[0].set); }); slot = null; drawPanel(); $('#panel .strip').scrollTo(0, 0); toast(`${list.length} new idea${list.length > 1 ? 's' : ''}. This is the first`); return true;
}
function shareSheet() {
  sheet(`<h2>Share</h2><button class="row" data-do="sendPicture"><b>A picture</b><small>What you see now, in high quality</small></button><button class="row" data-do="sendRoom"><b>${room.guest ? 'My picks' : 'The whole room'}</b><small>${room.guest ? 'Send back the ideas you saved' : 'A link. They look around, save what they love, and send it back'}</small></button>${room.guest ? '' : '<button class="row" data-do="sendMine"><b>My other phone or computer</b><small>A link that opens this room there, as yours</small></button>'}<button class="row" data-do="shop"><b>Shopping list</b><small>Everything in this look, sized for this room</small></button><button class="row" data-do="rename"><b>Rename this room</b><small>${esc(room.name)}</small></button>`);
}
async function sendPicture() {
  closeSheet(); const c = $('#view'), k = Math.min(3, 2400 / Math.max(c.width, c.height));
  const blob = await studio.picture({ width: Math.round(c.width * k), height: Math.round(c.height * k) });
  sheet('<h2>Your picture is ready</h2><button class="primary" data-do="sendNow">Send it</button>'); sendPicture.file = new File([blob], 'my-room.jpg', { type: 'image/jpeg' });
}
async function sendMine() {
  const how = await keep.send({ title: room.name, url: `${location.origin}${location.pathname}?own${await keep.toLink(room)}` });
  if (how) { closeSheet(); if (how === 'copied') toast('Link copied. Open it on the other one', 5000); }
}
async function sendRoom() {
  if (room.guest && !room.saved.length) { closeSheet(); return toast('Save an idea you love first'); }
  const url = location.origin + location.pathname + await keep.toLink(room, room.guest ? 'pick' : 'room');
  const how = await keep.send({ title: 'Room Ideas', text: room.guest ? 'These are the ones I love:' : 'Have a look around our room. Tap “Save this” on what you love, then send it back to me:', url });
  if (how) { closeSheet(); if (how === 'copied') toast('Link copied. Paste it in a message'); }
}
const listText = (r) => `Shopping list: ${r.name}\n\n${shopping(r).map((l) => `• ${l.what}\n  ${l.size}`).join('\n')}\n`;
function shop() {
  const list = shopping(room); shop.text = listText(room);
  sheet(`<h2>Shopping list</h2><p>Sized for a room of ${feet(room.size.w)} × ${feet(room.size.d)}. Check sizes before you cut or order.</p>${list.map((l) => `<div class="buy"><div><b>${esc(l.what)}</b><small>${esc(l.size)}</small></div><a target="_blank" rel="noreferrer" href="https://www.google.com/search?tbm=shop&q=${encodeURIComponent(l.find)}">Find</a></div>`).join('')}<button class="primary" data-do="sendList">Send the list</button>`);
}

/** Links that open the app: someone's room, their picks, or ideas from an AI. */
async function openLink() {
  const hash = location.hash; if (!hash) return false; history.replaceState({ screen: 'home' }, '', location.pathname + location.search);
  const rooms = await keep.listRooms().catch(() => []);
  if (hash.startsWith('#ideas=')) {
    if (!readIdeas(hash, NOW).length) { toast('That link has no ideas in it'); return false; }
    let r = rooms[0]; if (!r) { r = makeRoom({ ...SAMPLE, set: { ...NOW, ...LOOKS[0].set } }); toast('Shown in a sample room'); }
    await open(r, !rooms.length); takeIdeas(hash); return true;
  }
  let got; try { got = await keep.fromLink(hash); } catch (e) { console.warn(e); } if (!got) { toast('That link didn’t come through whole. Ask for it again', 6000); return false; }
  const mine = rooms.find((r) => r.id === got.room.id);
  if (got.kind === 'pick') {
    const r = mine ?? got.room; for (const i of got.room.saved) { const known = r.saved.find((q) => q.id === i.id || same(q.set, i.set)); if (known) known.loved = true; else r.saved.unshift({ ...i, loved: true }); }
    await keep.saveRoom(r); await open(r); const first = r.saved.find((i) => i.loved); if (first) change(() => { room.set = { ...first.set }; }); ideas(); return true;
  }
  if (mine) { await open(mine); return true; }
  // `own` marks a room made for the person who opens it; otherwise it is someone else's, shown to pick from.
  const own = /[?&]own\b/.test(location.search), theirs = own || !got.room.saved.length ? {} : { fresh: got.room.saved, saved: [] };
  await open({ ...got.room, ...theirs, guest: !own }, true); return true;
}

// ---- zoom and keys ----
const zoom = (k) => (here === 'plan' ? plan.zoomBy(k) : studio?.glide(k));
addEventListener('keydown', (e) => {
  if ($('#sheet').open || /INPUT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey || !['studio', 'plan'].includes(here)) return;
  const look = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] }[e.key];
  if (e.key === '+' || e.key === '=') zoom(1.35); else if (e.key === '-') zoom(1 / 1.35); else if (look && here === 'studio' && studio) studio.turnBy(look[0] / studio.zoom, look[1] / studio.zoom); else if (e.key === 'Escape' && here === 'studio' && slot) actions.closeSlot(); else if (e.key === 'Delete' && here === 'plan' && plan.picked) actions.remove(); else return;
  e.preventDefault();
});

// ---- every tap ----
const actions = {
  scan: startScan, type: () => { begin(); draft.openings = [{ id: newId(), kind: 'window', wall: 3, at: 50, width: 44, bottom: 36, top: 80 }, { id: newId(), kind: 'door', wall: 2, at: 8, width: 32, bottom: 0, top: 80 }]; ask('size'); },
  sample: () => open(makeRoom({ ...SAMPLE, set: { ...NOW, ...LOOKS[0].set } }), true),
  askBack, askNext: () => STEPS[ORDER[draft.step]].next(), leave: () => home(), undo: () => { const p = past.pop(); if (p) { Object.assign(room, JSON.parse(p)); changed(); } },
  day: () => { room.day = !room.day; show(); keep.saveRoom(room).catch(() => {}); tip(room.day ? 'Daytime' : 'Evening', 1500); }, stand: () => studio.next(), share: shareSheet, closeSlot: () => { slot = null; drawPanel(); }, closeSheet,
  surprise: () => { const seen = sets().map((l) => l.set); let s; for (let i = 0; i < 8; i++) { s = dress(room, surprise(room.set, room.keep.filter((k) => k !== 'walls'))); if (!seen.some((q) => same(q, s))) break; } change(() => { room.set = s; }); },
  move: moveThings, ideas, save: saveIdea, ai: async () => { aiSheet(); aiSend.file = null; const blob = await studio.picture(); aiSend.file = new File([blob], 'my-room.jpg', { type: 'image/jpeg' }); }, aiSend, paste, useAnswer: () => { if (takeIdeas($('#answer').value)) closeSheet(); else toast('There’s no idea link in that. Copy the whole answer'); },
  planDone: finishPlan, layout, add: addSheet, roomSize: sizeSheet, remove: () => { const r = plan.room; r.items = r.items.filter((i) => i.id !== plan.picked); r.openings = r.openings.filter((o) => o.id !== plan.picked); plan.picked = null; redraw(); },
  turn: () => { const i = plan.room.items.find((q) => q.id === plan.picked), was = i.turn; const h = was % 2 === 0, cx = h ? i.x : i.x + (was === 3 ? i.d : -i.d) / 2, cy = h ? i.y + (was === 0 ? i.d : -i.d) / 2 : i.y; i.turn = (was + 1) % 4; const L = wallLength(plan.room, i.turn), along = Math.max(i.w / 2, Math.min(L - i.w / 2, i.turn % 2 ? cy : cx)), off = Math.max(1, [cy, plan.room.size.w - cx, plan.room.size.d - cy, cx][i.turn] - i.d / 2); if (i.kind === 'bed') { plan.back(i, along); return redraw(); } [i.x, i.y] = onWall(plan.room, i.turn, along, off); redraw(); },
  sendPicture, sendNow: async () => { const how = await keep.send({ title: 'My room', file: sendPicture.file }); if (how) { closeSheet(); if (how === 'saved') toast('Picture saved'); } }, sendRoom, sendMine, shop, closer: () => zoom(1.35), farther: () => zoom(1 / 1.35), sendList: async () => { if (await keep.send({ title: 'Shopping list', text: shop.text }) === 'copied') toast('List copied'); },
  rename: () => { sheet(`<h2>Name this room</h2><textarea id="newName" maxlength="40">${esc(room.name)}</textarea><button class="primary" data-do="named">Save</button>`); }, named: () => { room.name = $('#newName').value.trim().slice(0, 40) || room.name; keep.saveRoom(room).catch(() => {}); closeSheet(); },
  backup: async () => { const how = await keep.send({ title: 'Room Ideas backup', file: keep.backup(await keep.listRooms()) }); if (how === 'saved') toast('Backup saved to your downloads'); }, folders: async () => { try { await keep.saveFolders(await keep.listRooms(), listText); toast('Saved in your Room Ideas folder. It stays up to date from now on', 5000); await home(); } catch (e) { if (e.name !== 'AbortError') throw e; } }, restore: async () => { if (await keep.knownFolder()) sheet('<h2>Bring rooms back</h2><button class="primary" data-do="fromFolder">From my Room Ideas folder</button><button class="outline" data-do="pickFile">Pick another file</button>'); else $('#file').click(); }, pickFile: () => { closeSheet(); $('#file').click(); }, fromFolder: async () => { const n = await keep.restoreFolder(); closeSheet(); if (n) { toast(`${n} room${n === 1 ? '' : 's'} back`); await home(); } },
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b || b.closest('#scan')) return; const d = b.dataset;
  try {
    if (d.do) await actions[d.do]?.(); else if (d.room) await open((await keep.listRooms()).find((r) => r.id === d.room));
    else if (d.delete) { sheet(`<h2>Delete this room?</h2><p>Its saved ideas go too.</p><button class="primary" data-really="${esc(d.delete)}">Delete it</button>`); } else if (d.really) { await keep.deleteRoom((await keep.listRooms()).find((r) => r.id === d.really)); closeSheet(); await home(); }
    else if (d.look) { const l = sets().find((q) => q.key === d.look); change(() => { room.set = l.set; }); } else if (d.choice) choose(d.slot, d.choice); else if (d.keep) toggleKeep(d.keep);
    else if (d.less) step(d.less, -1); else if (d.more) step(d.more, 1); else if (d.name) { draft.name = d.name; drawAsk(); } else if (d.bed) { draft.bed = d.bed; drawAsk(); } else if (d.measure) await measurePiece(d.measure); else if (d.type) { draft.typing = draft.typing === d.type ? null : d.type; if (draft.typing) draft.sizes[d.type] ??= { w: ITEMS[d.type].w, d: ITEMS[d.type].d, h: ITEMS[d.type].h }; drawAsk(); } else if (d.bedsize) { const i = plan.room.items.find((q) => q.id === plan.picked); Object.assign(i, { bed: d.bedsize, w: BEDS[d.bedsize].w + 6, d: BEDS[d.bedsize].l + 6 }); plan.place(i, [i.x + [0, -1, 0, 1][i.turn] * i.d / 2, i.y + [1, 0, -1, 0][i.turn] * i.d / 2]); redraw(); }
    else if (d.kind) { const o = plan.room.openings.find((q) => q.id === plan.picked); o.kind = d.kind; if (d.kind === 'window' && !o.bottom) o.bottom = 36; if (d.kind !== 'window') { o.bottom = 0; o.top = Math.max(o.top, 78); } redraw(); }
    else if (d.add) addItem(d.add); else if (d.hole) addHole(d.hole); else if (d.word) { const w = $('#wish'); w.value = w.value.trim() ? `${w.value.trim()}, ${d.word.toLowerCase()}` : d.word; }
    else if (d.idea) { const i = room.saved.find((q) => q.id === d.idea); closeSheet(); change(() => { room.set = { ...room.set, ...i.set }; if (i.items) room.items = structuredClone(i.items); }); }
    else if (d.unsave) { room.saved = room.saved.filter((i) => i.id !== d.unsave); keep.deletePicture(d.unsave).catch(() => {}); await keep.saveRoom(room); drawPanel(); if (room.saved.length) ideas(); else closeSheet(); }
  } catch (err) { console.error(err); toast(err.message || 'That didn’t work. Try again'); }
});
// Holding + or − keeps going.
let holding; document.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-more],[data-less]'); if (!b) return; const { more, less } = b.dataset; if ((more ?? less).startsWith('thing')) return; clearInterval(holding); holding = setTimeout(() => { holding = setInterval(() => step(more ?? less, more ? 2 : -2), 90); }, 400); });
for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, () => { clearTimeout(holding); clearInterval(holding); });
document.addEventListener('change', async (e) => {
  if (e.target.dataset.any) { const k = e.target.dataset.any, base = k === 'feature' ? 'same' : SLOTS[k].list[0].id; choose(k, `${base}-${e.target.value.slice(1)}`); }
  if (e.target.id === 'file' && e.target.files[0]) { try { const n = await keep.restore(e.target.files[0]); toast(`${n} room${n === 1 ? '' : 's'} back`); await home(); } catch (err) { toast(err.message); } e.target.value = ''; }
});
document.addEventListener('input', (e) => { if (e.target.id === 'roomName') draft.name = e.target.value.trim() || 'My bedroom'; });
document.addEventListener('visibilitychange', () => { if (document.hidden && here === 'studio' && room) keepPicture(); });

history.replaceState({ screen: 'home' }, '');
scannable = await canScan();
if (!await openLink()) await home();
document.documentElement.dataset.ready = '1';
addEventListener('hashchange', () => openLink());
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
