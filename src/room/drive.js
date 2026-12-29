// Google Drive, for those who want it. One file for each room, in a "Room Ideas" folder of theirs. The app sees only the files it made.
// Rooms still live on the device. Nothing here replaces one without being asked: `check` saves what changed here and tells what is newer there.
import * as keep from './keep.js';

/** The app's own sign-in ID with Google. It is not a secret. While it is empty, the app helps its owner to make one (`setup.js`). */
const ID = '';
const SCOPE = 'https://www.googleapis.com/auth/drive.file', API = 'https://www.googleapis.com/drive/v3/files', UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files', KEY = 'room-ideas-drive', FIELDS = 'id,name,md5Checksum,modifiedTime,appProperties';
const load = () => { try { return { rooms: {}, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { rooms: {} }; } };
let now = load(), turn = Promise.resolve();
const store = (more) => { now = { ...load(), ...more }; localStorage.setItem(KEY, JSON.stringify(now)); };
/** What is known of one room: { file, md5, stamp } as last saved or loaded, `off` when not wanted here, `trash` when to be deleted there. */
const know = (id, more) => { const rooms = { ...load().rooms }; if (more) rooms[id] = { ...rooms[id], ...more }; else delete rooms[id]; store({ rooms }); };

export const status = () => { now = load(); return { on: !!now.on, ready: !!now.token && now.until > Date.now() + 30000, who: now.who ?? '', id: ID || now.id || '', builtIn: !!ID, known: (id) => { const k = now.rooms[id]; return !!now.on && !!k?.file && !k.off && !k.trash; } }; };
export const useId = (id) => store({ id });
/** Where Google sends the person back to. It must be on Google's list, letter for letter. */
export const address = () => new URL('./', location.href).href.split(/[?#]/)[0];

// ---- signing in: over to Google and straight back, so there is no window to be blocked ----
export function connect() {
  const state = crypto.randomUUID(), { id, who } = status(); store({ state });
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: id, redirect_uri: address(), response_type: 'token', scope: SCOPE, state, ...(who ? { login_hint: who } : {}) })}`);
}
/** Back from Google: 'connected', 'refused', or null when the page was opened some other way. */
export function comeBack() {
  const q = new URLSearchParams(location.hash.slice(1)); if (!q.has('state') || !(q.has('access_token') || q.has('error'))) return null;
  history.replaceState(history.state, '', location.pathname); const asked = load().state; store({ state: undefined });
  if (!asked || q.get('state') !== asked) return null;
  if (!q.get('access_token') || (q.has('scope') && !q.get('scope').split(' ').includes(SCOPE))) return 'refused';
  store({ on: true, token: q.get('access_token'), until: Date.now() + (+q.get('expires_in') || 3600) * 1000 }); return 'connected';
}
export function disconnect() {
  const { token } = load(); if (token) fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: 'POST' }).catch(() => {});
  store({ on: false, token: undefined, until: 0, who: undefined, folder: undefined, rooms: {} });
}

// ---- talking to Drive ----
const oops = (text, why) => Object.assign(new Error(text), { why });
async function ask(url, init = {}) {
  if (!status().ready) throw oops('Google Drive needs a tap to reconnect', 'signin');
  let r; try { r = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${now.token}` }, signal: AbortSignal.timeout(init.body ? 90000 : 20000) }); } catch { throw oops('Couldn’t reach Google Drive', 'offline'); }
  if (r.ok) return r;
  if (r.status === 401) { store({ token: undefined }); throw oops('Google Drive needs a tap to reconnect', 'signin'); }
  const text = await r.text().catch(() => ''); if (/accessNotConfigured|SERVICE_DISABLED/.test(text)) throw oops('Google Drive isn’t turned on for this app yet', 'setup');
  if (/storageQuotaExceeded/.test(text)) throw oops('Your Google Drive is full', 'full');
  throw oops(r.status === 404 ? 'That file is no longer in Google Drive' : 'Google Drive had a problem', r.status === 404 ? 'gone' : 'drive');
}
async function files(what) {
  const all = []; let page = '';
  do { const j = await (await ask(`${API}?${new URLSearchParams({ q: `appProperties has { key='app' and value='${what}' } and trashed = false`, fields: `nextPageToken,files(${FIELDS})`, orderBy: 'modifiedTime desc', pageSize: 100, ...(page ? { pageToken: page } : {}) })}`)).json(); all.push(...j.files ?? []); page = j.nextPageToken; } while (page);
  return all;
}
const json = { 'content-type': 'application/json' };
async function folder() {
  const known = (await files('room-ideas-folder'))[0]; if (known) return known.id;
  return (await (await ask(`${API}?fields=id`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Room Ideas', mimeType: 'application/vnd.google-apps.folder', appProperties: { app: 'room-ideas-folder' } }) })).json()).id;
}
async function send(room, file) {
  const body = await keep.backup([room]), about = JSON.stringify({ name: `${room.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Room'}.json`, mimeType: 'application/json', ...(file ? {} : { parents: [await folder()], appProperties: { app: 'room-ideas', room: room.id } }) });
  const url = `${UPLOAD}${file ? `/${file}` : ''}`, method = file ? 'PATCH' : 'POST', mark = stamp(room); let r;
  if (body.size < 4e6) { const line = `room-ideas-${crypto.randomUUID()}`; r = await ask(`${url}?uploadType=multipart&fields=${FIELDS}`, { method, headers: { 'content-type': `multipart/related; boundary=${line}` }, body: new Blob([`--${line}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${about}\r\n--${line}\r\ncontent-type: application/json\r\n\r\n`, body, `\r\n--${line}--`]) }); }
  else { const to = (await ask(`${url}?uploadType=resumable&fields=${FIELDS}`, { method, headers: json, body: about })).headers.get('location'); r = await ask(to, { method: 'PUT', headers: json, body }); } // many photos
  const f = await r.json(); if (!f.id || !f.md5Checksum) throw oops('Google Drive didn’t confirm the save', 'drive'); know(room.id, { file: f.id, md5: f.md5Checksum, stamp: mark });
}
const read = async (f) => new File([await (await ask(`${API}/${f.id}?alt=media`)).blob()], f.name);

/** What a person would miss if it were lost. A room always opens with its starting design, so what is only being tried does not count. */
export function stamp(r) {
  const things = [...r.items, ...(r.aside ?? [])].map((i) => [i.id, i.kind, ...(i.real ? [i.w, i.d, i.h, i.top ?? 0] : [])]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, sorted(v[k])])) : typeof v === 'number' ? Math.round(v * 10) / 10 : v);
  return JSON.stringify(sorted([r.name, r.size, r.openings, [...(r.keep ?? [])].sort(), r.now ?? {}, r.inspo ?? [], r.saved, r.base ?? null, things]));
}

/** One after the other, so that two saves never cross. */
const inTurn = (job) => { const next = turn.then(job, job); turn = next.catch(() => {}); return next; };
/** Saves what changed here, brings in rooms this device has not seen, and returns the rooms that are newer in Drive: { id: { file, both } }. `both`: it changed here too. */
export const check = (listRooms) => inTurn(async () => {
  const there = await files('room-ideas'), newer = {}, seen = new Set(); let added = 0;
  if (!now.who) { const a = await ask('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)').then((r) => r.json()).catch(() => null); if (a?.user) store({ who: a.user.emailAddress }); }
  const rooms = await listRooms();
  for (const f of there) {
    const id = f.appProperties?.room; if (!id || seen.has(id)) continue; seen.add(id);
    const mine = rooms.find((r) => r.id === id), k = load().rooms[id];
    if (k?.trash) { await ask(`${API}/${f.id}`, { method: 'PATCH', headers: json, body: '{"trashed":true}' }); know(id); }
    else if (!mine) { if (!k?.off) { await bring(f, listRooms); added++; } }
    else if (k?.md5 === f.md5Checksum) { if (k.stamp !== stamp(mine)) await send(mine, f.id); else if (k.file !== f.id) know(id, { file: f.id }); }
    else if (k?.stamp === stamp(mine)) newer[id] = { file: f };
    else { // changed in both places, or never compared
      let same = false; try { same = stamp((await keep.peek(await read(f)))[0]) === stamp(mine); } catch (e) { if (e.why) throw e; }
      if (same) know(id, { file: f.id, md5: f.md5Checksum, stamp: stamp(mine), off: undefined }); else newer[id] = { file: f, both: true };
    }
  }
  for (const r of rooms) if (!seen.has(r.id)) { const k = load().rooms[r.id]; if (!k?.file || k.stamp !== stamp(r)) await send(r); }
  for (const [id, k] of Object.entries(load().rooms)) if (k.trash && !seen.has(id)) know(id);
  return { newer, added };
});
async function bring(f, listRooms) {
  await keep.restore(await read(f)); const id = f.appProperties.room, r = (await listRooms()).find((q) => q.id === id);
  if (r) know(id, { file: f.id, md5: f.md5Checksum, stamp: stamp(r), off: undefined });
}
/** Settles a room that is newer in Drive: 'theirs' takes that one, 'mine' puts this one there, 'both' keeps this one as a room of its own. */
export const settle = (room, { file }, how, listRooms) => inTurn(async () => {
  if (how === 'mine') return send(room, file.id);
  const inside = await keep.peek(await read(file)); if (inside[0]?.id !== room.id) throw oops('That file isn’t this room', 'drive'); // before anything is touched
  if (how === 'both') await keep.copyRoom(room, `${room.name.slice(0, 44)} (this device)`);
  await bring(file, listRooms);
});
/** A room was deleted here. `everywhere`: also in Drive, where it stays in the trash for 30 days. */
export const removed = (id, everywhere) => { if (load().rooms[id]?.file) know(id, everywhere ? { trash: true } : { off: true }); };
/** Rooms that were deleted only here are wanted again. */
export const wantAll = () => { for (const [id, k] of Object.entries(load().rooms)) if (k.off) know(id); };
