// Asking Claude from inside the app, with the person's own API key. There is no server of ours in between:
// the key is kept in this browser and goes to Anthropic only. It is never part of a room, so it can't end up in a link, a backup or Google Drive.
import { ITEMS } from './plan.js';
import { brief, choice, COLOR_RULES, LISTS, ORDER, SLOTS } from './style.js';

const KEY = 'room-ideas-claude-key', API = 'https://api.anthropic.com/v1', MODEL = 'claude-opus-5-6', PRICE = { in: 4, out: 20 }; // dollars per million tokens
export const KEYS_PAGE = 'https://platform.claude.com/keys/api-keys', BILLING_PAGE = 'https://platform.claude.com/spending/billing';
const stored = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const hasKey = () => !!stored(), keyEnd = () => stored().slice(-4), removeKey = () => localStorage.removeItem(KEY);

/** What went wrong, in words for the person. `kind`: key | credit | limit | busy | offline | other. */
export class AskError extends Error { constructor(kind, message) { super(message); this.kind = kind; } }

/** What an answer that isn't an answer means. */
export function problem(status, body) {
  const said = String(body?.error?.message ?? ''), code = body?.error?.details?.error_code;
  if (status === 401 && /^CORS/.test(said)) return new AskError('key', 'This Claude account doesn’t allow apps that run in a browser. A key from another account works.');
  if (status === 401) return new AskError('key', 'Claude didn’t accept the key. It may have been deleted or have run out. Make a new one and paste it here.');
  if (status === 402 || /credit balance/i.test(said)) return new AskError('credit', 'The API credit on this Claude account is used up. If yours comes with your Claude plan, it fills up again with your next billing month.');
  if (code === 'enforced_spend_limit_reached' || (status === 400 && /usage limits|spend limit/i.test(said))) return new AskError('limit', 'This Claude account has reached its spending limit for the month.');
  if (status === 400 && /workspace/i.test(said)) return new AskError('key', 'This key isn’t tied to one workspace. Make a new one, and under Scope pick a workspace instead of Organization.');
  if (status === 403 || status === 404) return new AskError('key', 'This key isn’t allowed to ask Claude. Make a new one and paste it here.');
  if (status === 429 || status >= 500) return new AskError('busy', 'Claude is busy right now. Wait a minute and try again.');
  return new AskError('other', 'Claude couldn’t take that question. Try it in other words, or with fewer photos.');
}

async function call(path, { key = stored(), body, signal } = {}) {
  for (let again = body ? 1 : 0; ; again--) {
    let r, data;
    try {
      r = await fetch(API + path, { method: body ? 'POST' : 'GET', signal, headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', ...(body ? { 'content-type': 'application/json', 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      data = await r.json().catch(() => null);
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      throw e.name === 'TimeoutError' ? new AskError('busy', 'Claude took too long to answer. Try again.') : new AskError('offline', 'Claude can’t be reached. Check your internet connection and try again.');
    }
    if (r.ok && data) return data;
    const p = problem(r.status, data), wait = Number(r.headers.get('retry-after')) || 2;
    if (p.kind !== 'busy' || again <= 0 || wait > 15 || r.headers.get('x-should-retry') === 'false') throw p;
    await new Promise((done) => { setTimeout(done, wait * 1000); }); signal?.throwIfAborted();
  }
}

/** Keeps a key once Claude has accepted it. Checking costs nothing. */
export async function useKey(text) {
  const key = /sk-ant-[\w-]{20,}/.exec(text)?.[0];
  if (!key) throw new AskError('key', 'That doesn’t look like a Claude key. It starts with sk-ant-');
  if (key.startsWith('sk-ant-admin')) throw new AskError('key', 'That’s an admin key, which can’t ask Claude anything. Make a normal API key.');
  await call(`/models/${MODEL}`, { key, signal: AbortSignal.timeout(20000) }); localStorage.setItem(KEY, key);
}

const MOST = { trim: 0, bedding: 3, art: 5 }, HEX = /^#?([0-9a-f]{6})$/i;
const text = { type: 'string' }, things = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
/** What Claude's answer has to look like. Always the same, so that it is quick to check. */
export const SCHEMA = things({ reply: text, ideas: { type: 'array', items: things({ name: text, why: text, layout: text, weight: { type: 'string', enum: ['keep', 'change'] }, ...Object.fromEntries(ORDER.map((k) => [k, things({ id: { type: 'string', enum: SLOTS[k].list.map((o) => o.id) }, colors: { type: 'array', items: text } })])) }) } });

const SYSTEM = `You are the interior designer inside Room Ideas, an app that shows people their own real room in 3D. You get a picture of the room as it looks in the app now, and what the person would like. They are not designers: use plain, warm, short sentences, and no ids, hex codes or technical words in anything they read.

Fill in:
- reply: answer what they said, in one to three short sentences. If they ask for something the choices below can't show, say so honestly and offer what comes closest.
- ideas: 4 clearly different ideas that each do what they asked for. If they only asked a question, give just the ideas that help, or none.
For each idea:
- name: two to four words.
- why: one sentence, at most 25 words, on what makes it work in this room.
- layout: the id of one of the layouts you are given, or "same" to leave the furniture where it is. Change it only when that helps with what they asked for.
- weight: "keep" if what is dark now stays dark and what is light stays light. "change" only if they asked for something that needs it, such as a lighter room.
- a choice for every part of the room: its id from the list, and in colors any colors of your own, as hex codes. Leave colors empty to use the choice as it is listed. Bedding takes up to three: cover, front pillows, back pillows. A picture (art) takes up to five. Trim takes none. The others take one.

What makes a good idea here:
- It could be done in a real home with things sold in shops. Balanced and personal, never generic, themed or cheap looking.
- Light, middle and dark tones are all there.
${COLOR_RULES}
- The app checks these color rules and changes a color that breaks one, so follow them yourself, and name in why only colors that you really picked.
- A patterned wall behind the bed is its own picture, so art is none there.
- What stays, stays: repeat its id.
- No building work. Never suggest adding, moving, removing or walling over a window or door. Covering one with curtains is fine.
- The app has already checked that every layout leaves room to walk and to open doors and drawers. One marked as a little tight is a few inches under what is comfortable: pick it only when it gives them what they asked for, and then say in why what is tight. Don't promise other places for the furniture; the person can move pieces themselves with Move furniture, or tap a piece and then Keep it in place to have the rest arranged around it.

The choices:
${LISTS}`;

/** Claude's answer as ideas the app can show. What it can't show is left out, whatever Claude says. `layouts`: [{ id, key }]. */
export function readAnswer(answer, layouts = []) {
  const line = (v, most) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, most), ideas = [];
  for (const i of Array.isArray(answer?.ideas) ? answer.ideas.slice(0, 6) : []) {
    const set = {};
    for (const k of ORDER) {
      const { id, colors } = i?.[k] ?? {}, o = SLOTS[k].list.find((q) => q.id === id); if (!o) continue;
      const own = o.none || !Array.isArray(colors) ? [] : colors.map((c) => HEX.exec(c)?.[1].toLowerCase()).filter(Boolean).slice(0, MOST[k] ?? 1); set[k] = [id, ...own].join('-');
    }
    if (Object.keys(set).length < 4) continue;
    if (set.feature && ['paper', 'slats'].includes(choice('feature', set.feature).kind)) set.art = 'none'; // a patterned wall is its own picture
    const layout = layouts.find((l) => l.id === i.layout)?.key; ideas.push({ name: line(i.name, 40) || 'Idea', why: line(i.why, 240), weight: i.weight === 'keep' ? 'keep' : 'change', set, ...(layout ? { layout } : {}) });
  }
  return { reply: line(answer?.reply, 700), ideas };
}

/** A picture small enough to send quickly, and large enough to see everything in it. */
async function picture(blob) {
  const image = await createImageBitmap(blob), k = Math.min(1, 1400 / Math.max(image.width, image.height)), c = new OffscreenCanvas(Math.max(1, Math.round(image.width * k)), Math.max(1, Math.round(image.height * k)));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, c.width, c.height); image.close();
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 })).arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: btoa(s) } };
}

/** Asks Claude. `photos` belong to the entries of `inspo` that have one, in order. Returns { reply, ideas, cents }. */
export async function ask({ room, photos = [], layouts = [], signal, ...about }) {
  const say = (t) => ({ type: 'text', text: t }), content = [say('My room now:'), await picture(room)];
  for (const [n, p] of photos.entries()) content.push(say(`Photo ${n + 1}, something that inspires me:`), await picture(p));
  const ways = layouts.length ? `Layouts where everything fits:\n${layouts.map((l) => `- ${l.id}: ${l.name}${l.now ? ' (how it is now)' : ''}`).join('\n')}` : 'There is no other layout to choose, so layout is "same".';
  content.push(say(`${brief({ ...about, photosAt: 'above', now: ORDER.map((k) => `${k} ${about.set[k]}`).join(', ') })}\n\n${ways}`));
  const long = AbortSignal.timeout(240000);
  const m = await call('/messages', { signal: signal ? AbortSignal.any([signal, long]) : long, body: { model: MODEL, max_tokens: 16000, fallbacks: 'default', system: SYSTEM, messages: [{ role: 'user', content }], output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } } } });
  if (m.stop_reason === 'refusal') throw new AskError('other', 'Claude would rather not answer that one. Try it in other words.');
  let got = null; if (m.stop_reason === 'end_turn') try { got = readAnswer(JSON.parse(m.content.filter((b) => b.type === 'text').at(-1).text), layouts); } catch (e) { console.warn(e); }
  if (!got || (!got.reply && !got.ideas.length)) throw new AskError('other', 'Claude’s answer didn’t come through whole. Try again.');
  return { ...got, cents: ((m.usage?.input_tokens ?? 0) * PRICE.in + (m.usage?.output_tokens ?? 0) * PRICE.out) / 1e4 };
}

// ---- what stands in a photo of the room. Claude says what and where; how large it is, the app works out itself (sight.js). ----
const KINDS = Object.keys(ITEMS).filter((k) => k !== 'tv');
export const FOUND = things({ furniture: { type: 'array', items: things({ kind: { type: 'string', enum: KINDS }, left: { type: 'integer' }, top: { type: 'integer' }, right: { type: 'integer' }, bottom: { type: 'integer' } }) } });
/** Claude's answer as [{ kind, box }] with the box from 0 to 1. What makes no sense is left out. */
export function readFound(answer) {
  const n = (v) => Math.max(0, Math.min(1, Number(v) / 1000));
  return (Array.isArray(answer?.furniture) ? answer.furniture.slice(0, 16) : []).filter((f) => KINDS.includes(f?.kind)).map((f) => ({ kind: f.kind, box: [n(f.left), n(f.top), n(f.right), n(f.bottom)] })).filter(({ box: [a, b, c, d] }) => c - a > 0.02 && d - b > 0.02);
}
/** Asks Claude which furniture is in a photo, a Blob or canvas. */
export async function findFurniture(photo) {
  const long = AbortSignal.timeout(120000), list = KINDS.map((k) => `- ${k}: ${ITEMS[k].name}`).join('\n');
  const m = await call('/messages', { signal: long, body: { model: MODEL, max_tokens: 6000, fallbacks: 'default', messages: [{ role: 'user', content: [await picture(photo), { type: 'text', text: `This is a photo of a room. List the furniture that stands in it, each piece once, as one of these kinds:\n${list}\n\nFor each piece give the box round all of it, legs included and without what lies on it, from 0 to 1000 across and down the photo. Leave out what is only seen in a mirror or picture, what is mostly hidden or cut off, and what is none of these kinds.` }] }], output_config: { effort: 'low', format: { type: 'json_schema', schema: FOUND } } } });
  if (m.stop_reason !== 'end_turn') throw new AskError('other', 'Claude couldn’t tell this time. Tap a piece yourself.');
  try { return readFound(JSON.parse(m.content.filter((b) => b.type === 'text').at(-1).text)); } catch { throw new AskError('other', 'Claude’s answer didn’t come through whole. Tap a piece yourself.'); }
}
