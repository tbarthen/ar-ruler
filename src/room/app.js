// Room Ideas: the screens and what the buttons do.
import { arrange, BEDS, bedSize, besideBed, feet, fitIn, ITEMS, makeBed, makeItem, makeRoom, newId, OPENINGS, onWall, wallLength, giveSize, giveStyle, modelOf, MODELS, spotAt, tidy, CHECKED, startingDesign, daylight, atExit, mainOf, spotOf, troubles, wayOut, trimOf, drawersMeet, openDrawers, pullOf, STAND, NOTES, coverable, coverKey, coverOn, coverStays, curtainOn, isShut, keepCover, nowHere, noteCovers, shutKey, mineSpan, oneByOne, ownCovers, rugPlace, setTall, tallKnown, unlock, withCovers } from './plan.js';
import { ABOUT, askText, choice, coversStay, dress, dye, LIKED, lockedOut, lockedWords, LOOKS, readIdeas, SLOTS, SMALL, hasSmall, surprise, KINDS, kindAs, kindColors, kindOf, kindSample, ownAs, ownColors, ownCover, ownFrom, ownIn, ownKinds, ownWords, seenSet, woodKey, woodOf } from './style.js';
import { lookCard, ownCard, ownDye, planCard, swatch, wallCard, kindCard, standCard } from './swatch.js';
import { apart, findLayouts, keepsPins, latestFirst, namesOf, pieces, savedWhen, wallNames } from './layouts.js';
import { bareWhy, framesOf, hangIdeas, hangUp, dressed, hungAt, inShort, named, ownIdea, placeAt, schemes, startWith, whereTo } from './wallart.js';
import { measureInPhoto } from '../photo.js';
import { measureRoom } from './look.js';
import { INCH } from '../units.js';
import * as keep from './keep.js';
import * as drive from './drive.js';
import * as claude from './claude.js';
import { colorName, readPalette, tint } from './colors.js';
import { ideasFor, looksFrom, notesWords, renew, wear, weights, worn } from './harmony.js';
import { fitImage } from './own.js';
import { mineOf, mineRef, sizeWords, usedIn } from './mine.js';
import { hold, images, isGone, lookAgain } from './images.js';
import { emptyInbox, findLink, inbox, linksIn, readPhoto, siteOf, together, wordsIn } from './inspire.js';
import { FloorPlan } from './floor.js';
import { THIS, tipsFor } from './tips.js';
import { fitFacts, shopping } from './shopping.js';
import { bringBack as putBack, buzz, cannot, carry, middle, setAside, turned } from './moving.js';
import { putAll, setAll, strike } from './remove.js';
import { canScan, scan } from './scan.js';
import { hidden, placeSizes, Sizes, sizesOf } from './sizes.js';
import { bareWalls, inches, notePhoto, setBare, setTrim, sits, trimGuessed, wallBehind } from './walls.js';

const $ = (q, root = document) => root.querySelector(q);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const SAMPLE = { name: 'Sample room', size: { w: 172, d: 144, h: 96 }, openings: [{ kind: 'window', wall: 3, at: 48, width: 54, bottom: 36, top: 82 }, { kind: 'door', wall: 2, at: 6, width: 32, bottom: 0, top: 80 }, { kind: 'closet', wall: 2, at: 78, width: 60, bottom: 0, top: 80 }], bed: 'queen', things: ['nightstand', 'nightstand', 'wide', 'plant'] };
const NOW = { walls: 'cream', floor: 'oak', wood: 'walnut', trim: 'white' };

const DECOR = 1; // what a room starts with on its walls, once
/** The sample is always the same one, so that what was saved in it is still there. It is not one of the person's own rooms. */
const isSample = (r) => r.name === SAMPLE.name, spaces = async () => (await keep.listRooms()).filter((r) => !isSample(r)), usable = async () => { const own = await spaces(); return own.length ? own : keep.listRooms(); };
const sampleRoom = async () => (await keep.listRooms().catch(() => [])).find(isSample) ?? makeRoom({ ...SAMPLE, set: { ...NOW, ...LOOKS[0].set } });
let room = null, studio = null, plan = null, slot = null, past = [], draft = null, tipTimer, scannable = false;

// ---- moving between screens: rooms, a room's layouts, one of them. Every way back goes one screen back. ----
let here = 'home', arrived = null; // arrived: when the screen that was gone back to is there
function go(name, replace) {
  document.querySelectorAll('.screen').forEach((e) => { e.hidden = e.id !== name; });
  if (name !== here) history[replace ? 'replaceState' : 'pushState']({ screen: name, over: replace ? history.state?.over : here }, '', location.pathname + location.search); // `over`: what is one step back
  here = name; if (name !== 'studio') setMoving(false); scrollTo(0, 0); $('#toast').hidden = true; $('meta[name=theme-color]').content = name === 'studio' ? '#1c1714' : '#f7f0e6';
  if ((name === 'home' || name === 'layouts') && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (name !== 'studio') studio?.stop(); if (name !== 'layouts') $('#layoutList').innerHTML = $('#layoutMore').innerHTML = '';
}
let erased = -1e9; // when Backspace was last pressed
addEventListener('popstate', (e) => {
  if (performance.now() - erased < 500) { history.pushState({ screen: here, over: e.state?.screen }, ''); return; } // some browsers go back at Backspace
  if ($('#sheet').open) { $('#sheet').close(); history.pushState({ screen: here }, ''); return; }
  if (here === 'plan' && plan.done && !draft) { finishPlan(); return; }
  if (here === 'ask' && draft && draft.step > 0) { history.pushState({ screen: here }, ''); askBack(); return; }
  if (here === 'studio' && untold()) { history.pushState({ screen: here, over: e.state?.screen }, ''); leave(); return; }
  if (here === 'studio' && hasLayouts()) { arrived = showLayouts(e.state?.screen === 'layouts'); return; }
  arrived = home();
});
const hasLayouts = () => !!room && !room.guest && room.items.length > 0;
function leave() { if (here === 'studio') return leavePage(goBack); goBack(); }
function goBack() {
  trial = null;
  const to = here === 'studio' && hasLayouts() ? 'layouts' : 'home'; if (history.state?.over === to) return new Promise((done) => { addEventListener('popstate', () => done(arrived), { once: true }); history.back(); });
  return to === 'layouts' ? showLayouts(true) : home();
}
/** All layouts of this room, to pick one from. */
async function showLayouts(replace) { await keepPicture(); slot = null; findWays(); drawLayouts(); go('layouts', replace); }
function drawLayouts() {
  $('#layouts h1').textContent = room.name; $('#layoutList').innerHTML = layoutCards(); $('#layoutMore').innerHTML = `<button class="outline" data-do="notes">${notesName()}</button>`;
}
/** From the list into the room. */
function enter() { if (here !== 'layouts') return; settle(); slot = null; tab = 'layouts'; go('studio'); }
/** The buttons that start a room. */
function drawStart(has = !!$('#rooms').children.length) {
  const begin = scannable ? '<button class="NEW" data-do="scan">Scan my room</button><button class="outline" data-do="type">Type the size instead</button>' : '<button class="NEW" data-do="type">Start with my room</button>';
  $('#start').innerHTML = has ? begin.replace('NEW', 'outline').replace('Scan my room', 'Scan another room').replace('Start with my room', 'Add another room') : `<img class="hero" src="assets/hero.jpg" alt="A cozy bedroom made with this app">${begin.replace('NEW', 'primary')}<button class="outline" data-do="loadRooms">Load my saved rooms</button><button class="plain" data-do="sample">Look around a sample room</button>`;
}
async function home() {
  if (here === 'studio') await keepPicture();
  draft = null; slot = null; go('home', true);
  const rooms = await spaces().catch(() => []), html = [];
  for (const r of rooms) {
    const p = await keep.getPicture(r.id).catch(() => null);
    html.push(`<div class="room"><button data-room="${esc(r.id)}">${p ? `<img alt="" src="${URL.createObjectURL(p)}">` : lookCard(r.set)}<b>${esc(r.name)}</b><small>${feet(r.size.w)} × ${feet(r.size.d)}</small></button><button class="newer" data-newer="${esc(r.id)}" hidden></button><button class="round pen" data-rename="${esc(r.id)}" aria-label="Rename ${esc(r.name)}">${icon('pen')}</button><button class="round bin" data-delete="${esc(r.id)}" aria-label="Delete ${esc(r.name)}">${icon('bin')}</button></div>`);
  }
  $('#rooms').innerHTML = html.join(''); const pair = rooms.find((r) => rooms.some((q) => q !== r && sameName(q, r)));
  $('#twins').innerHTML = pair ? `<button class="pill tap" data-compare="${esc(pair.id)}">${icon('eye')}<span>${rooms.filter((q) => sameName(q, pair)).length} rooms are called ${esc(pair.name)}<small>See how they differ</small></span></button>` : '';
  drawCloud(); if (!coming) syncNow();
  drawStart(rooms.length);
  $('#keep').hidden = !rooms.length;
}

// ---- saving and loading: one dialog for both. The main place is picked beforehand, and rooms save there by themselves. ----
const main = () => { try { return JSON.parse(localStorage.getItem('room-ideas-main')); } catch { return null; } }, setMain = (m) => localStorage.setItem('room-ideas-main', JSON.stringify(m)), isMain = (p) => { const m = main(); return !!m && m.kind === p.kind && (m.who ?? '') === (p.who ?? ''); };
const DEVICE = keep.onPhone() ? 'This phone' : 'This computer', count = (n) => `${n} room${n === 1 ? '' : 's'}`;
const sameName = (a, b) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase(), when = (r) => r.touched || 0, date = (t) => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', ...(new Date(t).getFullYear() === new Date().getFullYear() ? { hour: 'numeric', minute: '2-digit' } : { year: 'numeric' }) });
let newer = {}, twins = [], gone = { who: '', ids: [] }, cloud = '', coming = false, soon, spotFor = null; // newer: { room id: { who, file, both } }; spotFor: what is chosen in the dialog
async function placeSheet(mode, only) { // only: the rooms it is about, by id, when not all
  const all = drive.accounts(), was = main(), first = was && (was.kind === 'here' || drive.signInId()) ? was : drive.signInId() ? { kind: 'drive', who: all[0] ?? '' } : { kind: 'here' };
  spotFor = { mode, only, names: only && (await these(only)).map((r) => r.name), kind: first.kind, who: first.who ?? '', always: isMain(first) || !main(), folder: !!await keep.knownFolder().catch(() => null) }; drawPlace();
}
function drawPlace() {
  const { mode, only, kind, who, always, folder } = spotFor, all = drive.accounts(), saving = mode === 'save', folders = keep.canUseFolders();
  const row = (k, w, i, name, more) => { const on = k === kind && w === who; return `<button class="row from place${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-place="${esc(`${k}|${w}`)}">${icon(i)}<span><b>${name}${isMain({ kind: k, who: w }) ? '<em>Main</em>' : ''}</b><small>${more}</small></span></button>`; };
  sheet(`<h2>${saving ? 'Save my rooms' : 'Load my rooms'}</h2>${only ? `<p>${only.length === 1 ? `${esc(spotFor.names[0])} is` : `${count(only.length)} are`} only on ${DEVICE.toLowerCase()}. Where else should ${only.length === 1 ? 'it' : 'they'} be saved?</p>` : ''}<div role="radiogroup" aria-label="Where">${all.map((w) => row('drive', w, 'cloud', 'Google Drive', esc(w))).join('')}${!drive.signInId() ? '' : row('drive', '', 'cloud', all.length ? 'Another Google account' : 'Google Drive', all.length ? 'Google asks which one' : 'The same rooms on every device')}${row('here', '', 'folder', DEVICE, folder ? 'Your Room Ideas folder' : saving ? (folders ? 'In a folder you pick' : 'As a file') : 'A file you saved')}</div>
    <button class="switch always" role="switch" aria-checked="${always}" data-do="always"><i></i><span>Make this my main place<small>Picked for you next time${kind === 'drive' || folders ? ', and rooms save there by themselves' : ''}</small></span></button>
    <button class="primary" data-do="placeGo">${saving ? 'Save' : 'Next'}</button>${kind === 'drive' && who ? '<button class="plain wide" data-do="forget">Sign out of this account</button>' : kind === 'here' && folder ? `<button class="plain wide" data-do="placeOther">${saving ? 'Pick a different folder' : 'Pick a file instead'}</button>` : ''}`);
}
async function placeGo(other) {
  const { mode, only, kind, who, always } = spotFor, chosen = kind === 'drive' ? { kind, who } : { kind };
  if (kind === 'drive') {
    const after = { todo: mode, main: always, only };
    if (!who || !drive.ready(who)) return drive.connect(who, after);
    closeSheet(); if (mode === 'load') return lookInDrive(who, always); mark(chosen, always); return saveToDrive(who, only);
  }
  if (mode === 'load') { const file = other ? null : spotFor.folder && await keep.folderFile(); closeSheet(); if (file) return takeFile(file, { always, list: true }); fileMain = always; $('#file').click(); return; }
  const rooms = await these(only); let got; if (keep.canUseFolders()) { try { got = await keep.saveFolders(rooms, listText, { other }); } catch (e) { if (e.name === 'AbortError') return; throw e; } } else if (!await keep.send({ title: 'Room Ideas', file: await keep.backup(rooms) })) return;
  mark(chosen, always); closeSheet(); cloud = ''; if (!keep.canUseFolders()) for (const r of rooms) decline(r.id, 'file'); fromFolder(got?.newer ?? {}); drawCloud(); const open = rooms.find((r) => got?.newer[r.id]); if (open) return newerSheet(open); toast(keep.canUseFolders() ? 'Saved in your Room Ideas folder' : 'Saved');
}
const these = async (ids) => (await spaces()).filter((r) => !ids || ids.includes(r.id));
const mark = (chosen, always) => { if (always) setMain(chosen); else if (isMain(chosen) || !main()) setMain(null); };
/** Saves to one Google account, because they asked. */
async function saveToDrive(who, only) {
  toast('Saving…', 60000); let got; const shown = isMain({ kind: 'drive', who }); if (shown) { cloud = 'busy'; drawCloud(); } // not "Saved" before it is
  try { got = await drive.check(who, () => these(only), listText, 'save'); } catch (e) { if (e.why === 'signin') return drive.connect(who, { todo: 'save', main: shown, only }); if (shown) { cloud = e.why ? e.message : 'Google Drive had a problem'; drawCloud(); } throw e; }
  fromDrive(who, got.newer, only); gone = { who, ids: got.gone }; cloud = ''; await homeOnly();
  const open = Object.keys(got.newer), room = open.length && (await spaces()).find((r) => r.id === open[0]); $('#toast').hidden = true;
  if (room) newerSheet(room); else if (gone.ids.length) await goneSheet(); else toast('Saved to Google Drive', 5000);
}
/** A room that was deleted elsewhere is still here. They say what happens to it. */
async function goneSheet() {
  const r = (await keep.listRooms()).find((q) => q.id === gone.ids[0]); if (!r) { gone.ids.shift(); return gone.ids.length ? goneSheet() : drawCloud(); }
  const pic = await keep.getPicture(r.id).catch(() => null), twin = (await spaces()).some((q) => q.id !== r.id && sameName(q, r));
  sheet(`<h2>${esc(r.name)} was deleted</h2><p>It’s no longer in Google Drive, but it’s still on ${DEVICE.toLowerCase()}. Delete it here too?${twin ? ` Your other ${esc(r.name)} stays.` : ''}</p><div class="versus">${versus(pic && URL.createObjectURL(pic), r, '', [`${feet(r.size.w)} × ${feet(r.size.d)}`, `Window wall: ${windowsOf(r)}`])}</div><button class="primary" data-gone="delete">Delete it here too</button><button class="outline" data-gone="keep">Keep it, and save it to Google Drive again</button>`);
}
async function goneGo(how) {
  const id = gone.ids.shift(), { who } = gone, r = (await keep.listRooms()).find((q) => q.id === id); closeSheet(); await drive.unlink(who, id);
  if (how === 'keep') return saveToDrive(who, r && [r.id]); if (r) await keep.deleteRoom(r); await homeOnly(); toast('Deleted');
}
/** The first screen again, without a look in Google Drive. */
const homeOnly = async () => { coming = true; try { await home(); } finally { coming = false; } };

// ---- loading: first what is there, to pick from. Nothing changes here until every question is answered. ----
let picking = null, fileMain = false; // picking: { rooms: [{ room, photo, on, same, match, data?, file?, box? }], who?, file?, always, answers }
async function lookInDrive(who, always, leave) {
  toast('Looking in Google Drive…', 60000); let rooms;
  try { rooms = await drive.look(who); } catch (e) { if (e.why === 'signin') return drive.connect(who, { todo: 'load', main: always }); throw e; }
  $('#toast').hidden = true; if (!rooms.length) { mark({ kind: 'drive', who }, always); drawCloud(); return toast(`No rooms saved in ${who} yet`, 5000); }
  await startPicking({ rooms, who, always, leave });
}
/** A file with one room in it was already picked, so that isn't asked twice. */
async function takeFile(file, { always, list } = {}) {
  const rooms = await keep.look(file); if (!rooms.length) return toast('There are no rooms in that file');
  await startPicking({ rooms, file, always }, !list && rooms.length === 1);
}
const pickedAt = (p) => when(p.room), savedAt = (p) => Date.parse(p.file?.modifiedTime) || 0;
/** Below 0: the one here is older, above 0: it is newer, 0: not known. */
const order = (here, there) => (here && there ? here - there : 0);
/** The room here that a loaded one would be mistaken for: the same one, or else the latest that is called the same. */
const matchOf = (p, own, used) => own.find((r) => r.id === p.room.id) ?? own.filter((r) => sameName(r, p.room) && !used?.has(r.id)).sort((a, b) => when(b) - when(a))[0];
async function startPicking(what, straight) {
  const own = await spaces(); picking = { ...what, answers: new Map() };
  for (const p of picking.rooms) { p.match = matchOf(p, own); p.same = p.match?.id === p.room.id && drive.stamp(p.match) === drive.stamp(p.room); p.on = straight || (!p.same && !(p.match && order(when(p.match), pickedAt(p)) > 0)); }
  if (straight) await pickGo(); else drawPicking();
}
const compared = (p) => { const o = order(when(p.match), pickedAt(p)); return o < 0 ? 'Newer than the one here' : o > 0 ? 'Older than the one here' : 'Different from the one here'; };
function drawPicking() {
  const { rooms, who } = picking, open = rooms.filter((p) => !p.same), n = open.filter((p) => p.on).length;
  sheet(`<h2>${open.length ? 'Which rooms do you want?' : 'You already have the latest'}</h2><p>${who ? `In Google Drive, ${esc(who)}` : `Saved on ${DEVICE.toLowerCase()}`}</p>${rooms.map((p, i) => `<button class="row from pick${p.on && !p.same ? ' on' : ''}" role="checkbox" aria-checked="${p.on && !p.same}" data-pick="${i}"${p.same ? ' disabled' : ''}>${shotOf(p.photo, p.room)}<span><b>${esc(p.room.name)}</b><small>${feet(p.room.size.w)} × ${feet(p.room.size.d)}${pickedAt(p) ? `, changed ${date(pickedAt(p))}` : savedAt(p) ? `, saved ${date(savedAt(p))}` : ''}</small>${p.same ? '<small>Already on this device</small>' : p.match ? `<small class="how">${compared(p)}</small>` : ''}</span><i>${icon('check')}</i></button>`).join('')}
    ${open.length ? `<button class="primary" data-do="pickGo"${n || picking.leave ? '' : ' disabled'}>${n ? `Load ${count(n)}` : picking.leave ? 'Leave it in Google Drive' : 'Pick a room to load'}</button>` : ''}`, open.length ? 'Cancel' : 'Close');
}
const shotOf = (src, r) => (src ? `<img alt="" src="${esc(src)}">` : lookCard(r.set));
/** Asks about every picked room that would be mistaken for one here, then loads. */
async function pickGo() {
  const { rooms, who, answers } = picking, own = await spaces(), used = new Set([...answers.values()].map((a) => a.mine.id));
  for (const p of rooms) if (p.on && !p.same && !answers.has(p)) {
    const m = matchOf(p, own, used); if (!m || (m.id === p.room.id && (drive.stamp(m) === drive.stamp(p.room) || (who && drive.untouched(who, m))))) continue; // nothing here would be lost
    picking.asked = { p, mine: m }; return twinSheet(p, m);
  }
  await loadPicked();
}
async function twinSheet(p, m) {
  const o = order(when(m), pickedAt(p)), pic = await keep.getPicture(m.id).catch(() => null), extra = m.saved.filter((i) => !p.room.saved.some((q) => q.id === i.id)).length, [mine, theirs] = differ([m, p.room]);
  const over = (kind) => `<button class="${kind}" data-do="pickOver">Replace the one here</button>`, both = (kind) => `<button class="${kind}" data-do="pickBoth">Keep both</button>`;
  sheet(`<h2>You already have a room called ${esc(m.name)}</h2><div class="versus">${versus(pic && URL.createObjectURL(pic), m, DEVICE, mine, o > 0 && 'Newer')}${versus(p.photo, p.room, picking.who ? 'Google Drive' : 'The file', theirs, o < 0 && 'Newer')}</div><p>Replacing removes the one on ${DEVICE.toLowerCase()}${extra ? `, with ${extra} saved layout${extra === 1 ? '' : 's'} only it has` : ''}. ${picking.who ? 'Google Drive keeps what it has.' : 'The file stays as it is.'}</p>${o < 0 ? over('primary') + both('outline') : both('primary') + over('outline')}`, 'Cancel');
}

// ---- telling rooms of one name apart, by what is in them ----
const versus = (src, r, title, lines, tag, more = '') => `<div>${shotOf(src, r)}${title ? `<b>${title}</b>` : ''}${lines.map((l) => `<small>${esc(l)}</small>`).join('')}${when(r) ? `<small>Changed ${date(when(r))}</small>` : ''}${tag ? `<em>${tag}</em>` : ''}${more}</div>`;
const some = (n, one, many = `${one}s`) => (n ? `${n} ${n === 1 ? one : many}` : `No ${many}`);
/** For each room its size, and what isn't the same in all of them. */
function differ(rooms) {
  const all = (r) => [...r.items, ...(r.aside ?? [])], kinds = [...new Set(rooms.flatMap((r) => all(r).map((i) => i.kind)))], size = (r, k) => all(r).filter((i) => i.kind === k).map((i) => `${Math.round(i.w)}″ × ${Math.round(i.d)}″`).sort().join(', ');
  const look = [['Window wall', windowsOf], ...['walls', 'bedding', 'rug'].map((k) => [SLOTS[k].name, (r) => choice(k, r.set[k]).name])];
  const facts = [...look.map(([name, of]) => (r) => `${name}: ${of(r)}`), ...kinds.map((k) => (r) => { const z = size(r, k); return z ? `${ITEMS[k].name}: ${z}` : `No ${ITEMS[k].name.toLowerCase()}`; }), (r) => some(r.openings.filter((o) => o.kind !== 'window').length, 'door or closet', 'doors and closets'), (r) => some(r.openings.filter((o) => o.kind === 'window').length, 'window'), (r) => some(r.saved.length, 'saved layout'), (r) => some((r.inspo ?? []).length, 'inspiration idea'), (r) => some((r.notes ?? []).length, 'shopping note')];
  const told = facts.map((f) => rooms.map(f)).filter((l) => new Set(l).size > 1); return rooms.map((r, i) => [`${feet(r.size.w)} × ${feet(r.size.d)}`, ...told.map((l) => l[i])]);
}
async function compareSheet(id) {
  const own = await spaces(), one = own.find((r) => r.id === id), rooms = own.filter((r) => sameName(r, one)), lines = differ(rooms), synced = drive.accounts();
  const cards = await Promise.all(rooms.map(async (r, i) => { const pic = await keep.getPicture(r.id).catch(() => null); if (synced.length) lines[i].push(synced.some((w) => drive.has(w, r.id)) ? 'Also in Google Drive' : 'Only on this device'); return versus(pic && URL.createObjectURL(pic), r, '', lines[i], '', `<span class="two"><button data-rename="${esc(r.id)}">Rename</button><button data-delete="${esc(r.id)}">Delete</button></span>`); }));
  sheet(`<h2>${rooms.length} rooms called ${esc(one.name)}</h2><p>${lines.every((l) => l.join() === lines[0].join()) ? 'They have the same size, furniture and colors.' : 'This is how they differ.'} They are separate: what you do to one never changes the other.</p><div class="versus">${cards.join('')}</div>`);
}
const answer = (how) => { const { p, mine } = picking.asked; picking.answers.set(p, { how, mine }); return pickGo(); };
async function loadPicked() {
  const { rooms, who, file, always, answers } = picking, on = rooms.filter((p) => p.on && !p.same); if ($('#sheet').open) closeSheet(); toast('Loading…', 60000);
  for (const { how, mine: m } of answers.values()) if (how === 'both') { const name = `${m.name.slice(0, 44)} (this device)`; if (on.some((p) => p.room.id === m.id)) await keep.copyRoom(m, name); else await keep.saveRoom({ ...m, name }); }
  if (who) await drive.take(who, on, rooms.filter((p) => !p.on), spaces); else await keep.restore(file, on.map((p) => p.room.id));
  for (const [p, { how, mine: m }] of answers) if (how === 'over' && !on.some((q) => q.room.id === m.id)) { // only now that the other one is safely here
    const kept = new Set([...p.room.saved, ...p.room.inspo].map((i) => i.id)), rest = (l) => (l ?? []).filter((i) => !kept.has(i.id)); drive.removed(m.id); delete newer[m.id]; await keep.deleteRoom({ ...m, saved: rest(m.saved), inspo: rest(m.inspo) });
  }
  for (const p of on) delete newer[p.room.id]; twins = []; mark(who ? { kind: 'drive', who } : { kind: 'here' }, always); picking = null; cloud = ''; await homeOnly(); toast(on.length ? `${count(on.length)} loaded` : 'Left in Google Drive');
}
function drawCloud() {
  drawMain(); if (!behind) return; const box = $('#cloud'), on = behind.kind === 'drive'; if (box.hidden) box.innerHTML = ''; box.hidden = false;
  box.insertAdjacentHTML('beforeend', `<button data-do="catchUp" class="pill tap">${icon(on ? 'cloud' : 'folder')}<span>${on ? 'Update Google Drive' : 'Update my Room Ideas folder'}<small>${behind.n === 1 ? `${esc(behind.name)} has` : `${count(behind.n)} have`} changes that aren’t there yet</small></span></button>`);
}
function drawMain() {
  const m = main(), box = $('#cloud'), pill = (kind, text, todo) => `<${todo ? `button data-do="${todo}"` : 'p'} class="pill ${kind}">${icon(m.kind === 'drive' ? 'cloud' : 'folder')}<span>${text}</span></${todo ? 'button' : 'p'}>`;
  document.querySelectorAll('[data-newer]').forEach((e) => { const n = newer[e.dataset.newer]; e.hidden = !n; e.innerHTML = n ? `${icon(n.both ? 'cloud' : 'save')}<span>${n.both ? 'Changed in two places. Choose one' : `Get newer from ${n.folder ? 'your folder' : 'Google Drive'}`}</span>` : ''; }); box.hidden = !m || (m.kind === 'here' && !keep.canUseFolders()); if (box.hidden) return;
  if (m.kind === 'here') { box.innerHTML = cloud === 'saved' ? pill('ok', `Saved on ${DEVICE.toLowerCase()}`) : cloud === 'tap' ? pill('tap', 'Save to my Room Ideas folder', 'folderAgain') : ''; return; }
  box.innerHTML = !drive.ready(m.who) ? pill('tap', 'Get the latest from Google Drive', 'driveOn') : cloud === 'busy' ? pill('busy', 'Checking Google Drive…') : cloud ? pill('tap', `${esc(cloud)}<small>Your rooms are safe on this device. Tap to try again</small>`, 'syncNow') : gone.ids.length && gone.who === m.who ? pill('tap', 'A room was deleted on another device<small>Tap to see which one</small>', 'seeGone') : twins.length ? pill('tap', `There’s another ${esc(twins[0])} in Google Drive<small>Tap to see it and choose</small>`, 'seeTwins') : Object.keys(newer).length ? '' : pill('ok', 'Saved in Google Drive');
}
/** Keeps the main place up to date: saves what changed here and looks for what is newer there. Never in the way: it says how it went on the first screen. */
async function syncNow() {
  clearTimeout(soon); await syncOthers(); const m = main();
  if (m?.kind === 'here' && keep.canUseFolders()) { const rooms = await spaces(); try { const got = rooms.length && await keep.saveFolders(rooms, listText, { quiet: true }); if (got) fromFolder(got.newer); cloud = !rooms.length ? '' : got ? (Object.keys(got.newer).length ? '' : 'saved') : 'tap'; } catch (e) { console.warn(e); cloud = 'tap'; } return drawCloud(); }
  if (m?.kind !== 'drive' || !drive.ready(m.who) || cloud === 'busy') return drawCloud(); cloud = 'busy'; drawCloud(); let added = 0, renamed = false;
  try { const got = await drive.check(m.who, spaces, listText); fromDrive(m.who, got.newer); twins = got.twins; gone = { who: m.who, ids: got.gone }; added = got.added; renamed = got.renamed; cloud = ''; } catch (e) { console.warn(e); cloud = e.why === 'signin' ? '' : e.why ? e.message : 'Google Drive had a problem'; }
  if (here === 'home' && (added || renamed)) { await homeOnly(); if (added) toast(`${count(added)} from Google Drive`); } drawCloud();
}
keep.watch.saved = () => { clearTimeout(soon); soon = setTimeout(syncNow, 6000); };
// ---- each room knows where it is saved. Every save goes there too; a room that is only on this device is offered another place. ----
const fromDrive = (who, list, only) => { for (const [id, n] of Object.entries(newer)) if (n.who === who && (!only || only.includes(id))) delete newer[id]; Object.assign(newer, list); };
const fromFolder = (list) => { for (const [id, n] of Object.entries(newer)) if (n.folder) delete newer[id]; Object.assign(newer, list); };
const placeName = (p) => (p.kind === 'drive' ? 'Google Drive' : 'your Room Ideas folder');
/** The places outside this browser where a room is saved, or will be by itself because it is the main one: [{ kind, who }]. */
function keptAt(r) {
  const m = main(), l = drive.accounts().filter((w) => drive.has(w, r.id)).map((who) => ({ kind: 'drive', who })); if (keep.inFolder(r.id)) l.push({ kind: 'here' });
  if (m && (m.kind === 'drive' ? drive.signInId() : keep.canUseFolders()) && !l.some((p) => p.kind === m.kind && (p.who ?? '') === (m.who ?? ''))) l.push(m); return l;
}
/** Which rooms aren't offered another place again: { room id: 'no' | 'file' }. */
const DECLINED = 'room-ideas-asked', declined = () => { try { return JSON.parse(localStorage.getItem(DECLINED)) ?? {}; } catch { return {}; } }, decline = (id, how) => localStorage.setItem(DECLINED, JSON.stringify({ ...declined(), [id]: how }));
/** Puts rooms in one place they are kept: 'ok', 'tap' (it needs the person), 'newer' or 'gone' (they have to choose). */
async function putIn(p, rooms, quiet) {
  const ids = rooms.map((r) => r.id);
  if (p.kind === 'here') { const got = await keep.saveFolders(rooms, listText, { quiet: true }); if (!got) return 'tap'; for (const id of ids) if (newer[id]?.folder) delete newer[id]; Object.assign(newer, got.newer); return Object.keys(got.newer).length ? 'newer' : 'ok'; }
  if (!drive.ready(p.who)) return 'tap'; let got; try { got = await drive.check(p.who, async () => rooms, listText, 'save'); } catch (e) { if (e.why === 'signin') return 'tap'; throw e; }
  fromDrive(p.who, got.newer, ids); if (got.gone.length && !quiet) gone = { who: p.who, ids: got.gone }; return got.gone.length ? 'gone' : Object.keys(got.newer).length ? 'newer' : 'ok';
}
let offering = null, behind = null; // what a dialog about one save is for: { r, p?, text }; what a place still lacks, for the first screen
const later = new Set(); // places not to ask about again until the app is opened anew
/** After a save on this device, because somebody asked for one: the same save everywhere the room is kept, and what came of it. */
async function saveOut(r, text) {
  if (r.guest || isSample(r)) return toast(text); const to = keptAt(r), device = DEVICE.toLowerCase();
  if (!to.length) { const was = declined()[r.id]; return was ? toast(was === 'file' ? `${text}, on ${device}. The file you saved doesn’t have this change` : `${text}, only on ${device}`, 5000) : offerSheet(r, text); }
  toast('Saving…', 60000); const done = [], tap = [], shown = to.some((p) => p.kind === 'drive' && isMain(p) && drive.ready(p.who)); let ask = '', wrong = null; if (shown) { cloud = 'busy'; drawCloud(); }
  for (const p of to) try { const how = await putIn(p, [r]); if (how === 'ok') done.push(placeName(p)); else if (how === 'tap') tap.push(p); else ask = how; } catch (e) { console.warn(e); wrong ??= [p, e.why ? e.message : `${placeName(p).replace(/^y/, 'Y')} had a problem`]; }
  if (shown) { cloud = wrong ? wrong[1] : ''; drawCloud(); }
  const free = !$('#sheet').open, there = done.length ? `, also in ${[...new Set(done)].join(' and ')}` : '';
  if (ask && free) { $('#toast').hidden = true; return ask === 'newer' ? newerSheet(r) : goneSheet(); }
  if (tap.length && free && !later.has(placeKey(tap[0]))) { $('#toast').hidden = true; return tapSheet(r, tap[0], text); }
  if (wrong) return toast(`${text} on ${device}${there}. ${wrong[1]}, so it isn’t in ${placeName(wrong[0])} yet. The app will try again`, 8000);
  if (tap.length || ask) return toast(`${text} on ${device}${there}, but not yet in ${tap.length ? placeName(tap[0]) : 'the other place'}`, 6000);
  toast(`${text}${there}`, 4500); drawCloud();
}
const placeKey = (p) => `${p.kind}|${p.who ?? ''}`;
/** Only on this device: another place, in one tap. */
async function offerSheet(r, text) {
  const all = drive.accounts(), folders = keep.canUseFolders(), known = folders && await keep.knownFolder().catch(() => null), row = (k, i, name, more) => `<button class="row from place" data-offer="${esc(k)}">${icon(i)}<span><b>${name}</b><small>${more}</small></span></button>`;
  sheet(`<h2>${esc(text)}, but only on ${DEVICE.toLowerCase()}</h2><p>If this browser’s data is ever cleared, ${esc(r.name)} is gone. Save it somewhere else too?${folders || drive.signInId() ? ' From then on, every save goes there as well.' : ''}</p>${drive.signInId() ? all.map((w) => row(`drive|${w}`, 'cloud', 'Google Drive', esc(w))).join('') + row('drive|', 'cloud', all.length ? 'Another Google account' : 'Google Drive', all.length ? 'Google asks which one' : 'Your room on every device') : ''}${row('here|', 'folder', DEVICE, known ? 'Your Room Ideas folder' : folders ? 'In a folder you pick' : 'As a file. Later saves don’t change it')}`, 'Not now');
  offering = { r, text };
}
/** It is kept there, but that place can only be reached after a tap. */
function tapSheet(r, p, text) {
  const on = p.kind === 'drive'; sheet(`<h2>${esc(text)}, but not yet in ${placeName(p)}</h2><p>${on ? `Google asks you to sign in again after about an hour. You come right back here, and ${esc(r.name)} is saved there.` : 'Your browser asks before the app may use that folder again.'}</p><button class="primary" data-offer="${esc(placeKey(p))}">${on ? 'Save to Google Drive' : 'Save to my folder'}</button>`, 'Not now');
  offering = { r, p, text };
}
$('#sheet').addEventListener('close', () => { if ($('#sheet').open) return; const o = offering; offering = null; if (!o) return; if (o.p) later.add(placeKey(o.p)); else decline(o.r.id, 'no'); toast(`${o.text}, only on ${DEVICE.toLowerCase()}`, 4000); drawCloud(); });
async function takeOffer(key) {
  const [kind, who] = key.split('|'), { r, text } = offering, p = { kind, who };
  if (kind === 'drive' && !(who && drive.ready(who))) { offering = null; return toGoogle(who, { todo: 'room', room: r.id, text }); }
  if (kind === 'here') {
    let got; try { if (keep.canUseFolders()) got = await keep.saveFolders([r], listText); else if (!await keep.send({ title: 'Room Ideas', file: await keep.backup([r]) })) return; } catch (e) { if (e.name === 'AbortError') return; throw e; } // still open: they can pick something else
    offering = null; closeSheet(); if (!got) { decline(r.id, 'file'); return toast('Saved as a file', 4500); } for (const id in got.newer) newer[id] = got.newer[id]; return got.newer[r.id] ? newerSheet(r) : toast(`${text}, also in your Room Ideas folder`, 4500);
  }
  offering = null; closeSheet(); toast('Saving…', 60000); const how = await putIn(p, [r]);
  if (how === 'tap') return toGoogle(who, { todo: 'room', room: r.id, text }); $('#toast').hidden = true; if (how === 'newer') return newerSheet(r); if (how === 'gone') return goneSheet(); toast(`${text}, also in Google Drive`, 4500);
}
/** Over to Google to sign in, for one room. What is on show in it is still there afterwards. */
function toGoogle(who, after) {
  const inside = here !== 'home' && room?.id === after.room; if (inside) try { sessionStorage.setItem('room-ideas-view', snapshot()); } catch { /* it opens with its starting design */ }
  drive.connect(who, { ...after, who, inside });
}
async function backInRoom(who, { room: id, text, inside, who: asked }) {
  const r = (await keep.listRooms()).find((q) => q.id === id); if (!r) return;
  if (inside) { await open(r); try { const v = sessionStorage.getItem('room-ideas-view'); sessionStorage.removeItem('room-ideas-view'); const opened = snapshot(); if (v && v !== opened) { Object.assign(room, JSON.parse(v)); past = [opened]; changed(); } } catch (e) { console.warn(e); } }
  if (asked && asked !== who) return toast(`That was ${who}. ${r.name} is saved in ${asked}, so it isn’t up to date there yet`, 8000);
  toast('Saving…', 60000); const now = inside ? room : r, how = await putIn({ kind: 'drive', who }, [now]); $('#toast').hidden = true; if (how === 'newer') return newerSheet(now); if (how === 'gone') return goneSheet();
  toast(how === 'ok' ? `${text}, also in Google Drive` : 'Google Drive didn’t let the app in. Save again to retry', 5000); syncNow();
}
/** Quietly brings rooms up to date in places other than the main one, and notes what can't be without a tap. */
async function syncOthers() {
  const late = new Map(), rooms = await spaces().catch(() => []);
  for (const r of rooms) for (const p of keptAt(r)) if (!isMain(p) && (p.kind === 'here' || !drive.untouched(p.who, r))) late.set(placeKey(p), { p, rooms: [...(late.get(placeKey(p))?.rooms ?? []), r] });
  behind = null; for (const { p, rooms: l } of late.values()) try { if (await putIn(p, l, true) === 'tap') { const n = p.kind === 'here' ? await keep.lacking(l) : l; if (n.length) behind ??= { ...p, n: n.length, name: n[0].name }; } } catch (e) { console.warn(e); }
}
/** Save on the first screen: every room to where it is saved already, and a choice for those that are only here. */
async function saveAll(back) {
  const rooms = await spaces(), loose = rooms.filter((r) => !keptAt(r).length), places = new Map(); for (const r of rooms) for (const p of keptAt(r)) places.set(placeKey(p), { p, rooms: [...(places.get(placeKey(p))?.rooms ?? []), r] });
  if (!places.size) return placeSheet('save'); toast('Saving…', 60000); let ask = null;
  for (const { p, rooms: l } of [...places.values()].sort((a, b) => (b.p.kind === 'here') - (a.p.kind === 'here'))) { // the folder first, while the tap still counts
    if (p.kind === 'here') { let got; try { got = await keep.saveFolders(l, listText); } catch (e) { if (e.name === 'AbortError') { $('#toast').hidden = true; return; } throw e; } fromFolder(got.newer); const r = l.find((q) => got.newer[q.id]); if (r) ask ??= () => newerSheet(r); else if (isMain(p)) cloud = 'saved'; continue; }
    const how = await putIn(p, l); if (how === 'tap') { if (back === p.who) throw new Error('Google Drive didn’t let the app in. Tap Save to try again'); return drive.connect(p.who, { todo: 'all', who: p.who }); } if (how === 'newer') ask ??= () => newerSheet(l.find((r) => newer[r.id])); if (how === 'gone') ask ??= goneSheet;
  }
  if (isMain({ kind: 'drive', who: main()?.who })) cloud = ''; behind = null; $('#toast').hidden = true; drawCloud(); if (ask) return ask();
  if (loose.length) { await placeSheet('save', loose.map((r) => r.id)); return; }
  sheet(`<h2>Saved</h2><p>Your rooms are up to date here:</p>${[...places.values()].map(({ p, rooms: l }) => `<div class="row from place">${icon(p.kind === 'drive' ? 'cloud' : 'folder')}<span><b>${p.kind === 'drive' ? 'Google Drive' : 'Your Room Ideas folder'}</b><small>${p.kind === 'drive' ? `${esc(p.who)}, ` : ''}${count(l.length)}</small></span></div>`).join('')}<button class="outline" data-do="elsewhere">Save somewhere else too</button>`, 'Done');
}
/** Back from Google's sign-in: on with what they were doing. */
async function signedIn({ who, after }) {
  const m = main();
  if (after?.todo === 'sync') { if (m?.who === who) return syncNow(); return toast(`That was ${who}. Your main place is ${m?.who}`, 7000); }
  if (after?.todo === 'room') return backInRoom(who, after);
  if (after?.todo === 'rest') { await syncNow(); return toast(after.who === who ? 'Google Drive is up to date' : `That was ${who}. Your rooms are saved in ${after.who}`, 6000); }
  if (after?.todo === 'all') { if (after.who === who) return saveAll(who); return toast(`That was ${who}. Your rooms are saved in ${after.who}`, 7000); }
  if (after?.todo === 'load') return lookInDrive(who, !!after.main); mark({ kind: 'drive', who }, !!after?.main); await saveToDrive(who, after?.only);
}
function newerSheet(r) {
  const place = newer[r.id].folder ? 'your folder' : 'Google Drive', at = new Date(newer[r.id].file.modifiedTime).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), b = (how, text, kind) => `<button class="${kind}" data-settle="${how}" data-of="${esc(r.id)}">${text}</button>`;
  sheet(newer[r.id].both ? `<h2>${esc(r.name)} was changed in two places</h2><p>Here, and on another device (${esc(at)}). Which one do you want?</p>${b('both', 'Keep both', 'primary')}${b('theirs', `The one in ${place}`, 'outline')}${b('mine', 'The one on this device', 'outline')}` : `<h2>There’s a newer ${esc(r.name)}</h2><p>Saved to ${place} from another device, ${esc(at)}.</p>${b('theirs', 'Load the newer one', 'primary')}<button class="outline" data-stay="${esc(r.id)}">Open this one anyway</button>`);
}
function renameSheet(r) { renameSheet.room = r; sheet(`<h2>Name this room</h2><textarea id="newName" maxlength="40">${esc(r.name)}</textarea><button class="primary" data-do="named">Save</button>`); }

let toastTimer;
let heldBack = null; // what the message on show offers to unlock
function toast(text, ms = 3500) { heldBack = null; const t = $('#toast'); t.textContent = text; t.hidden = false; if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms); }
function tip(text, ms = 5000) { const t = $('#tip'); t.textContent = text; t.hidden = false; clearTimeout(tipTimer); tipTimer = setTimeout(() => { t.hidden = true; }, ms); }
function sheet(html, close = 'Close') { offering = null; const s = $('#sheet'); s.innerHTML = `${html}<button class="outline" data-do="closeSheet">${close}</button>`; if (!s.open) { $('#toast').hidden = true; s.showModal(); s.focus(); } s.scrollTop = 0; typeHere(); }
const closeSheet = () => $('#sheet').close();
// A press beside the dialog closes it. Not one that began in it, such as marking text with the mouse and letting go further out, nor one on its own margin.
const outside = (e) => { const r = $('#sheet').getBoundingClientRect(); return e.target === $('#sheet') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
let pressed = false; $('#sheet').addEventListener('pointerdown', (e) => { pressed = outside(e); }); $('#sheet').addEventListener('click', (e) => { if (pressed && outside(e) && !asking) closeSheet(); pressed = false; });
/** Whether something is typed into, so that every key belongs to it. */
const TYPED = 'textarea, input:not([type=color], [type=file]), [contenteditable=true]', typing = (e) => !!e.target.closest?.(TYPED);
/** With a mouse there is a keyboard too: the cursor goes in the dialog's text box. On a phone that would only bring up its keyboard. */
function typeHere() { const box = matchMedia('(hover: hover) and (pointer: fine)').matches && $('#sheet').querySelector(TYPED); if (!box) return; box.focus({ preventScroll: true }); if (box.value !== undefined) box.setSelectionRange(box.value.length, box.value.length); }

// ---- a new room, one question at a time ----
const SHOWN = ['nightstand', 'low', 'tall', 'wide', 'shelf', 'desk', 'sofa', 'coffee', 'table', 'chair', 'bench', 'tv', 'lamp', 'plant', 'petbed'];
const counter = (key, label, value, { wide, has } = {}) => `<div class="count${has ? ' has' : ''}"><b>${label}</b><button data-less="${key}" aria-label="Less: ${label}">−</button><span class="${wide ? 'wide' : ''}">${value}</span><button data-more="${key}" aria-label="More: ${label}">+</button></div>`;
const lock = (key, on, text, say = '') => `<button class="lock${on ? ' on' : ''}" data-keep="${key}"${say ? ` aria-label="${say}"` : ''}>${icon(on ? 'lock' : 'unlock')}<span>${text}</span></button>`;
/** The lock of what the panel is about, which says what it does. */
const lockLine = (key, on) => lock(key, on, on ? '<b>Locked:</b> new ideas won’t change this' : '<b>Unlocked:</b> new ideas can change this');
const chips = (k, now) => { const list = SLOTS[k].list, own = choice(k, now); return `${(own.own || String(now).includes('-') ? [{ ...own, id: now }] : []).concat(list).map((o) => `<button class="chip${o.id === now ? ' on' : ''}" data-slot="${k}" data-choice="${esc(o.id)}"><i style='${swatch(k, o).replace(/'/g, '%27')}'></i>${esc(o.name)}</button>`).join('')}${['walls', 'wood', 'floor'].includes(k) ? `<label class="chip"><i class="any"><input type="color" data-any="${k}" value="${/^#[0-9a-f]{6}$/i.test(own.c ?? '') ? own.c : '#c8b090'}" aria-label="Any color"></i>Any color</label>` : ''}`; };
const coverOf = (id) => kindOf('curtains', id);
/** What hangs at the windows, in words. */
const windowsOf = (r) => { const w = r.openings.filter((o) => o.kind === 'window'), own = w.filter((o) => oneByOne(r, o.wall)); return [...new Set([...(own.length < w.length || !w.length ? [coverOf(r.set.curtains).name] : []), ...own.map((o) => ownCover(coverOn(r, o) ?? 'bare').kind.name)])].join(', '); };
/** A kind and its color, in the words the person picked them by. */
const inWords = (k, id) => { const o = kindOf(k, id), c = kindColors(k, o).find((q) => q.id === id); return c ? `${o.name}: ${c.name}` : choice(k, id).name; };
let coloring = false; // whether the panel shows the colors of the kind that was picked, not the kinds
const inspireChip = (k) => (room.guest || room.keep.includes(k) || !ABOUT[k] ? '' : `<button class="chip" data-inspire="${k}"><i class="photo">${icon('photo')}</i>${k === 'art' ? 'Idea from a photo' : 'From a photo'}</button>`);
const mineChip = (k) => (k === 'art' && spot && !room.guest && placeNow() ? `<button class="chip" data-mine="wall"><i class="photo">${icon('photo')}</i>Use my own image</button>` : '');
/** A part of the room that comes in several kinds: first the kinds, all in one color, then the colors of the one that was picked. */
function kindPanel(k) {
  const now = room.set[k], o = kindOf(k, now), list = kindColors(k, o), dye = (q) => `<i style='${swatch(k, q).replace(/'/g, '%27')}'></i>`;
  if (coloring && list.length) {
    const own = list.some((q) => q.id === now) ? [] : [{ ...choice(k, now), id: now }];
    return `<button class="tips back" data-do="kinds">${icon('back')}Change the style</button><div class="strip wrap" data-of="${k}">${inspireChip(k)}${[...own, ...list].map((q) => `<button class="chip${q.id === now ? ' on' : ''}" data-slot="${k}" data-choice="${esc(q.id)}">${dye(q)}${esc(q.name)}</button>`).join('')}<label class="chip"><i class="any"><input type="color" data-any="${k}" value="${choice(k, now).c}" aria-label="Any color"></i>Any color</label></div>`;
  }
  const colors = list.length ? `<button class="recolor" data-do="recolor"><span class="colors">${list.filter((q) => q.id !== now).slice(0, 4).map(dye).join('')}</span>Choose its color${icon('next')}</button>` : '';
  return `<div class="strip covers" data-of="kinds.${k}">${k === 'rug' ? mineCard('rug', o.id === 'mine' && mineOf(now)) : ''}${KINDS[k].map((q) => `<button class="look${q === o ? ' on' : ''}" data-kindof="${k}" data-to="${q.id}">${kindCard(room, k, kindSample(k, q))}<span>${q.name}</span></button>`).join('')}</div>${colors}${k === 'rug' && o.id === 'mine' ? mineLines(mineOf(now), rugNote(), true) : ''}${k === 'curtains' ? `<p class="where">${o.why} <b>${o.dark}</b></p>${room.guest ? '' : `<button class="switch closed" role="switch" aria-checked="${!daylight(room)}" data-do="shut"><i></i>Always closed, hiding this wall</button>`}` : ''}`;
}
// Rooms without a bed, and what usually stands in them. Only a start: what is really there is asked next.
const OTHERS = { 'Living room': ['sofa', 'coffee', 'tv'], 'Dining room': ['table'], Entryway: ['bench'], 'Home office': ['desk', 'shelf'] }, NAMES = ['My bedroom', 'Guest room', 'Kid’s room', 'Vacation place', ...Object.keys(OTHERS)], BEDROOM = ['nightstand', 'nightstand', 'low'], LIVING = ['sofa', 'coffee', 'table', 'chair', 'bench', 'tv', 'shelf', 'desk', 'lamp', 'plant']; // what to ask about first there
/** The kind of room says whether there is a bed, unless they already said what is in it. */
function nameIt(name) {
  const was = OTHERS[draft.name] ?? BEDROOM, next = OTHERS[name] ?? BEDROOM; if (draft.things.join() === was.join()) draft.things = [...next];
  if (!!OTHERS[name] !== !!OTHERS[draft.name]) draft.bed = OTHERS[name] ? null : 'queen'; draft.name = name; drawAsk();
}
const STEPS = {
  size: { html: () => `<h2>How big is the room?</h2><p>About right is fine. You can fix it later.</p><div style="margin-top:14px">${[['w', 'Wide'], ['d', 'Deep'], ['h', 'Ceiling height']].map(([k, n]) => counter(`size.${k}`, n, feet(draft.size[k]), { wide: true })).join('')}</div>`, next: () => planScreen({ title: 'Doors and windows', text: 'Tap Add for each one the room has, then drag it to its place.', room: draft, done: () => ask('name') }) },
  name: { html: () => `<h2>Which room is it?</h2><div class="tiles">${NAMES.map((n) => `<button data-name="${n}" class="${draft.name === n ? 'on' : ''}">${n}</button>`).join('')}</div><input id="roomName" maxlength="40" aria-label="Or type a name" placeholder="Or type a name" value="${NAMES.includes(draft.name) ? '' : esc(draft.name)}">`, next: () => ask(OTHERS[draft.name] ? 'things' : 'bed') },
  bed: { html: () => `<h2>What size is the bed?</h2><div class="tiles">${Object.entries(BEDS).map(([k, b]) => `<button data-bed="${k}" class="${draft.bed === k ? 'on' : ''}">${b.name}<small>${b.w}″ × ${b.l}″</small></button>`).join('')}<button data-bed="none" class="${draft.bed ? '' : 'on'}">No bed here</button></div>`, next: () => ask('things') },
  things: { html: () => `<h2>What are you keeping?</h2><p>The furniture you have now that stays in the room.</p><div style="margin-top:12px">${(OTHERS[draft.name] ? [...new Set([...LIVING, ...SHOWN])] : SHOWN).map((k) => { const n = draft.things.filter((t) => t === k).length; return counter(`thing.${k}`, ITEMS[k].name, n, { has: n }); }).join('')}</div>`, next: () => ask(draft.things.length ? 'sizes' : 'now') },
  sizes: { html: () => `<h2>How big are they?</h2><p>So everything really fits. ${scannable ? 'Measure with the camera, or type it.' : 'A rough size is fine.'}</p>${[...new Set(draft.things)].map((k) => sizeCard(k)).join('')}`, next: () => ask('now') },
  now: { last: true, html: () => `<h2>What’s it like now?</h2><p>Pick the closest color. New ideas won’t change what’s locked. Tap a lock to change that.</p>${[['walls', 'Walls', 'Ideas may still use the one wall behind the bed'], ['floor', 'Floor', ''], ['wood', 'Furniture', '']].map(([k, n, more]) => `<div class="now"><div><b>${n}</b>${lock(k, draft.keep.includes(k), draft.keep.includes(k) ? 'Locked' : 'Unlocked', `${n}: ${draft.keep.includes(k) ? 'locked' : 'unlocked'}`)}</div><div class="strip">${chips(k, draft.now[k])}</div>${more ? `<small style="padding:0 16px">${more}</small>` : ''}</div>`).join('')}`, next: finishAsking },
};
const ORDER = ['size', 'name', 'bed', 'things', 'sizes', 'now'];
function sizeCard(k) {
  const n = draft.things.filter((t) => t === k).length, z = { ...ITEMS[k], ...draft.sizes[k] }, open = draft.typing === k;
  return `<div class="now size"><div><b>${ITEMS[k].name}${n > 1 ? ` × ${n}` : ''}</b><small>${draft.sizes[k] ? '✓ ' : 'About '}${z.w}″ wide, ${z.d}″ deep, ${z.h}″ tall</small></div>${open ? ['w', 'd', 'h'].map((q) => counter(`piece.${k}.${q}`, { w: 'Wide', d: 'Deep', h: 'Tall' }[q], `${z[q]}″`)).join('') : ''}<div class="two">${scannable && k !== 'tv' ? `<button data-measure="${k}">Measure it</button>` : ''}<button data-type="${k}">${open ? 'OK' : 'Type it'}</button></div></div>`;
}
/** The camera's answer, kept within reason, or null if they left. */
async function measured(kind) {
  let z; studio?.stop(); try { z = await scan($('#scan'), ITEMS[kind].name.toLowerCase()); } catch (e) { console.error(e); toast('Measuring didn’t start. You can type the size instead', 6000); return null; } finally { if (here === 'studio') show(); }
  if (z) for (const [q, [lo, hi]] of Object.entries(LIMITS)) if (q in z) z[q] = Math.max(lo, Math.min(hi, z[q]));
  return z;
}
async function measurePiece(kind) {
  if (here === 'plan') { const i = plan.room.items.find((q) => q.id === plan.picked), z = i && await measured(kind); if (z) { sizing = { id: i.id, z: { ...sizeOf(i), ...z }, seen: true, hand: [] }; realSheet(); } return; }
  const z = await measured(kind); if (z) { draft.sizes[kind] = { ...z, real: true, hand: [] }; drawAsk(); }
}

// ---- the real size of one thing: from the camera or typed, checked by eye, then the room is fitted around it ----
const LIMITS = { w: [6, 120], d: [2, 120], h: [4, 96], top: [14, 42] };
let sizing = null;
const inRoom = () => (here === 'plan' ? plan.room : room);
const sizeOf = (i) => ({ w: Math.round(i.w), d: Math.round(i.d), h: Math.round(i.h), ...(i.kind === 'bed' ? { top: Math.round(i.top ?? 26) } : {}) });
async function realSize() {
  const i = piece(); if (!i) return; sizing = { id: i.id, z: sizeOf(i) };
  if (scannable && i.kind !== 'tv') return again(); realSheet();
}
async function again() { const i = inRoom().items.find((q) => q.id === sizing.id); closeSheet(); const z = await measured(i.kind); if (z) { sizing.z = { ...sizing.z, ...z }; sizing.hand = []; } sizing.seen = !!z; realSheet(); }
function realSheet() {
  const i = inRoom().items.find((q) => q.id === sizing.id), { z } = sizing, bed = i.kind === 'bed', two = i.kind === 'nightstand' && inRoom().items.filter((q) => q.kind === 'nightstand' && !modelOf(q)).length > 1, cam = scannable && i.kind !== 'tv', names = bed ? { w: 'Wide', d: 'Long', top: 'Top of the bedding', h: 'Top of the headboard' } : { w: 'Wide', d: 'Deep', h: 'Tall' };
  sheet(`<h2>${esc(ITEMS[i.kind].name)}: real size</h2><p>${sizing.seen ? 'Does this look right? Change anything that’s off.' : cam ? 'Set it here, or measure it.' : 'Set it here. To measure with the camera, open this room on your phone.'}</p><div>${Object.entries(names).map(([k, n]) => counter(`real.${k}`, n, `${z[k]}″`, { wide: true })).join('')}</div><button class="primary" data-do="useSize">${two ? 'Use this for both nightstands' : 'Use this size'}</button>${cam ? `<button class="outline" data-do="again">${sizing.seen ? 'Measure again' : 'Measure with the camera'}</button>` : `<button class="outline" data-do="sendMine">Open this room on my phone</button>`}`);
}
function useSize() {
  const r = inRoom(), i = r.items.find((q) => q.id === sizing.id), name = ITEMS[i.kind].name.toLowerCase(), got = giveSize(r, i.id, { ...sizing.z, hand: sizing.hand ?? ['w', 'd', 'h', 'top'] }); // what the camera said and nobody changed stays an estimate
  closeSheet(); const put = () => { r.items = got.items; };
  if (here === 'plan') { put(); redraw(); } else { asFact(() => change(() => { put(); repin(); })); picked = r.items.find((q) => q.id === i.id); drawPanel(); }
  toast({ stay: `The ${name} is now its real size`, slide: `Now its real size. I moved the ${name} ${got.moved}″ so it fits`, wall: `At its real size it didn’t fit there, so the ${name} is in a new spot`, all: `Now its real size. I moved a few things so it all fits`, tight: `Now its real size. ${got.trouble}. Tap Move furniture to put it somewhere else` }[got.how], got.how === 'stay' ? 3000 : 7000);
}
// ---- the bare wall beside a door and the trim round it: guesses until someone holds a tape to them ----
let baring = null; // { wall, n, size, trim, item, sized, trimmed }: the last two once that number was set, 'photo' if it came out of one
const nextTo = (o) => (o ? `the ${o.kind === 'blocked' ? 'unused door' : o.kind}` : 'the corner');
const bareName = ({ left: a, right: b }) => (a && b && a.kind === b.kind ? `between the two ${a.kind === 'blocked' ? 'unused door' : a.kind}s` : `between ${nextTo(a)} and ${nextTo(b)}`);
/** `b`: a stretch of wall, or null for the trim alone. `item`: the piece that stands there. */
function bareSheet(b, item) {
  baring = { wall: b?.wall, n: b?.n ?? null, size: Math.round((b?.size ?? 0) * 2) / 2, trim: Math.round(trimOf(inRoom()) * 4) / 4, item: item?.id }; drawBare();
}
function drawBare() {
  const r = inRoom(), { wall, n, trim, trimmed, sized } = baring, b = n === null ? null : bareWalls(r, wall)[n], only = b && trimmed && !sized && !b.sure;
  if (only) baring.size = Math.round(bareWalls(setTrim(r, trim), wall)[n].size * 2) / 2; // wider trim leaves less wall: still a guess
  const { size } = baring, i = r.items.find((q) => q.id === baring.item);
  sheet(`<h2>${b ? `Wall ${bareName(b)}` : 'Trim'}</h2><p>${b ? 'Measure the bare wall, from trim to trim. Above the furniture is easiest. ' : ''}Trim is the flat board around a door or window.</p><div>${b ? counter('bare.size', 'Bare wall', `${sized === 'photo' ? '~' : ''}${inches(size)}`, { wide: true }) : ''}${counter('bare.trim', 'Width of the trim', `${trimmed === 'photo' ? '~' : ''}${inches(trim)}`, { wide: true })}</div><p class="inphoto">Or measure it in a photo you’ve taken:</p><div class="two">${b ? '<button class="outline" data-do="barePhoto"><svg aria-hidden="true"><use href="#i-photo"/></svg>Bare wall</button>' : ''}<button class="outline" data-do="trimPhoto"><svg aria-hidden="true"><use href="#i-photo"/></svg>Trim</button></div>${b && i ? `<p class="sits">Your ${inches(i.w)} ${ITEMS[i.kind].name.toLowerCase()} ${sits(i.w, { ...b, size }, trim)}.</p>` : ''}<button class="primary" data-do="useBare">${only ? 'Use this trim width' : `Use ${b ? 'these' : 'this'}`}</button>${only ? '<p class="tipline">The bare wall stays a guess until you set it too.</p>' : ''}`);
}
/** Measures the stretch or the trim in a photo; the counters show what came out, and nothing changes until it is used. */
async function bareInPhoto(which) {
  const { wall, n } = baring, b = n === null ? null : bareWalls(inRoom(), wall)[n], near = [b?.left, b?.right].filter((o) => o && o.kind !== 'window'), real = (o) => o.taped === o.width, beside = near.find(real) ?? near[0];
  const got = await measureInPhoto({ what: which === 'trim' ? 'the trim' : 'the bare wall', use: 'Use this', door: beside && { name: beside.kind === 'closet' ? 'The closet' : 'The door', w: beside.width, h: beside.top - (beside.bottom ?? 0), real: real(beside) } });
  if (!got || !$('#sheet').open) return; const size = got.length / INCH;
  baring[which] = which === 'trim' ? Math.max(0.5, Math.min(8, Math.round(size * 4) / 4)) : Math.max(0, Math.min(240, Math.round(size * 2) / 2)); baring[which === 'trim' ? 'trimmed' : 'sized'] = 'photo'; drawBare();
}
function useBare() {
  const r = inRoom(), { wall, size, trim } = baring, n = baring.n !== null && baring.trimmed && !baring.sized && !bareWalls(r, baring.wall)[baring.n].sure ? null : baring.n, sized = setTrim(r, trim), next = n === null ? sized : setBare(sized, wall, n, size), was = [0, 1, 2, 3].map((k) => bareWalls(r, k)), now = [0, 1, 2, 3].map((k) => bareWalls(next, k));
  notePhoto(next, wall, n, baring.sized, baring.trimmed);
  const over = n === null ? 0 : size - now[wall][n].size, off = over > 0.3 || was.some((l, k) => l.some((b, m) => b.sure && !(k === wall && m === n) && Math.abs(now[k][m].size - b.size) > 0.3)), t = tidy({ ...r, openings: next.openings, casing: next.casing }); closeSheet();
  const put = () => { r.openings = next.openings; r.casing = next.casing; if (t) r.items = t.items; };
  if (here === 'plan') { put(); redraw(); } else {
    past.push(JSON.stringify({ ...JSON.parse(snapshot()), openings: room.openings, casing: room.casing ?? null })); asFact(() => { put(); repin(); picked = room.items.find((q) => q.id === picked?.id) ?? picked; changed(); });
  }
  toast(over > 0.3 ? `That’s ${inches(Math.max(0.25, over))} more than fits on this wall. Tap Rearrange and check how wide ${[...new Set(next.openings.filter((o) => o.wall === wall).map(nextTo))].join(' and ')} should be` : off ? 'These sizes don’t add up along the wall. Check the door widths and the room’s size too' : t?.moved ? `The room now matches. I moved the ${t.moved} so everything fits` : 'The room now matches', off || t?.moved ? 7000 : 3000);
}
// ---- measuring in photos of the room (look.js): what each new size does to it ----
async function measurePhotos() {
  setCorner(false);
  if (moving) setMoving(false); const more = untold(), r = room, before = JSON.stringify({ ...JSON.parse(snapshot()), size: r.size, openings: r.openings, casing: r.casing ?? null, taped: r.taped ?? null }), all = () => [...r.items, ...(r.aside ?? [])], sides = (i, z) => (i.hand ?? (i.real ? ['w', 'd', 'h', 'top'] : [])).filter((k) => !(k in z)); // what a person entered stays theirs
  const kept = (z) => Object.fromEntries(Object.entries(z).filter(([k]) => LIMITS[k]).map(([k, v]) => [k, Math.max(LIMITS[k][0], Math.min(LIMITS[k][1], v))])), saved = () => { r.edited = Date.now(); keep.saveRoom(r).catch(() => {}); };
  const holeAt = (o, at, width) => { const near = r.openings.filter((q) => q !== o && q.wall === o.wall), t = 2 * trimOf(r), lo = Math.max(0, ...near.filter((q) => q.at < o.at).map((q) => q.at + q.width + t)), hi = Math.min(wallLength(r, o.wall), ...near.filter((q) => q.at > o.at).map((q) => q.at - t)); o.width = Math.max(10, Math.min(width, hi - lo)); o.at = Math.max(lo, Math.min(at, hi - o.width)); };
  studio?.stop();
  const n = await measureRoom({
    room: () => r, photos: () => keep.getLooks(r), keep: (list) => keep.saveLooks(r, list).catch(() => toast('This device has no space left to keep the photo')),
    piece: (id, size) => { const i = all().find((q) => q.id === id), z = { ...sizeOf(i), ...kept(size) }, hand = sides(i, size); if (r.items.includes(i)) r.items = giveSize(r, id, { ...z, hand }).items; else Object.assign(i, z, { real: true, hand }); saved(); },
    add: (kind, size) => { const i = { ...(kind === 'bed' ? makeBed('queen') : makeItem(kind)), ...kept(size), real: true, hand: [] }; if (kind === 'bed') i.bed = bedSize(i.w); r.aside = [...(r.aside ?? []), i]; Object.assign(r, putBack(r, i.id) ?? {}); saved(); return i.id; },
    opening: (id, z) => { const o = r.openings.find((q) => q.id === id); if (z.width) { holeAt(o, z.at, z.width); delete o.taped; } if (z.bottom && !z.top && tallKnown(o)) { o.bottom = Math.min(r.size.h - 2 - o.tall, z.bottom); o.top = o.bottom + o.tall; return saved(); } if (z.top) o.top = Math.max(o.bottom + 6, Math.min(r.size.h - 2, z.top)); if (z.bottom) o.bottom = Math.min(o.top - 6, z.bottom); saved(); },
    width: (id, w) => { const o = r.openings.find((q) => q.id === id); holeAt(o, o.at + (o.width - w) / 2, w); o.taped = o.width; saved(); },
    bare: (wall, k, size) => { const next = setBare(r, wall, k, size); notePhoto(next, wall, k, 'photo'); r.openings = next.openings; saved(); },
    side: (k, v) => { r.size[k] = k === 'h' ? Math.max(80, Math.min(168, v)) : Math.max(STEP.size[0], Math.min(STEP.size[1], v)); resize(r); saved(); },
    find: claude.hasKey() ? claude.findFurniture : null,
  }, { phone: keep.onPhone() });
  if (here !== 'studio' || room !== r) return; if (JSON.stringify({ ...JSON.parse(snapshot()), size: r.size, openings: r.openings, casing: r.casing ?? null, taped: r.taped ?? null }) === before) return show();
  const t = tidy(r); if (t) r.items = t.items; past.push(before); repin(); picked = r.items.find((q) => q.id === picked?.id) ?? null; if (!picked) slot = null; if (trial && more) Object.assign(trial.was, startingDesign({ ...room, base: trial.was })); else trial = null; changed(false); if (measuring) tellSizes();
  toast(`${n ? `${n} thing${n === 1 ? '' : 's'} measured. ` : ''}The room now matches${t?.moved ? `. I moved the ${t.moved} so everything fits` : ''}`, 5000);
}
/** Beside a door a few inches show. While they are a guess, the panel of what stands there says so. */
const bareLine = () => { const i = room.guest || slot === 'bedding' ? null : piece(), b = i && wallBehind(room, i); return b && !b.sure ? `<button class="tips" data-do="bare">The wall here is a guess: ~${inches(b.size)}. Set the real size${icon('next')}</button>` : slot === 'trim' && !room.guest && room.openings.length ? `<button class="tips" data-do="trimSize">Trim width: ${trimGuessed(room) ? '~' : ''}${inches(trimOf(room))}${icon('next')}</button>` : ''; };

const begin = (more = {}) => { draft = { step: 0, name: 'My bedroom', size: { w: 144, d: 144, h: 96 }, openings: [], bed: 'queen', things: ['nightstand', 'nightstand', 'low'], sizes: {}, now: { ...NOW }, keep: ['walls', 'floor', 'wood'], items: [], set: {}, ...more }; };
function ask(name) { draft.step = ORDER.indexOf(name); drawAsk(); go('ask'); $('#askBody').scrollTop = 0; }
function drawAsk() {
  const s = STEPS[ORDER[draft.step]], body = $('#askBody'), top = body.scrollTop, sides = [...body.querySelectorAll('.strip')].map((e) => e.scrollLeft);
  body.innerHTML = s.html(); $('#askNext').textContent = s.last ? 'See my room' : 'Next'; body.scrollTop = top; body.querySelectorAll('.strip').forEach((e, i) => { e.scrollLeft = sides[i] ?? 0; });
}
function askBack() { if (draft.step <= (draft.scanned ? 1 : 0)) home(); else if (draft.step === 1) ask('size'); else if (draft.step === 5 && !draft.things.length) ask('things'); else if (draft.step === 3 && OTHERS[draft.name]) ask('name'); else ask(ORDER[draft.step - 1]); }
async function finishAsking() {
  const { name, size, openings, bed, things, sizes, now, keep: stay } = draft;
  const made = makeRoom({ name, size, taped: draft.taped, openings, bed, things, sizes, set: { ...NOW }, now, keep: stay });
  made.set = dress(made, { ...NOW, ...LOOKS[0].set }); if (made.set.floor === undefined) made.set.floor = now.floor;
  for (const k of ['floor', 'wood']) made.set[k] = now[k];
  const scanned = draft.scanned; draft = null; made.touched = Date.now(); await open(made, true); if (scanned) tip('To size the rest, tap From photos', 8000);
  const left = things.length + (bed ? 1 : 0) - made.items.length; if (left > 0) toast(`${left} thing${left > 1 ? 's don’t' : ' doesn’t'} fit well. ${left > 1 ? 'They’re' : 'It’s'} set aside under Rearrange`, 6000);
}
async function startScan() {
  let found; try { found = await scan($('#scan')); } catch (e) { console.error(e); return toast(e.name === 'NotAllowedError' ? 'The camera needs your OK. Tap Allow next time' : 'Scanning didn’t start. You can type the size instead', 6000); }
  if (!found) return;
  begin({ ...found, scanned: true }); draft.openings = found.openings.map((o) => ({ id: newId(), ...o }));
  planScreen({ title: 'Is this your room?', text: 'Drag anything that’s off. Tap a door you never use to say so.', room: draft, done: () => ask('name') });
}

// ---- the design screen ----
/** Puts right what cannot be in a room, and says so. One undo takes it back. */
function putRight() {
  const t = tidy(room); if (!t) return false; past.push(snapshot()); room.items = t.items; room.edited = Date.now();
  if (t.moved) toast(`I moved the ${t.moved} so everything fits`, 7000); return true;
}
const asIs = (r) => JSON.stringify([Object.entries(r.set).sort(), r.items, r.aside ?? [], r.hung ?? []]);
/** A room always opens with its starting design, as it was last saved. What was only being tried last time is one undo away. */
function startOver(fresh) {
  const last = snapshot(), was = room.base && !room.guest && asIs(room), older = !fresh && !room.base;
  if (!room.guest && (room.decor ?? 0) < DECOR) { room.decor = DECOR; room.hung = startWith(room); }
  room.base ??= { set: room.guest || fresh ? { ...room.set } : withCovers(dress(room, { ...room.set, ...LOOKS[0].set }), room.set), items: structuredClone(room.items), aside: structuredClone(room.aside ?? []), hung: structuredClone(room.guest || fresh ? room.hung ?? [] : startWith(room)) };
  room.base = startingDesign(room); const revised = !room.guest && room.saved.find((i) => i.layout === 'start'); putOn({ ...structuredClone(room.base), dropped: [], on: null, ...(revised ? asSaved(revised) : {}) }, 'start'); loosen(); if (older || (was && was !== asIs(room))) past.push(last);
  keep.saveRoom(room).catch(() => {});
}
const starting = () => room.base && asIs(room) === asIs(room.base);
/** Whether it looks now as it does when it is opened. */
const opening = () => { const i = room.saved.find((q) => q.layout === 'start'); return i && !room.guest ? asSet(i) : starting(); };
async function open(r, fresh) {
  if (!fresh) keep.saveRoom(r).catch(() => {}); // the last one worked on comes first
  room = r; lookAgain(); ajar().clear(); room.keep ??= []; room.now ??= {}; past = []; slot = null; ways = null; tab = 'layouts'; settle();
  if ((room.checked ?? 0) < CHECKED) {
    // Curtains that already hide a door nobody uses are there to hide the wall, so they stay closed.
    for (const o of room.openings) if (o.kind === 'window' && room.openings.some((q) => q.kind === 'blocked' && q.wall === o.wall)) o.shut = true;
    room.checked = CHECKED; putRight(); keep.saveRoom(room).catch(() => {}); } // made before the rules it should follow
  startOver(fresh); renew(room); worked = {}; lastSeen = { layout: room.layout, as: asIs(room) };
  const asked = here === 'ask' || here === 'plan', under = hasLayouts() && here !== 'studio'; if (under) go('layouts', asked); go('studio', asked && !under); drawPanel();
  if (fresh) await keep.saveRoom(room).catch(() => toast('This phone won’t let the app save. Free up some space'));
  if (!studio) {
    $('#cover').classList.remove('gone');
    try {
      import('./warm.js').then(({ warm }) => warm()).catch(() => {}); const { Studio } = await import('./studio.js');
      const made = new Studio($('#view'), { onMove, onMoved, onTap, onSettled: keepPicture, onProblem: trouble, onPress, onLook: () => setCorner(false), onDrawn: drawSizes });
      await made.start((p) => { $('#cover b').style.width = `${Math.round(p * 100)}%`; });
      studio = made;
    } catch (e) { console.error(e); return trouble(e); }
  }
  show(false); $('#cover').classList.add('gone');
  if (waiting && !room.guest && here === 'studio') { const w = waiting; waiting = null; await receive(w); return; }
  if (here !== 'studio') { studio.stop(); return; }
  let seen; try { seen = localStorage.roomTip; localStorage.roomTip = '1'; } catch { /* private window */ }
  if (!seen) { tip(keep.onPhone() ? 'Drag to look around, pinch to zoom' : 'Drag to look around, scroll to zoom'); setTimeout(() => { if (here === 'studio') tip('Tap anything to change it', 6000); }, 5200); }
}
function trouble() { $('#cover').classList.remove('gone'); $('#cover').innerHTML = '<p>Your phone stopped drawing the room.</p><button class="primary" onclick="location.reload()">Open it again</button>'; }
function show(stay = true) { if (!studio) return; studio.show(room, { stay }); $('[data-do=undo]').hidden = !past.length; $('[data-do=day] use').setAttribute('href', room.day ? '#i-moon' : '#i-sun'); $('[data-do=day]').hidden = !daylight(room); $('[data-do=day]').setAttribute('aria-label', room.day ? 'Show it in the evening' : 'Show it by day'); }
const snapshot = () => JSON.stringify({ set: room.set, items: room.items, aside: room.aside ?? [], keep: room.keep, now: room.now, hung: room.hung ?? [], layout: room.layout, dropped: room.dropped ?? [], pins: room.pins ?? [], on: room.on ?? null });
function change(action, stay) { past.push(snapshot()); if (past.length > 60) past.shift(); action(); changed(stay); }
function changed(stay = true) { room.edited = Date.now(); noteWork(); show(stay); drawPanel(); keep.saveRoom(room).catch(() => {}); }
async function keepPicture() { const r = room; if (!opening() || ajar().size) return; try { if (studio?.painter.rounds) await keep.savePicture(r.id, await studio.first()); } catch { /* the old picture will do */ } }
const same = (a, b) => ['walls', 'feature', 'curtains', 'bedding', 'rug', 'lamps', 'light', 'art', ...Object.keys(ownCovers({ ...a, ...b }))].every((k) => a[k] === b[k]);
const sets = () => [...(room.fresh ?? []).map((i, n) => ({ ...i, key: `fresh.${n}` })), ...LOOKS.map((l) => ({ name: l.name, set: l.set, key: `look.${l.id}` }))].map((l) => { const { set, notes } = wear(room, l), more = l.why !== undefined && notesWords(room, notes, set); return { ...l, look: l, set, ...(more ? { why: `${l.why} ${more}` } : {}) }; });

// ---- the ways the room can be set up. Each keeps its own colors and pictures, and whatever was moved in it. ----
// The layout worked on last comes first. A saved one carries the time it was saved (`at`); what was changed since, saved or not, counts while the room is open. Only looking at one is no change.
let worked = {}, lastSeen = {}; // worked: { layout's key: when }; lastSeen: the layout on show and how it looked
const noteWork = () => { const as = asIs(room); if (lastSeen.layout === room.layout && lastSeen.as !== as) worked[room.layout] = Date.now(); lastSeen = { layout: room.layout, as }; };
const workedAt = (key) => Math.max(worked[key] ?? 0, savedWhen(room.saved, room.saved.findIndex((i) => keyOf(i) === key)));
let ways = null, tab = 'layouts'; // ways: { id, of, list, kept, base, aside, pins, seen }
/** The pieces to lay out: all in the room, and those only this layout had no place for. */
const wanted = () => ({ ...room, items: [...room.items, ...(room.aside ?? []).filter((i) => room.dropped?.includes(i.id))] });
const drop = (lost) => { if (lost) room.dropped = [...(room.dropped ?? []), lost.id]; };
/** What the app's layouts depend on. A saved one of their own may have other furniture or sizes: that is its own business, so there only the room and the real sizes count. */
const basis = () => (isOwn(room.layout) && !room.pins?.length ? pieces({ ...room, pins: [], items: [...room.items, ...(room.aside ?? [])].filter((i) => i.real) }) : pieces(wanted()));
/** Another layout was put in the room. That is no reason to look for layouts again, whatever furniture it has, so the cards stay. */
const seen = () => { if (ways) ways.seen[room.layout] = basis(); };
function findWays() {
  if (room.guest || !room.items.length) return; const of = basis(); if (ways?.id === room.id && (ways.of === of || ways.seen[room.layout] === of)) return follow();
  const own = isOwn(room.layout) && !room.pins?.length && startingDesign(room), began = own && own.items.length ? own : null, base = began ?? (room.base && pieces({ ...room, items: room.base.items }) === pieces(wanted()) ? room.base : null), all = began ? { ...room, items: began.items } : wanted();
  const mine = ways = { id: room.id, of, base: structuredClone(base), aside: structuredClone(began ? began.aside : (room.aside ?? []).filter((i) => !room.dropped?.includes(i.id))), pins: structuredClone(room.pins ?? []), seen: {}, own: Object.keys(ownCovers(room.set)).length, list: null, kept: {} }, work = findLayouts(all, structuredClone(base ? base.items : room.items));
  const step = () => { // a little at a time, so that looking around stays smooth
    if (ways !== mine) return; const { done, value } = work.next(); if (!done) return setTimeout(step, 25);
    mine.list = value; follow(); // the saved ones are filled in by `keptOf`
    if (pinning) settlePin(); if (here === 'layouts') drawLayouts(); else if (here === 'studio' && !slot && tab === 'layouts') drawPanel();
  };
  setTimeout(step, 60);
}
/** Which layout the room is in now. What was moved a little is still the same one; anything else is their own. */
function follow() {
  const was = room.layout; whichLayout(); if (!ways.list || was === room.layout) return;
  if (worked[was]) { worked[room.layout] = worked[was]; delete worked[was]; } lastSeen.layout = room.layout; // the change made it another one
}
function whichLayout() {
  if (!ways.list) return; const own = room.saved.find((i) => i.id === room.on); if (own) { room.layout = keyOf(own); return seen(); } // whatever is changed in a saved one is a change to that one
  if (room.layout === FIRST && revised()) return;
  const now = ways.list.find((l) => l.key === room.layout); if (now && apart(now.items.filter((i) => !room.dropped?.includes(i.id)), room.items) < 0.9) return; // what was taken out of this one alone doesn't make it another
  room.layout = ways.list.find((l) => apart(l.items, room.items) < 0.3)?.key ?? 'mine'; seen();
}
const held = () => structuredClone({ items: room.items, aside: room.aside ?? [], dropped: room.dropped ?? [], set: room.set, hung: room.hung ?? [], on: room.on ?? null });
// Saved layouts are in `room.saved`. One with `layout` is that layout of the app's as the person changed it, and takes its place. Any other is a layout of its own, with its own name and card.
// `room.on`: the saved one on show, which is the one that Save this changes. A new one is made only by "Save as new layout", or when an arrangement of their own is first saved.
const FIRST = 'first', revised = () => room.saved.find((i) => i.layout === 'start'); // the starting design as it first was, once another was saved in its place
const OWN_KEY = 'v.', isOwn = (key) => !!key?.startsWith(OWN_KEY), savedName = () => (room.guest ? 'My picks' : 'My layouts');
/** Its key among the layouts. A layout the app no longer comes up with, say after a size changed, stays as one of their own. */
const keyOf = (i) => (i.layout && room.saved.find((q) => q.layout === i.layout) === i && (!ways?.list || ways.list.some((l) => l.key === i.layout)) ? i.layout : OWN_KEY + i.id);
const current = () => room.saved.find((i) => i.id === room.on) ?? room.saved.find((i) => i.layout && i.layout === room.layout);
/** A saved one as it goes in the room, with what is known by now: real sizes, and what stays. */
function asSaved(i) {
  const d = startingDesign({ ...room, base: { set: withCovers({ ...(room.base ?? room).set, ...i.set }, i.set), items: i.items ?? room.items, aside: (i.items ? i.aside : room.aside) ?? [], hung: i.hung ?? room.hung ?? [] } });
  return { ...d, dropped: (i.dropped ?? []).filter((id) => d.aside.some((q) => q.id === id)), on: i.id };
}
const asSet = (i) => asIs(room) === asIs(asSaved(i));
/** How a layout was left, or else how it was saved. */
const keptOf = (key) => { if (!ways.kept[key]) { const i = room.saved.find((q) => keyOf(q) === key); if (i) ways.kept[key] = asSaved(i); } return ways.kept[key]; };
let shown = ''; // one of the app's layouts just as it was put in the room
const unsaved = () => { if (room.guest || room.layout === 'mine' && !current()) return false; const i = current(); return i ? !asSet(i) : !starting() && asIs(room) !== shown; };
/** The colors of a layout nobody changed yet: those the room started with, never what was picked in another one. */
const plainSet = () => (ways?.base ?? room.base)?.set ?? room.set;
/** Puts a layout in the room. What is locked is from then on as it is in that one. */
const putOn = (d, layout) => { Object.assign(room, d, { layout }); room.now = nowHere(room); };
/** `paint`: gives the colors for it, from the room with that layout in it. `anew`: as the app made it, not as it was left or saved. */
function useLayout(key, paint, anew) {
  if (key === room.layout && !paint && !anew) return; const l = ways.list?.find((q) => q.key === key); if (key !== room.layout || !anew) ways.kept[room.layout] = held(); const own = ways.own || Object.keys(ownCovers(room.set)).length; let next = anew ? null : structuredClone(keptOf(key)); const made = !next;
  if (!next && (key === FIRST || (key === 'start' && ways.base))) next = { ...structuredClone(ways.base ?? startingDesign(room)), dropped: [], on: null };
  if (!next) { const has = new Set([...l.items, ...l.aside].map((i) => i.id)), known = isOwn(room.layout) || room.layout === FIRST ? [...ways.aside, ...[...room.items, ...(room.aside ?? [])].filter((i) => i.real && !ways.aside.some((q) => q.id === i.id))] : (room.aside ?? []).filter((i) => !room.dropped?.includes(i.id)), aside = known.filter((i) => !has.has(i.id)), one = structuredClone({ items: l.items, aside: [...aside, ...l.aside], dropped: l.aside.map((i) => i.id), set: plainSet() }); next = { ...one, hung: startWith({ ...room, ...one }), on: null }; }
  if (paint) { const r = { ...room, ...next }; next.set = { ...paint({ ...r, now: nowHere(r) }) }; }
  change(() => { putOn(next, key); const t = (own || Object.keys(ownCovers(room.set)).length) && tidy(room); if (t) room.items = t.items; if (!isOwn(key)) room.pins = structuredClone(ways.pins); loosen(); seen(); if (made) shown = asIs(room); }); if (paint) worked[key] = Date.now(); if (next.dropped.length) { const n = ITEMS[next.aside.find((i) => next.dropped.includes(i.id)).kind].name.toLowerCase(); tip(made ? `No room for the ${n} in this one` : `The ${n} isn’t in this one`, 4000); }
}
// Layouts come in plans: one for each place of the main piece, such as the bed, with a few ways to set up the rest in each.
// Every plan has a card that stays where it is, whichever is picked. The ways of the picked one are in a row of their own below.
let waysRow = '';
const its = (i) => ITEMS[i.kind].name.toLowerCase().replace(/ and chairs?$/, '').replace(/^tv/, 'TV');
const offered = () => ways.list.filter((l) => l.key === room.layout || !ways.pins.length || keepsPins({ ...room, pins: ways.pins }, (keptOf(l.key) ?? l).items)); // what must stay does, in all but the one on show
function layoutCards() {
  waysRow = '';
  const loved = (key) => room.saved.some((i) => i.loved && keyOf(i) === key), card = (l, name, small) => `<button class="look${l.key === room.layout ? ' on' : ''}" data-layout="${l.key}">${planCard(room, l.items, l.set)}<span>${esc(name)}${small ? `<small>${esc(small)}</small>` : ''}${loved(l.key) ? '<small class="heart">♥ Loved</small>' : ''}</span></button>`, put = (key, l, ...text) => ({ at: workedAt(key), html: card({ ...(key === room.layout ? held() : l()), key }, ...text) }), inOrder = (cards) => latestFirst(cards, (c) => c.at).map((c) => c.html).join('');
  const own = (ways ? room.saved.filter((i) => isOwn(keyOf(i))) : []).map((i) => put(keyOf(i), () => keptOf(keyOf(i)), i.name));
  if (!ways?.list) return `${isOwn(room.layout) ? '' : `<button class="look on">${planCard(room, room.items, room.set)}<span>This one</span></button>`}${inOrder(own)}<p class="where finding">Finding other ways it all fits…</p>`;
  const list = [...(room.layout === 'mine' || ways.kept.mine ? [{ key: 'mine' }] : []), ...offered()].map((l) => ({ ...l, ...(l.key === room.layout ? held() : keptOf(l.key) ?? { set: plainSet() }) })), names = namesOf(room, list.map((l) => l.items), ways.list[0].items).map((q, n) => (list[n].key === 'mine' ? ['Your own', ''] : q));
  const first = revised() ? put(FIRST, () => ways.kept[FIRST] ?? ways.base ?? room.base, 'Starting design', 'As it first was') : null, only = list.length < 2 && !own.length ? `<p class="where finding">${room.pins?.length ? 'This is the only way with what stays.' : 'This is the only way it all fits.'}</p>` : '', tight = (l) => (l.note ? 'A little tight' : '');
  const lead = list.map((l) => mainOf(l.items)).find(Boolean), spot = (l) => (l.key === 'mine' || !l.items ? 'mine' : spotOf(room, l.items)), spots = lead ? [...new Set(list.map(spot))] : [];
  // The saved one on show can be deleted right here. For one of the app's own that goes back to how the app made it.
  const it = current(), mineNow = it && isOwn(keyOf(it)), acts = it ? `${asSet(it) ? '' : `<button data-idea="${esc(it.id)}">${icon('undo')}Back to saved</button>`}${mineNow ? `<button data-retitle="${esc(it.id)}">${icon('pen')}Rename</button>` : ''}<button data-forget="${esc(it.id)}">${icon('bin')}${mineNow ? 'Delete' : 'Delete my changes'}</button>` : '';
  if (acts) waysRow = `<div class="strip ways" data-of="acts">${acts}</div>`;
  if (spots.filter((k) => k !== 'mine').length < 2 || spots.length === list.length) return inOrder([...list.map((l, n) => ({ at: workedAt(l.key), html: card(l, names[n][0], [names[n][1], tight(l)].filter(Boolean).join(', ').replace(', A', ', a')) })), ...(first ? [first] : []), ...own]) + only;
  const now = list.find((l) => l.key === room.layout), at = now && spot(now), here = latestFirst(list.filter((l) => now && spot(l) === at).map((l, n) => ({ l, n })), (q) => workedAt(q.l.key)), shown = ways.shown ??= {}; if (now) shown[at] = now.key; // a card keeps the way that was picked in it
  waysRow = `<div class="strip ways" data-of="ways${at}" role="group" aria-label="Ways to set up the rest">${!now ? '' : here.length > 1 ? here.map(({ l, n }) => `<button${l === now ? ' class="on"' : ''} data-layout="${l.key}" aria-pressed="${l === now}">${esc(names[list.indexOf(l)][1] || `Way ${n + 1}`)}</button>`).join('') : `<p>${at === 'mine' ? 'Arranged by you' : `One way to set up the rest with the ${its(lead)} here`}</p>`}${acts}</div>`;
  return inOrder([...spots.map((k) => { const mine = latestFirst(list.filter((l) => spot(l) === k), (l) => workedAt(l.key)), l = mine.find((q) => q.key === shown[k]) ?? mine[0]; return { at: workedAt(mine[0].key), html: card(l, names[list.indexOf(l)][0], [mine.length > 1 ? `${mine.length} ways` : '', tight(l)].filter(Boolean).join(', ').replace(', A', ', a')) }; }), ...(first ? [first] : []), ...own]);
}
/** What is tight in the layout on show, so that it is no surprise. */
const tightLine = () => { const l = ways?.list?.find((q) => q.key === room.layout); return l?.note && !keptOf(l.key) ? `<p class="where">${esc(l.note)}.</p>` : ''; };

// ---- keeping a piece where it is, or at one wall, while the rest is arranged around it ----
let pinning = null; // what was just asked: { pin, was, before }, until it is known whether it works
const pinOf = (i) => (room.pins ?? []).find((p) => p.id === i?.id), pinAt = (i, how, wall) => ({ id: i.id, how, wall, x: i.x, y: i.y, turn: i.turn });
/** After a piece was moved by hand, what stays is where it is now. A piece no longer in the room can't stay. */
function repin() { room.pins = (room.pins ?? []).flatMap((p) => { const i = room.items.find((q) => q.id === p.id); return !i ? [] : keepsPins({ ...room, pins: [p] }, room.items) ? [p] : [pinAt(i, p.how, spotOf(room, [i]))]; }); }
/** After another design was put in the room, what doesn't stay there may move again. */
function loosen() { room.pins = (room.pins ?? []).filter((p) => room.items.some((i) => i.id === p.id) && keepsPins({ ...room, pins: [p] }, room.items)); }
const names = () => { const items = ways?.list?.[0].items ?? room.items; return wallNames(room, mainOf(items) ? spotOf(room, items) : 0); };
function pinSheet() {
  const i = piece(); if (!i) return; pinSheet.id = i.id; const p = pinOf(i), at = spotOf(room, [i]), walls = names(), main = mainOf(room.items) === i, why = (k) => (main && k !== at && !(room.pins ?? []).some((q) => q.id !== i.id) && ways?.list && !p ? ways.list.why[k] : ''), n = its(i);
  const row = (key, on, name, small, off) => `<button class="row from" role="radio" aria-checked="${on}" data-pin="${key}"${off ? ' disabled' : ''}><span><b>${esc(name)}</b><small>${esc(small)}</small></span></button>`, cap = (t) => t.replace(/^./, (c) => c.toUpperCase());
  sheet(`<h2>Where should the ${n} stay?</h2><p>The other furniture is arranged around it.</p><div role="radiogroup" aria-label="Where">${row('here', p?.how === 'here', 'Exactly here', 'It won’t move at all')}${i.kind === 'table' && at === 4 ? row('4', p?.how === 'wall', 'In the middle', 'It may shift a little') : row(String(at), p?.how === 'wall', 'On this wall', `${cap(walls[at])}. It may shift along it`)}${[0, 1, 2, 3].filter((k) => k !== at).map((k) => row(String(k), false, cap(walls[k]), /doesn’t fit there/.test(why(k)) ? 'It doesn’t fit there' : 'Move it there', /doesn’t fit there/.test(why(k)))).join('')}</div>${p ? `<button class="primary" data-pin="off">Let it move again</button>` : ''}`, 'Cancel');
}
function pin(how) {
  closeSheet(); if (how === 'off') pinTo(how); else leavePage(() => pinTo(how));
}
function pinTo(how) {
  const i = room.items.find((q) => q.id === pinSheet.id), rest = (room.pins ?? []).filter((p) => p.id !== i.id), before = snapshot();
  if (how === 'off') { change(() => { room.pins = rest; }); return toast(`The ${its(i)} may move again`); }
  const wrong = how === 'here' && troubles(room).find((t) => cannot(t) && t.items.includes(i.id)); if (wrong) return toast(`It can’t stay exactly there. ${wrong.text}`, 7000);
  pinning = { id: i.id, how, wall: how === 'here' ? spotOf(room, [i]) : +how, before }; room.pins = [...rest, pinAt(i, how === 'here' ? 'here' : 'wall', pinning.wall)];
  ways = null; slot = null; tab = 'layouts'; toast('Finding layouts…', 30000); drawPanel();
}
/** The layouts that keep it there are known now: on to the best one, or back to how it was, with the reason. */
function settlePin() {
  const { id, how, wall, before } = pinning, i = [...room.items, ...(room.aside ?? [])].find((q) => q.id === id), kept = keepsPins(room, room.items), to = ways.list.slice(1).find((l) => keepsPins(room, l.items)) ?? (keepsPins(room, ways.list[0].items) ? ways.list[0] : null), others = offered().filter((l) => l.key !== room.layout).length; pinning = null;
  if (!kept && !to) {
    const why = ways.list.why, all = Object.values(why), text = (mainOf(room.items) === i ? why[wall] : all.find((t) => t.includes(its(i))) ?? all.find((t) => !/fit there/.test(t))) ?? all[0] ?? 'There’s no room for the rest'; Object.assign(room, JSON.parse(before)); ways = null; findWays();
    return sheet(`<h2>The ${its(i)} can’t go ${esc(names()[wall])}</h2><p>I tried the rest of the furniture in many places around it. The closest one still fails: ${esc(text.replace(/^(No|The|There|There’s|With|A) /, (c) => c.toLowerCase()))}.</p><p>I only go a few inches under what’s comfortable. Setting one piece aside under Rearrange may make room.</p>`);
  }
  if (!kept) { const { set } = room; useLayout(to.key, () => set, true); /* this design, arranged anew */ past[past.length - 1] = before; }
  else { past.push(before); changed(); }
  toast(`${how === 'here' ? `The ${its(i)} stays right here` : `The ${its(i)} stays ${names()[wall]}`}${to?.note && !kept ? `. ${to.note}` : others ? '. The layouts go around it' : '. There’s no other way to arrange the rest'}`, 7000);
}
const pinLine = () => { if (pinning) return ''; const on = (room.pins ?? []).map((p) => [p, room.items.find((i) => i.id === p.id)]).filter(([, i]) => i); return on.length ? `<button class="tips" data-do="unpin">${esc(on.length > 1 ? `${on.length} pieces stay in place` : `The ${its(on[0][1])} stays ${on[0][0].how === 'here' ? 'in place' : names()[on[0][0].wall]}`)}. Let ${on.length > 1 ? 'them' : 'it'} move</button>` : ''; };
function surpriseMe() {
  const seen = sets().map((l) => l.set); let s; for (let i = 0; i < 8; i++) { s = dress(room, surprise(room.set, room.keep.filter((k) => k !== 'walls'))); if (!seen.some((q) => same(q, s))) break; }
  const others = tab === 'layouts' && !slot && !room.guest ? (ways?.list ? offered() : []).filter((l) => l.key !== room.layout && !l.note) : [];
  if (others.length) useLayout(others[Math.floor(Math.random() * others.length)].key, (r) => dress(r, s)); else change(() => { room.set = s; });
}

// ---- removing things. What can be tapped can be removed on its own page, and undo brings it back. ----
/** What the open page can remove: { name, item } for furniture, { name, small } for a small thing, { name, act } for what every layout chooses for itself. */
function removable() {
  if (room.guest || !slot) return null; const i = piece(), set = (k, name) => (choice(k, room.set[k]).none ? null : { name, act: () => choose(k, 'none') }); if (i) return { name: its(i), item: i };
  if (SMALL[slot]) return { name: SMALL[slot].name.toLowerCase(), small: slot, many: true };
  if (slot === 'rug') return set('rug', 'rug'); if (slot === 'light') return set('light', 'ceiling light'); if (slot === 'lamps') { const r = set('lamps', 'bedside lamps'); return r && { ...r, many: true }; } if (slot === 'art') return set('art', 'picture');
  if (slot === 'hang') { const place = placeNow(), idea = place && hungAt(room, place)?.idea; return idea ? { name: idea.kind === 'mirror' ? 'mirror' : idea.pieces.length > 1 ? 'set' : idea.kind === 'lights' ? 'light' : idea.kind === 'frame' ? 'picture' : 'hanging', act: () => hang('none') } : null; }
  const bare = { own: () => (ownNow() && (coverOn(room, ownNow()) ?? 'bare') !== 'bare' ? () => coverWith('bare') : null), curtains: () => { const o = spot && openingAt(spot); return o && inCurtain(o) ? () => { covering = o.id; slot = 'own'; coloring = false; recover(() => { for (const q of [o, ...besideOf(o)]) if (inCurtain(q)) room.set[coverKey(q)] = 'bare'; splitWall(o.wall); }); } : null; } }[slot]?.();
  return bare ? { name: 'covering', act: bare } : null;
}
const removeButton = () => (removable() ? `<button class="off" data-do="removeIt">${icon('bin')}Remove</button>` : '');
function removeIt() {
  const r = removable(); if (!r) return; const is = r.many ? 'are' : 'is';
  if (r.act) { r.act(); return toast(`The ${r.name} ${is} gone from this layout. Undo at the top brings ${r.many ? 'them' : 'it'} back`, 5000); }
  removeIt.what = r.item ? { ...r, id: r.item.id } : r; if (ways?.list?.length === 1 && !room.saved.length) return leavePage(takeAll); const twins = r.item ? room.items.filter((i) => i.kind === r.item.kind).length - 1 : 0;
  sheet(`<h2>Remove the ${esc(r.name)}?</h2>${twins ? `<p>Your other ${esc(r.name)}${twins > 1 ? 's stay' : ' stays'}.</p>` : ''}<button class="primary" data-do="removeAll">Remove from every layout</button><button class="outline" data-do="removeHere">Only from this layout</button>`, 'Cancel');
}
/** All the designs of this room but the one on show, which undo knows by itself: as [name, design]. */
const designs = () => [['base', room.base], ...room.saved.map((i) => [i.id, i]), ...(ways ? [['ways', ways.base], ...Object.entries(ways.kept).map(([k, d]) => [`kept.${k}`, d])] : [])].filter(([, d]) => d);
const withLost = (step, lost) => JSON.stringify({ ...JSON.parse(step), lost });
/** The room changed in every layout. With other furniture (`again`) the layouts are worked out anew; what was tried in them stays. */
function anew(again) { const kept = ways?.kept; if (again) ways = null; changed(); if (again && ways && kept) ways.kept = { ...kept, ...ways.kept }; }
/** Out of the room for good. */
function takeAll() {
  const { id, small, name, many } = removeIt.what, step = snapshot(), clean = asIs(room) === shown;
  const lost = id ? strike(designs(), id) : setAll(designs(), SMALL[small].key, '1'); past.push(withLost(step, [lost])); if (past.length > 60) past.shift();
  if (id) { Object.assign(room, { items: room.items.filter((i) => i.id !== id), aside: (room.aside ?? []).filter((i) => i.id !== id), dropped: (room.dropped ?? []).filter((v) => v !== id), pins: (room.pins ?? []).filter((p) => p.id !== id) }); } else room.set[SMALL[small].key] = '1';
  if (clean) shown = asIs(room); trial = null; slot = null; anew(!!id); toast(`The ${name} ${many ? 'are' : 'is'} gone from every layout. Undo at the top brings ${many ? 'them' : 'it'} back`, 6000);
}
/** Out of the layout on show. Furniture waits under Rearrange, and the other layouts go on having it. */
function takeHere() {
  const { id, small, name, many } = removeIt.what; trial = null; slot = null;
  change(() => { if (small) room.set[SMALL[small].key] = '1'; else { Object.assign(room, setAside(room, id)); drop({ id }); } }); toast(`The ${name} ${many ? 'are' : 'is'} gone from this layout. Tap Save this to keep it that way`, 6000);
}
/** What was taken away and can come back right where it was, on the page of what it stood on. */
function backLine() {
  if (room.guest) return ''; const i = piece(), n = i?.kind === 'nightstand' ? room.items.filter((q) => q.kind === 'nightstand').indexOf(i) : -1, none = (k) => choice(k, room.set[k]).none, l = [];
  if (n >= 0) { for (const [k, s] of Object.entries(SMALL)) if (s.stand === n && !hasSmall(room, k)) l.push([k, s.back]); if (none('lamps') && mainOf(room.items)?.kind === 'bed') l.push(['lamps', 'Add bedside lamps']); }
  if (slot === 'floor' && none('rug')) l.push(['rug', 'Add a rug']); if (slot === 'trim' && none('light')) l.push(['light', 'Add a ceiling light']);
  return l.map(([k, text]) => `<button class="tips" data-back="${k}">${icon('plus')}${text}</button>`).join('');
}
function bringSmall(k) { if (SMALL[k]) return change(() => { room.set[SMALL[k].key] = '0'; }); const was = room.base?.set[k]; choose(k, was && !choice(k, was).none ? was : SLOTS[k].list[0].id); }

// ---- what is tried on the page of one thing. Leaving that page asks whether to save it to this layout; if not, all is as it was before. ----
let trial = null, answering = null; // trial: { was, past }, how the layout was when the page opened, and what undo went back to; answering: what the question on show is waiting for
const begun = () => ({ worked: { ...worked }, was: { ...held(), layout: room.layout }, past: [...past] });
/** Whether something on the open page was changed that isn't saved. */
const untold = () => { if (!trial || !room || room.guest || asIs(room) === asIs(trial.was)) return false; const i = current(); return i ? !asSet(i) : !starting(); };
/** The page that is open, by what it is about. */
const pageOf = (s, { item, at, opening: o } = {}) => (['piece', 'wood'].includes(s) ? `${s} ${item?.id}` : s === 'own' ? `own ${o}` : s === 'hang' ? `hang ${at?.wall} ${placeAt(room, at.wall, at.along)?.mid}` : s);
/** On to `next`, once it is settled what happens to the changes on this page. It doesn't come to that if they want to stay. */
async function leavePage(next) {
  if (!untold()) return next();
  const i = current(), made = !i && ['mine', FIRST].includes(room.layout), name = i?.name ?? (!made && ways?.list ? layoutName() : '');
  sheet(`<h2>Save your changes?</h2><p>${made ? 'They’re saved as a new layout.' : `They’re saved to ${name ? `“${esc(name)}”` : 'this layout'} only.`} Your other layouts stay as they are.</p><p><b>If you don’t save, your changes here are lost</b> and it all goes back to how it was.</p><button class="primary" data-do="pageSave">${made ? 'Save as a new layout' : 'Save to this layout'}</button><button class="outline" data-do="pageDrop">Don’t save</button>`, 'Keep editing');
  const how = await new Promise((done) => { answering = done; }); if (!how) return;
  if (how === 'save') return saveIdea(next);
  const { was } = trial, before = trial.worked; past = trial.past; trial = null; putOn(structuredClone(was), was.layout); repin(); changed(); worked = before; drawPanel(); return next();
}
function answerPage(how) { const done = answering; answering = null; closeSheet(); done?.(how); }
$('#sheet').addEventListener('close', () => { if (!$('#sheet').open) { const done = answering; answering = null; done?.(null); } });
/** Real sizes are facts about the room, not something tried out: they stay, whatever happens to the rest. */
function asFact(act) {
  const more = untold(); act(); if (!trial) return; if (more) Object.assign(trial.was, startingDesign({ ...room, base: trial.was })); else trial = begun();
}
function drawPanel() {
  findWays();
  $('#moving').hidden = !room.items.length; $('#looking').hidden = room.guest; if (!room.items.length) setMoving(false);
  $('#madeUp').hidden = room.name !== SAMPLE.name;
  const p = $('#panel'), left = Object.fromEntries([...p.querySelectorAll('.strip')].map((e) => [e.dataset.of, [e.scrollLeft, e.scrollTop]]));
  if (slot === 'own' && !ownNow()) slot = room.openings.some((o) => o.id === covering) ? 'curtains' : null;
  if (!slot) trial = null; else trial ??= begun();
  if (slot === 'hang') p.innerHTML = hangPanel();
  else if (slot === 'own') p.innerHTML = ownPanel();
  else if (slot === 'piece') {
    p.innerHTML = `<div class="head"><div><h3>${esc(ITEMS[picked.kind].name)}</h3></div>${removeButton()}<button class="round" data-do="closeSlot" aria-label="Done">${icon('close')}</button></div>${bareLine()}${backLine()}${tipLine()}${sizeBar()}`;
  } else if (SMALL[slot]) {
    p.innerHTML = `<div class="head"><div><h3>${SMALL[slot].name}</h3><small>Just for looks</small></div>${removeButton()}<button class="round" data-do="closeSlot" aria-label="Done">${icon('close')}</button></div>`;
  } else if (slot) {
    const s = SLOTS[slot], stay = room.keep.includes(slot);
    p.innerHTML = `<div class="head"><div><h3>${slot === 'wood' && picked ? esc(ITEMS[picked.kind].name) : slot === 'curtains' ? 'Window wall' : s.name}</h3><small>${esc(KINDS[slot] ? inWords(slot, room.set[slot]) : slot === 'wood' ? woodWords() : choice(slot, room.set[slot]).name)}</small></div>${removeButton()}<button class="round" data-do="closeSlot" aria-label="Done">${icon('close')}</button></div>${slot === 'wood' ? standLine() : lockLine(slot, stay)}${slot === 'wood' ? woodPanel(stay) : KINDS[slot] ? kindPanel(slot) : `<div class="strip wrap" data-of="${slot}">${mineChip(slot)}${inspireChip(slot)}${chips(slot, room.set[slot])}</div>`}${onWallLine()}${splitLine()}${bareLine()}${backLine()}${tipLine()}${sizeBar()}`;
  } else {
    const both = !room.guest && room.items.length, plans = both && tab === 'layouts', tabs = `<div class="tabs" role="tablist">${[['layouts', 'Layouts'], ['colors', 'Colors for it']].map(([k, n]) => `<button role="tab" aria-selected="${k === tab}" data-tab="${k}">${n}</button>`).join('')}</div>`;
    p.innerHTML = `<div class="head">${both ? tabs : `<h3>${room.guest ? 'Pick what you love' : 'Try a look'}</h3>`}</div>${plans ? '' : lock('walls', room.keep.includes('walls'), room.keep.includes('walls') ? '<b>Walls locked:</b> new ideas won’t repaint them' : '<b>Walls unlocked:</b> new ideas can repaint them')}${plans ? `<div class="strip" data-of="layouts">${layoutCards()}</div>${waysRow}${pinLine()}${tightLine()}` : `<div class="strip" data-of="looks">${sets().map((l) => `<button class="look${same(l.set, room.set) ? ' on' : ''}" data-look="${l.key}">${lookCard(l.set)}<span>${esc(l.name)}</span></button>`).join('')}</div>`}
    ${plans ? '' : whyLine()}${room.asked ? `<button class="tips" data-do="answer">Claude’s answer${icon('next')}</button>` : ''}<div class="lines">${room.saved.length && !both ? `<button class="tips" data-do="ideas">${savedName()} (${room.saved.length})${icon('next')}</button>` : ''}${room.guest ? '' : `<button class="tips" data-do="notes">${icon('bag')}${notesName()}${icon('next')}</button>`}${unsaved() ? `<button class="tips" data-do="saveNew" aria-label="Save as new layout">${icon('plus')}Save as new</button>` : ''}</div><div class="bar${room.guest ? '' : ' five'}"><button class="ask" data-do="ai">${icon('ask')}${askName()}</button>${room.guest ? '' : `<button data-do="inspo">${icon('photo')}Inspiration</button>`}<button data-do="surprise">${icon('dice')}Surprise me</button><button data-do="move">${icon('move')}Rearrange</button><button data-do="save">${icon('heart')}Save this</button></div>`;
  }
  fillMine(p);
  for (const strip of p.querySelectorAll('.strip')) if (left[strip.dataset.of]) [strip.scrollLeft, strip.scrollTop] = left[strip.dataset.of]; else { const on = $('.on', strip); if (on) { strip.scrollLeft = on.offsetLeft + on.offsetWidth <= strip.clientWidth ? 0 : on.offsetLeft - 80; strip.scrollTop = on.offsetTop - strip.offsetTop - 60; } }
}
// ---- the panel is in a box, at the bottom of a phone or beside the room, which is pulled out of the way and back by its handle. Nothing else raises or lowers it, but for turning on something that is about the room itself. ----
// Up, a tap on the room changes what was tapped. Down (or off to the side), it hides or shows everything that lies over the room.
const beside = matchMedia('(orientation: landscape) and (min-width: 640px)'); // there the box is on the right, and the room gets wider as it goes; else it lies over the room
const stage = $('#studio'), box = $('#box'), grip = $('#grip'), isDown = () => stage.classList.contains('away');
let settling, pulled = false; // pulled: the handle was just dragged, so what follows is no tap on it
const PEEK = () => parseFloat(getComputedStyle(grip).getPropertyValue('--peek')) + (parseFloat(getComputedStyle(box).paddingBottom) || 0); // how much of it stays on the screen
const long = () => (beside.matches ? box.offsetWidth : box.offsetHeight), least = () => (beside.matches ? 0 : PEEK()), slide = (...a) => { if (!beside.matches) studio?.slide(...a); };
const shownAt = (px) => stage.style.setProperty('--shown', `${px}px`);
/** Lays the box over the room, which then reaches down to the edge of the screen. Gives its height, or beside the room its width. */
function float() {
  clearTimeout(settling); const tall = long();
  if (!stage.classList.contains('free')) { shownAt(tall); stage.classList.add('free'); slide(tall - 20, 0, 0); box.offsetHeight; } // laid out before it moves
  return tall;
}
/** `byHand`: beside the room it isn't in the way, so there it goes only when asked. */
function lower(byHand) {
  if (isDown() || (beside.matches && !byHand)) return;
  const tall = float(), name = !slot ? 'Ideas' : slot === 'hang' ? 'For this wall' : slot === 'own' ? ownName(ownNow()) : picked && ['piece', 'wood'].includes(slot) ? ITEMS[picked.kind].name : (SLOTS[slot] ?? SMALL[slot]).name;
  $('span', grip).textContent = name; grip.setAttribute('aria-label', `Show the box: ${name}`); grip.setAttribute('aria-expanded', false);
  stage.classList.add('away'); shownAt(least()); slide(tall - 20, 1, studio.free);
}
function raise() {
  if (!stage.classList.contains('free')) return; const tall = float();
  isUp(); shownAt(tall); slide(tall - 20, 0, studio.free); settling = setTimeout(settle, 420);
}
function isUp() { stage.classList.remove('away'); setClear(false); grip.setAttribute('aria-label', 'Hide the box'); grip.setAttribute('aria-expanded', true); }
/** The box in its own place, with the room above it. */
function settle() { clearTimeout(settling); isUp(); stage.classList.remove('free', 'pulling'); studio?.slide(0, 0, 0); }
beside.addEventListener('change', settle);
/** Lowered by hand. */
function putAway() {
  lower(true); let n = 3; try { n = +localStorage.roomClear || 0; if (n < 3) localStorage.roomClear = n + 1; } catch { /* private window */ } // told until it was done once, and three times at most
  if (n < 3 && !moving) tip(`${keep.onPhone() ? 'Tap' : 'Click'} the room to hide the controls`, 5000);
}
{
  let from = null; const at = (e) => (beside.matches ? e.clientX : e.clientY); // where the finger came down: { y, shown, tall, peek, last }
  grip.addEventListener('pointerdown', (e) => { if (!e.isPrimary || e.button) return; pulled = false; const peek = least(), tall = long(); from = { y: at(e), peek, tall, shown: isDown() ? peek : tall, down: isDown(), last: [[at(e), e.timeStamp]] }; grip.setPointerCapture(e.pointerId); });
  grip.addEventListener('pointermove', (e) => {
    if (!from || !e.isPrimary) return; if (!pulled) { if (Math.abs(at(e) - from.y) < 7) return; pulled = true; float(); stage.classList.add('pulling'); }
    from.last = [...from.last, [at(e), e.timeStamp]].slice(-4); const shown = Math.max(from.peek, Math.min(from.tall, from.shown + from.y - at(e))), f = (from.tall - shown) / Math.max(1, from.tall - from.peek);
    shownAt(shown); slide(from.tall - 20, f, f); from.part = f;
  });
  const end = (e) => {
    if (!from || !e.isPrimary) return; const f = from, [y, t] = f.last[0], speed = (at(e) - y) / Math.max(1, e.timeStamp - t); from = null; if (!pulled) return; setTimeout(() => { pulled = false; }, 350);
    stage.classList.remove('pulling'); const down = e.type === 'pointercancel' ? f.down : Math.abs(speed) > 0.35 ? speed > 0 : f.part > (f.down ? 0.75 : 0.25); // a flick, or a good part of the way
    if (!down) raise(); else if (f.down) { shownAt(f.peek); slide(f.tall - 20, 1, studio.free); } else putAway();
  };
  for (const e of ['pointerup', 'pointercancel']) grip.addEventListener(e, end);
  stage.addEventListener('transitionend', (e) => { if (studio && (e.target === box || e.target.id === 'modes')) studio.dirty = true; }); // the measurements keep clear of where these are now
}
/** What lies over the room, gone or there again. The handle and the measurements stay. */
function setClear(on) { stage.classList.toggle('bare', on); if (on) { setCorner(false); $('#tip').hidden = true; } if (studio) studio.dirty = true; }
/** The corner menu, on phones. What is turned on shows beside it while it is closed. */
function setCorner(open) { $('#modes').classList.toggle('open', open); const b = $('#corner'); b.setAttribute('aria-expanded', open); $('span', b).textContent = open ? 'Close' : 'Tools'; $('use', b).setAttribute('href', open ? '#i-close' : '#i-tools'); if (studio) studio.dirty = true; }
const cornerOpen = () => $('#modes').classList.contains('open');
/** A tap on the room itself, before anything is made of it. True if that was all it was for. */
function onPress() {
  if (cornerOpen() && $('#corner').offsetWidth) { setCorner(false); return true; }
  if (!isDown()) return false;
  if (moving) { tip('Drag a piece to move it', 3000); return true; }
  setClear(!stage.classList.contains('bare')); try { localStorage.roomClear = 3; } catch { /* private window */ } return true;
}

// ---- full screen, on a computer: all of the page, so that dialogs and messages still show. It ends with leaving the room, where its button is. ----
const mouse = matchMedia('(hover: hover) and (pointer: fine)');
function drawFull() { const b = $('#full'), on = !!document.fullscreenElement; b.hidden = !document.fullscreenEnabled || (!mouse.matches && !on); b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); $('use', b).setAttribute('href', on ? '#i-unfull' : '#i-full'); }
async function full() { try { await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()); } catch (e) { console.warn(e); toast('This browser didn’t allow full screen'); } }
document.addEventListener('fullscreenchange', drawFull); mouse.addEventListener('change', drawFull); drawFull();

let picked = null;
function onTap(tapped) {
  const [s, o] = pageFor(tapped), same = slot && pageOf(s, { ...tapped, opening: o }) === pageOf(slot, { item: picked, at: spot, opening: covering });
  if (same) openPage(tapped); else leavePage(() => { trial = null; openPage(tapped); });
}
/** Which page a tap is for, and of which opening. */
function pageFor({ slot: s, item, at }) {
  if (item) return [['chair', 'sofa', 'bench', 'plant', 'petbed', 'lamp', 'tv'].includes(item.kind) ? 'piece' : 'wood'];
  // A tap on something picked for this wall goes straight to it.
  if (s === 'art' && at) { const place = placeAt(room, at.wall, at.along); if (place && hungAt(room, place)?.idea) return ['hang']; }
  if (s === 'curtains' && at) { const o = openingAt(at); if (o && !inCurtain(o)) return ['own', o.id]; }
  return [s];
}
function openPage(tapped) {
  $('#tip').hidden = true; picked = tapped.item ?? null; spot = tapped.at ?? null; coloring = false;
  const [s, o] = pageFor(tapped); slot = s; if (o) covering = o;
  drawPanel(); raise();
}
// ---- one window, or one door nobody uses, with a covering of its own ----
let covering = null; // the opening whose covering the panel is about
const inCurtain = (o) => { const c = curtainOn(room, o.wall), mid = o.at + o.width / 2; return !!c && mid > c.from && mid < c.to; };
const ownNow = () => room.openings.find((o) => o.id === covering && coverable(o) && !inCurtain(o)) ?? null;
const ownName = (o) => (o?.kind === 'blocked' ? 'Unused door' : 'Window'), besideOf = (o) => room.openings.filter((q) => q.wall === o.wall && q !== o && coverable(q)).sort((a, b) => a.at - b.at);
function openingAt({ wall, along }) {
  const [x, y] = onWall(room, wall, along), far = (o) => { const [p, q] = onWall(room, o.wall, o.at + o.width / 2); return Math.hypot(p - x, q - y) + (o.wall === wall ? 0 : 1000); };
  return room.openings.filter(coverable).sort((a, b) => far(a) - far(b))[0];
}
/** A quiet way from curtains over a whole wall to a covering for each opening. The door is only named where there is one nobody uses. */
function splitLine() {
  const o = slot === 'curtains' && !coloring && !room.guest && spot && openingAt(spot); if (!o || !inCurtain(o)) return ''; const all = [o, ...besideOf(o)].filter(inCurtain), n = all.filter((q) => q.kind === 'window').length;
  return `<button class="tips" data-do="split">${all.length > n ? `Cover the window${n > 1 ? 's' : ''} and the door separately` : n > 1 ? 'Cover each window separately' : 'Cover just the window'}${icon('next')}</button>`;
}
function ownPanel() {
  const o = ownNow(), id = coverOn(room, o) ?? 'bare', now = ownCover(id), list = ownColors(now.kind), dye = (q) => `<i style="${ownDye(q)}"></i>`, stay = coverStays(room, o), all = besideOf(o), windows = [o, ...all].some((q) => q.kind === 'window');
  const head = `<div class="head"><div><h3>${ownName(o)}</h3><small>${esc(now.mine && o.kind === 'window' ? 'Your own image' : ownWords(id))}</small></div>${removeButton()}<button class="round" data-do="closeSlot" aria-label="Done">${icon('close')}</button></div>${lockLine('own', stay)}`;
  if (coloring && list.length) return `${head}<button class="tips back" data-do="kinds">${icon('back')}Change the style</button><div class="strip wrap" data-of="own.${now.kind.id}">${[...(list.some((q) => q.id === id) ? [] : [{ ...now, name: ownWords(id).split(': ')[1] }]), ...list].map((q) => `<button class="chip${q.id === id ? ' on' : ''}" data-own="${esc(q.id)}">${dye(q)}${esc(q.name)}</button>`).join('')}<label class="chip"><i class="any"><input type="color" data-any="own" value="${now.c}" aria-label="Any color"></i>Any color</label></div>`;
  const next = all.find((q) => q.at > o.at) ?? all[0], twins = o.kind === 'window' ? all.filter((q) => q.kind === 'window' && coverOn(room, q) !== id) : [], line = (d, text) => `<button class="tips" data-do="${d}">${text}${icon('next')}</button>`;
  return `${head}<div class="strip covers" data-of="own">${mineCard(o.kind === 'window' ? 'window' : 'door', now.mine)}${ownKinds(o).map((k) => `<button class="look${k === now.kind ? ' on' : ''}" data-own="${esc(ownAs(id, k.id))}">${ownCard(room, o, k)}<span>${k.name}</span></button>`).join('')}</div>${list.length ? `<button class="recolor" data-do="recolor"><span class="colors">${list.filter((q) => q.id !== id).slice(0, 4).map(dye).join('')}</span>Choose its color${icon('next')}</button>` : ''}${now.mine ? mineLines(now.mine, doorNote(o, now.mine)) : ''}${now.kind.why ? `<p class="where">${now.kind.why}</p>` : ''}
    ${o.kind === 'window' && id !== 'bare' ? `<button class="switch closed" role="switch" aria-checked="${isShut(room, o)}" data-do="shutOne"><i></i>Always closed</button>` : ''}${twins.length ? line('ownTwins', `Same on the other window${twins.length > 1 ? 's' : ''}`) : ''}${next ? line('ownNext', next.kind === 'blocked' ? 'Go to the unused door' : `Go to the ${o.kind === 'window' ? 'other' : ''} window`.replace('  ', ' ')) : ''}${windows ? line('whole', 'Cover the whole wall instead') : ''}`;
}
/** Changes what covers single openings, and moves what would then stand in the way. */
function recover(act) {
  let moved; change(() => { act(); noteCovers(room); const t = tidy(room); if (t) { room.items = t.items; moved = t.moved; } });
  if (moved) toast(`I moved the ${moved} so everything fits`, 5000);
}
/** Keeps one window covered by day too, or not, in this layout. */
const keepShut = (o, on) => { if (on === !!o.shut) delete room.set[shutKey(o)]; else room.set[shutKey(o)] = on ? '1' : '0'; };
const splitWall = (wall) => { for (const o of room.openings) if (o.wall === wall && coverable(o) && !coverOn(room, o)) room.set[coverKey(o)] = 'bare'; };
/** From curtains over the whole wall: each opening behind them starts in the same color. */
const seeOwn = () => { const o = ownNow(); if (o) studio?.lookAt(o.wall, o.at + o.width / 2, 55); };
function split() { const o = openingAt(spot), all = [o, ...besideOf(o)].filter(inCurtain); covering = o.id; slot = 'own'; coloring = false; recover(() => { for (const q of all) room.set[coverKey(q)] = ownFrom(room.set.curtains); splitWall(o.wall); }); seeOwn(); }
function coverWith(id) {
  const o = ownNow(), all = besideOf(o), behind = all.filter(inCurtain), windows = [o, ...all].some((q) => q.kind === 'window');
  recover(() => { for (const q of behind) room.set[coverKey(q)] = ownFrom(room.set.curtains); if (id === 'bare' && !windows) delete room.set[coverKey(o)]; else room.set[coverKey(o)] = id; if (windows) splitWall(o.wall); });
}
// ---- the person's own images: a rug, the hanging before an unused door, a picture or hanging on a wall, or one frame of a set ----
let mining = null; // { of, n }: what the image that is being picked is for
const mineCard = (of, m) => (room.guest && !m ? '' : `<button class="look${m ? ' on' : ''}" data-mine="${of}">${m ? `<img data-own-image="${m.image}" alt="" style="background:${m.c}">` : `<i class="as add">${icon('photo')}</i>`}<span>Use my own image</span></button>`);
/** What can be done with an image that is in the room, and what to know about it. */
const mineLines = (m, note, turns) => `${note ? `<p class="where">${note}${isGone(m.image) ? '<br>The image isn’t on this device, so its main color shows instead.' : ''}</p>` : ''}${room.guest ? '' : `<div class="lines"><button class="tips" data-do="mineSize">${icon('ruler')}Change its size: ${sizeWords(m.w, m.h, turns)}</button>${turns && m.w !== m.h ? `<button class="tips" data-do="mineTurn">${icon('turn')}Turn it</button>` : ''}</div>`}`;
const rugNote = (r = room) => { const p = rugPlace(r); return !p.fits ? 'It’s larger than this floor, so it isn’t shown.' : p.under.length ? `It fits. Its far end lies under the ${ITEMS[p.under[0]].name.toLowerCase()}.` : ''; };
const doorNote = (o, m) => { const z = mineSpan(room, o, m), it = o.kind === 'window' ? 'window' : 'door'; if (!z) return 'It’s too large for this spot, so it isn’t shown.'; const { side, under, frame } = z.bare, l = [side > 0.5 && `${Math.ceil(side)}″ at the sides`, under > 0.5 && `${Math.ceil(under)}″ at the bottom`].filter(Boolean); return l.length ? `It doesn’t ${it === 'door' ? 'hide' : 'cover'} the whole ${it}: ${l.join(' and ')} ${l.length > 1 || side > 0.5 ? 'show' : 'shows'}. To ${it === 'door' ? 'hide' : 'cover'} it all, it needs to be at least ${sizeWords(Math.ceil(Math.max(m.w, o.width) + (side > 0.5 ? 1 : 0)), Math.ceil(m.h + under))}.` : frame > 0.25 ? `It doesn’t cover the ${it}’s frame: about ${inches(Math.round(frame * 4) / 4)} shows at the sides. To cover the frame too, it needs to be at least ${Math.ceil(o.width + 2 * trimOf(room) + 1)}″ wide.` : it === 'door' ? 'It hides the whole door.' : 'It covers the whole window.'; };
/** The frames of a set, each with the image that is in it or a plus. */
const frameRow = (idea) => { const at = framesOf(idea, spot.wall); return !at.length || room.guest ? '' : `<div class="frames"><span>${at.length > 1 ? 'Your images' : 'Your image'}</span>${at.map((n, i) => { const m = mineOf(idea.pieces[n].own); return `<button data-mine="frame" data-n="${i}" aria-label="${m ? 'Change' : 'Add'} the image in frame ${i + 1}">${m ? `<img data-own-image="${m.image}" alt="" style="background:${m.c}">` : icon('plus')}</button>`; }).join('')}</div>`; };
const thumbs = new Map();
function fillMine(root) { root.querySelectorAll('[data-own-image]').forEach(async (e) => { const id = e.dataset.ownImage; if (!thumbs.has(id)) { const m = await keep.getMine(id).catch(() => null); if (!m) return; if (!thumbs.has(id)) thumbs.set(id, URL.createObjectURL(m.file)); } e.src = thumbs.get(id); }); }
const placeNow = () => placeAt(room, spot.wall, spot.along);
/** The image in the place that is being changed, if there is one. */
const isOver = (of) => of === 'door' || of === 'window'; // what hangs before one opening
const mineThere = ({ of, n }) => mineOf(of === 'rug' ? room.set.rug : isOver(of) ? coverOn(room, ownNow()) : hungAt(room, placeNow())?.pick.own?.[of === 'frame' ? n : 0]);
async function mineSheet(of, n = 0) {
  mining = { of, n }; const all = (await keep.listMine().catch(() => [])).filter((i) => mineOf(i.ref)), used = new Set((await keep.listRooms()).flatMap((r) => [...usedIn(r)])); for (const id of [...usedIn(room), ...past.flatMap((p) => [...usedIn(JSON.parse(p))])]) used.add(id);
  const what = { rug: 'your rug', door: 'your hanging', window: 'your shade or curtain', wall: 'your picture or hanging', frame: 'your picture' }[of], there = of === 'frame' && mineThere(mining);
  sheet(`<h2>Use my own image</h2><p>Pick a photo or a shop screenshot of ${what}. A photo taken straight from the front, on a plain background, works best.</p><button class="primary" data-do="pickMine">Choose an image</button><button class="outline" data-do="pasteMine">Paste a copied image</button>${there ? `<button class="outline" data-do="dropMine">Take this one out</button>` : ''}${all.length ? `<h3>Used before</h3><div class="grid">${all.map((i) => { const m = mineOf(i.ref); return `<div class="idea"><button class="look" data-again="${i.id}"><img data-own-image="${i.id}" alt="" style="background:${m.c}"><span>${of === 'frame' ? 'Use this one' : sizeWords(m.w, m.h, of === 'rug')}</span></button>${used.has(i.id) ? '' : `<button class="round bin" data-unmine="${i.id}" aria-label="Delete">${icon('bin')}</button>`}</div>`; }).join('')}</div>` : ''}<p class="tipline">Images stay on this device, and in your own backups. A link to the room doesn’t carry them.</p>`, 'Cancel'); fillMine($('#sheet'));
}
/** Whether an image of this size has its place, and what to know about it then. */
function mineFits(of, m) {
  const ref = mineRef({ image: 'aaaa', c: '#888888', ...m }), yes = (text) => ({ ok: true, text }), no = (text) => ({ ok: false, text });
  if (of === 'rug') { const r = { ...room, set: { ...room.set, rug: ref } }; return rugPlace(r).fits ? yes(rugNote(r) || 'It fits on this floor.') : no(`That’s larger than this floor. The room is ${feet(room.size.w)} × ${feet(room.size.d)}.`); }
  if (isOver(of)) { const o = ownNow(), t = mineOf(ref); const text = doorNote(o, t); return mineSpan(room, o, t) ? { ok: true, text, but: text.startsWith('It doesn’t') } : no('That’s too large for this spot.'); }
  const i = ownIdea(room, placeNow(), ref); return i.no ? no(i.no) : yes(i.behind ? `It fits. Its lower part hangs behind the ${i.behind}.` : 'It fits here.');
}
/** How wide an image of this shape starts out, before it is made to fit. */
function mineGuess(of, r) {
  if (of === 'rug') return r > 1 ? 96 : 96 * r; if (isOver(of)) { const o = ownNow(); return Math.max(o.width + 6, Math.min(o.width + 24, (o.top + trimOf(room) - 4) * r)); }
  const p = placeNow(), wide = (p.item ? p.wide : Math.min(p.to - p.from, 90)) * 0.7; return Math.min(wide, 60 * Math.min(1, r) * (r > 1 ? 1 : 0.9));
}
async function takeMine(source, again) {
  const { of, n } = mining, now = mineThere(mining); closeSheet(); if (moving) setMoving(false); studio?.stop();
  let got; try { got = await fitImage({ source, again, of, check: (m) => mineFits(of, m), guess: (r) => mineGuess(of, r) }); } finally { if (here === 'studio') show(); } if (!got) return;
  const image = again?.id ?? newId().slice(-20), turned = of === 'rug' && (again && now?.image === again.id ? now.turned : got.w < got.h && !!mainOf(room.items)), ref = mineRef({ ...got, image, turned });
  if (got.file) { try { await keep.saveMine(image, { file: got.file, ref, of, at: Date.now() }); } catch (e) { console.warn(e); throw new Error('This device has no space left to keep the image'); } hold(image, await createImageBitmap(got.file)); } else await keep.saveMine(image, { file: again.file, ref, of, at: Date.now() }).catch(() => {});
  putMine(of, n, ref);
}
function putMine(of, n, ref) {
  if (of === 'rug') return choose('rug', ref); if (isOver(of)) { coverWith(ref); return seeOwn(); }
  if (of === 'wall') { slot = 'hang'; return hang('own', null, [ref]); }
  const { pick, idea } = hungAt(room, placeNow()), own = framesOf(idea, spot.wall).map((_, i) => (i === n ? ref : pick.own?.[i] ?? null)); hang(idea.id, null, own);
}
const pasteMine = () => pasted(true);
async function mineAgain(id) { const m = await keep.getMine(id), was = mineOf(m.ref), now = mineThere(mining); await takeMine(null, { ...was, ...(now?.image === id ? now : { fresh: m.of === 'frame' || (m.of && m.of !== mining.of) }), file: m.file, id }); }
const miningNow = () => (slot === 'rug' ? { of: 'rug' } : slot === 'own' ? { of: ownNow()?.kind === 'window' ? 'window' : 'door' } : { of: 'wall' });
async function mineSize() { mining = miningNow(); const id = mineThere(mining).image; if (!await keep.getMine(id)) return toast('This image isn’t on this device. Add it again to change it', 5000); await mineAgain(id); }
function mineTurn() { const m = mineOf(room.set.rug), p = rugPlace(room), next = mineRef({ ...m, turned: !p.turned }); if (rugPlace({ ...room, set: { ...room.set, rug: next } }).turned === p.turned) return toast('It only fits this way round'); choose('rug', next); }
images.changed = () => { if (here === 'studio' && studio?.room) show(); };

// ---- moving furniture in the room itself: only while its button is lit, so that looking around never moves anything ----
let said = '', moving = false;
function setMoving(on) { moving = on; if (on && ajar().size) { ajar().clear(); show(); drawPanel(); tellSizes(); } if (studio) studio.arranging = on; $('#moving').setAttribute('aria-pressed', on); }
function moveFurniture() {
  setMoving(!moving); setCorner(false); if (!moving) { $('#tip').hidden = true; return; }
  lower(); tip('Drag a piece to move it. At the edge of the screen, the room turns', 7000);
}
/** What a move would do, while it goes on; null once it is over. */
function onMove(v) {
  const text = v?.no?.text ?? v?.hung[0]?.text ?? v?.tight?.text ?? '', first = v && !v.no && v.hung.length && text !== said; if (text === said) return;
  if (first) buzz(35); said = text; if (text) tip(text, 60000); else $('#tip').hidden = true;
}
/** Let go: `next` is where it all stands now, or null if it could not stand there. */
function onMoved(next, v) {
  said = ''; $('#tip').hidden = true; if (!next) { buzz(25, 50, 25); return tip(`${v.no.text}. It went back`, 4000); }
  const lost = next.aside.find((i) => room.items.some((q) => q.id === i.id)); change(() => { Object.assign(room, next); drop(lost); repin(); });
  const exit = atExit(room).length && !atExit({ ...room, items: JSON.parse(past.at(-1)).items }).length, text = lost ? `No room for the ${ITEMS[lost.kind].name.toLowerCase()} there. It’s set aside under Rearrange` : v.hung[0]?.after ?? v.tight?.text ?? (exit ? EXIT : null); if (text) tip(text, 4000);
}

// ---- measurements over the room, for as long as their button is lit ----
let measuring = false, sizes = null; const over = () => (sizes ??= new Sizes($('#sizes')));
const covers = () => [...document.querySelectorAll('.top button:not([hidden]), #madeUp:not([hidden]), #modes > :not([hidden]), #modes.open, #studio .zoom button, #tip:not([hidden]), #box, #grip')].filter((e) => !stage.classList.contains('bare') || e === box || e === grip).map((e) => e.getBoundingClientRect()).filter((r) => r.width);
const covered = () => { const c = studio.canvas.getBoundingClientRect(); return covers().map((r) => ({ x0: r.left - c.left, x1: r.right - c.left, y0: r.top - c.top, y1: r.bottom - c.top })); };
/** Draws them anew, whenever the view or the room did. */
function drawSizes() {
  if (!measuring || !studio?.room) return; const { room: now, view } = studio.sight();
  over().draw(now, view, covered());
}
/** The same in words, for who can't see them. */
function tellSizes() { const all = sizesOf(room, ajar()); $('#sizes').setAttribute('aria-label', all.map((s) => `${s.name} ${s.text}`).join(', ')); return all; }
function measurements() {
  measuring = !measuring; $('#measuring').setAttribute('aria-pressed', measuring); setCorner(false); $('#sizes').hidden = !measuring; if (!measuring) { sizes?.clear(); $('#tip').hidden = true; return; }
  const all = tellSizes();
  lower(); const back = [...new Set(hidden(room).map((o) => (o.kind === 'blocked' ? 'door' : o.kind)))]; // the one thing on the screen that explains itself least
  tip(`${all.some((s) => !s.sure) ? '~ is an estimate. ' : ''}${back.length ? `Dashed lines show the ${back.join(' and ')} behind ${back.length > 1 ? 'their coverings' : 'its covering'}` : 'Turn or zoom in to see more'}`, 7000); drawSizes();
}

// ---- what to hang on the wall that was tapped ----
let spot = null; // { wall, along }
const onWallLine = () => (spot && ['walls', 'feature', 'art'].includes(slot) ? `<button class="tips" data-do="hang">What to hang on this wall${icon('next')}</button>` : '');
function hangPanel() {
  const place = placeAt(room, spot.wall, spot.along), now = place && hungAt(room, place), idea = now?.idea, list = hangIdeas(room, place), all = schemes(room), c = now?.scheme ?? all[0], close = `${removeButton()}<button class="round" data-do="closeSlot" aria-label="Done">${icon('close')}</button>`;
  const head = (small) => `<div class="head"><div><h3>${place?.item ? `Over the ${ITEMS[place.item.kind].name.replace(/^[A-Z](?![A-Z])/, (q) => q.toLowerCase())}` : 'For this wall'}</h3><small>${small}</small></div>${close}</div>`;
  if (!list.length && !(idea && place)) return `${head('Best left bare')}<p class="where">${esc(bareWhy(room, spot.wall, place))}</p>${place && !room.guest ? `<div class="strip" data-of="hang">${mineCard('wall')}</div>` : ''}`;
  const look = place.item?.kind === 'bed' && !choice('art', room.set.art).none, card = (id, on, svg, name) => `<button class="look${on ? ' on' : ''}" data-hang="${id}">${svg}<span>${esc(name)}</span></button>`;
  return `${head(idea ? esc(idea.what) : dressed(room, place.wall) > 1 ? 'Two walls have something already. Bare is best here' : 'Best for this spot first')}<div class="strip" data-of="hang">${mineCard('wall', idea?.kind === 'own' && mineOf(idea.pieces[0].own))}${list.map((i) => card(i.id, idea?.id === i.id, wallCard(room, place, idea?.id === i.id ? idea : i, c.colors), i.name)).join('')}${look ? card('look', !now, `<i class="as" style="${swatch('art', choice('art', room.set.art))}"></i>`, 'From the look') : ''}${card('none', look ? now && !idea : !now, wallCard(room, place, null, c.colors), 'Nothing')}</div>${idea?.kind === 'own' ? mineLines(mineOf(idea.pieces[0].own), esc(inShort(room, place, idea))) : idea ? `${frameRow(idea)}${['mirror', 'lights'].includes(idea.kind) || (framesOf(idea).length && framesOf(idea).every((n) => idea.pieces[n].own)) ? '' : `<div class="schemes">${all.map((q) => `<button class="${q.id === c.id ? 'on' : ''}" data-scheme="${q.id}">${stripes(q.colors)}${q.name}</button>`).join('')}</div>`}<p class="where"><b>${esc(idea.size)}${{ wide: ', wider than tall', tall: ', taller than wide', round: ', round' }[idea.pieces.length > 1 && idea.kind === 'frame' ? '' : idea.shape] ?? (idea.kind === 'frame' ? ' all together' : '')}</b><br>${esc(inShort(room, place, idea))}</p><button class="tips" data-do="whyHang">Why this${icon('next')}</button>` : ''}`;
}
function hang(id, colors, own) {
  const place = placeAt(room, spot.wall, spot.along); if (!place) return;
  change(() => { room.hung = hangUp(room, place, id === 'look' || (id === 'none' && place.item?.kind !== 'bed') ? null : id, colors ?? undefined, own); });
  const { idea } = hungAt(room, place) ?? {}; studio.lookAt(place.wall, idea?.at ?? place.mid, Math.max(40, idea?.z ?? 58));
}
function whyHang() {
  const place = placeAt(room, spot.wall, spot.along), now = hungAt(room, place), c = now.scheme, { idea } = now;
  sheet(`<h2>${esc(idea.name)}</h2><p>${esc(idea.why)}</p>${['mirror', 'lights'].includes(idea.kind) ? '' : `<p>${stripes(c.colors)}</p><p><b>${esc(named(c.colors))}.</b> ${esc(c.why)}</p>`}<ul class="advice"><li class="good"><svg><use href="#i-check"/></svg><div>${esc(idea.what)}</div></li>${whereTo(room, place, idea).map((t) => `<li class="good"><svg><use href="#i-check"/></svg><div>${esc(t)}</div></li>`).join('')}</ul><p class="tipline">The picture itself is only an example. Pick any you love in these colors.</p>`);
}

// ---- tips: one quiet line in the panel of whatever was tapped. Nothing opens unless that line is. ----
const piece = () => (slot === 'bedding' ? room.items.find((i) => i.kind === 'bed') : slot === 'piece' || slot === 'wood' ? room.items.find((i) => i.id === picked?.id) : null) ?? null;
const about = () => (slot === 'bedding' ? null : piece()); // whose tips: tapping the bedding asks about the bedding
// Drawers slide out only to see the room they take. Nothing about the room changes, and nothing is saved.
const ajar = () => studio?.open ?? new Set();
function drawers() {
  const i = piece(), open = ajar(); if (!i) return; const o = openDrawers(room, i);
  if (!open.delete(i.id)) { if (o.pull < 1) return toast(`The ${o.thing} is right in front, so the ${modelOf(i) ? 'door' : 'drawers'} can’t open`); if (moving) setMoving(false); for (const q of room.items) if (open.has(q.id) && drawersMeet(q, i)) open.delete(q.id); open.add(i.id); }
  show(); drawPanel(); tellSizes();
  if (open.has(i.id)) { settle(); /* the room as large as it stays, or the view is picked for another one */ const taken = covered(), wide = (s) => over().wide(s); studio.turnTo(({ room: now, view }) => placeSizes(now, view, { taken, wide }).reduce((n, s) => n + (s.id === `${i.id}.pull` || s.id === `${i.id}.left` ? (Math.abs(s.at[0] / view.width - 0.5) < 0.32 && s.at[1] / view.height < 0.8 ? 1.5 : 1) : 0), 0)); }
}
const drawerLine = () => { const i = piece(), o = i && ajar().has(i.id) && openDrawers(room, i); if (!o) return ''; const n = (v) => `~${Math.round(v)}″`; return `<p class="where" role="status">${modelOf(i) ? (o.pull < o.full - 0.5 ? `The door only opens part of the way. The ${o.thing} stops it.` : `The drawer slides out ~${modelOf(i).drawer}″ and the door swings out ${n(o.pull)}. That leaves ${n(o.left)} to the ${o.thing}.`) : o.pull < o.full - 0.5 ? `The drawers only come out ${n(o.pull)}. The ${o.thing} stops them.` : `The drawers come out ${n(o.pull)}. That leaves ${n(o.left)} to the ${o.thing}${i.kind === 'nightstand' ? '' : `, and ${STAND}″ is comfortable to stand in`}.`}</p>`; };
// What can be done with a piece: one main button that stands out, and the others beside or below it.
const drawerButton = (i) => { if (!i || !pullOf(i)) return ''; const on = ajar().has(i.id); return `<button class="main" data-do="drawers">${icon('drawers')}<span>${on ? 'Close' : 'Open'} ${modelOf(i) ? 'drawer and door' : 'drawers'}<small>${on ? 'Put them back' : 'See the space they take'}</small></span></button>`; };
const sizeBar = () => { const i = piece(), p = pinOf(i), first = drawerButton(i); if (room.guest) return first ? `${drawerLine()}<div class="bar pair one">${first}</div>` : ''; return i ? `${drawerLine()}<div class="bar pair${first && !modelOf(i) ? ' three' : ''}">${first}<button${first ? '' : ' class="main"'} data-do="pin">${icon('pin')}<span>${p ? `It stays ${p.how === 'here' ? 'in place' : 'on this wall'}` : 'Keep it in place'}<small>${p ? 'Tap to change' : 'Arrange the rest around it'}</small></span></button>${modelOf(i) ? '' : `<button data-do="realSize">${icon('ruler')}<span>${scannable && i.kind !== 'tv' ? `Measure the real ${i.kind === 'bed' ? 'bed' : 'one'}` : 'Enter its real size'}<small>${i.real ? 'Real size' : 'Now a guess'}: ${Math.round(i.w)} × ${Math.round(i.d)} × ${Math.round(i.h)}″</small></span></button>`}</div>` : ''; };
const aboutWhat = () => (about() ? `this ${ITEMS[about().kind].name.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase())}` : THIS[slot]);
const tipLine = () => (tipsFor(room, slot, about()).length ? `<button class="tips" data-do="tips">Tips for ${aboutWhat()}${icon('next')}</button>` : '');
function tipSheet() {
  const list = tipSheet.list = tipsFor(room, slot, about());
  sheet(`<h2>Tips for ${aboutWhat()}</h2><ul class="advice">${list.map((t, n) => `<li class="${t.good ? 'good' : ''}"><svg aria-label="${t.good ? 'Good as it is' : 'Idea'}"><use href="#i-${t.good ? 'check' : 'dice'}"/></svg><div>${esc(t.text)}${t.set ? `<button data-try="${n}">Show me</button>` : ''}</div></li>`).join('')}</ul><p class="tipline">Worked out from your room’s sizes, furniture and colors.</p>`);
}
// ---- the wood of one piece or of all, and nightstands that are a model one can buy ----
let onlyThis = null; // { id, on }: whether a color is for the piece that was tapped alone, once that was said
const woodAlone = (i = piece()) => !!i && (onlyThis?.id === i.id ? onlyThis.on : !!room.set[woodKey(i)]), ofWood = () => room.items.filter((i) => pageFor({ item: i })[0] === 'wood' && !modelOf(i));
const woodWords = () => { const i = piece(), m = modelOf(i), { name } = i ? woodOf(room.set, i) : choice('wood', room.set.wood); return m ? `${m.name}, ${name.toLowerCase()}` : name; };
function woodPanel(stay) {
  const i = piece(), m = modelOf(i); if (m) return '';
  const alone = woodAlone(i), which = i && ofWood().length > 1 ? `<div class="segments scope" role="group" aria-label="What to color">${[['all', 'All furniture'], ['one', 'Only this piece']].map(([k, n]) => `<button data-scope="${k}" class="${(k === 'one') === alone ? 'on' : ''}" aria-pressed="${(k === 'one') === alone}">${n}</button>`).join('')}</div>` : '';
  return `${alone ? '' : lockLine('wood', stay)}${which}<div class="strip wrap" data-of="wood">${alone ? '' : inspireChip('wood')}${chips('wood', alone ? room.set[woodKey(i)] ?? room.set.wood : room.set.wood)}</div>`;
}
/** What a nightstand can be: the plain one, or a model. Each side of the bed has its own. */
function standLine() {
  const i = piece(), list = i ? Object.entries(MODELS).filter(([, m]) => m.kind === i.kind) : []; if (room.guest || !list.length) return '';
  const now = modelOf(i), other = room.items.find((q) => q.kind === i.kind && q.id !== i.id), card = (k, m, name) => `<button class="look${m === now ? ' on' : ''}" data-model="${k}" aria-pressed="${m === now}">${standCard(room.set, i, m)}<span>${name}</span></button>`;
  return `<div class="strip covers" data-of="model">${card('', null, 'Two drawers')}${list.map(([k, m]) => card(k, m, `${m.what}<small>${m.name}</small>`)).join('')}</div>${now ? `<p class="where">Shown in its real size, ${now.w}″ wide, ${now.d}″ deep and ${now.h}″ tall, and its real color, ${choice('wood', now.wood).name.toLowerCase()}.</p>` : ''}${other && modelOf(other) !== now ? `<button class="tips" data-do="bothStands">${icon('plus')}Use this on the other side too</button>` : ''}`;
}
function pickModel(style, ids = [piece().id]) {
  const todo = ids.filter((id) => (room.items.find((i) => i.id === id).style ?? null) !== style); if (!todo.length) return; let bad = null, moved = false;
  for (const id of todo) ajar().delete(id);
  change(() => { for (const id of todo) { const was = room.items.filter((i) => i.kind !== 'nightstand'), got = giveStyle(room, id, style); room.items = got.items; bad = got.how === 'tight' ? got.trouble : null; moved ||= was.some((o) => { const q = got.items.find((i) => i.id === o.id); return q && Math.hypot(q.x - o.x, q.y - o.y) > 0.5; }); } });
  picked = room.items.find((i) => i.id === picked?.id) ?? picked; drawPanel();
  if (bad) toast(`${bad}. Undo at the top takes it back`, 7000); else if (moved) toast('I moved a few things so it all fits', 6000);
}
function choose(k, id) {
  if (draft) { draft.now[k] = id; return drawAsk(); }
  if (k === 'wood' && slot === 'wood') { const i = piece(); if (woodAlone(i)) return change(() => { room.set[woodKey(i)] = id; }); return change(() => { for (const q of Object.keys(room.set)) if (q.startsWith('wood_')) delete room.set[q]; room.set.wood = id; if (room.keep.includes('wood')) room.now.wood = id; }); }
  change(() => { if (k === 'art') room.hung = (room.hung ?? []).filter((h) => placeAt(room, h.wall, h.at)?.item?.kind !== 'bed'); room.set[k] = id; if (room.keep.includes(k)) room.now[k] = id; });
}
function toggleKeep(k) {
  const r = draft ?? room, on = !r.keep.includes(k), act = () => { r.keep = on ? [...r.keep, k] : r.keep.filter((q) => q !== k); };
  if (draft) { act(); return drawAsk(); }
  if (k === 'own') { const o = ownNow(); if (trial) trial.was.set[coverKey(o)] ??= 'bare'; /* a lock changes nothing that shows */ return change(() => { room.set[coverKey(o)] ??= 'bare'; keepCover(room, o); }); }
  change(() => {
    act(); if (!on) return;
    if (k !== 'walls' || !room.now.walls) room.now[k] = room.set[k]; // what is there now, unless we know the real walls
    if (k === 'curtains') noteCovers(room);
    if (k === 'walls') room.set = dress(room, room.set);
  });
  if (k === 'walls') toast(on ? 'Walls locked. New ideas may still use the one behind the bed' : 'Walls unlocked. New ideas can paint every wall');
}

// ---- moving things ----
function planScreen({ title, text, room: r, done, aside, button = 'Looks right' }) {
  plan ??= new FloorPlan($('#floor'), { strip: $('#aside'), onChange: () => status(), onPick: () => tools() });
  plan.done = done; plan.layouts = null; $('#plan h2').textContent = title; $('#plan header p').textContent = text; $('#plan > .primary').textContent = button;
  go('plan'); plan.show(r, null, { aside }); status(); tools();
}
function status() {
  const e = $('#fits'), { says, note, bad: t } = plan; if (!plan.room.items.length && !note) { e.textContent = ''; return; }
  const [text, how] = says?.no ? [says.no.text, 'bad'] : says?.hung.length ? [says.hung[0].text, 'bad'] : says?.tight ? [says.tight.text, 'tight'] : note ? [note.text, note.bad ? 'bad' : 'tight'] : t.length ? [`${t[0].text}${t.length > 1 ? ` (+${t.length - 1} more)` : ''}`, t.some(cannot) ? 'bad' : 'tight'] : atExit(plan.room).length ? [EXIT, 'tight'] : ['Everything fits, with room to walk', ''];
  e.textContent = text; e.className = how;
}
const EXIT = 'This covers the unused door. If it leads outside, check that there’s another way out in a fire';
/** What a door is for. Only the person knows, so the app asks. */
const useDoor = (o, r) => `<div class="asks"><b>Do you use this door?</b><div class="two"><button data-kind="door" class="${o.kind === 'door' ? 'on' : ''}">Yes, keep it clear</button><button data-kind="blocked" class="${o.kind === 'blocked' ? 'on' : ''}">No, it can be covered</button></div>${o.kind === 'blocked' && !wayOut(r) ? '<small>If it leads outside, it may be your second way out in a fire. Cover it only if a window here opens at least 20″ wide and 24″ high.</small>' : ''}${o.kind === 'blocked' && !curtainOn(r, o.wall) ? '<small>To cover it, tap the door in your room.</small>' : ''}</div>`;
function tools() {
  const r = plan.room, item = r.items.find((i) => i.id === plan.picked), o = r.openings.find((q) => q.id === plan.picked), off = r.aside?.find((i) => i.id === plan.picked), t = $('#tools');
  if (off) { t.innerHTML = `<div class="two"><button class="act" data-do="putBack">${icon('up')}Put it back</button><button class="act" data-do="bin">${icon('bin')}Delete</button></div>`; return; }
  if (item) t.innerHTML = `${item.kind === 'bed' ? `<div class="two">${Object.entries(BEDS).map(([k, b]) => `<button data-bedsize="${k}" class="${item.bed === k ? 'on' : ''}">${b.name}</button>`).join('')}</div>` : modelOf(item) ? `<p class="where">${modelOf(item).name}, ${item.w}″ × ${item.d}″</p>` : `<div class="two">${counter('item.w', 'Wide', `${Math.round(item.w)}″`)}${counter('item.d', 'Deep', `${Math.round(item.d)}″`)}</div>`}<div class="two">${scannable && item.kind !== 'tv' && !modelOf(item) ? `<button data-measure="${item.kind}">Measure</button>` : ''}<button class="act" data-do="turn">${icon('turn')}Turn</button><button data-do="setAside">Set aside</button></div>`;
  else if (o) t.innerHTML = `${['door', 'blocked'].includes(o.kind) ? useDoor(o, r) : ''}<div class="two">${Object.entries(OPENINGS).filter(([k]) => !['door', 'blocked'].includes(o.kind) || ['closet', 'window'].includes(k)).map(([k]) => `<button data-kind="${k}" class="${(isShut(r, o) ? 'blocked' : o.kind) === k ? 'on' : ''}">${{ door: 'Door', closet: 'Closet', window: 'Window', blocked: o.kind === 'window' ? 'Always covered' : 'Never used' }[k]}</button>`).join('')}</div><div class="two">${counter('open.width', 'Wide', `${o.taped === o.width ? '' : '~'}${inches(o.width)}`)}${counter('open.tall', 'Tall', `${tallKnown(o) ? '' : '~'}${inches(o.top - o.bottom)}`)}</div><div class="two"><button class="act" data-do="remove">${icon('bin')}Remove</button></div><div class="two">${bareWalls(r, o.wall).filter((b) => b.left === o || b.right === o).map((b) => { const q = b.left === o ? b.right : b.left; return `<button data-bare="${b.wall}.${b.n}">${b.sure && !b.photo ? '' : '~'}${inches(b.size)}<small>of wall to ${nextTo(q)}</small></button>`; }).join('')}</div>`;
  else t.innerHTML = `<div class="two">${r.items.length ? `<button class="act" data-do="layout">${icon('dice')}Try another layout</button>` : ''}<button data-do="add">+ Add something</button></div>`;
}
const redraw = () => { plan.draw(); status(); tools(); };
function finishPlan() {
  const { done } = plan; plan.done = null; plan.picked = null; done?.();
}
function moveThings() {
  const before = snapshot(), all = () => JSON.stringify([room.items, room.openings, room.size, room.taped, room.casing ?? null, room.aside ?? [], room.set]), start = all(); let lost;
  planScreen({ title: 'Rearrange', text: 'Drag anything. What stays in the strip is left out of the room. ~ is a guess.', room, aside: true, button: 'Done', done: () => {
    lost = plan.lost; if (start !== all()) { past.push(lost.length ? withLost(before, lost) : before); room.edited = Date.now(); const t = tidy(room); if (t) { room.items = t.items; if (t.moved) toastSoon = `I moved the ${t.moved} so everything fits`; } }
    repin(); go('studio', true); slot = null; show(start === all()); if (lost.length) anew(true); else drawPanel(); keep.saveRoom(room).catch(() => {}); if (toastSoon) toast(toastSoon, 7000); toastSoon = '';
  } }); plan.lost = [];
}
let toastSoon = '';
/** Puts what a move worked out into the room on the plan. */
const place = (next) => {
  const lost = next.aside?.find((i) => i.id !== plan.picked && plan.room.items.some((q) => q.id === i.id));
  Object.assign(plan.room, next); if (plan.room === room) drop(lost); plan.note = lost ? { text: `No room for the ${ITEMS[lost.kind].name.toLowerCase()} there, so it’s in the strip` } : null; redraw();
};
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
  const r = plan.room, item = kind === 'bed' ? makeBed('queen') : makeItem(kind); r.aside = [...(r.aside ?? []), item]; plan.picked = item.id; closeSheet();
  const next = putBack(r, item.id); place(next ?? {}); if (!next) toast('There’s no free spot for it yet. It’s in the strip', 5000);
}
function addHole(kind) {
  const w = { door: 32, closet: 60, window: 40 }[kind], r = plan.room, o = { id: newId(), kind, wall: 2, width: w, at: Math.round(r.size.w / 2 - w / 2), bottom: kind === 'window' ? 36 : 0, top: 80 }; r.openings.push(o); plan.picked = o.id; closeSheet(); redraw();
}
function sizeSheet() { sheet(`<h2>Room size</h2><div>${[['w', 'Wide'], ['d', 'Deep'], ['h', 'Ceiling height']].map(([k, n]) => counter(`room.${k}`, n, `${plan.room.taped?.includes(k) ? '' : '~'}${feet(plan.room.size[k])}`, { wide: true })).join('')}</div>${plan.room.taped?.length === 3 ? '' : '<p class="tipline">~ is an estimate.</p><button class="primary" data-do="taped">I measured these myself</button>'}`); }
function resize(r) { // keep everything inside when the walls move
  for (const o of r.openings) { const L = wallLength(r, o.wall); o.width = Math.min(o.width, L - 4); o.at = Math.max(1, Math.min(o.at, L - o.width - 1)); o.top = Math.min(o.top, r.size.h - 3); }
  if (r.items.length) { const best = arrange(r)[0]; if (best && !best.left.length) r.items = best.items; else { for (const i of r.items) { i.x = Math.min(i.x, r.size.w); i.y = Math.min(i.y, r.size.d); } r.items = tidy(r)?.items ?? r.items; } }
}
const STEP = { size: [60, 480, 3], item: [6, 120, 1], open: [12, 144, 1] };
function step(key, by) {
  const [group, k, side] = key.split('.');
  if (group === 'piece') { const z = draft.sizes[k] ??= { w: ITEMS[k].w, d: ITEMS[k].d, h: ITEMS[k].h }; z[side] = Math.max(side === 'd' ? 2 : side === 'h' ? 4 : 6, Math.min(96, z[side] + by)); z.real = true; if (z.hand) z.hand = [...new Set([...z.hand, side])]; return drawAsk(); }
  if (group === 'real') { const [lo, hi] = LIMITS[k]; sizing.z[k] = Math.max(lo, Math.min(hi, sizing.z[k] + by)); if (sizing.hand) sizing.hand = [...new Set([...sizing.hand, k])]; return realSheet(); }
  if (group === 'bare') { baring[k] = k === 'trim' ? Math.max(0.5, Math.min(8, baring.trim + by / 4)) : Math.max(0, Math.min(240, baring.size + by / 2)); baring[k === 'trim' ? 'trimmed' : 'sized'] = true; return drawBare(); }
  if (group === 'thing') { if (by > 0) { if (draft.things.filter((t) => t === k).length < 4) draft.things.push(k); } else { const i = draft.things.lastIndexOf(k); if (i >= 0) draft.things.splice(i, 1); } return drawAsk(); }
  if (group === 'size' || group === 'room') { const of = group === 'size' ? draft : plan.room; of.taped = [...new Set([...(of.taped ?? []), k])]; const s = (group === 'size' ? draft : plan.room).size, [lo, hi] = k === 'h' ? [80, 168] : STEP.size; s[k] = Math.max(lo, Math.min(hi, Math.round(s[k] + by))); if (group === 'size') { draft.openings.forEach(() => {}); resize(draft); return drawAsk(); } resize(plan.room); redraw(); return sizeSheet(); }
  const r = plan.room, thing = group === 'item' ? r.items.find((i) => i.id === plan.picked) : r.openings.find((o) => o.id === plan.picked); if (!thing) return;
  if (key === 'open.tall') { setTall(r, thing, Math.round((thing.top - thing.bottom + by / 2) * 2) / 2); return redraw(); }
  const [lo, hi] = STEP[group]; thing[k] = Math.max(k === 'd' ? 2 : lo, Math.min(hi, group === 'open' ? Math.round((thing[k] + by / 2) * 2) / 2 : thing[k] + by));
  if (group === 'item') thing.hand = [...new Set([...(thing.hand ?? (thing.real ? ['w', 'd', 'h', 'top'] : [])), k])];
  if (group === 'open') { const L = wallLength(r, thing.wall); thing.width = Math.min(thing.width, L - 2); thing.at = Math.min(thing.at, L - thing.width - 1); thing.taped = thing.width; }
  redraw();
}

// ---- ideas: saved, from an AI, and from someone else ----
function ideas() {
  sheet(`<h2>${savedName()}</h2><div class="grid"><div class="idea"><button class="look" data-do="restart"><img alt="" data-pic="${esc(room.id)}"><span>Starting design</span></button></div>${room.saved.map((i) => `<div class="idea"><button class="look" data-idea="${esc(i.id)}"><img alt="" data-pic="${esc(i.id)}"><span>${esc(i.name)}</span></button>${i.loved ? '<span class="loved">♥ Loved</span>' : ''}${isOwn(keyOf(i)) && !room.guest ? `<button class="round pen" data-retitle="${esc(i.id)}" aria-label="Rename ${esc(i.name)}">${icon('pen')}</button>` : ''}<button class="round bin" data-unsave="${esc(i.id)}" aria-label="Delete ${esc(i.name)}">${icon('bin')}</button></div>`).join('')}</div><button class="outline" data-do="sendRoom">${room.guest ? 'Send my picks back' : 'Send these to someone to pick from'}</button>`);
  $('#sheet').querySelectorAll('[data-pic]').forEach(async (e) => { const i = room.saved.find((q) => q.id === e.dataset.pic) ?? { id: room.id, set: room.base.set }, p = i.id === room.id && !room.guest && room.saved.some((q) => q.layout === 'start') ? null : await keep.getPicture(i.id).catch(() => null); if (p) e.src = URL.createObjectURL(p); else e.outerHTML = lookCard({ ...room.set, ...i.set }); });
}
const design = () => structuredClone({ set: room.set, items: room.items, aside: room.aside ?? [], hung: room.hung ?? [], dropped: room.dropped ?? [] });
const another = (name) => { let t = name; for (let n = 2; room.saved.some((i) => i.name.toLowerCase() === t.toLowerCase()); n++) t = `${name.slice(0, 36)} ${n}`; return t; };
const layoutName = () => { const n = ways?.list?.findIndex((l) => l.key === room.layout) ?? -1; return n < 0 ? 'My layout' : namesOf(room, ways.list.map((l) => l.items), ways.list[0].items)[n].filter(Boolean).join(', ').slice(0, 60); };
/** Puts what is on show in `i`. Steps that can be undone, back to where this layout came on show, belong to it from now on. */
async function keepAs(i, text, next) {
  const was = [room.layout, room.on ?? null]; trial = null; Object.assign(i, design(), { at: Date.now() }); if (!room.saved.includes(i)) room.saved.unshift(i); room.on = i.id; room.layout = keyOf(i); seen();
  for (let n = past.length - 1; n >= 0; n--) { const p = JSON.parse(past[n]); if (p.layout !== was[0] || (p.on ?? null) !== was[1]) break; past[n] = JSON.stringify({ ...p, layout: room.layout, on: room.on }); }
  if (ways && was[0] !== room.layout) delete ways.kept[was[0]]; if (was[0] !== room.layout) delete worked[was[0]]; lastSeen.layout = room.layout;
  const stored = keep.saveRoom(room).catch(() => {}); await keep.savePicture(i.id, await studio.small()).catch(() => {}); if (i.layout === 'start') await keepPicture(); await stored; closeSheet(); drawPanel();
  $('#panel [data-of=layouts] .on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); const r = room; await next?.(); await saveOut(r, text);
}
/** Save this: the layout on show is from now on as it is now. Nothing else is made of it. `next`: what to go on to once it is kept here. */
async function saveIdea(next) {
  if (room.guest) return savePick(); const i = current();
  if (i) return asSet(i) ? toast('Already saved') : keepAs(i, 'Saved', next);
  if (starting()) return toast('This is the starting design. Change something first');
  await keepAs(['mine', FIRST].includes(room.layout) ? { id: newId(), name: another('My layout') } : { id: newId(), name: layoutName(), layout: room.layout }, 'Saved', next);
}
/** The one it came from stays as it was. */
function saveNew() { nameSheet(null, another(isOwn(room.layout) ? current()?.name ?? 'My layout' : layoutName())); }
function nameSheet(i, name) { nameSheet.of = i; nameSheet.list = $('#sheet').open; sheet(`<h2>${i ? 'Rename this layout' : 'Save as new layout'}</h2>${i ? '' : '<p>The one you started from stays as it was.</p>'}<textarea id="newName" maxlength="40" aria-label="Name of the layout">${esc(name.slice(0, 40))}</textarea><button class="primary" data-do="layoutNamed">Save</button>`, 'Cancel'); }
async function layoutNamed() {
  const i = nameSheet.of, name = $('#newName').value.trim().slice(0, 40); if (!i) return keepAs({ id: newId(), name: another(name || 'My layout') }, 'Saved as a new layout');
  if (name && name !== i.name) { i.name = ''; i.name = another(name); } await keep.saveRoom(room); if (here === 'layouts') drawLayouts(); else drawPanel(); if (nameSheet.list) ideas(); else closeSheet(); await saveOut(room, 'Name saved');
}
/** Deletes a saved layout. If it is on show, the app's own takes its place, and undo brings it back. */
async function forget(id) {
  const i = room.saved.find((q) => q.id === id); if (!i) return; const key = keyOf(i), on = !room.guest && ways?.list && current() === i; if (on) room.on = id;
  const before = on && JSON.stringify({ ...JSON.parse(snapshot()), back: i }); room.saved = room.saved.filter((q) => q !== i); if (ways) delete ways.kept[key];
  if (on) { if (isOwn(key)) useLayout('start'); else useLayout(key, null, true); past[past.length - 1] = before; delete ways.kept[key]; delete worked[key]; drawPanel(); }
  if (room.on === id) room.on = null; keep.deletePicture(id).catch(() => {}); await keep.saveRoom(room); return on;
}
/** Someone the room was sent to picks what they love: each is one more. */
async function savePick() {
  const already = room.saved.find((i) => same(i.set, room.set) && JSON.stringify([i.items ?? room.items, i.hung ?? []]) === JSON.stringify([room.items, room.hung ?? []])); if (already) { closeSheet(); return toast('Already saved'); }
  const idea = { id: newId(), name: another(sets().find((l) => same(l.set, room.set))?.name ?? 'My pick'), ...design() };
  await keep.savePicture(idea.id, await studio.small()).catch(() => {}); room.saved.unshift(idea); await keep.saveRoom(room).catch(() => {}); closeSheet(); drawPanel(); toast('Saved under My picks');
}
// ---- inspiration: photos, links and palettes, for the room or for one thing in it, by color, by look and feel, or both ----
let adding = null, waiting = null; // what is being added; and what was shared before there was a room to put it in
const stripes = (p) => `<i class="colors">${p.map((c) => `<i style="background:${c}"></i>`).join('')}</i>`;
const inspoCard = (i) => (i.photo ? `<img alt="" data-photo="${esc(i.id)}">` : i.palette.length ? stripes(i.palette) : `<i class="site">${esc(siteOf(i.url))}</i>`);
function fillPhotos() { $('#sheet').querySelectorAll('[data-photo]').forEach(async (e) => { const p = await keep.getPicture(e.dataset.photo).catch(() => null); if (p) e.src = URL.createObjectURL(p); }); }
let install = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); install = e; });
function inspoSheet() {
  const list = room.inspo ??= [], installed = matchMedia('(display-mode: standalone)').matches;
  sheet(`<h2>Inspiration</h2><p>${list.length ? 'Tap one to use it or change it.' : 'Something you love: a photo, a link or a color palette. For the whole room, or just one thing in it.'}</p>${list.length ? `<div class="grid">${list.map((i) => `<div class="idea"><button class="look" data-inspo="${esc(i.id)}">${inspoCard(i)}<span>${ABOUT[i.of]}<small>${LIKED[i.by]}</small></span></button><button class="round bin" data-uninspo="${esc(i.id)}" aria-label="Delete">${icon('bin')}</button></div>`).join('')}</div><button class="primary" data-do="ai">${askName()}</button>` : ''}<button class="${list.length ? 'outline' : 'primary'}" data-do="pickPhoto">Add a photo</button><button class="outline" data-do="pasteInspo">Paste a link, picture or colors</button>${!keep.onPhone() ? '' : installed ? '<p class="tipline">In Pinterest, Chrome or your photos, tap Share, then Room Ideas.</p>' : install ? '<button class="row" data-do="install"><b>Add from any app</b><small>Install Room Ideas, and it shows up when you tap Share in other apps</small></button>' : '<p class="tipline">To add from other apps, open Chrome’s ⋮ menu and tap Add to Home screen. Then Room Ideas shows up when you tap Share.</p>'}`);
  fillPhotos();
}
/** Asks what the new things are for. */
function aboutSheet() {
  const a = adding, one = a.items[0], photo = a.items.some((i) => i.blob || i.photo), palette = one.palette ?? [], kinds = photo ? ['both', 'color', 'feel'] : palette.length ? ['color'] : ['feel'], top = $('#sheet').open ? $('#sheet').scrollTop : 0;
  if (!kinds.includes(a.by)) a.by = kinds[0];
  const things = Object.entries(ABOUT).filter(([k]) => k === 'room' || k === a.of || !(k === 'curtains' ? coversStay(room) : room.keep.includes(k))), pictures = a.items.map((i) => (i.blob ? `<img alt="" src="${i.seen ??= URL.createObjectURL(i.blob)}">` : inspoCard(i))).join('');
  sheet(`<h2>${a.edit ? 'Inspiration' : 'What’s it for?'}</h2><div class="shown">${pictures}</div>${a.rooms?.length > 1 ? `<h3>Which room?</h3><div class="words">${a.rooms.map((r) => `<button data-into="${esc(r.id)}" class="${r.id === room.id ? 'on' : ''}">${esc(r.name)}</button>`).join('')}</div>` : ''}<div class="words">${things.map(([k, n]) => `<button data-about="${k}" class="${k === a.of ? 'on' : ''}">${n}</button>`).join('')}</div>${kinds.length > 1 ? `<h3>What do you like about it?</h3><div class="segments">${kinds.map((k) => `<button data-by="${k}" class="${k === a.by ? 'on' : ''}">${LIKED[k]}</button>`).join('')}</div>` : ''}${a.by !== 'feel' && palette.length && a.items.length === 1 ? `<div class="dots">${palette.map((c, n) => `<button data-main="${c}" class="${n === 0 && a.of !== 'room' ? 'on' : ''}" style="background:${c}" aria-label="${colorName(c)}"></button>`).join('')}</div>${a.of === 'room' ? '' : `<small class="tipline">Mostly ${colorName(palette[0]).toLowerCase()}. Tap another color to use that instead</small>`}` : ''}${kinds[0] === 'feel' ? '<p class="tipline">A link goes along when you ask Claude. Some sites won’t let it in: add a screenshot too.</p>' : ''}<button class="primary" data-do="addInspo">${a.by === 'feel' ? (a.edit ? 'Done' : 'Add it') : 'Use its colors'}</button>${a.text && one.url ? `<button class="outline" data-do="noteIt">Save to shopping notes instead</button>` : ''}${one.url && a.edit ? `<a class="outline link" target="_blank" rel="noreferrer" href="${esc(one.url)}">Open ${esc(siteOf(one.url))}</a>` : ''}`);
  fillPhotos(); $('#sheet').scrollTop = top;
}
$('#sheet').addEventListener('close', () => { if (adding) { const { shared } = adding; adding = null; if (shared) emptyInbox().catch(() => {}); } });
async function addPhotos(files, more = {}) {
  const items = []; let problem; for (const f of [...files].slice(0, 6)) try { items.push(await readPhoto(f)); } catch (e) { problem = e; }
  if (!items.length) throw problem; if (more.url) items[0].url = more.url;
  adding = { of: 'room', by: 'both', ...more, items }; aboutSheet();
}
/** Takes a link or color codes. False if there are none in the text. */
function addText(text, more = {}) {
  const palette = readPalette(text), url = findLink(text); if (!palette.length && !url) return false;
  adding = { of: 'room', by: palette.length ? 'color' : 'feel', ...more, text, items: [{ palette, url }] }; aboutSheet(); return true;
}
/** Something from another app's Share menu. */
async function receive({ files, text }) {
  const rooms = await usable(), more = { shared: true, rooms };
  try { if (files.length) return await addPhotos(files, { ...more, url: findLink(text) }); if (addText(text, more)) return; toast('There’s no photo or link in that'); } catch (e) { toast(e.message, 6000); }
  await emptyInbox();
}
const pasteInspo = () => pasted(false);
/** What was copied: { image } or { text }. Fails where the browser keeps it to itself. */
async function copied() {
  let text = '';
  for (const item of await navigator.clipboard.read()) { const type = item.types.find((t) => t.startsWith('image/')); if (type) return { image: await item.getType(type) }; if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text(); }
  return { text };
}
/** Takes what was copied. Many browsers refuse to hand it over, or wait for a permission that is easily missed: then there is a box to paste it into. */
async function pasted(own) {
  let box = null; const timer = setTimeout(() => { if ($('#sheet').open) box = pasteBox(own); }, 500);
  let got = null; try { got = await copied(); } catch (e) { console.warn(e); } clearTimeout(timer);
  if (box ? !box.isConnected || box.textContent : !$('#sheet').open) return; // pasted by hand, or closed, in the meantime
  if (got?.image) return own ? await takeMine(got.image) : await addPhotos([got.image]);
  if (!own && got?.text && addText(got.text)) return;
  if (!box) pasteBox(own);
}
function pasteBox(own) {
  const touch = matchMedia('(pointer: coarse)').matches, mac = /Mac/.test(navigator.platform);
  sheet(`<h2>Paste it here</h2><p>${touch ? 'Hold your finger on the box, then tap Paste.' : `Press ${mac ? '⌘' : 'Ctrl'} + V.`}</p><div id="pasted" contenteditable="true" role="textbox" aria-label="Paste here" data-hint="${own ? 'Your copied image' : 'A picture, a link, or colors like #264653'}"></div>${own ? '' : '<button class="primary" data-do="usePasted">Next</button>'}<button class="outline" data-do="${own ? 'pickMine">Choose an image' : 'pickPhoto">Add a photo'} instead</button>`, 'Cancel');
  const box = $('#pasted'); if (!touch) box.focus(); return box;
}
async function addInspo() {
  const a = adding, { of, by } = a, list = room.inspo ??= []; adding = null;
  for (const i of [...a.items].reverse()) {
    const kept = { id: i.id ?? newId(), of, by, photo: !!(i.blob || i.photo), palette: i.palette ?? [], url: i.url ?? '' };
    if (i.blob) await keep.savePicture(kept.id, i.blob);
    const at = list.findIndex((q) => q.id === kept.id); if (at < 0) list.unshift(kept); else list[at] = kept;
  }
  if (list.length > 30) for (const old of list.splice(30)) keep.deletePicture(old.id).catch(() => {});
  if (a.shared) await emptyInbox().catch(() => {});
  await keep.saveRoom(room);
  const palette = a.items[0].palette ?? [];
  if (by === 'feel' || !palette.length) {
    if (a.edit) return inspoSheet();
    sheet(`<h2>Added</h2><p>Claude can see the style in it and bring it into your room. Add more first if you like.</p><button class="primary" data-do="ai">${askName()}</button><button class="outline" data-do="inspo">Add more</button>`); return;
  }
  closeSheet(); usePalette(of, palette);
  if (of === 'room') lockToast(room.fresh[0], `3 ideas in its colors${by === 'both' ? `. For its look and feel, tap ${askName()}` : ''}`, 6000); else toast(`Its color is on ${of === 'feature' ? 'the wall behind the bed' : `the ${ABOUT[of].toLowerCase()}`}${by === 'both' ? `. For its look and feel, tap ${askName()}` : ''}`, 6000);
}
/** Says what happened, and what a lock kept from changing, with a button that unlocks it and lets the look have it. */
function lockToast(look, text = '', ms = 6000) {
  const keys = keptBy(look); if (!keys.length) { if (text) toast(text, ms); return; }
  toast(`${text ? `${text}. ` : ''}${lockedWords(room, keys)}`, 10000); heldBack = { room, look, keys }; $('#toast').insertAdjacentHTML('beforeend', '<button data-do="unlockHeld">Unlock</button>');
}
const keptBy = (look) => lockedOut(room, look.set, (r) => worn(r, look));
function unlockHeld() {
  const h = heldBack; $('#toast').hidden = true; if (!h || h.room !== room) return; heldBack = null;
  change(() => { unlock(room, h.keys); const next = worn(room, h.look); for (const k of h.keys) room.set[k] = next[k]; });
}
function usePalette(of, palette) {
  if (of === 'room') { room.fresh = looksFrom(palette, room); room.asked = null; slot = null; tab = 'colors'; change(() => { room.set = worn(room, room.fresh[0]); }); $('#panel .strip').scrollTo(0, 0); return; }
  change(() => { room.set[of] = tint(of, choice(of, room.set[of]), palette, SLOTS[of].list[0]); if (of === 'curtains') dye(room, room.set, palette[0], palette.slice(1)); });
}
const takes = () => here === 'studio' && room && !room.guest && !($('#sheet').open && $('#note')) && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName);
/** Pasted or dropped: an image of one's own if that is being asked for, else inspiration. */
async function bring(data, text) {
  const files = [...data.files].filter((f) => f.type.startsWith('image/')), own = $('#sheet').open && $('[data-do=pickMine]');
  try {
    if (files.length) { if (own) await takeMine(files[0]); else await addPhotos(files); } else if (own) toast('That’s not a picture. On the shop’s page, copy the image itself, not its link', 5000);
    else if (/#ideas=/.test(text)) { if (takeIdeas(text) && $('#sheet').open) closeSheet(); } else if (!addText(text) && $('#pasted')) toast('There’s no picture, link or color code in that');
  } catch (err) { console.warn(err); toast(err.message, 5000); }
}
addEventListener('paste', (e) => { if (!takes()) return; if (e.target.closest?.('#pasted')) e.preventDefault(); bring(e.clipboardData, e.clipboardData.getData('text')); });
addEventListener('dragover', (e) => { if (takes()) e.preventDefault(); });
addEventListener('drop', (e) => { if (!takes()) return; e.preventDefault(); bring(e.dataTransfer, e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text')); });

// ---- shopping notes: links and words about things to buy, kept with the room. They are never part of a link to it. ----
const notesName = () => `Shopping notes${room.notes?.length ? ` (${room.notes.length})` : ''}`;
const noteCard = (i, more = '') => { const links = [...new Set(linksIn(i.text))].map((l) => `<a target="_blank" rel="noreferrer" href="${esc(l)}">Open ${esc(siteOf(l))}</a>`).join(''), words = wordsIn(i.text); return `<div class="note"><div><p>${words ? esc(words) : links}</p>${more}</div>${words ? links : ''}</div>`; };
function notesSheet() {
  const list = room.notes ?? [];
  sheet(`<h2>Shopping notes</h2><p>Things you might buy. Paste a link, type a note, or both.</p><textarea id="note" maxlength="2000" aria-label="New note" placeholder="Like: wool rug, 5 × 8, ask about colors"></textarea><button class="primary" data-do="addNote">Add</button>${here === 'studio' && !room.guest && claude.hasKey() ? '<button class="outline" data-do="shopAsk">Ask Claude to find something</button>' : ''}${list.map((i) => noteCard(i, `<button class="round" data-note="${esc(i.id)}" aria-label="Change">${icon('pen')}</button><button class="round" data-unnote="${esc(i.id)}" aria-label="Delete">${icon('bin')}</button>`)).join('')}`);
}
function noteSheet(id) {
  sheet(`<h2>Change this note</h2><textarea id="note" maxlength="2000" aria-label="Note" data-of="${esc(id)}"></textarea><button class="primary" data-do="addNote">Done</button>`, 'Cancel'); $('#note').value = room.notes.find((i) => i.id === id)?.text ?? '';
}
async function keepNote(text, id) {
  text = text.trim().slice(0, 2000); if (!text) return false;
  const list = room.notes ??= [], old = list.find((i) => i.id === id); if (!old && list.length >= NOTES) throw new Error('This room’s notes are full. Delete one first');
  if (old) old.text = text; else list.unshift({ id: newId(), text }); await keep.saveRoom(room); noted = room; return true;
}
let noted = null; // the room whose notes were changed since the dialog opened
/** Takes what is in the box. A new note that was typed but not added is kept too, whichever way the dialog closes. */
async function takeNote() { const box = $('#note'); if (!box) return false; const { value } = box; if (!await keepNote(value, box.dataset.of)) return false; box.value = ''; return true; }
async function addNote() { const old = $('#note').dataset.of; if (await takeNote() || old) notesSheet(); else $('#note').focus(); }
async function noteIt() { const { text, shared } = adding; await keepNote(text); adding = null; if (shared) await emptyInbox().catch(() => {}); notesSheet(); }
$('#sheet').addEventListener('close', async () => { const box = $('#note'); if (!box && !noted) return; try { if (box && !box.dataset.of) await takeNote(); } catch (e) { toast(e.message); } if (here === 'layouts') drawLayouts(); else if (here === 'studio' && !slot) drawPanel(); const r = noted; noted = null; if (r) await saveOut(r, 'Notes saved'); });

// ---- asking an AI ----
let wish = '', without = new Set();
const along = () => (room.inspo ?? []).filter((i) => !without.has(i.id)).slice(0, 6);
const askName = () => (claude.hasKey() ? 'Ask Claude' : 'Send to Claude'); // it says what the button really does
const tapWords = new Set(), isPicked = (w, text) => tapWords.has(w) && text.toLowerCase().includes(w.toLowerCase()); // ready-made words that were tapped, for as long as they are in the box
const drawPicked = () => { for (const b of $('#sheet').querySelectorAll('[data-word]')) { const on = isPicked(b.dataset.word, $('#wish').value); if (!on) tapWords.delete(b.dataset.word); b.setAttribute('aria-pressed', on); } };
/** Puts ready-made words in the question box, or takes them out again, and shows the box. */
function pickWord(b) {
  const w = b.dataset.word, box = $('#wish'), had = box.value.trim(), list = b.closest('[data-list]');
  if (isPicked(w, had)) { const at = had.toLowerCase().lastIndexOf(w.toLowerCase()); tapWords.delete(w); box.value = (had.slice(0, at) + had.slice(at + w.length).replace(/^[.,]?\s*/, '')).trim().replace(/,$/, ''); }
  else { tapWords.add(w); box.value = !had ? w : list ? `${had}, ${w.toLowerCase()}` : `${had}${/[.?!]$/.test(had) ? '' : '.'} ${w}`; }
  drawPicked(); $('#sheet').scrollTo({ top: 0, behavior: 'smooth' }); typeHere(); box.classList.remove('filled'); void box.offsetWidth; box.classList.add('filled');
}
/** `shop`: they come for something to buy. */
function aiSheet(shop = false) {
  const list = room.inspo ?? [], direct = claude.hasKey(), links = direct && along().some((i) => i.url && !i.photo && i.by !== 'color');
  const words = shop ? ['A rug', 'Curtains', 'Bedside lamps', 'Nightstands', 'Under $100'] : ['Make it cozier', 'Make it lighter', 'Use navy', 'Softer, more romantic', 'Surprise us', ...(direct ? ['What would you change first?', 'Find a rug to buy'] : [])];
  sheet(`<h2>${shop ? 'What should Claude find?' : 'Ask about your room'}</h2><p>${shop ? 'Claude looks in stores for things that fit your room and go with it.' : direct ? `Any question, a change you’d like, or something to buy. Claude sees your room${list.length ? ' and your inspiration' : ''} and answers right here.` : `Any question, or a change you’d like. This sends a picture of your room${list.length ? ' and your inspiration' : ''} to your Claude app. ChatGPT and Gemini work too.`}</p><textarea id="wish" aria-label="Your question or wish" placeholder="${shop ? 'Like: two dark nightstands under $200' : 'Type anything. Like: is the rug too big?'}">${esc(wish)}</textarea>${list.length ? `<h3>Goes along${list.length > 6 ? ' (up to 6)' : ''}</h3><div class="strip along">${list.map((i) => `<button class="look" aria-pressed="${along().includes(i)}" data-along="${esc(i.id)}">${inspoCard(i)}<span>${ABOUT[i.of]}<small>${LIKED[i.by]}</small></span></button>`).join('')}</div>${links ? '<p class="tipline">Claude can’t open links from here. A screenshot of the page works.</p>' : ''}` : ''}<button class="primary" data-do="${direct ? 'askHere' : 'aiSend'}">${askName()}</button>${direct ? '' : '<button class="outline" data-do="paste">Paste Claude’s answer</button>'}<div class="starters"><h3>Need an idea? <small>Optional. Tap to add one to your question, tap again to take it out</small></h3><div class="words"${shop ? ' data-list' : ''}>${words.map((w) => `<button data-word="${w}" aria-pressed="${isPicked(w, wish)}">${w}</button>`).join('')}</div></div>${direct ? '<button class="row" data-do="keySheet"><b>Claude is connected</b><small>With your own key, kept in this browser. Tap to change or remove it</small></button>' : '<button class="row" data-do="keySheet"><b>Get answers right here instead</b><small>No switching apps. Needs an API key from your own Claude account</small></button>'}`);
  fillPhotos();
}
// ---- Claude's answer inside the app, with the person's own key (claude.js) ----
const KEPT = 'Your key stays in this browser, on this device. It’s only sent to Anthropic, the company behind Claude. It’s never in a shared room, a saved file or Google Drive.';
function keySheet(oops = '') {
  if ($('#wish')) wish = $('#wish').value.trim();
  if (claude.hasKey() && !oops) return sheet(`<h2>Claude is connected</h2><p>With the key that ends in ${esc(claude.keyEnd())}. ${KEPT}</p><button class="primary" data-do="ai">Ask Claude</button><button class="outline" data-do="newKey">Use another key</button><button class="outline" data-do="removeKey">Remove the key</button>`);
  sheet(`<h2>Get Claude’s answers here</h2>${oops ? `<p class="oops" role="alert">${esc(oops)}</p>` : ''}<p>Claude needs a key from your own account, once. Questions are paid from that account’s API credit, usually a few cents to 20 cents each. Finding things to buy can cost more. Max and Ultra plans come with free credit each month.</p><ol class="steps"><li><a target="_blank" rel="noreferrer" href="${claude.KEYS_PAGE}">Open Claude’s key page</a> and sign in.</li><li>Tap <b>Create key</b>, name it Room Ideas, and copy it. If it asks, pick <b>Somewhere else</b>, and one workspace as the scope.</li><li>Paste it here.</li></ol><input id="key" class="secret" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…" aria-label="Your key"><button class="primary" data-do="saveKey">Connect</button><p class="tipline">${KEPT} You can remove it here at any time.</p>`);
}
async function saveKey() {
  const b = $('[data-do=saveKey]'), key = $('#key').value; if (b.disabled) return; b.disabled = true; b.textContent = 'Checking…';
  try { await claude.useKey(key); } catch (e) { if (!(e instanceof claude.AskError)) throw e; if ($('#key')) { keySheet(e.message); $('#key').value = key; } return; }
  drawPanel(); if (!$('#key')) return; aiSheet(); aiPicture(); toast('Claude is connected');
}
let asking = null; // what stops the question that is under way
$('#sheet').addEventListener('close', () => { asking?.abort(); });
async function askHere() {
  if (asking) return; if ($('#wish')) wish = $('#wish').value.trim();
  const mine = asking = new AbortController(), r = room, inspo = along().filter((i) => i.photo || i.by === 'color' || !i.url), withPhoto = inspo.filter((i) => i.photo), awake = navigator.wakeLock?.request('screen').catch(() => null);
  sheet('<h2>Claude is looking at your room…</h2><p>This usually takes less than a minute. Finding things to buy can take a few.</p><div class="busy" role="status" aria-label="Working"><i></i></div>', 'Stop');
  try {
    await aiSend.file; const found = await Promise.all(withPhoto.map((i) => keep.getPicture(i.id))), there = (i) => !i.photo || found[withPhoto.indexOf(i)];
    const list = !r.guest && ways?.id === r.id && ways.list?.length > 1 ? offered() : [], names = namesOf(r, list.map((l) => l.items), ways?.list?.[0].items), layouts = list.map((l, n) => ({ id: `layout${n + 1}`, key: l.key, name: `${names[n].filter(Boolean).join(', ')}${l.note ? ` (a little tight: ${l.note})` : ''}`, now: l.key === r.layout }));
    mine.signal.throwIfAborted();
    const got = await claude.ask({ room: aiPicture.room, photos: found.filter(Boolean), layouts, signal: mine.signal, wish, inspo: inspo.filter(there), set: seenSet(r), keep: r.keep, fits: fitFacts(r), about: `${aboutRoom(r)} ${weights(r)}` });
    if (room !== r || mine.signal.aborted) return;
    if (got.ideas.length) r.fresh = [...ideasFor(got.ideas, r), ...(r.guest ? (r.fresh ?? []).filter((i) => i.why === undefined) : [])]; /* a plain answer leaves the ideas from before */ r.asked = { plain: !got.ideas.length, wish, reply: got.reply, cents: got.cents, finds: got.finds, lost: got.lost }; keep.saveRoom(r).catch(() => {});
    slot = null; if (got.ideas.length) tab = 'colors'; drawPanel(); if (got.ideas.length) $('#panel .strip')?.scrollTo(0, 0); asking = null; answerSheet();
  } catch (e) {
    if (mine.signal.aborted) return; if (!(e instanceof claude.AskError)) { console.error(e); e = new claude.AskError('other', 'That didn’t work. Try again.'); }
    asking = null; if (e.kind === 'key') return keySheet(e.message);
    const money = ['credit', 'limit'].includes(e.kind);
    sheet(`<h2>${money ? 'No credit left' : 'No answer this time'}</h2><p role="alert">${esc(e.message)}</p>${money ? `<a class="primary link" target="_blank" rel="noreferrer" href="${claude.BILLING_PAGE}">See my Claude credit</a>` : '<button class="primary" data-do="askHere">Try again</button>'}<button class="outline" data-do="aiSend">Send a picture to my Claude app instead</button>`);
  } finally { if (asking === mine) asking = null; (await awake)?.release().catch(() => {}); }
}
const layoutOf = (i) => (i.layout && i.layout !== room.layout && !room.guest && ways?.id === room.id && ways.list?.find((l) => l.key === i.layout)) || null;
/** A thing to buy that Claude found, as a shopping note. Prices change, so the note says when it was seen. */
const findNote = (f) => [f.name, [f.store, f.price && `${f.price} on ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`].filter(Boolean).join(', '), f.size, f.url].filter(Boolean).join('\n');
const findCard = (f, n) => { const has = room.notes?.some((i) => linksIn(i.text).includes(f.url) || i.text.includes(f.url)); return `<div class="find"><b>${esc(f.name)}</b><p>${esc([f.price, f.size || 'Size not shown, so check it'].filter(Boolean).join(' · '))}</p><small>${esc(f.why)}</small><div><a target="_blank" rel="noreferrer" href="${esc(f.url)}">Open ${esc(siteOf(f.url))}</a>${room.guest ? '' : `<button data-find="${n}"${has ? ' disabled' : ''}>${has ? 'Saved to notes' : `${icon('bag')}Save to notes`}</button>`}</div></div>`; };
async function saveFind(n) { const f = room.asked?.finds?.[n]; if (!f) return; await keepNote(findNote(f)); const at = $('#sheet').scrollTop; answerSheet(); $('#sheet').scrollTop = at; }
function answerSheet() {
  const { reply, cents, finds = [], lost, plain } = room.asked, list = plain ? [] : sets().filter((l) => l.why !== undefined);
  sheet(`<h2>${finds.length ? 'Claude found these' : list.length ? 'Claude’s ideas' : 'Claude’s answer'}</h2><p>${esc(reply)}</p>${finds.length ? `${finds.map(findCard).join('')}<p class="tipline">Prices and stock change. Check the size, color and price on the store’s page before you buy.</p>` : lost ? '<p class="tipline">Claude’s links couldn’t be confirmed, so they’re left out. Ask again to get others.</p>' : ''}${list.length ? `<div class="answers">${list.map((l) => { const to = layoutOf(l); return `<button data-look="${l.key}">${to ? planCard(room, to.items, l.set) : lookCard(l.set)}<span><b>${esc(l.name)}</b><small>${esc(l.why)}${to ? ' <em>Moves the furniture too.</em>' : ''}</small></span></button>`; }).join('')}</div><p class="tipline">Tap one to see it in your room. Undo takes it back.</p>` : ''}<button class="outline" data-do="ai">Ask something else</button>${finds.length && !room.guest ? `<button class="outline" data-do="notes">${notesName()}</button>` : ''}${cents ? `<p class="tipline">This answer used about ${Math.max(1, Math.round(cents))}¢ of your API credit.</p>` : ''}`);
}
/** Shows a look in the room. One of Claude's may come with another layout, always one of those the app has checked. */
function tryLook(l) {
  if ($('#sheet').open) closeSheet(); const to = layoutOf(l);
  if (to) useLayout(to.key, (r) => worn(r, l.look)); else change(() => { room.set = l.set; });
  const state = `${room.id} ${room.keep}`; if (tryLook.told !== state && keptBy(l.look).length) { tryLook.told = state; lockToast(l.look); } else if (heldBack) { heldBack = null; $('#toast').hidden = true; } // said once, not at every look
}
/** Why Claude suggests what is on show. */
const whyLine = () => { const l = room.asked && sets().find((q) => q.why && same(q.set, room.set)); return l ? `<p class="where">${esc(l.why)}</p>` : ''; };
/** The share menu must open right after the tap, so the picture is made as soon as it is known what goes along. */
function aiPicture() {
  const list = along().filter((i) => i.photo);
  aiSend.file = (async () => { aiPicture.room ??= await studio.picture(); const photos = (await Promise.all(list.map((i) => keep.getPicture(i.id)))).filter(Boolean); return new File([await together(aiPicture.room, photos)], 'my-room.jpg', { type: 'image/jpeg' }); })();
  aiSend.file.catch((e) => console.error(e));
}
const aboutRoom = ({ size: s, items, openings, pins = [], set, keep: stay = [] }) => `It is ${feet(s.w)} by ${feet(s.d)}, ${feet(s.h)} high, with ${openings.map((o) => `a ${OPENINGS[o.kind].toLowerCase()} ${feet(o.width)} wide`).join(', ') || 'no windows or doors marked'}.${openings.filter((o) => coverOn({ openings, set }, o)).map((o) => ` The ${o.kind === 'window' ? 'window' : 'unused door'} has a covering of its own: ${ownWords(set[coverKey(o)]).toLowerCase()}.${coverStays({ keep: stay }, o) || ownCover(set[coverKey(o)]).mine ? ' It stays exactly as it is.' : ['drapes', 'shade', 'edge', 'weave'].includes(ownCover(set[coverKey(o)]).kind.id) ? ' It keeps its style and takes the color you pick for the curtains.' : ''}`).join('')} Furniture that stays: ${items.map((i) => ITEMS[i.kind].name.toLowerCase()).join(', ') || 'none'}.${pins.length ? ` They want these to stay where they are, and every layout the app offers keeps to that: ${pins.map((p) => items.find((i) => i.id === p.id)).filter(Boolean).map(its).join(', ')}.` : ''}`;
async function aiSend() {
  if ($('#wish')) wish = $('#wish').value.trim(); const text = askText({ wish, inspo: along(), set: seenSet(room), keep: room.keep, address: location.origin + location.pathname, about: `${aboutRoom(room)} ${weights(room)}` });
  navigator.clipboard?.writeText(text).catch(() => {});
  const file = await aiSend.file;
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
  room.fresh = ideasFor(list, room); room.asked = null; tab = 'colors'; change(() => { room.set = worn(room, room.fresh[0]); }); slot = null; drawPanel(); $('#panel .strip').scrollTo(0, 0); lockToast(room.fresh[0], `${list.length} new idea${list.length > 1 ? 's' : ''}. This is the first`, 3500); return true;
}
/** What a link leaves out, said where one is made. */
const stays = () => { const l = [usedIn(room).size && 'your own images', room.inspo?.length && 'inspiration', room.notes?.length && 'shopping notes'].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1'); return l ? `. ${l[0].toUpperCase()}${l.slice(1)} ${l === 'inspiration' ? 'stays' : 'stay'} on this one` : ''; };
function shareSheet() {
  sheet(`<h2>Share</h2><button class="row" data-do="sendPicture"><b>A picture</b><small>What you see now, in high quality</small></button><button class="row" data-do="sendRoom"><b>${room.guest ? 'My picks' : 'The whole room'}</b><small>${room.guest ? 'Send back the ideas you saved' : `A link. They look around, save what they love, and send it back${usedIn(room).size ? '. Your own images show as plain colors there' : ''}`}</small></button>${room.guest ? '' : `<button class="row" data-do="sendMine"><b>My other phone or computer</b><small>A link that opens this room there, as yours${stays()}</small></button>`}<button class="row" data-do="shop"><b>Shopping list</b><small>Everything in this look, sized for this room</small></button><button class="row" data-do="rename"><b>Rename this room</b><small>${esc(room.name)}</small></button>`);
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
  const url = location.origin + location.pathname + await keep.toLink({ ...room, base: undefined, aka: undefined }, room.guest ? 'pick' : 'room');
  const how = await keep.send({ title: 'Room Ideas', text: room.guest ? 'These are the ones I love:' : 'Have a look around our room. Tap “Save this” on what you love, then send it back to me:', url });
  if (how) { closeSheet(); if (how === 'copied') toast('Link copied. Paste it in a message'); }
}
const listText = (r) => `Shopping list: ${r.name}\n\n${shopping(r).map((l) => `• ${l.what}\n  ${l.size}`).concat((r.inspo ?? []).filter((i) => i.url).map((i) => `• Inspiration, ${ABOUT[i.of].toLowerCase()}\n  ${i.url}`)).join('\n')}\n${r.notes?.length ? `\nMy shopping notes\n\n${r.notes.map((i) => `• ${i.text.replace(/\s*\n\s*/g, '\n  ')}`).join('\n')}\n` : ''}`;
function shop() {
  const list = shopping(room); shop.text = listText(room);
  sheet(`<h2>Shopping list</h2><p>Sized for a room of ${feet(room.size.w)} × ${feet(room.size.d)}. Check sizes before you cut or order.</p>${list.map((l) => `<div class="buy"><div><b>${esc(l.what)}</b><small>${esc(l.size)}</small></div><a target="_blank" rel="noreferrer" href="https://www.google.com/search?tbm=shop&q=${encodeURIComponent(l.find)}">Find</a></div>`).join('')}${(room.inspo ?? []).filter((i) => i.url || i.photo).map((i) => `<div class="buy">${i.photo ? inspoCard(i) : ''}<div><b>Inspiration: ${ABOUT[i.of].toLowerCase()}</b><small>${i.url ? esc(siteOf(i.url)) : 'Your photo'}</small></div>${i.url ? `<a target="_blank" rel="noreferrer" href="${esc(i.url)}">Open</a>` : ''}</div>`).join('')}${room.notes?.length ? `<h3>My shopping notes</h3>${room.notes.map((i) => noteCard(i)).join('')}` : ''}<button class="primary" data-do="sendList">Send the list</button>`); fillPhotos();
}

/** A link can say that rooms made earlier are this same one (`aka`). They go; what was saved in them comes along. */
async function takeIn(r, rooms) {
  for (const o of rooms.filter((q) => q.id !== r.id && r.aka?.includes(q.id))) {
    r.saved = [...r.saved, ...o.saved.filter((i) => !r.saved.some((q) => q.id === i.id))]; r.inspo = [...(r.inspo ?? []), ...(o.inspo ?? [])]; if (o.notes) r.notes = [...(r.notes ?? []), ...o.notes].slice(0, NOTES); await keep.saveRoom(r); drive.removed(o.id, main()?.who); await keep.deleteRoom({ ...o, saved: [], inspo: [] });
  }
}
/** Links that open the app: someone's room, their picks, or ideas from an AI. */
async function openLink() {
  const hash = location.hash; if (!hash) return false; history.replaceState({ screen: 'home' }, '', location.pathname + location.search);
  const rooms = await spaces().catch(() => []);
  if (hash.startsWith('#ideas=')) {
    if (!readIdeas(hash, NOW).length) { toast('That link has no ideas in it'); return false; }
    let r = rooms[0]; if (!r) { r = await sampleRoom(); toast('Shown in a sample room'); }
    await open(r, !rooms.length); takeIdeas(hash); return true;
  }
  let got; try { got = await keep.fromLink(hash); } catch (e) { console.warn(e); } if (!got) { toast('That link didn’t come through whole. Ask for it again', 6000); return false; }
  const mine = rooms.find((r) => r.id === got.room.id);
  if (got.kind === 'pick') {
    const r = mine ?? got.room; for (const i of got.room.saved) { const known = r.saved.find((q) => q.id === i.id || same(q.set, i.set)); if (known) known.loved = true; else r.saved.unshift({ ...i, loved: true, at: Date.now() }); }
    await keep.saveRoom(r); await open(r); const first = r.saved.find((i) => i.loved); if (first) change(() => { putOn(asSaved(first), keyOf(first)); loosen(); seen(); }); if (!room.items.length) ideas(); else { slot = null; tab = 'layouts'; drawPanel(); toast('What they love is under Layouts, with a heart', 7000); } return true;
  }
  // `own` marks a room made for the person who opens it; otherwise it is someone else's, shown to pick from.
  const own = /[?&]own\b/.test(location.search);
  if (mine) { // the same room from my other phone or computer: the newer one counts
    const { edited, saved, aka } = got.room, newer = own && (edited > (mine.edited ?? 0) || (aka && !mine.aka));
    if (newer) { const { id, inspo, notes, saved: old, day, ...rest } = got.room; if (rest.base === undefined) mine.base = undefined; if (!aka) delete rest.aka; for (const i of saved) { const old = mine.saved.find((q) => q.id === i.id); if (old && !same(old.set, i.set)) await keep.deletePicture(i.id).catch(() => {}); } mine.saved = [...saved, ...mine.saved.filter((i) => !saved.some((q) => q.id === i.id))]; Object.assign(mine, rest); await takeIn(mine, rooms); }
    await open(mine, newer); if (newer) toast('Updated');
    return true;
  }
  const theirs = own || !got.room.saved.length ? {} : { fresh: got.room.saved, saved: [] };
  if (own) await takeIn(got.room, rooms); await open({ ...got.room, ...theirs, guest: !own }, true); return true;
}

// ---- zoom and keys ----
// Backspace takes away letters and never leaves the page. Pressed beside a text box it goes on in the box, like Delete.
addEventListener('keydown', (e) => {
  if (!['Backspace', 'Delete'].includes(e.key) || e.altKey) return; if (e.key === 'Backspace') erased = performance.now(); if (typing(e)) return;
  if (e.key === 'Backspace') e.preventDefault(); if ($('#sheet').open) typeHere();
}, true);
const zoom = (k) => (here === 'plan' ? plan.zoomBy(k) : studio?.glide(k));
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || typing(e) || e.altKey || e.ctrlKey || e.metaKey || !['studio', 'plan'].includes(here)) return;
  const look = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.09], ArrowDown: [0, -0.09] }[e.key];
  if (e.key === '+' || e.key === '=') zoom(1.35); else if (e.key === '-') zoom(1 / 1.35); else if (look && here === 'studio' && studio) studio.turnBy(look[0] / studio.zoom, look[1] / studio.zoom); else if (e.key === 'Escape' && here === 'studio' && cornerOpen()) setCorner(false); else if (e.key === 'Escape' && here === 'studio' && (slot || moving || measuring)) { if (slot) actions.closeSlot(); else if (moving) moveFurniture(); else measurements(); } else if (e.key === 'Delete' && here === 'plan' && plan.picked) actions.remove(); else return;
  e.preventDefault();
});

// ---- every tap ----
const actions = {
  scan: startScan, type: () => { begin(); ask('size'); },
  sample: async () => open(await sampleRoom(), true),
  askBack, askNext: () => STEPS[ORDER[draft.step]].next(), leave, undo: () => { pinning = null; const p = past.pop(); if (trial && past.length < trial.past.length) trial = null; if (p) { const { back, lost, ...was } = JSON.parse(p); if (back && !room.saved.some((i) => i.id === back.id)) room.saved.unshift(back); Object.assign(room, was); if (lost) { for (const l of lost) putAll(designs(), l); anew(lost.some((l) => l.id)); } else changed(); } },
  day: () => { room.day = !room.day; show(); keep.saveRoom(room).catch(() => {}); tip(room.day ? 'Daytime' : 'Evening', 1500); },
  bothStands: () => pickModel(piece().style ?? null, room.items.filter((i) => i.kind === piece().kind).map((i) => i.id)), full, moveFurniture, measurements, measurePhotos, drawers, shut: () => change(() => { const on = daylight(room); for (const o of room.openings) if (o.kind === 'window') keepShut(o, on); }), recolor: () => { coloring = true; drawPanel(); }, kinds: () => { coloring = false; drawPanel(); }, rotate: () => studio.rotate(), rotateLeft: () => studio.rotate(-1), corner: () => setCorner(!cornerOpen()), grip: () => { if (pulled) pulled = false; else if (isDown()) raise(); else putAway(); }, share: shareSheet, closeSlot: () => leavePage(() => { trial = null; slot = null; drawPanel(); }), pageSave: () => answerPage('save'), pageDrop: () => answerPage('drop'), closeSheet,
  surprise: surpriseMe,
  move: moveThings, ideas, save: () => saveIdea(), saveNew, layoutNamed, ai: () => { aiSheet(); aiPicture.room = null; aiPicture(); }, shopAsk: async () => { await takeNote(); wish = ''; aiSheet(true); aiPicture.room = null; aiPicture(); }, aiSend, askHere, answer: answerSheet, keySheet: () => keySheet(), newKey: () => { keySheet(' '); $('#sheet .oops').remove(); }, saveKey, removeKey: () => { claude.removeKey(); drawPanel(); closeSheet(); toast('Key removed from this browser'); },
  pin: pinSheet, unpin: () => change(() => { room.pins = []; }), restart: () => { closeSheet(); if (here === 'layouts') { enter(); show(); drawPanel(); } if (!starting()) { if (ways?.list) ways.kept[room.layout] = held(); change(() => { putOn({ ...structuredClone(room.base), dropped: [], on: null }, 'start'); loosen(); }); } },
  hang: () => { slot = 'hang'; const place = placeAt(room, spot.wall, spot.along), best = hangIdeas(room, place)[0]; if (best && !hungAt(room, place) && dressed(room, place.wall) < 2) hang(best.id); else drawPanel(); }, whyHang,
  bare: () => { const i = piece(); bareSheet(wallBehind(room, i), i); }, trimSize: () => bareSheet(null), useBare, barePhoto: () => bareInPhoto('size'), trimPhoto: () => bareInPhoto('trim'),
  pickMine: () => $('#mineFile').click(), pasteMine, mineSize, mineTurn, dropMine: () => { closeSheet(); putMine(mining.of, mining.n, null); },
  split, whole: () => { const o = ownNow(); spot = { wall: o.wall, along: o.at + o.width / 2 }; slot = 'curtains'; coloring = false; const stay = coverStays(room, o); recover(() => { for (const q of [o, ...besideOf(o)]) delete room.set[coverKey(q)]; if (stay && !room.keep.includes('curtains')) { room.keep.push('curtains'); room.now.curtains = room.set.curtains; } }); }, ownNext: () => { const o = ownNow(), all = besideOf(o), to = (all.find((q) => q.at > o.at) ?? all[0]).id; return leavePage(() => { trial = null; covering = to; coloring = false; drawPanel(); seeOwn(); }); },
  ownTwins: () => { const o = ownNow(), id = coverOn(room, o); recover(() => { for (const q of besideOf(o)) if (q.kind === 'window') room.set[coverKey(q)] = id; }); }, shutOne: () => { const o = ownNow(); change(() => keepShut(o, !isShut(room, o))); },
  unlockHeld, tips: tipSheet, realSize, again, useSize, notes: notesSheet, addNote, noteIt, inspo: inspoSheet, pickPhoto: () => { addPhotos.of = 'room'; $('#photo').click(); }, pasteInspo, addInspo, usePasted: () => { if (!addText($('#pasted').innerText)) toast('There’s no picture, link or color code in that'); }, install: async () => { const p = install; install = null; await p?.prompt(); inspoSheet(); }, paste, useAnswer: () => { if (takeIdeas($('#answer').value)) closeSheet(); else toast('There’s no idea link in that. Copy the whole answer'); },
  planDone: finishPlan, layout, add: addSheet, roomSize: sizeSheet, taped: () => { plan.room.taped = ['w', 'd', 'h']; closeSheet(); toast('Got it. These are your own measurements'); }, remove: () => { const r = plan.room; if (r.items.some((i) => i.id === plan.picked)) return actions.setAside(); if (r.aside?.some((i) => i.id === plan.picked)) return actions.bin(); r.openings = r.openings.filter((o) => o.id !== plan.picked); plan.picked = null; redraw(); },
  setAside: () => place(setAside(plan.room, plan.picked)), putBack: () => { const next = putBack(plan.room, plan.picked); if (next) place(next); else toast('There’s no free spot for it. Move something first'); }, bin: () => { const id = plan.picked; if (plan.room === room) { plan.lost.push(strike(designs(), id)); toast('Deleted from every layout'); } place({ aside: plan.room.aside.filter((i) => i.id !== id) }); }, removeIt, removeAll: () => { closeSheet(); return leavePage(takeAll); }, removeHere: () => { closeSheet(); return leavePage(takeHere); },
  turn: () => { const next = turned(plan.room, plan.picked); if (next) place(next); else toast('There’s no room to turn it here'); },
  saveRooms: () => saveAll(), elsewhere: () => placeSheet('save'), catchUp: async () => { const p = behind; if (p.kind === 'drive') return drive.connect(p.who, { todo: 'rest', who: p.who }); await keep.saveFolders((await spaces()).filter((r) => keep.inFolder(r.id)), listText); await syncNow(); toast('Saved in your Room Ideas folder'); }, loadRooms: () => placeSheet('load'), always: () => { spotFor.always = !spotFor.always; drawPlace(); }, placeGo: () => placeGo(), placeOther: () => placeGo(true), syncNow, driveOn: () => drive.connect(main().who, { todo: 'sync' }), folderAgain: async () => { await keep.saveFolders(await spaces(), listText); await syncNow(); },
  forget: async () => { const { mode, who } = spotFor; if (isMain({ kind: 'drive', who })) setMain(null); drive.forget(who); newer = {}; twins = []; gone.ids = []; cloud = ''; behind = null; drawCloud(); await placeSheet(mode); toast('Signed out. Your rooms are still here and in that Google Drive', 5000); }, seeGone: goneSheet, pickGo, pickOver: () => answer('over'), pickBoth: () => answer('both'), seeTwins: () => lookInDrive(main().who, true, true),
  sendPicture, sendNow: async () => { const how = await keep.send({ title: 'My room', file: sendPicture.file }); if (how) { closeSheet(); if (how === 'saved') toast('Picture saved'); } }, sendRoom, sendMine, shop, closer: () => zoom(1.35), farther: () => zoom(1 / 1.35), sendList: async () => { if (await keep.send({ title: 'Shopping list', text: shop.text }) === 'copied') toast('List copied'); },
  rename: () => renameSheet(room), named: async () => { const r = renameSheet.room; r.name = $('#newName').value.trim().slice(0, 40) || r.name; await keep.saveRoom(r); closeSheet(); if (here === 'home') await homeOnly(); await saveOut(r, 'Name saved'); if (here === 'home') drawCloud(); },
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b || b.closest('#scan')) return; const d = b.dataset;
  try {
    if (d.do) await actions[d.do]?.(); else if (d.mine) await mineSheet(d.mine, +(d.n ?? 0)); else if (d.again) await mineAgain(d.again); else if (d.unmine) { await keep.deleteMine(d.unmine); await mineSheet(mining.of, mining.n); } else if (d.offer) await takeOffer(d.offer); else if (d.room || d.stay) { const r = (await keep.listRooms()).find((q) => q.id === (d.room ?? d.stay)); if (d.stay) closeSheet(); if (d.room && newer[r.id]) newerSheet(r); else await open(r); }
    else if (d.newer && newer[d.newer]?.both) newerSheet((await keep.listRooms()).find((q) => q.id === d.newer));
    else if (d.settle || d.newer) { const how = d.settle ?? 'theirs', r = (await keep.listRooms()).find((q) => q.id === (d.of ?? d.newer)), n = newer[r?.id]; if (!n) return; closeSheet(); toast('One moment…', 20000); if (here !== 'home') go('home', true); /* what is on show may be replaced */ if (n.folder) await keep.settleFolder(r, n, how, listText); else await drive.settle(r, n, how, spaces); delete newer[r.id]; await home(); toast(how === 'mine' ? 'Kept this one' : how === 'both' ? 'You have both now' : 'You have the newest one'); }
    else if (d.place) { const [kind, who] = d.place.split('|'); Object.assign(spotFor, { kind, who, always: isMain({ kind, who }) || !main() }); drawPlace(); } else if (d.gone) await goneGo(d.gone); else if (d.compare) await compareSheet(d.compare); else if (d.pick) { const p = picking.rooms[d.pick], at = $('#sheet').scrollTop; p.on = !p.on; drawPicking(); $('#sheet').scrollTop = at; $(`[data-pick="${d.pick}"]`).focus({ preventScroll: true }); } else if (d.rename) renameSheet((await keep.listRooms()).find((r) => r.id === d.rename)); else if (d.delete) { const id = esc(d.delete), all = await spaces(), r = all.find((q) => q.id === d.delete), twin = r && all.some((q) => q !== r && sameName(q, r)); sheet(`<h2>Delete this room?</h2><p>${twin ? `${esc(r.name)}, ${feet(r.size.w)} × ${feet(r.size.d)}. ` : ''}${twin && r.saved.length ? `Its ${some(r.saved.length, 'saved layout')} ${r.saved.length === 1 ? 'goes' : 'go'} too.` : 'Its saved ideas go too.'}${twin ? ` Your other ${esc(r.name)} stays.` : ''}</p>${main()?.kind === 'drive' && drive.has(main().who, d.delete) ? `<button class="primary" data-really="${id}">Only from this device</button><button class="outline" data-really="${id}" data-everywhere="1">Here and in Google Drive</button>` : `<button class="primary" data-really="${id}">Delete it</button>`}`); } else if (d.really) { drive.removed(d.really, d.everywhere ? main()?.who : ''); delete newer[d.really]; gone.ids = gone.ids.filter((i) => i !== d.really); await keep.deleteRoom((await keep.listRooms()).find((r) => r.id === d.really)); closeSheet(); await home(); }
    else if (d.hang) hang(d.hang); else if (d.scheme) hang(hungAt(room, placeAt(room, spot.wall, spot.along)).idea.id, d.scheme); else if (d.pin) pin(d.pin); else if (d.layout) { const back = here === 'layouts'; enter(); if (back && d.layout === room.layout) { show(); drawPanel(); } else useLayout(d.layout); } else if (d.tab) { tab = d.tab; drawPanel(); } else if (d.look) tryLook(sets().find((q) => q.key === d.look)); else if (d.own) coverWith(d.own); else if (d.model !== undefined) pickModel(d.model || null); else if (d.scope) { onlyThis = { id: piece().id, on: d.scope === 'one' }; drawPanel(); } else if (d.kindof) choose(d.kindof, kindAs(d.kindof, room.set[d.kindof], d.to)); else if (d.choice) choose(d.slot, d.choice); else if (d.keep) toggleKeep(d.keep);
    else if (d.less) step(d.less, -1); else if (d.more) step(d.more, 1); else if (d.name) nameIt(d.name); else if (d.bed) { draft.bed = d.bed === 'none' ? null : d.bed; drawAsk(); } else if (d.measure) await measurePiece(d.measure); else if (d.type) { draft.typing = draft.typing === d.type ? null : d.type; if (draft.typing) draft.sizes[d.type] ??= { w: ITEMS[d.type].w, d: ITEMS[d.type].d, h: ITEMS[d.type].h }; drawAsk(); } else if (d.bedsize) { const i = plan.room.items.find((q) => q.id === plan.picked); Object.assign(i, { bed: d.bedsize, w: BEDS[d.bedsize].w + 6, d: BEDS[d.bedsize].l + 6 }); place(carry(plan.room, i.id, middle(i))); }
    else if (d.bare) { const [w, n] = d.bare.split('.').map(Number), b = bareWalls(plan.room, w)[n], i = plan.room.items.find((q) => { const s = wallBehind(plan.room, q); return s?.wall === w && s.n === n; }); bareSheet(b, i); }
    else if (d.kind) { const o = plan.room.openings.find((q) => q.id === plan.picked); delete o.shut; delete plan.room.set?.[shutKey(o)]; if (o.kind === 'window' && d.kind === 'blocked') { o.shut = true; return redraw(); } // still a window, just always covered
      o.kind = d.kind; if (d.kind === 'window' && !o.bottom) o.bottom = 36; if (d.kind !== 'window') { o.bottom = 0; o.top = Math.max(o.top, 78); } redraw(); }
    else if (d.add) addItem(d.add); else if (d.hole) addHole(d.hole); else if (d.word) pickWord(b);
    else if (d.back) bringSmall(d.back); else if (d.try) { const { set } = tipSheet.list[d.try]; closeSheet(); change(() => { Object.assign(room.set, set); }); toast('Not for you? Tap undo at the top', 5000); }
    else if (d.inspire) { addPhotos.of = d.inspire; $('#photo').click(); } else if (d.about) { adding.of = d.about; aboutSheet(); } else if (d.by) { adding.by = d.by; aboutSheet(); }
    else if (d.main) { const i = adding.items[0]; if (adding.of !== 'room') { i.palette = [d.main, ...i.palette.filter((c) => c !== d.main)]; aboutSheet(); } }
    else if (d.into) { const r = adding.rooms.find((q) => q.id === d.into); if (r.id !== room.id) { await open(r); aboutSheet(); } }
    else if (d.inspo) { const i = room.inspo.find((q) => q.id === d.inspo); adding = { of: i.of, by: i.by, edit: true, items: [{ ...i }] }; aboutSheet(); }
    else if (d.find) await saveFind(+d.find); else if (d.note) { await takeNote(); noteSheet(d.note); } else if (d.unnote) { await takeNote(); room.notes = room.notes.filter((i) => i.id !== d.unnote); await keep.saveRoom(room); noted = room; const at = $('#sheet').scrollTop; notesSheet(); $('#sheet').scrollTop = at; }
    else if (d.uninspo) { room.inspo = room.inspo.filter((i) => i.id !== d.uninspo); keep.deletePicture(d.uninspo).catch(() => {}); await keep.saveRoom(room); inspoSheet(); }
    else if (d.along) { if (along().some((i) => i.id === d.along)) without.add(d.along); else without.delete(d.along); wish = $('#wish').value; const at = $('.along').scrollLeft; aiSheet(); $('.along').scrollLeft = at; aiPicture(); }
    else if (d.idea) { const i = room.saved.find((q) => q.id === d.idea); closeSheet(); enter(); if (ways?.list) ways.kept[room.layout] = held(); change(() => { putOn(asSaved(i), keyOf(i)); loosen(); seen(); }); }
    else if (d.retitle) { const i = room.saved.find((q) => q.id === d.retitle); nameSheet(i, i.name); }
    else if (d.unsave) { await forget(d.unsave); drawPanel(); if (here === 'layouts') drawLayouts(); if (room.saved.length) ideas(); else closeSheet(); }
    else if (d.forget) { const own = isOwn(keyOf(room.saved.find((i) => i.id === d.forget))); await forget(d.forget); $('#panel [data-of=layouts] .on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); toast(`${own ? 'Layout deleted' : 'Your changes are deleted'}. Undo at the top brings ${own ? 'it' : 'them'} back`, 6000); }
  } catch (err) { console.error(err); toast(err.message || 'That didn’t work. Try again'); }
});
// Holding + or − keeps going.
let holding; document.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-more],[data-less]'); if (!b) return; const { more, less } = b.dataset; if ((more ?? less).startsWith('thing')) return; clearInterval(holding); holding = setTimeout(() => { holding = setInterval(() => step(more ?? less, more ? 2 : -2), 90); }, 400); });
for (const e of ['pointerup', 'pointercancel']) document.addEventListener(e, () => { clearTimeout(holding); clearInterval(holding); });
document.addEventListener('change', async (e) => {
  if (e.target.dataset.any === 'own') coverWith(ownIn(coverOn(room, ownNow()), e.target.value)); else if (e.target.dataset.any) { const k = e.target.dataset.any, o = room && !draft && KINDS[k] ? kindOf(k, room.set[k]) : null, base = o ? (o.id === 'lime' ? 'same' : o.base) : SLOTS[k].list[0].id; choose(k, `${base}-${e.target.value.slice(1)}`); }
  if (e.target.id === 'photo') { const files = [...e.target.files]; if (files.length) try { await addPhotos(files, { of: addPhotos.of ?? 'room' }); } catch (err) { toast(err.message, 6000); } e.target.value = ''; }
  if (e.target.id === 'mineFile' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; try { await takeMine(f); } catch (err) { console.warn(err); toast(err.message, 6000); } }
  if (e.target.id === 'file' && e.target.files[0]) { try { await takeFile(e.target.files[0], { always: fileMain }); } catch (err) { toast(err.message); } e.target.value = ''; }
});
document.addEventListener('input', (e) => { if (e.target.id === 'wish') { wish = e.target.value; drawPicked(); } if (e.target.id === 'roomName') draft.name = e.target.value.trim() || 'My bedroom'; });
document.addEventListener('visibilitychange', () => { if (document.hidden && here === 'studio' && room) keepPicture(); if (!document.hidden && here === 'home' && !$('#sheet').open) syncNow(); });

history.replaceState({ screen: 'home' }, '');
{ // Some phones take long to say whether the camera can measure. The last answer does meanwhile, and the buttons follow if it has changed.
  let known = null; try { known = localStorage.getItem('room-ideas-scan'); } catch { /* private window */ }
  const asked = canScan().then((can) => { const other = scannable !== can; scannable = can; try { localStorage.setItem('room-ideas-scan', can ? '1' : ''); } catch { /* private window */ } return other; });
  if (known === null) await asked; else { scannable = !!known; asked.then((other) => { if (other && here === 'home' && $('#start').children.length) drawStart(); }); }
}
const back = await drive.comeBack();
waiting = await inbox().catch(() => null); if (/[?&]shared\b/.test(location.search)) history.replaceState({ screen: 'home' }, '', location.pathname);
if (await keep.knownFolder().catch(() => null) && keep.noteFolder((await spaces().catch(() => [])).map((r) => r.id)) && localStorage.getItem('room-ideas-main') === null) setMain({ kind: 'here' }); // a folder from before rooms knew where they are saved, and before there was a main place
if (!await openLink()) {
  const last = waiting && (await usable().catch(() => []))[0];
  if (last) await open(last); else { await home(); if (waiting) toast('Got it. Set up your room first, then say what it’s for', 6000); }
}
if (back === 'refused' || back === 'setup') toast('Google Drive wasn’t connected', 5000); else if (back) await signedIn(back).catch((e) => toast(e.message, 6000));
document.documentElement.dataset.ready = '1';
// While the list of rooms is looked at, all that a room needs is made ready in the background.
const early = () => { if (navigator.deviceMemory < 4) return; import('./warm.js').then(({ warm }) => warm()).then(keepFiles).catch(() => {}); if (!studio) import('./studio.js').catch(() => {}); };
if (here === 'home') { const soonest = () => (window.requestIdleCallback ? requestIdleCallback(early, { timeout: 1500 }) : setTimeout(early, 300)); if (document.readyState === 'complete') soonest(); else addEventListener('load', soonest, { once: true }); }
addEventListener('hashchange', () => openLink());
// Keeps the files on the device. The first time that waits until the page has them, so that nothing is fetched twice at once.
let kept = false; function keepFiles() { if (kept || !('serviceWorker' in navigator) || location.protocol !== 'https:') return; kept = true; navigator.serviceWorker.register('sw.js').catch(() => {}); }
if (navigator.serviceWorker?.controller) keepFiles(); else setTimeout(keepFiles, 10000);
