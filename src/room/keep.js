// Rooms live on this phone only. They leave it as a link, a picture or a backup file that the user sends.
import { checkRoom } from './plan.js';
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
export const saveRoom = (room) => run('rooms', 'readwrite', (s) => s.put({ ...structuredClone(room), changed: Date.now() }));
export async function deleteRoom(room) {
  await run('rooms', 'readwrite', (s) => s.delete(room.id));
  for (const id of [room.id, ...[...room.saved, ...(room.inspo ?? [])].map((i) => i.id)]) await run('pictures', 'readwrite', (s) => s.delete(id));
}
export const savePicture = (id, blob) => run('pictures', 'readwrite', (s) => s.put(blob, id));
export const getPicture = (id) => run('pictures', 'readonly', (s) => s.get(id));
export const deletePicture = (id) => run('pictures', 'readwrite', (s) => s.delete(id));

// ---- links: the whole room is in the part after #, which browsers do not send to any server ----

const squeeze = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const round = (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
export async function toLink(room, kind = 'room') {
  const { v, id, name, size, openings, items, set, now, keep, day, saved, edited, checked, decor, hung, base, aka, aside } = room;
  const text = JSON.stringify({ v, id, name, size, openings, items, set, now, keep, day, edited, checked, decor, hung, base, aka, ...(aside?.length ? { aside } : {}), saved: kind === 'pick' ? saved : saved.slice(0, 12) }, round);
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
/** Everything in one file, with the inspiration photos. Android's share menu can put it in Google Drive. */
export async function backup(rooms) {
  const photos = {}; for (const i of rooms.flatMap((r) => r.inspo ?? [])) { const p = i.photo && await getPicture(i.id); if (p) photos[i.id] = await asText(p); }
  return new File([JSON.stringify({ app: 'Room Ideas', made: new Date().toISOString(), rooms, photos })], `room-ideas-${new Date().toISOString().slice(0, 10)}.txt`, { type: 'text/plain' });
}
export const canUseFolders = () => 'showDirectoryPicker' in window;
/** Makes "Room Ideas" in a folder the user picks, with a folder for each room: its pictures and shopping list. */
/** The folder used last time, if there is one: { name, allowed }. */
const FOLDER = '*folder';
export async function knownFolder() {
  const dir = canUseFolders() && await getPicture(FOLDER).catch(() => null); if (!dir) return null;
  return { dir, allowed: ((await dir.queryPermission?.({ mode: 'readwrite' })) ?? 'granted') === 'granted' };
}
export async function saveFolders(rooms, listFor, { quiet, other } = {}) {
  const plain = (s) => s.replace(/[\\/:*?"<>|.]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50) || 'Room', write = async (dir, name, data) => { const w = await (await dir.getFileHandle(name, { create: true })).createWritable(); await w.write(data); await w.close(); };
  const known = other ? null : await knownFolder(); if (quiet && !known?.allowed) return false;
  const again = known && (known.allowed || (await known.dir.requestPermission({ mode: 'readwrite' })) === 'granted');
  const picked = again ? known.dir : await window.showDirectoryPicker({ mode: 'readwrite', id: 'room-ideas' }), top = picked.name === 'Room Ideas' ? picked : await picked.getDirectoryHandle('Room Ideas', { create: true });
  await savePicture(FOLDER, top); await write(top, 'Backup of all rooms.txt', await backup(rooms));
  const used = new Set();
  for (const r of rooms) {
    let name = plain(r.name); for (let n = 2; used.has(name.toLowerCase()); n++) name = `${plain(r.name)} ${n}`; used.add(name.toLowerCase());
    const dir = await top.getDirectoryHandle(name, { create: true }), now = await getPicture(r.id); if (now) await write(dir, 'Now.jpg', now);
    await write(dir, 'Shopping list.txt', listFor(r));
    for (const [n, i] of (r.inspo ?? []).entries()) { const p = i.photo && await getPicture(i.id); if (p) await write(dir, `Inspiration ${n + 1} - ${plain(ABOUT[i.of])}.jpg`, p); }
    for (const [n, i] of r.saved.entries()) { const p = await getPicture(i.id); if (p) await write(dir, `Idea ${r.saved.length - n} - ${plain(i.name)}.jpg`, p); }
  }
  return true;
}
/** Brings the rooms back from the folder used last time, without looking for it. */
export async function restoreFolder() {
  const known = await knownFolder(); if (!known || !(known.allowed || (await known.dir.requestPermission({ mode: 'readwrite' })) === 'granted')) return 0;
  return restore(await (await known.dir.getFileHandle('Backup of all rooms.txt')).getFile());
}
export async function restore(file) {
  if (file.size > 2e8) throw new Error('That file isn’t a Room Ideas backup.');
  let data; try { data = JSON.parse(await file.text()); } catch { /* reported below */ }
  if (data?.app !== 'Room Ideas' || !Array.isArray(data.rooms)) throw new Error('That file isn’t a Room Ideas backup.');
  const rooms = data.rooms.map(checkRoom); for (const r of rooms) {
    for (const i of r.inspo) { const p = data.photos?.[i.id]; if (typeof p === 'string' && p.startsWith('data:image/jpeg;base64,')) await savePicture(i.id, await (await fetch(p)).blob()); else if (i.photo && !await getPicture(i.id)) i.photo = false; }
    await saveRoom(r);
  }
  return rooms.length;
}
