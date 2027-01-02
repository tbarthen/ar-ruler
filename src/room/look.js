// Measuring the room in photos of it. The app finds out by itself where a photo was taken and lays a tape over what the
// person taps; they drag its ends where they belong, or take it as it is. How far they go is up to them: whatever they
// leave alone keeps the app's estimate. The geometry is in sight.js; what a size does to the room is up to the caller.
import { ITEMS, OPENINGS, wallLength, onWall, tallKnown, trimOf, TV_LOW, INWARD } from './plan.js';
import { bareWalls } from './walls.js';
import { entered, say } from './sizes.js';
import { above, cornersOf, edgeNear, feetOf, findDoor, findPiece, focal, fromOpening, grows, hit, linesIn, onLevel, onWallAt, placedAt } from './sight.js';
import { load } from '../photo.js';
import { icon, Pane, PANE } from '../pane.js';

const ROUGH = 400, FINE = 1000, LOOSE = ['lamp', 'plant', 'petbed'], esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), dot2 = (a, b) => a[0] * b[0] + a[1] * b[1], clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const word = (o) => (o.kind === 'blocked' ? 'unused door' : o.kind), pieceName = (k) => ITEMS[k].name.replace(' on the wall', '').replace(/ and chairs?$/, ''), low = (t) => t.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase());

/** What the camera wrote about its lens in a JPEG: millimetres as on 35 mm film, or null. */
export async function lensOf(file) {
  try {
    const v = new DataView(await file.slice(0, 200000).arrayBuffer()); if (v.getUint16(0) !== 0xffd8) return null;
    for (let at = 2; at + 10 < v.byteLength && v.getUint8(at) === 0xff && v.getUint8(at + 1) !== 0xda; at += 2 + v.getUint16(at + 2)) {
      if (v.getUint8(at + 1) !== 0xe1 || v.getUint32(at + 4) !== 0x45786966) continue;
      const t = at + 10, le = v.getUint16(t) === 0x4949, find = (dir, tag) => { for (let i = 0, n = v.getUint16(dir, le); i < n; i++) if (v.getUint16(dir + 2 + i * 12, le) === tag) return dir + 10 + i * 12; return 0; };
      const sub = find(t + v.getUint32(t + 4, le), 0x8769), mm = sub && find(t + v.getUint32(sub, le), 0xa405), n = mm ? v.getUint16(mm, le) : 0; return n >= 10 && n <= 300 ? n : null;
    }
  } catch { /* no picture, or one cut short */ }
  return null;
}

/**
 * Opens over the page. `api` ties it to the room:
 *   room()                    the room as it is now
 *   photos(), keep(list)      the photos used before, [{ file, corners, of, notes, boxes }], on this device only
 *   piece(id, size), add(kind, size)   a piece's sizes { w, d, h, top } that were just measured; `add` gives its id
 *   opening(id, { at, width, top, bottom }), width(id, inches), bare(wall, n, size), side('w' | 'd' | 'h', size)   likewise; `width` is one typed in
 *   find(blob)                pieces somebody else recognized: [{ kind, box: [x0, y0, x1, y1] }] from 0 to 1, or null if nobody can
 * Resolves with how many things were measured.
 */
export function measureRoom(api, { phone = false } = {}) {
  const box = document.createElement('dialog'); box.className = 'in-photo in-room';
  box.innerHTML = `<div class="ip-head"><button data-a="back" aria-label="Back">${icon('M15 5l-7 7 7 7')}</button><p role="status"></p></div><div class="ip-area">${PANE}</div><div class="ip-choose"></div><div class="ip-foot"></div><input id="lookPick" type="file" accept="image/*" hidden><input id="lookTake" type="file" accept="image/*" capture="environment" hidden>`;
  document.body.append(box);
  const $ = (q) => box.querySelector(q), foot = $('.ip-foot'), say_ = (text) => { $('.ip-head p').textContent = text; }, room = () => api.room();
  let shots = [], now = null, stage = 'choose', target = null, step = 0, tapped = null, count = 0, urls = [], busy = false;

  return new Promise((resolve) => {
    const finish = () => { pane.close(); urls.forEach((u) => URL.revokeObjectURL(u)); box.close(); box.remove(); resolve(count); };
    const px = ([x, y]) => [x * now.canvas.width, y * now.canvas.height], unit = ([x, y]) => [x / now.canvas.width, y / now.canvas.height];
    const reference = () => room().openings.find((o) => o.id === now?.of), store = () => { api.keep(shots.map(({ file, corners, of, notes, boxes }) => ({ file, corners, of, notes, boxes }))); };
    const go = (name) => { stage = name; box.dataset.stage = name; };
    const inView = (p, slack = 0.01) => { const s = p && now.cam.see(p); if (!s) return false; const [x, y] = unit(s); return x > -slack && y > -slack && x < 1 + slack && y < 1 + slack; };

    // ---- choosing a photo ----
    function choose(problem = '') {
      go('choose'); now = null; pane.show(null); foot.replaceChildren(); say_('Measure from photos'); const doors = room().openings.length;
      $('.ip-choose').innerHTML = `<p class="ip-oops" role="alert">${esc(problem)}</p>${doors ? `<p>Stand back and take a photo that shows <b>a whole door, closet or window</b> and what you want to measure. The app lays a tape over whatever you tap.</p>${phone ? '<button class="ip-go" data-a="take">Take a photo</button><button data-a="pick">Choose a photo</button>' : '<button class="ip-go" data-a="pick">Choose a photo</button>'}` : '<p>The app finds its way in a photo by a door, closet or window, and this room has none yet. Add one under <b>Rearrange</b> first.</p>'}<div class="ip-saved"></div>`;
      if (!shots.length || !doors) return; const row = $('.ip-saved'); row.innerHTML = '<h3>Go on with a photo</h3>';
      row.append(...shots.map((s, i) => { const b = document.createElement('button'), img = document.createElement('img'), url = URL.createObjectURL(s.file); urls.push(url); img.src = url; img.alt = `Photo ${i + 1} of this room`; b.append(img); b.onclick = () => open(s); return b; }));
    }
    async function open(source) {
      if (busy) return; busy = true; say_('Opening…');
      try {
        const file = source.file ?? source, { canvas } = await load(file), mm = await lensOf(file), across = canvas.height > canvas.width ? 0.75 : 1;
        const read = (wide) => { const k = Math.min(1, wide * across / canvas.width), c = Object.assign(document.createElement('canvas'), { width: Math.round(canvas.width * k), height: Math.round(canvas.height * k) }), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, c.width, c.height); return linesIn(g.getImageData(0, 0, c.width, c.height)); };
        now = source.file ? source : { file, corners: null, of: null, notes: [], boxes: [] };
        Object.assign(now, { canvas, lines: read(ROUGH), fine: read(FINE), photo: { w: canvas.width, h: canvas.height, f: focal(canvas.width, canvas.height, mm), sure: !!mm }, found: [], at: 0 });
      } catch (e) { console.warn(e); return choose('This photo can’t be opened here. A screenshot of it will work.'); } finally { busy = false; }
      go('door'); pane.show(now.canvas); if (now.corners && reference() && settle()) browse(); else door();
    }

    // ---- where it was taken: they tap a door, and the app finds the rest ----
    function door(problem = '') {
      go('door'); target = null; pane.setGrips([]); pane.fit(); const kinds = [...new Set(room().openings.map(word))];
      say_(`Tap ${kinds.length > 1 ? `a ${kinds.slice(0, -1).join(', ')} or ${kinds.at(-1)}` : `the ${kinds[0]}`} in the photo`);
      foot.innerHTML = `<p class="ip-note">${problem || 'Pick one you can see all of, or nearly.'}</p>`; pane.draw();
    }
    async function lookFrom(place) {
      busy = true; say_('Finding your room in the photo…'); foot.innerHTML = '<p class="ip-note">One moment.</p>'; await new Promise((done) => { setTimeout(done, 60); });
      now.found = findDoor(now.lines, now.fine, room(), now.photo, px(place)); now.at = 0; busy = false;
      if (now.found.length && take(0)) return place_();
      // Nothing fits: the corners start round the tap, and the person puts them right.
      now.of = room().openings.find((o) => o.kind !== 'window')?.id ?? room().openings[0].id; const s = 0.12; now.corners = [[-s, -2 * s], [s, -2 * s], [s, 2 * s], [-s, 2 * s]].map(([x, y]) => [clamp(place[0] + x, 0.02, 0.98), clamp(place[1] + y, 0.02, 0.98)]); settle(); place_('The app couldn’t tell where this was taken. Drag the four corners onto it.');
    }
    /** One of the spots the app found, with the tapped door's corners set on the lines there. */
    function take(n) { const f = now.found[now.at = n]; now.of = f.opening.id; now.corners = f.corners.map(unit); return settle(); }
    /** The camera, from the corners of the door as they are marked now. What was found before moves along with the door. */
    function settle() {
      const o = reference(), was = now.mid, got = o && fromOpening(room(), o, now.corners.map(px), now.photo); if (!got || got.off > 0.05 * now.canvas.width) { now.cam = null; return false; }
      now.cam = got.camera; now.mid = onWall(room(), o.wall, o.at + o.width / 2); if (was) for (const b of now.boxes) { b.p.x += now.mid[0] - was[0]; b.p.y += now.mid[1] - was[1]; } return true;
    }
    function place_(problem = '') {
      go('place'); target = null; const o = reference(), all = room().openings, name = word(o), trust = () => { const q = reference(); foot.querySelector('.ip-trust').textContent = q.taped === q.width ? 'You measured this width, so sizes in this photo can be trusted.' : `~${Math.round(q.width)}″ is an estimate. Every size in this photo is worked out from it, so type the real width if you know it.`; }; pane.setGrips(['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner']);
      say_(problem ? `Mark the ${name}` : `Do the lines fit the ${name}?`);
      foot.innerHTML = `<p class="ip-note">${problem || 'If they’re off, drag the corners onto its edges, inside the trim.'}</p>${all.length > 1 ? `<div class="ip-kinds ip-wrap">${all.map((q) => `<button data-of="${esc(q.id)}" aria-pressed="${q === o}">${esc(all.filter((r) => r.kind === q.kind).length > 1 ? `${OPENINGS[q.kind]}, ${say(q.width, q.taped === q.width)}` : OPENINGS[q.kind])}</button>`).join('')}</div>` : ''}
        <label class="ip-width">Its width <input inputmode="decimal" autocomplete="off" value="${Math.round(o.width * 100) / 100}"> inches</label><p class="ip-note ip-trust"></p>
        <button class="ip-go" data-a="fits">They fit</button>${now.found.length > 1 && !problem ? '<button data-a="other">No, try another spot</button>' : ''}`;
      foot.querySelector('input').onchange = (e) => { const w = Number(e.target.value.trim().replace(',', '.').replace(/["″]$/, '')); if (w >= 10 && w <= 240 && Math.abs(w - o.width) > 0.01) { api.width(o.id, w); settle(); trust(); pane.draw(); } e.target.value = Math.round(reference().width * 100) / 100; }; // only the words change: a new button under the finger would swallow the tap
      trust();
      pane.draw();
    }
    function other() { take((now.at + 1) % now.found.length); place_(); }
    function fits() {
      const typed = foot.querySelector('input'); if (document.activeElement === typed) typed.blur(); // takes a width that was just typed
      if (!settle()) { foot.querySelector('.ip-note').textContent = 'These corners don’t make a door seen from inside this room. Put each one on its own corner.'; return; }
      if (!shots.includes(now)) shots = [now, ...shots].slice(0, 6); store(); browse();
    }

    // ---- what to measure ----
    function browse(told = '') {
      go('browse'); target = null; pane.setGrips([]); pane.fit(); say_('Tap what you want to measure');
      const guesses = now.boxes.filter((b) => !b.done).length;
      foot.innerHTML = `<p class="ip-note" role="status">${told ? esc(told) : guesses ? 'These are the app’s estimates. Tap one to check it.' : 'A piece of furniture, a door, or a bare wall. The rest keeps its estimate.'}</p>${guesses ? '<button class="ip-go" data-a="useAll">Use these estimates</button>' : count ? '<button class="ip-go" data-a="done">Done</button>' : ''}${api.find && !now.boxes.length ? `<button data-a="find">${icon('M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800z')}Let Claude find the furniture</button>` : ''}<div class="two"><button data-a="another">Another photo</button><button data-a="place">Adjust the ${word(reference())}</button></div>`;
      pane.draw();
    }
    const boxAt = (p) => now.boxes.map((b) => { const c = [...feetOf(b.p).map((q) => [...q, 0]), ...feetOf(b.p).map((q) => [...q, b.p.h])].map((q) => now.cam.see(q)); if (c.some((q) => !q)) return null; const x = c.map((q) => q[0]), y = c.map((q) => q[1]), r = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; return p[0] > r[0] && p[0] < r[2] && p[1] > r[1] && p[1] < r[3] ? { b, size: (r[2] - r[0]) * (r[3] - r[1]) } : null; }).filter(Boolean).sort((a, b) => a.size - b.size)[0]?.b;
    function what(place) {
      const r = room(), p = px(place), known = boxAt(p); tapped = place; if (known) return measurePiece(known.kind, known.id, known);
      const spot = hit(now.cam, p, r), o = spot && spot.wall !== undefined && r.openings.find((q) => q.wall === spot.wall && spot.along > q.at && spot.along < q.at + q.width && spot.up < q.top && spot.up > q.bottom);
      const all = [...r.items, ...(r.aside ?? [])].filter((i) => !i.style), pieces = all.filter((i, n) => i.kind !== 'nightstand' || all.findIndex((q) => q.kind === 'nightstand') === n).sort((a, b) => !!a.real - !!b.real), wall = [];
      if (spot?.wall !== undefined && !o) {
        const L = wallLength(r, spot.wall), at = (s, z) => [...onWall(r, spot.wall, s), z], b = bareWalls(r, spot.wall).find((q) => spot.along > q.from - trimOf(r) && spot.along < q.to + trimOf(r) && q.size > 1);
        if (b) wall.push(['bare', `${b.wall}.${b.n}`, 'The bare wall here']); if (inView(at(0, r.size.h - 6), 0.02) && inView(at(L, r.size.h - 6), 0.02)) wall.push(['side', spot.wall, 'This whole wall']); if (inView(at(spot.along, r.size.h), 0.02) && inView(at(spot.along, 0), 0.02)) wall.push(['height', `${spot.wall}.${spot.along}`, 'Ceiling height']);
      }
      go('what'); say_('What did you tap?'); const b = (kind, id, text) => `<button data-t="${kind}" data-id="${esc(id)}">${esc(text)}</button>`;
      foot.innerHTML = `<div class="ip-kinds ip-wrap">${o ? b('hole', o.id, `The ${word(o)}`) : ''}${pieces.map((i) => b('piece', i.id, all.filter((q) => q.kind === i.kind).length > 1 && i.kind !== 'nightstand' ? `${pieceName(i.kind)}, ${say(i.w, entered(i, 'w'))}` : pieceName(i.kind))).join('')}${wall.map((w) => b(...w)).join('')}<button data-a="more">Something else</button></div>`; pane.draw();
    }
    function more() {
      const has = new Set([...room().items, ...(room().aside ?? [])].map((i) => i.kind)); say_('What is it?');
      foot.innerHTML = `<div class="ip-kinds ip-wrap">${Object.keys(ITEMS).filter((k) => k !== 'bed' || !has.has('bed')).map((k) => `<button data-t="new" data-id="${k}">${esc(pieceName(k))}</button>`).join('')}</div>`;
    }

    // ---- the tape. A target has steps, each with the two ends of a tape in the room and which of them can be dragged. ----
    function measurePiece(kind, id, known) {
      const r = room(), item = [...r.items, ...(r.aside ?? [])].find((i) => i.id === id), guess = item ?? ITEMS[kind], p = px(tapped ?? [0.5, 0.5]), size = { w: guess.w, d: guess.d, h: guess.h };
      if (kind === 'tv') { const s = hit(now.cam, p, r); if (s?.wall === undefined) return browse('Tap the middle of the TV.'); return start(rect({ name: 'TV', wall: s.wall, a: s.along - size.w / 2, b: s.along + size.w / 2, z0: s.up - size.h / 2, z1: s.up + size.h / 2, keys: ['w', 'h'], item, save: (q) => piece(kind, id, { w: Math.round(q.b - q.a), h: Math.round(q.z1 - q.z0) }) })); }
      const box = known ? { ...known.p } : { ...(findPiece(now.fine, now.cam, r, p, size) ?? placedAt(now.cam, r, p, kind)) }, top = item?.top ?? 26; if (kind === 'bed') box.top = Math.min(box.top ?? top, box.h);
      const hand = (k) => !!item && item.real && entered(item, k), loose = LOOSE.includes(kind), [ix, iy] = INWARD[box.turn], n = [ix, iy], right = [-iy, ix], name = low(pieceName(kind));
      const F = () => feetOf(box), eye = now.cam.at, front = () => (F().slice(0, 2).every((q) => inView([...q, 0])) ? 0 : box.top ?? box.h), low_ = front();
      const across = () => dot2([eye[0] - box.x, eye[1] - box.y], right), side = () => (across() < 0 ? 0 : 1), back = () => F()[side() ? 2 : 3], level = () => { const z = box.top ?? box.h; return eye[2] > z + 6 ? z : 0; };
      const steps = {
        w: { ask: `How wide is the ${name}?`, ends: () => F().slice(0, 2).map((q) => [...q, low_]), grips: [0, 1], put: (i, uv) => { const q = onLevel(now.cam, uv, low_); if (!q) return; const v = [q[0] - box.x, q[1] - box.y], s = dot2(v, right), o = dot2(v, n); let [a, b] = [-box.w / 2, box.w / 2]; if (i) b = Math.max(a + 4, s); else a = Math.min(b - 4, s); box.x += right[0] * (a + b) / 2; box.y += right[1] * (a + b) / 2; box.w = Math.min(120, b - a); if (o > 3 && o < 110) box.d = o; if (loose) box.d = box.w; } },
        top: { ask: 'How high is the top of the bedding?', ends: () => { const q = F()[side()]; return [[...q, 0], [...q, box.top]]; }, grips: [1], put: (i, uv) => { const z = above(now.cam, uv, F()[side()]); if (z) { box.top = clamp(z, 10, 42); box.h = Math.max(box.h, box.top); } } },
        h: { ask: kind === 'bed' ? 'How high is the headboard?' : `How tall is the ${name}?`, ends: () => { const q = kind === 'bed' ? back() : F()[side()]; return [[...q, 0], [...q, box.h]]; }, grips: [1], put: (i, uv) => { const z = above(now.cam, uv, kind === 'bed' ? back() : F()[side()]); if (z) box.h = clamp(z, Math.max(4, box.top ?? 4), 96); } },
        d: { ask: `How ${kind === 'bed' ? 'long' : 'deep'} is the ${name}, front to back?`, ends: () => { const z = level(); return [[...F()[side()], z], [...back(), z]]; }, grips: [1], put: (i, uv) => { const q = onLevel(now.cam, uv, level()); if (!q) return; const o = dot2([q[0] - box.x, q[1] - box.y], n); if (box.d - o < 3 || box.d - o > 110) return; box.x += n[0] * o; box.y += n[1] * o; box.d -= o; } },
      };
      const seen = level() > 0 || Math.abs(across()) > box.w / 2 + 2, keys = ['w', ...(kind === 'bed' ? ['top'] : []), 'h', ...(loose ? [] : ['d'])], ask = keys.filter((k) => !hand(k) && (k !== 'd' || seen));
      if (!ask.length) return browse(`You entered the real size of the ${name} yourself, so there’s nothing to estimate.`);
      const was = item ? { ...item, top } : null, done = new Set(); // sides that were skipped keep what the room has
      start({ name, box, steps: ask.map((k) => ({ ...steps[k], key: k, was: was?.[k], value: () => box[k] })), save: (skipped) => {
        for (const k of ask) if (!skipped.has(k)) done.add(k); if (!done.size) return null; const size = Object.fromEntries([...done].map((k) => [k, Math.round(box[k])])); if (loose && size.w) size.d = size.w;
        const got = piece(kind, id, size), b = known ?? { kind, p: box }; Object.assign(b, { id: got, p: { ...box }, done: true }); if (!known) now.boxes.push(b); return got;
      } });
    }
    const piece = (kind, id, size) => { if (id) { api.piece(id, size); return id; } return api.add(kind, size); };
    /** Something flat on a wall: { wall, a, b, z0, z1 }, with `keys` of 'w', 'h', 'top' and 'bottom'. */
    function rect({ name, wall, a, b, z0, z1, keys, item, was = item, save, asks = {} }) {
      const q = { a, b, z0, z1 }, at = (s, z) => [...onWall(room(), wall, s), z], left = () => (grows(wall) ? ['a', 'b'] : ['b', 'a']), on = (uv) => onWallAt(now.cam, uv, room(), wall), mid = () => (q.a + q.b) / 2;
      const steps = {
        w: { ask: asks.w ?? `How wide is the ${name}?`, ends: () => left().map((k) => at(q[k], (Math.max(q.z0, 0) + q.z1) / 2)), grips: [0, 1], put: (i, uv) => { const s = on(uv); if (!s) return; const k = left()[i]; q[k] = k === 'a' ? Math.min(q.b - 1, s.along) : Math.max(q.a + 1, s.along); }, value: () => q.b - q.a, was: was?.w ?? was?.width },
        h: { ask: `How tall is the ${name}?`, ends: () => [at(mid(), q.z0), at(mid(), q.z1)], grips: [0, 1], put: (i, uv) => { const s = on(uv); if (s) { if (i) q.z1 = Math.max(q.z0 + 3, s.up); else q.z0 = Math.min(q.z1 - 3, s.up); } }, value: () => q.z1 - q.z0, was: was?.h },
        top: { ask: asks.top ?? `How high is the top of the ${name}?`, ends: () => [at(mid(), 0), at(mid(), q.z1)], grips: [1], put: (i, uv) => { const s = on(uv); if (s) q.z1 = Math.max(q.z0 + 3, s.up); }, value: () => q.z1, was: was?.top },
        bottom: { ask: `How high above the floor does the ${name} start?`, ends: () => [at(mid(), 0), at(mid(), q.z0)], grips: [1], put: (i, uv) => { const s = on(uv); if (s) q.z0 = clamp(s.up, 1, q.z1 - 3); }, value: () => q.z0, was: was?.bottom },
      };
      return { name, steps: keys.map((k) => ({ ...steps[k], key: k })), save: (skipped) => (keys.every((k) => skipped.has(k)) ? null : (save(q, skipped), true)) };
    }
    function measureHole(id) {
      const o = room().openings.find((q) => q.id === id), name = word(o), snap = (s, side) => edgeNear(now.fine, now.cam, room(), o.wall, s, o.bottom + 0.2 * (o.top - o.bottom), o.top - 4, { trim: side * trimOf(room()) }); if (o === reference()) return place_();
      const hand = o.taped === o.width, tall = tallKnown(o); if (hand && tall && !o.bottom) return browse(`You entered the size of the ${name} yourself, so there’s nothing to estimate.`);
      const a = hand ? o.at : snap(o.at, -1), b = hand ? o.at + o.width : snap(o.at + o.width, 1), half = (v) => Math.round(v * 2) / 2;
      start(rect({ name, wall: o.wall, a, b, z0: o.bottom, z1: o.top, was: o, keys: [...(hand ? [] : ['w']), ...(tall ? [] : ['top']), ...(o.bottom > 0 ? ['bottom'] : [])], save: (q, skipped) => api.opening(id, { ...(hand || skipped.has('w') ? {} : { at: q.a, width: half(q.b - q.a) }), ...(tall || skipped.has('top') ? {} : { top: Math.round(q.z1) }), ...(o.bottom > 0 && !skipped.has('bottom') ? { bottom: Math.round(q.z0) } : {}) }) }));
    }
    function measureBare(key) {
      const [wall, n] = key.split('.').map(Number), b = bareWalls(room(), wall)[n], up = clamp(hit(now.cam, px(tapped), room())?.up ?? 60, 12, 90), snap = (s, o, side) => (o ? edgeNear(now.fine, now.cam, room(), wall, s, up - 12, up + 16, { trim: side * trimOf(room()) }) : s);
      if (b.sure && !b.photo) return browse('You entered the real size of this wall yourself, so there’s nothing to estimate.');
      start(rect({ name: 'bare wall', wall, a: snap(b.from, b.left, -1), b: snap(b.to, b.right, 1), z0: up - 0.01, z1: up + 0.01, was: { w: b.size }, keys: ['w'], asks: { w: `How wide is the bare wall, ${b.left && b.right ? 'from trim to trim' : 'from the trim to the corner'}?` }, save: (q) => api.bare(wall, n, Math.round((q.b - q.a) * 2) / 2) }));
    }
    function measureSide(wall) {
      const r = room(), k = wall % 2 ? 'd' : 'w'; if (r.taped?.includes(k)) return browse('You entered this size yourself, so there’s nothing to estimate.');
      start(rect({ name: 'wall', wall, a: 0, b: r.size[k], z0: r.size.h - 9, z1: r.size.h - 3, was: { w: r.size[k] }, keys: ['w'], asks: { w: 'How long is this wall, corner to corner?' }, save: (q) => api.side(k, Math.round(q.b - q.a)) }));
    }
    function measureHeight(key) {
      const r = room(), [wall, s] = key.split('.', 1).concat(key.slice(key.indexOf('.') + 1)).map(Number); if (r.taped?.includes('h')) return browse('You entered the ceiling height yourself, so there’s nothing to estimate.');
      start(rect({ name: 'ceiling', wall, a: s - 1, b: s + 1, z0: 0, z1: r.size.h, was: { top: r.size.h }, keys: ['top'], asks: { top: 'How high is the ceiling?' }, save: (q) => api.side('h', Math.round(q.z1)) }));
    }

    const long = () => ['wall', 'ceiling'].includes(target.name); // said in feet
    function start(t) { target = t; t.skipped = new Set(); step = 0; tape(); }
    function tape() {
      go('tape'); const s = target.steps[step]; say_(s.ask); const names = s.grips.map((i) => (s.grips.length > 1 ? ['One end of the tape', 'Other end of the tape'][i] : 'End of the tape')); pane.setGrips(names);
      foot.innerHTML = `<p class="ip-length"><b></b></p><p class="ip-note">${s.grips.length > 1 ? 'Drag the ends to its edges if they’re off.' : 'Drag the end to its edge if it’s off.'}</p><button class="ip-go" data-a="right">Looks right</button><button data-a="skip">${s.was ? `Skip, keep ${say(s.was, false, long())}` : 'Skip this one'}</button>${target.steps.length > 1 ? `<p class="ip-steps" aria-label="Step ${step + 1} of ${target.steps.length}">${target.steps.map((_, i) => `<i class="${i === step ? 'on' : i < step ? 'past' : ''}"></i>`).join('')}</p>` : ''}`;
      const ends = s.ends().map((p) => now.cam.see(p)).filter(Boolean).map(unit); if (ends.length === 2) pane.frame(ends); rest();
    }
    function next(skip) {
      const s = target.steps[step]; if (skip) target.skipped.add(s.key); else target.skipped.delete(s.key); if (step < target.steps.length - 1) { step++; return tape(); }
      const { name, skipped, steps } = target, got = steps.filter((q) => !skipped.has(q.key)), text = `~${got.map((q) => `${Math.round(q.value())}″`).map((t, i, l) => (i < l.length - 1 ? t.replace('″', '') : t)).join(' × ')}`, ends = got[0]?.ends().map((p) => now.cam.see(p)).filter(Boolean).map(unit), about = !target.box;
      if (!target.save(skipped)) return browse('Nothing changed.');
      count++; if (about && ends.length) { now.notes = [...now.notes.filter((q) => q.name !== name || Math.hypot(q.at[0] - ends[0][0], q.at[1] - ends[0][1]) > 0.05), { name, text, at: ends[0].map((v, k) => (v + ends.at(-1)[k]) / 2) }]; }
      settle(); store(); browse(`Saved the ${name}: ${text}. Tap the next thing, or stop here.`);
    }

    // ---- furniture that Claude recognizes: only what it is and where in the photo. The sizes come from the app. ----
    async function find() {
      busy = true; say_('Claude is looking at the photo…'); foot.innerHTML = '<p class="ip-note">This can take a minute.</p>'; let got; const mine = now;
      try { got = await api.find(now.canvas); } catch (e) { busy = false; if (now === mine && stage === 'browse') browse(e.message); return; } busy = false; if (now !== mine || stage !== 'browse') return;
      const r = room(), free = [...r.items, ...(r.aside ?? [])], list = [];
      for (const { kind, box: [x0, y0, x1, y1] } of got) {
        if (kind === 'tv' || !ITEMS[kind]) continue; const i = free.findIndex((q) => q.kind === kind), item = i >= 0 ? free.splice(i, 1)[0] : null, z = item ?? ITEMS[kind], b = [...px([x0, y0]), ...px([x1, y1])];
        const p = findPiece(now.fine, now.cam, r, [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], { w: z.w, d: z.d, h: z.h }, b); if (p) list.push({ kind, id: item?.id ?? null, p: { ...p, ...(kind === 'bed' ? { top: Math.min(p.h, item?.top ?? 26) } : {}) }, done: false });
      }
      now.boxes = list; browse(list.length ? '' : 'Claude didn’t find furniture it could place. Tap a piece yourself.');
    }
    function useAll() {
      let n = 0; for (const b of now.boxes) if (!b.done) { const r = room(), item = [...r.items, ...(r.aside ?? [])].find((i) => i.id === b.id), size = Object.fromEntries(['w', 'd', 'h'].filter((k) => !item?.real || !entered(item, k)).map((k) => [k, Math.round(b.p[k])])); if (!Object.keys(size).length || (item?.real)) { b.done = true; continue; } b.id = piece(b.kind, b.id, size); b.done = true; n++; count++; }
      settle(); store(); browse(n ? `Saved ${n} estimate${n > 1 ? 's' : ''}. Tap anything to check it.` : 'Those were all measured before, so nothing changed.');
    }

    // ---- drawing ----
    const pane = new Pane($('.ip-area'), {
      marks: () => (!now?.cam && stage !== 'place' ? [] : stage === 'place' ? now.corners : stage === 'tape' ? target.steps[step].grips.map((i) => { const s = target.steps[step].ends()[i], q = now.cam.see(s); return q ? unit(q).map((v) => clamp(v, 0, 1)) : [0.5, 0.5]; }) : []),
      move: (i, to) => { if (stage === 'place') { now.corners[i] = to; settle(); } else if (stage === 'tape') { const s = target.steps[step]; s.put(s.grips[i], px(to)); } rest(); },
      rest: () => rest(), draw: (p, spots) => draw(p, spots), tap: (p) => { if (busy) return; if (stage === 'door') lookFrom(p); else if (stage === 'browse' || stage === 'what') what(p); },
    });
    function rest() { if (stage === 'tape') foot.querySelector('b').textContent = say(target.steps[step].value(), false, long()); pane.draw(); }
    function draw(p, spots) {
      if (!now) return; const to = (q) => q.map((v) => v.toFixed(1)).join(' '), scr = (q) => { const s = now.cam?.see(q); return s && pane.at(unit(s)); }, seg = (list, cls = '') => { const s = list.map(scr); return s.some((q) => !q || Math.abs(q[0]) > 9000 || Math.abs(q[1]) > 9000) ? '' : `<path class="${cls}" d="M${s.map(to).join('L')}"/>`; }, both = (l, cls = '') => seg(l, 'ip-under') + seg(l, cls);
      let out = ''; const r = room(), close = (l) => [...l, l[0]];
      if (now.cam && stage !== 'door') {
        const { h } = r.size; if (stage === 'place') for (const k of [0, 1, 2, 3]) { const L = wallLength(r, k), q = (s, z) => [...onWall(r, k, s), z]; for (const [a, b] of [[q(0, h), q(L, h)], [q(0, 0), q(L, 0)], [q(0, 0), q(0, h)]]) if (inView(a, 0.6) && inView(b, 0.6)) out += seg([a, b], 'ip-faint'); }
        if (stage !== 'tape') for (const o of r.openings) { const c = cornersOf(r, o); if (o.id === now.of && stage === 'place') out += both(close(c)); else if (c.some((q) => inView(q))) out += seg(close(c), 'ip-faint'); }
        const cube = (b, cls) => { const f = feetOf(b), top = f.map((q) => [...q, b.h]), bot = f.map((q) => [...q, 0]); return seg(close(top), cls) + seg([top[0], bot[0], bot[1], top[1]], cls); };
        if (stage === 'browse' || stage === 'what') for (const b of now.boxes) out += cube(b.p, b.done ? 'ip-done' : '');
        if (stage === 'tape') { if (target.box) out += cube(target.box, 'ip-faint'); out += ribbon(...target.steps[step].ends()); }
      }
      if (stage === 'place' && !now.cam) out += `<path class="ip-under" d="M${p.map(to).join('L')}Z"/><path d="M${p.map(to).join('L')}Z"/>`;
      out += p.map((q, i) => `<path class="ip-thin" d="M${to(q)}L${to(spots[i])}"/>`).join('');
      if (stage === 'browse' || stage === 'what') {
        const tag = ([x, y], text, done) => { const w = text.length * 7.6 + 20; return `<g class="ip-tag${done ? ' ip-ok' : ''}" transform="translate(${clamp(x, w / 2 + 4, pane.area.clientWidth - w / 2 - 4).toFixed(1)} ${clamp(y, 18, pane.area.clientHeight - 18).toFixed(1)})"><rect x="${-w / 2}" y="-14" width="${w}" height="28" rx="14"/><text>${esc(text)}</text></g>`; };
        for (const b of now.boxes) { const c = scr([...feetOf(b.p).slice(0, 2).reduce((a, q) => [a[0] + q[0] / 2, a[1] + q[1] / 2], [0, 0]), b.p.h / 2]); if (c) out += tag(c, `${b.done ? '✓ ' : ''}${pieceName(b.kind)} ${say(b.p.w, false)}`, b.done); } for (const n of now.notes) out += tag(pane.at(n.at), `✓ ${n.text}`, true);
        if (stage === 'what') { const [x, y] = pane.at(tapped); out += `<circle class="ip-under" cx="${x}" cy="${y}" r="13"/><circle cx="${x}" cy="${y}" r="13"/>`; }
      }
      pane.lines.innerHTML = out;
    }
    /** The yellow tape from one place in the room to another, with its inches, as it would hang there. */
    function ribbon(a, b) {
      const { cam } = now, d = b.map((v, i) => v - a[i]), long = Math.hypot(...d); if (long < 0.5) return ''; const u = d.map((v) => v / long), A = cam.see(a), B = cam.see(b); if (!A || !B) return '';
      // It lies the way that shows most of its face.
      const face = [[0, 0, 1], [-u[1], u[0], 0], [u[1], -u[0], 0], [1, 0, 0], [0, 1, 0]].map((n) => { const l = Math.hypot(...n), dir = n.map((v) => v / (l || 1)), q = l > 0.1 && Math.abs(dir.reduce((s, v, i) => s + v * u[i], 0)) < 0.1 && cam.see(a.map((v, i) => v + dir[i])); return q ? { dir, show: Math.abs((B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0])) } : { show: -1 }; }).sort((p, q) => q.show - p.show)[0]; if (face.show < 0) return ''; const n = face.dir;
      const perInch = Math.hypot(A[0] - B[0], A[1] - B[1]) * pane.view.k / long, wide = clamp(20 / perInch, 0.6, 9), at = (t, s) => { const q = cam.see(a.map((v, i) => v + u[i] * t + n[i] * s * wide)); return q && pane.at(unit(q)); }, to = (q) => q.map((v) => v.toFixed(1)).join(' ');
      const c = [at(0, 0), at(long, 0), at(long, 1), at(0, 1)]; if (c.some((q) => !q)) return ''; let out = `<path class="ip-tape" d="M${c.map(to).join('L')}Z"/>`; const every = perInch > 4 ? 1 : perInch > 1.6 ? 3 : 6, label = perInch > 5 ? 6 : 12; let ticks = '';
      for (let t = every; t < long; t += every) { const p = at(t, 0), q = at(t, t % 12 === 0 ? 1 : t % 6 === 0 ? 0.6 : 0.35); if (p && q) ticks += `M${to(p)}L${to(q)}`; } out += `<path class="ip-ticks" d="${ticks}"/>`;
      for (let t = label; t < long - 1; t += label) { const p = at(t, 0.62); if (p) out += `<text class="ip-num" x="${p[0].toFixed(1)}" y="${p[1].toFixed(1)}">${t % 12 ? t : `${t / 12}′`}</text>`; }
      return `${out}<path class="ip-end" d="M${to(c[0])}L${to(c[3])}M${to(c[1])}L${to(c[2])}"/>`;
    }

    const back = () => { if (busy && stage !== 'browse') return; if (stage === 'choose') finish(); else if (stage === 'tape' && step > 0) { step--; tape(); } else if (stage === 'tape' || stage === 'what') browse(); else if (stage === 'place') { if (shots.includes(now)) browse(); else door(); } else if (shots.length || stage === 'door') { busy = false; choose(); } else finish(); };
    const actions = { back, pick: () => $('#lookPick').click(), take: () => $('#lookTake').click(), fits, other, place: () => place_(), another: () => choose(), done: finish, more, right: () => next(false), skip: () => next(true), find, useAll, closer: () => { pane.zoom(1.6); rest(); }, farther: () => { pane.zoom(1 / 1.6); rest(); } };
    const kinds = { hole: measureHole, piece: (id) => { const i = [...room().items, ...(room().aside ?? [])].find((q) => q.id === id); measurePiece(i.kind, id); }, new: (k) => measurePiece(k, null), bare: measureBare, side: (w) => measureSide(+w), height: measureHeight };
    box.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (busy && d.a !== 'back') return; if (d.of) { now.of = d.of; settle(); place_(); } else if (d.t) kinds[d.t](d.id); else if (d.a) actions[d.a](); });
    box.addEventListener('cancel', (e) => { if (e.target !== box) return; e.preventDefault(); back(); });
    box.addEventListener('close', () => { if (box.isConnected) finish(); });
    for (const f of box.querySelectorAll('input[type=file]')) f.onchange = (e) => { const [file] = e.target.files; e.target.value = ''; if (file) open(file); };
    box.showModal(); Promise.resolve(api.photos()).then((l) => { shots = l ?? []; }).catch(() => {}).then(() => choose());
  });
}
