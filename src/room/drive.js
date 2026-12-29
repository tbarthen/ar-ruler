// Google Drive, for those who want it. The app sees only the files it made:
//   Room Ideas / <name of the room> / Load in Room Ideas.json (all of the room, pictures too), Picture.jpg, Shopping list.txt
//                                   / My versions, Inspiration: the same pictures, to look at in Drive
// Every file and folder is known by its marks (appProperties), never by its name, so all of them can be renamed or moved in Drive.
// Rooms still live on the device. Nothing here replaces one without being asked: `check` saves what changed here and tells what is newer there.
import * as keep from './keep.js';

/** The app's own sign-in ID with Google. It is not a secret. It was made once, by whoever runs the app; nobody who uses it needs one. Google takes it only from the app's own address, so anywhere else Google Drive isn't offered. */
const ID = globalThis.location?.href.startsWith('https://tbarthen.github.io/ar-ruler/') ? '177601123905-8r33r94mk2ip2gfacbh4i7gg7v7njgpg.apps.googleusercontent.com' : '';
const SCOPE = 'https://www.googleapis.com/auth/drive.file', API = 'https://www.googleapis.com/drive/v3/files', UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files', KEY = 'room-ideas-drive', FIELDS = 'id,name,md5Checksum,modifiedTime,appProperties', FOLDER = 'application/vnd.google-apps.folder';
const load = () => { let v = {}; try { v = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* starts anew */ } return { id: v.id, state: v.state, after: v.after, accounts: v.accounts ?? (v.who && v.token ? { [v.who]: { token: v.token, until: v.until, rooms: {} } } : {}) }; };
const store = (more) => localStorage.setItem(KEY, JSON.stringify({ ...load(), ...more }));
/** The Google account that is being worked with. Changes only between turns. */
let who = '', turn = Promise.resolve();
const mine = (w = who) => ({ rooms: {}, ...load().accounts[w] }), keepMine = (more, w = who) => store({ accounts: { ...load().accounts, [w]: { ...mine(w), ...more } } });
/** What is known of one room: { file, md5, stamp } as last saved or loaded, { name, called } the room's name then and its folder's, `extra` once the pictures beside it are right too, `off` when not wanted here, `trash` when to be deleted there. */
const know = (id, more, w = who) => { const rooms = { ...mine(w).rooms }; if (more) rooms[id] = { ...rooms[id], ...more }; else delete rooms[id]; keepMine({ rooms }, w); };

/** The Google accounts used on this device, by their email. */
export const accounts = () => Object.keys(load().accounts);
/** Whether this account's sign-in still holds. It lasts an hour. */
export const ready = (w) => { const a = mine(w); return !!a.token && a.until > Date.now() + 30000; };
export const signInId = () => ID || load().id || ''; // the second is for the tests
/** Whether this room is saved in that account. */
export const has = (w, id) => { const k = mine(w).rooms[id]; return !!k?.file && !k.off && !k.trash; };
/** Where Google sends the person back to. It must be on Google's list, letter for letter. */
export const address = () => new URL('./', location.href).href.split(/[?#]/)[0];

// ---- signing in: over to Google and straight back, so there is no window to be blocked ----
export function connect(w, after = load().after) {
  const state = crypto.randomUUID(); store({ state, after });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: signInId(), redirect_uri: address(), response_type: 'token', scope: SCOPE, state, ...(w ? { login_hint: w } : { prompt: 'select_account' }) })}`);
}
/** Back from Google: 'refused', { who, after }, or null when the page was opened some other way. */
export async function comeBack() {
  const q = new URLSearchParams(location.hash.slice(1)); if (!q.has('state') || !(q.has('access_token') || q.has('error'))) return null;
  history.replaceState(history.state, '', location.pathname); const { state, after } = load(); store({ state: undefined, after: undefined });
  if (!state || q.get('state') !== state) return null;
  const token = q.get('access_token'); if (!token || (q.has('scope') && !q.get('scope').split(' ').includes(SCOPE))) return 'refused';
  const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20000) }).catch(() => null), text = await r?.text().catch(() => '') ?? '';
  if (off(text)) return 'setup'; let w; try { w = JSON.parse(text).user.emailAddress; } catch { return 'refused'; }
  keepMine({ token, until: Date.now() + (+q.get('expires_in') || 3600) * 1000 }, w); return { who: w, after };
}
/** Signs out of an account here. What is in its Drive stays there. */
export function forget(w) {
  const { token } = mine(w); if (token) fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => {});
  const left = load().accounts; delete left[w]; store({ accounts: left });
}

// ---- talking to Drive ----
const off = (text) => /accessNotConfigured|SERVICE_DISABLED/.test(text);
const oops = (text, why) => Object.assign(new Error(text), { why });
async function ask(url, init = {}) {
  if (!ready(who)) throw oops('Google Drive needs a tap to reconnect', 'signin');
  let r; try { r = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${mine().token}` }, signal: AbortSignal.timeout(init.body ? 90000 : 20000) }); } catch { throw oops('Couldn’t reach Google Drive', 'offline'); }
  if (r.ok) return r;
  if (r.status === 401) { keepMine({ token: undefined }); throw oops('Google Drive needs a tap to reconnect', 'signin'); }
  const text = await r.text().catch(() => ''); if (off(text)) throw oops('Google Drive isn’t turned on for this app yet', 'setup');
  if (/storageQuotaExceeded/.test(text)) throw oops('Your Google Drive is full', 'full');
  throw oops(r.status === 404 ? 'That file is no longer in Google Drive' : 'Google Drive had a problem', r.status === 404 ? 'gone' : 'drive');
}
const json = { 'content-type': 'application/json' }, clean = (t, or) => t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || or;
/** Everything of the app's that is in Drive, the newest first. `kind`: top, space (a room's folder), room (its file), part (a folder in it), extra (a picture or list). */
async function everything() {
  const all = []; let page = '';
  do { const j = await (await ask(`${API}?${new URLSearchParams({ q: "appProperties has { key='app' and value='room-ideas' } and trashed = false", fields: `nextPageToken,files(${FIELDS})`, orderBy: 'modifiedTime desc', pageSize: 1000, ...(page ? { pageToken: page } : {}) })}`)).json(); all.push(...j.files ?? []); page = j.nextPageToken; } while (page);
  return all;
}
const find = (there, kind, room, key) => there.find((f) => { const p = f.appProperties ?? {}; return p.kind === kind && (!room || p.room === room) && (!key || p.key === key); });
const change = async (id, what) => { await ask(`${API}/${id}`, { method: 'PATCH', headers: json, body: JSON.stringify(what) }); };
/** The folder with these marks, made if it isn't there. */
async function folder(there, name, marks, inside) {
  const known = find(there, marks.kind, marks.room, marks.key); if (known) return known;
  const f = await (await ask(`${API}?fields=${FIELDS}`, { method: 'POST', headers: json, body: JSON.stringify({ name, mimeType: FOLDER, ...(inside ? { parents: [inside] } : {}), appProperties: { app: 'room-ideas', ...marks } }) })).json(); there.push(f); return f;
}
/** The room's own folder, called what the room is called. Two rooms of one name get a number. */
async function space(there, room) {
  const base = clean(room.name, 'Room'), taken = new Set(there.filter((f) => f.appProperties?.kind === 'space' && f.appProperties.room !== room.id).map((f) => f.name.toLowerCase())); let name = base; for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
  const old = find(there, 'space', room.id), k = mine().rooms[room.id], f = old ?? await folder(there, name, { kind: 'space', room: room.id }, (await folder(there, 'Room Ideas', { kind: 'top' })).id);
  if (f.name !== name && k?.name !== room.name) { await change(f.id, { name }); f.name = name; }
  know(room.id, { name: room.name, called: f.name }); return f;
}
/** Puts a file there: a new one, or over the one with this id. */
async function put({ id, name, type, data, marks, inside }) {
  const about = JSON.stringify({ name, mimeType: type, appProperties: { app: 'room-ideas', ...marks }, ...(id ? {} : { parents: [inside] }) }), url = `${UPLOAD}${id ? `/${id}` : ''}`, method = id ? 'PATCH' : 'POST'; let r;
  if (data.size < 4e6) { const line = `room-ideas-${crypto.randomUUID()}`; r = await ask(`${url}?uploadType=multipart&fields=${FIELDS}`, { method, headers: { 'content-type': `multipart/related; boundary=${line}` }, body: new Blob([`--${line}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${about}\r\n--${line}\r\ncontent-type: ${type}\r\n\r\n`, data, `\r\n--${line}--`]) }); }
  else { const to = (await ask(`${url}?uploadType=resumable&fields=${FIELDS}`, { method, headers: json, body: about })).headers.get('location'); r = await ask(to, { method: 'PUT', headers: { 'content-type': type }, body: data }); } // many photos
  const f = await r.json(); if (!f.id || !f.md5Checksum) throw oops('Google Drive didn’t confirm the save', 'drive'); return f;
}
async function send(room, there) {
  const data = await keep.backup([room]), mark = stamp(room), old = find(there, 'room', room.id), inside = (await space(there, room)).id;
  const f = await put({ id: old?.id, name: old?.name ?? 'Load in Room Ideas.json', type: 'application/json', data, marks: { kind: 'room', room: room.id }, inside }); know(room.id, { file: f.id, md5: f.md5Checksum, stamp: mark, extra: false });
}
/** The pictures and the shopping list beside a room's file. They are for people to look at; the app never reads them. */
async function extras(room, there, listFor) {
  const want = await keep.beside(room, listFor);
  const home = await space(there, room);
  for (const w of want) if (w.data) {
    const print = [...new Uint8Array(await crypto.subtle.digest('SHA-1', await w.data.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join(''), old = find(there, 'extra', room.id, w.key); if (old?.appProperties.print === print) continue;
    const inside = w.part ? await folder(there, w.part, { kind: 'part', room: room.id, key: w.part }, home.id) : home; await put({ id: old?.id, name: old?.name ?? w.name, type: w.type, data: w.data, marks: { kind: 'extra', room: room.id, key: w.key, print }, inside: inside.id });
  }
  for (const f of there) if (f.appProperties?.kind === 'extra' && f.appProperties.room === room.id && !want.some((w) => w.key === f.appProperties.key)) await change(f.id, { trashed: true }); // a version or photo that was deleted
  if (want[0].data) know(room.id, { extra: true }); // else the picture is still on its way
}
const read = async (f) => new File([await (await ask(`${API}/${f.id}?alt=media`)).blob()], f.name);

/** What a person would miss if it were lost. A room always opens with its starting design, so what is only being tried does not count. */
export function stamp(r) {
  const things = [...r.items, ...(r.aside ?? [])].map((i) => [i.id, i.kind, ...(i.real ? [i.w, i.d, i.h, i.top ?? 0] : [])]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sorted(v[k])])) : typeof v === 'number' ? Math.round(v * 10) / 10 : v);
  return JSON.stringify(sorted([r.name, r.size, r.openings, [...(r.keep ?? [])].sort(), r.now ?? {}, r.inspo ?? [], r.saved, r.base ?? null, things]));
}

/** One after the other, so that two saves, or two accounts, never cross. */
const inTurn = (w, job) => { const go = () => { who = w; return job(); }, done = turn.then(go, go); turn = done.catch(() => {}); return done; };
/** Saves what changed here, brings in rooms this device has not seen, and returns the rooms that are newer in Drive: { id: { who, file, both } }. `both`: it changed here too.
    `only`: 'save' brings nothing in, as somebody just asked to save. A room that is called the same as another one here is not brought in: `twins` has its name, and they can pick (`look`). */
export const check = (w, listRooms, listFor, only) => inTurn(w, async () => {
  const there = await everything(), newer = {}, seen = new Set(), twins = []; let added = 0, renamed = false;
  const rooms = await listRooms();
  for (const f of there.filter((q) => q.appProperties?.kind === 'room')) {
    const id = f.appProperties.room; if (!id || seen.has(id)) continue; seen.add(id);
    const box = find(there, 'space', id), own = rooms.find((r) => r.id === id), k = mine().rooms[id];
    if (k?.trash) { await change((box ?? f).id, { trashed: true }); know(id); }
    else if (!own) {
      if (only || k?.off) continue; const names = box ? [box.name, box.name.replace(/ \d+$/, '')].map((n) => n.toLowerCase()) : [], twin = rooms.find((r) => names.includes(clean(r.name, 'Room').toLowerCase()));
      if (twin) twins.push(twin.name); else { await bring(f, listRooms, box); added++; }
    }
    else if (k?.md5 === f.md5Checksum) {
      if (box && k.called && box.name !== k.called && own.name === k.name && !only) { own.name = box.name.slice(0, 40); await keep.saveRoom(own); know(id, { name: own.name, called: box.name }); renamed = true; } // they renamed the folder in Drive
      if (k.stamp !== stamp(own)) await send(own, there); else if (k.file !== f.id) know(id, { file: f.id });
    }
    else if (k?.stamp === stamp(own)) newer[id] = { who, file: f, box };
    else { // changed in both places, or never compared
      let same = false; try { same = stamp((await keep.peek(await read(f)))[0]) === stamp(own); } catch (e) { if (e.why) throw e; }
      if (same) know(id, { file: f.id, md5: f.md5Checksum, stamp: stamp(own), name: own.name, called: box?.name, extra: true, off: undefined }); else newer[id] = { who, file: f, box, both: true };
    }
  }
  for (const r of rooms) if (!seen.has(r.id)) { const k = mine().rooms[r.id]; if (only || !k?.file || k.stamp !== stamp(r)) await send(r, there); }
  for (const r of rooms) { const k = mine().rooms[r.id]; if (k?.extra === false && !newer[r.id]) await extras(r, there, listFor); }
  for (const [id, k] of Object.entries(mine().rooms)) if (k.trash && !seen.has(id)) know(id);
  return { newer, added, renamed, twins };
});
/** Every room in that account, to pick from: [{ room, photo, data, file, box }]. Nothing is changed here or there. */
export const look = (w) => inTurn(w, async () => {
  const there = await everything(), seen = new Set(), files = there.filter((f) => { const p = f.appProperties ?? {}; if (p.kind !== 'room' || !p.room || seen.has(p.room) || mine().rooms[p.room]?.trash) return false; seen.add(p.room); return true; });
  return (await Promise.all(files.map(async (file) => { const id = file.appProperties.room, data = await read(file), one = (await keep.look(data).catch(() => []))[0]; return one?.room.id === id ? { ...one, data, file, box: find(there, 'space', id) } : null; }))).filter(Boolean);
});
/** Brings in what was picked from `look`. What was left out isn't brought in by itself later. */
export const take = (w, picked, left, listRooms) => inTurn(w, async () => {
  for (const p of picked) await bring(p.file, listRooms, p.box, p.data);
  const own = await listRooms(); for (const p of left) if (!own.some((r) => r.id === p.room.id)) know(p.room.id, { off: true });
});
/** Whether this room is just as it was last saved in, or loaded from, that account. */
export const untouched = (w, room) => mine(w).rooms[room.id]?.stamp === stamp(room);
async function bring(f, listRooms, box, data) {
  await keep.restore(data ?? await read(f)); const id = f.appProperties.room, r = (await listRooms()).find((q) => q.id === id);
  if (r) know(id, { file: f.id, md5: f.md5Checksum, stamp: stamp(r), name: r.name, called: box?.name, extra: true, off: undefined });
}
/** Settles a room that is newer in Drive: 'theirs' takes that one, 'mine' puts this one there, 'both' keeps this one as a room of its own. */
export const settle = (room, { who: w, file, box }, how, listRooms) => inTurn(w, async () => {
  if (how === 'mine') return send(room, await everything());
  const inside = await keep.peek(await read(file)); if (inside[0]?.id !== room.id) throw oops('That file isn’t this room', 'drive'); // before anything is touched
  if (how === 'both') await keep.copyRoom(room, `${room.name.slice(0, 44)} (this device)`);
  await bring(file, listRooms, box);
});
/** A room was deleted here. `from`: the account whose Drive it is to be deleted from too, where it stays in the trash for 30 days. */
export const removed = (id, from) => { for (const w of accounts()) if (mine(w).rooms[id]?.file) know(id, w === from ? { trash: true } : { off: true }, w); };
