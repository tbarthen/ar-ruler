// Rooms live on this device. They leave it as a link, a picture or a backup file that the user sends, or through their own Google Drive (drive.js).
import { checkRoom, newId } from './plan.js';
import { ABOUT } from './style.js';

let opening;
const open = () => (opening ??= new Promise((resolve, reject) => {
  const r = indexedDB.open('room-ideas', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('rooms', { keyPath: 'id' }); r.result.createObjectStore('pictures'); };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => { opening = null; reject(r.error); };
}));
async function run(store, mode, action) {
  const tx = (await open()).transaction(store, mode), request = action(tx.objectStore(store));
  return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(request.result); tx.onerror = tx.onabort = () => reject(tx.error); });
}
export const listRooms = async () => (await run('rooms', 'readonly', (s) => s.getAll())).sort((a, b) => b.changed - a.changed);
/** `watch.saved` is called after every save. */
export const watch = { saved: null };
export async function saveRoom(room, loaded) {
  const next = structuredClone(room), tx = (await open()).transaction('rooms', 'readwrite'), s = tx.objectStore('rooms'), now = Date.now();
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve; tx.onerror = tx.onabort = () => reject(tx.error);
    s.get(room.id).onsuccess = (e) => { const old = e.target.result; if (!loaded && old) { const t = worth(old) === worth(next) ? Math.max(old.touched ?? 0, next.touched ?? 0) : now; if (t) next.touched = t; } s.put({ ...next, changed: now }); };
  });
  if (next.touched) room.touched = next.touched; watch.saved?.();
}
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sorted(v[k])])) : typeof v === 'number' ? Math.round(v * 10) / 10 : v);
const things = (r) => [...r.items, ...(r.aside ?? [])].map((i) => [i.id, i.kind, ...(i.real ? [i.w, i.d, i.h, i.top ?? 0] : []), ...(i.hand ? [i.hand.join()] : [])]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
/** What a person did to a room and would miss. `touched` is when this last changed: not by opening it, trying a layout or color, or an update of the app. Rooms from before that was kept have no `touched`, and nothing is claimed about them. */
const worth = (r) => JSON.stringify(sorted([r.name, r.size, ...(r.casing ? [r.casing] : []), ...(r.taped ? [r.taped.join()] : []), (r.openings ?? []).map(({ shut, ...o }) => o), [...(r.keep ?? [])].sort(), r.now ?? {}, r.inspo ?? [], r.saved ?? [], things(r), ...(r.notes?.length ? [{ notes: r.notes }] : [])]));
/** All that is worth saving again elsewhere. A room always opens with its starting design, so what is only being tried does not count. */
export const stamp = (r) => JSON.stringify(sorted([r.name, r.size, ...(r.casing ? [r.casing] : []), ...(r.taped ? [r.taped.join()] : []), r.openings, [...(r.keep ?? [])].sort(), r.now ?? {}, r.inspo ?? [], r.saved, r.base ?? null, things(r), ...(r.notes?.length ? [{ notes: r.notes }] : [])]));
/** The same room again as a room of its own, with its pictures. */
export async function copyRoom(room, name) {
  const r = { ...structuredClone(room), id: newId(), name }, pic = async (from, to) => { const p = await getPicture(from); if (p) await savePicture(to, p); };
  await pic(room.id, r.id); for (const i of [...r.saved, ...(r.inspo ?? [])]) { const old = i.id; i.id = newId(); await pic(old, i.id); }
  await saveRoom(r);
}
export async function deleteRoom(room) {
  await run('rooms', 'readwrite', (s) => s.delete(room.id));
  for (const id of [room.id, lookKey(room), ...[...room.saved, ...(room.inspo ?? [])].map((i) => i.id)]) await run('pictures', 'readwrite', (s) => s.delete(id));
}
/** Photos of the real room, to measure in: [{ file, corners, of, notes, boxes }]. They stay on this device: never in a link, a backup or Google Drive. */
const lookKey = (room) => `look:${room.id}`;
export const getLooks = async (room) => (await getPicture(lookKey(room))) ?? [], saveLooks = (room, list) => savePicture(lookKey(room), list);
export const savePicture = (id, blob) => run('pictures', 'readwrite', (s) => s.put(blob, id));
export const getPicture = (id) => run('pictures', 'readonly', (s) => s.get(id));
export const deletePicture = (id) => run('pictures', 'readwrite', (s) => s.delete(id));

// ---- links: the whole room is in the part after #, which browsers do not send to any server ----

const squeeze = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const round = (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
export async function toLink(room, kind = 'room') {
  const { v, id, name, size, openings, items, set, now, keep, day, saved, edited, checked, decor, hung, base, aka, aside, touched, casing, taped } = room;
  const text = JSON.stringify({ v, id, name, size, openings, items, set, now, keep, day, edited, touched, checked, decor, hung, base, aka, ...(aside?.length ? { aside } : {}), ...(casing ? { casing } : {}), ...(taped ? { taped } : {}), saved: kind === 'pick' ? saved : saved.slice(0, 12) }, round);
  const data = await squeeze(new TextEncoder().encode(text), new CompressionStream('deflate-raw'));
  return `#${kind}=${btoa(String.fromCharCode(...data)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
/** { kind: 'room' | 'pick', room } from a link's # part, or null. */
export async function fromLink(hash) {
  const m = /^#(room|pick)=([\w-]+)$/.exec(hash); if (!m || m[2].length > 40000) return null;
  const data = Uint8Array.from(atob(m[2].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  return { kind: m[1], room: checkRoom(JSON.parse(new TextDecoder().decode(await squeeze(data, new DecompressionStream('deflate-raw'))))) };
}

// ---- sending ----

export function download(file) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
/** Phones have a share menu with the apps people use. On a computer, copying and saving work better. */
export const onPhone = () => /Android|iPhone|iPad|Mobile/.test(navigator.userAgent);
/** Android's own share menu, which offers messages, Google Drive and so on. Returns what happened: 'sent', 'saved', 'copied' or ''. */
export async function send({ title, text, url, file }) {
  const data = { title, ...(text ? { text } : {}), ...(url ? { url } : {}), ...(file ? { files: [file] } : {}) };
  try {
    if (onPhone() && navigator.share && (!file || navigator.canShare?.({ files: [file] }))) { await navigator.share(data); return 'sent'; }
  } catch (e) { if (e.name === 'AbortError') return ''; }
  if (file) { download(file); return 'saved'; }
  await navigator.clipboard.writeText([text, url].filter(Boolean).join('\n')); return 'copied';
}

const asText = (blob) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob); });
/** Everything in one file, with every picture: the room, its saved versions, the inspiration photos. Android's share menu can put it in Google Drive. */
export async function backup(rooms) {
  const photos = {}; for (const id of rooms.flatMap((r) => [r.id, ...r.saved.map((i) => i.id), ...(r.inspo ?? []).filter((i) => i.photo).map((i) => i.id)])) { const p = await getPicture(id); if (p) photos[id] = await asText(p); }
  return new File([JSON.stringify({ app: 'Room Ideas', made: new Date().toISOString(), rooms, photos })], `room-ideas-${new Date().toISOString().slice(0, 10)}.txt`, { type: 'text/plain' });
}
export const canUseFolders = () => 'showDirectoryPicker' in window;
/** The folder used last time, if there is one: { name, allowed }. */
const FOLDER = '*folder';
export async function knownFolder() {
  const dir = canUseFolders() && await getPicture(FOLDER).catch(() => null); if (!dir) return null;
  return { dir, allowed: ((await dir.queryPermission?.({ mode: 'readwrite' })) ?? 'granted') === 'granted' };
}
const clean = (s, or) => s.replace(/[\\/:*?"<>|.]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50) || or;
/** What is put beside a room's file for people to look at: its picture, the shopping list, its versions and inspiration photos. */
export async function beside(room, listFor) {
  const names = new Set(), jpg = (part, name) => { let n = name; for (let i = 2; names.has(`${part}/${n}`.toLowerCase()); i++) n = `${name} ${i}`; names.add(`${part}/${n}`.toLowerCase()); return { part, name: `${n}.jpg`, type: 'image/jpeg' }; }, all = [{ key: 'picture', ...jpg('', 'Picture'), data: await getPicture(room.id) }, { key: 'list', name: 'Shopping list.txt', type: 'text/plain', data: new Blob([listFor(room)]) }];
  for (const i of room.saved) all.push({ key: i.id, ...jpg('My versions', clean(i.name, 'Version')), data: await getPicture(i.id) });
  for (const i of (room.inspo ?? []).filter((q) => q.photo)) all.push({ key: i.id, ...jpg('Inspiration', clean(ABOUT[i.of] ?? '', 'Photo')), data: await getPicture(i.id) });
  return all;
}
/** Saves to the Room Ideas folder on this device, laid out as in Google Drive (drive.js). It is picked once. `other`: pick another one. */
export async function saveFolders(rooms, listFor, { quiet, other } = {}) {
  const write = async (dir, name, data) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(data); await w.close(); };
  const known = other ? null : await knownFolder(); if (quiet && !known?.allowed) return false;
  const again = known && (known.allowed || (await known.dir.requestPermission({ mode: 'readwrite' })) === 'granted');
  const picked = again ? known.dir : await window.showDirectoryPicker({ mode: 'readwrite', id: 'room-ideas' }), top = picked.name === 'Room Ideas' ? picked : await picked.getDirectoryHandle('Room Ideas', { create: true });
  await savePicture(FOLDER, top); await write(top, ALL, await backup(rooms)); const used = new Set();
  for (const r of rooms) {
    const base = clean(r.name, 'Room'); let name = base; for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`; used.add(name.toLowerCase());
    const dir = await top.getDirectoryHandle(name, { create: true }); await write(dir, 'Load in Room Ideas.json', await backup([r]));
    for (const f of await beside(r, listFor)) if (f.data) await write(f.part ? await dir.getDirectoryHandle(f.part, { create: true }) : dir, f.name, f.data);
  }
  return true;
}
const ALL = 'Backup of all rooms.txt';
/** The file with all rooms from the folder used last time, or null. */
export async function folderFile() {
  const known = await knownFolder(); if (!known || !(known.allowed || (await known.dir.requestPermission({ mode: 'readwrite' })) === 'granted')) return null;
  return known.dir.getFileHandle(ALL).then((h) => h.getFile()).catch(() => null);
}
/** A backup's contents, once they have proved to be one. */
async function contents(file) {
  if (file.size > 2e8) throw new Error('That file isn’t a Room Ideas backup.');
  let data; try { data = JSON.parse(await file.text()); } catch { /* reported below */ }
  if (data?.app !== 'Room Ideas' || !Array.isArray(data.rooms)) throw new Error('That file isn’t a Room Ideas backup.');
  return { rooms: data.rooms.map(checkRoom), photos: data.photos };
}
/** The rooms in a backup, without keeping them. */
export const peek = async (file) => (await contents(file)).rooms;
/** The same with a picture of each, to pick from: [{ room, photo }]. */
export const look = async (file) => { const { rooms, photos } = await contents(file); return rooms.map((room) => { const p = photos?.[room.id]; return { room, photo: typeof p === 'string' && /^data:image\/jpeg;base64,[\w+/=]+$/.test(p) ? p : null }; }); };
/** `ids`: only these rooms. */
export async function restore(file, ids) {
  const { rooms: all, photos } = await contents(file), rooms = all.filter((r) => !ids || ids.includes(r.id)); for (const r of rooms) {
    for (const id of [r.id, ...r.saved.map((i) => i.id), ...r.inspo.map((i) => i.id)]) { const p = photos?.[id]; if (typeof p === 'string' && p.startsWith('data:image/jpeg;base64,')) await savePicture(id, await (await fetch(p)).blob()); }
    for (const i of r.inspo) if (i.photo && !await getPicture(i.id)) i.photo = false;
    await saveRoom(r, true);
  }
  return rooms.length;
}
