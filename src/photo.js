// Measuring something in a photo that was already taken: pick it, put two ends on the edges, read the length.
// Used by the ruler and by the rooms. The geometry is in flat.js.
import { fromKnown, fromShot, goesRound, metaIn, shotOf } from './flat.js';
import { formatLength, formatTolerance, INCH } from './units.js';
import { listPhotos } from './store.js';

const LONGEST = 4096; // pixels kept of a photo's longer side
const OUT = 48; // how far a grip sits from its mark, so the finger stays off the edge being marked
const system = () => { try { return JSON.parse(localStorage.getItem('settings') ?? '{}').system ?? 'imperial'; } catch { return 'imperial'; } };
const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const KINDS = { door: ['Door', '', 80], paper: ['Sheet of paper', 8.5, 11], other: ['Something else', '', ''] };

let last = null; // the photo used before, with what is known in it, so a second gap in it takes one step less

/** A saved ruler photo without the ruler, turned upright; or any picture file. */
async function load(source) {
  const saved = source.meta && source.clean, file = saved ? source.clean : source;
  const meta = saved ? source.meta : await metaIn(file).catch(() => null);
  const picture = await createImageBitmap(file), [x, y] = saved ? meta.up ?? [0, 1] : [0, 1];
  const k = Math.min(1, LONGEST / Math.max(picture.width, picture.height)), w = Math.round(picture.width * k), h = Math.round(picture.height * k);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = x ? [h, w] : [w, h];
  const pen = canvas.getContext('2d');
  pen.translate(canvas.width / 2, canvas.height / 2);
  pen.rotate(x ? -x * Math.PI / 2 : y > 0 ? 0 : Math.PI);
  pen.drawImage(picture, -w / 2, -h / 2, w, h);
  picture.close();
  return { canvas, shot: shotOf(meta), known: null, corners: null, ends: null, slips: { corners: [], ends: [] } };
}

/**
 * Opens over the page. `what` is what gets measured, such as 'the wall between the closet and the door';
 * `use` is the button that takes the length, `photo` a saved ruler photo to start with, and `door` the size of a door
 * on the same wall, { name, w, h, real } in inches, if the app has one; `real` once someone has measured it.
 * Resolves with { length, tolerance } in metres, or null if the person leaves.
 */
export function measureInPhoto({ what = '', use = 'Done', photo = null, door = null } = {}) {
  const box = document.createElement('dialog'), metric = system() === 'metric', unit = metric ? 0.01 : INCH;
  const KNOWN = door ? { ...KINDS, door: [door.name, door.w, door.h] } : KINDS;
  box.className = 'in-photo';
  box.innerHTML = `<div class="ip-head"><button data-a="back" aria-label="Back">${icon('M15 5l-7 7 7 7')}</button><p role="status"></p></div>
    <div class="ip-area"><svg class="ip-lines" aria-hidden="true"></svg><canvas class="ip-loupe" width="264" height="264" hidden></canvas>
      <div class="ip-zoom"><button data-a="closer" aria-label="Zoom in">${icon('M12 5v14M5 12h14')}</button><button data-a="farther" aria-label="Zoom out">${icon('M5 12h14')}</button></div></div>
    <div class="ip-choose"></div><div class="ip-foot"></div><input type="file" accept="image/*" hidden>`;
  document.body.append(box);
  const $ = (q) => box.querySelector(q), area = $('.ip-area'), foot = $('.ip-foot'), loupe = $('.ip-loupe');
  let now = null, stage = 'choose', kind = 'door', size = ['', ''], view = { k: 1, x: 0, y: 0 }, touched = false, result = null, urls = [], grips = [];

  return new Promise((resolve) => {
    const finish = (value) => { watch.disconnect(); urls.forEach((u) => URL.revokeObjectURL(u)); box.close(); box.remove(); resolve(value); };
    const say = (text) => { $('.ip-head p').textContent = text; };

    // ---- choosing a photo ----
    async function choose(problem = '') {
      stage = 'choose'; box.dataset.stage = stage; foot.replaceChildren(); clear();
      say(what ? `Measure ${what} in a photo` : 'Measure in a photo');
      const list = $('.ip-choose');
      list.innerHTML = `<p class="ip-oops" role="alert"></p><button class="ip-go" data-a="pick">Choose a photo</button>${last ? '<button data-a="same">Same photo as before</button>' : ''}
        <p>Photos saved with this app’s camera ruler are easiest. In any other photo, you’ll first mark something on the same wall whose size you know, like a door.</p><div class="ip-saved"></div>`;
      list.querySelector('.ip-oops').textContent = problem;
      const saved = (await listPhotos().catch(() => [])).filter((p) => p.clean && shotOf(p.meta));
      if (stage !== 'choose' || !saved.length) return;
      const row = list.querySelector('.ip-saved');
      row.innerHTML = '<h3>Taken with the ruler</h3>';
      row.append(...saved.slice(0, 24).map((p, i) => {
        const b = document.createElement('button'), img = document.createElement('img'), url = URL.createObjectURL(p.image);
        urls.push(url); img.src = url; img.loading = 'lazy'; img.alt = `Saved photo ${i + 1}`;
        b.append(img); b.onclick = () => open(p);
        return b;
      }));
    }
    async function open(source) {
      say('Opening…');
      try { now = await load(source); } catch (e) { console.warn(e); return choose('This photo can’t be opened here. A screenshot of it will work.'); }
      last = now; start();
    }
    function start() { area.querySelector('.ip-pic')?.remove(); now.canvas.className = 'ip-pic'; area.prepend(now.canvas); touched = false; now.shot || now.known ? ends() : corners(); }

    // ---- marking ----
    const marks = () => (stage === 'corners' ? now.corners : now.ends);
    const middleOf = (list) => [0, 1].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);
    const at = ([x, y]) => [x * now.canvas.width * view.k + view.x, y * now.canvas.height * view.k + view.y];
    const slip = () => [now.canvas.width, now.canvas.height].map((n) => Math.max(1.2, 0.8 / view.k) / n); // how well a mark can be placed: by the photo, and by eye at this zoom
    const slipsOf = (which, n) => Array.from({ length: n }, (_, i) => now.slips[which][i] ?? slip()); // as well as each was placed when it was
    function fit() { const w = area.clientWidth, h = area.clientHeight, k = Math.min(w / now.canvas.width, h / now.canvas.height); view = { k, x: (w - now.canvas.width * k) / 2, y: (h - now.canvas.height * k) / 2 }; }
    function zoom(by, [x, y] = at(middleOf(marks()))) {
      const least = Math.min(area.clientWidth / now.canvas.width, area.clientHeight / now.canvas.height), k = Math.max(least, Math.min(Math.max(4, least * 12), view.k * by)), r = k / view.k;
      view = { k, x: x - (x - view.x) * r, y: y - (y - view.y) * r }; touched = true; keepNear(); draw();
    }
    /** The photo can be moved until its edge is in the middle, so that marks at its edge can be reached. */
    function keepNear() { for (const [key, n, m] of [['x', now.canvas.width, area.clientWidth], ['y', now.canvas.height, area.clientHeight]]) view[key] = Math.max(m / 2 - n * view.k, Math.min(m / 2, view[key])); }
    function clear() { grips.forEach((g) => g.remove()); grips = []; $('.ip-lines').replaceChildren(); area.querySelector('.ip-pic')?.remove(); }

    function setGrips(names) {
      grips.forEach((g) => g.remove());
      grips = names.map((name, i) => {
        const g = document.createElement('button'); g.className = 'ip-grip'; g.setAttribute('aria-label', name);
        g.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); fine(); move(i, d.map((v) => v * (e.shiftKey ? 10 : 1))); } };
        area.append(g); return g;
      });
    }
    function move(i, by) { now.slips[stage][i] = slip(); marks()[i] = marks()[i].map((v, k) => Math.max(0, Math.min(1, v + by[k] / view.k / [now.canvas.width, now.canvas.height][k]))); work(); }

    function draw() {
      if (stage === 'choose') return;
      Object.assign(now.canvas.style, { width: `${now.canvas.width * view.k}px`, height: `${now.canvas.height * view.k}px`, transform: `translate(${view.x}px, ${view.y}px)` });
      const p = marks().map(at), c = middleOf(p), w = area.clientWidth, h = area.clientHeight;
      p.forEach((q, i) => {
        const d = [q[0] - c[0], q[1] - c[1]], l = Math.hypot(...d) || 1, away = p.length === 4 ? [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]][i] : l > 1 ? d.map((v) => v / l) : [i ? 1 : -1, 0]; // corners keep their side, so their grips never meet
        // Straight outwards, or as near to it as stays in view and clear of the zoom buttons.
        const spots = [0, 45, -45, 90, -90, 135, -135, 180].map((a) => { const s = Math.sin(a * Math.PI / 180), o = Math.cos(a * Math.PI / 180); return [q[0] + (away[0] * o - away[1] * s) * OUT, q[1] + (away[0] * s + away[1] * o) * OUT]; });
        const g = spots.find(([x, y]) => x > 24 && y > 24 && x < w - 24 && y < h - 24 && !(x > w - 90 && y > h - 146)) ?? spots[0];
        grips[i].style.left = `${g[0]}px`; grips[i].style.top = `${g[1]}px`; grips[i].spot = g;
      });
      const path = (d) => `<path class="ip-under" d="${d}"/><path d="${d}"/>`, to = (q) => q.map((v) => v.toFixed(1)).join(' ');
      let lines = p.map((q, i) => `<path class="ip-thin" d="M${to(q)}L${to(grips[i].spot)}"/>`).join('');
      if (p.length === 4) lines += path(`M${p.map(to).join('L')}Z`);
      else {
        const l = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) || 1, n = [-(p[1][1] - p[0][1]) / l * 22, (p[1][0] - p[0][0]) / l * 22];
        lines += path(`M${to(p[0])}L${to(p[1])}${p.map((q) => `M${to([q[0] - n[0], q[1] - n[1]])}L${to([q[0] + n[0], q[1] + n[1]])}`).join('')}`);
      }
      $('.ip-lines').innerHTML = lines;
    }

    function corners() {
      stage = 'corners'; box.dataset.stage = stage; touched = false;
      now.corners ??= [[0.35, 0.3], [0.65, 0.3], [0.65, 0.7], [0.35, 0.7]];
      say('Drag the four corners onto something flat on the same wall whose size you know');
      foot.innerHTML = `<div class="ip-kinds">${Object.entries(KNOWN).map(([k, [name]]) => `<button data-kind="${k}">${name}</button>`).join('')}</div>
        <div class="ip-size"><label>Width <input inputmode="decimal" autocomplete="off"></label><b>×</b><label>Height <input inputmode="decimal" autocomplete="off"></label><span>${metric ? 'cm' : 'inches'}</span></div><p class="ip-note"></p>
        <p class="ip-oops" role="alert"></p><button class="ip-go" data-a="next">Next</button>`;
      if (!size[0] && !size[1]) pickKind(kind); else showSize();
      foot.querySelectorAll('input').forEach((f, i) => { f.oninput = () => { size[i] = f.value; fine(); }; });
      setGrips(['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner']); fit(); work();
    }
    function pickKind(k) { kind = k; size = KNOWN[k].slice(1).map((v) => (v === '' ? '' : String(metric ? Math.round(v * 25.4) / 10 : v))); showSize(); }
    function showSize() { foot.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === kind)); foot.querySelectorAll('.ip-size input').forEach((f, i) => { f.value = size[i]; }); foot.querySelector('.ip-note').textContent = door && kind === 'door' ? (door.real ? 'This size is from your room, without the trim. Change it if it’s different.' : 'This width is only the app’s guess. Type the real one, without the trim.') : ''; }
    /** "29 1/2", "29½" and "29.5" are the same; a comma works too. Nothing sensible is 0. */
    const number = (text) => {
      const t = String(text).trim().replace(',', '.').replace(/\s*([½¼¾⅛⅜⅝⅞])/, (_, c) => ` ${{ '½': '1/2', '¼': '1/4', '¾': '3/4', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' }[c]}`).replace(/["″]$/, '').trim(), m = t.match(/^(?:(\d*\.?\d+|\d+\.)(?:\s+|$))?(?:(\d+)\/([1-9]\d*))?$/);
      return m && t ? Number(m[1] ?? 0) + (m[2] ? m[2] / m[3] : 0) : 0;
    };
    function next() {
      let [w, h] = size.map((v) => number(v) * unit);
      const oops = (text) => { foot.querySelector('.ip-oops').textContent = text; };
      if (!goesRound(now.corners.map(([x, y]) => [x, y]))) return oops('The corners cross each other. Put each one on its own corner.');
      if (!(w > 0 && h > 0)) return oops(`Type its ${w > 0 ? 'height' : 'width'} first.`);
      const p = now.corners.map(([x, y]) => [x * now.canvas.width, y * now.canvas.height]), side = (i, j) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
      if (kind === 'paper' && (side(0, 1) + side(3, 2) > side(0, 3) + side(1, 2)) !== w > h) [w, h] = [h, w]; // it hangs sideways
      now.known = { w, h }; ends();
    }

    function ends() {
      stage = 'ends'; box.dataset.stage = stage; touched = false;
      now.ends ??= [[0.38, 0.5], [0.62, 0.5]];
      say(`Drag the two ends to the edges of ${what || 'what you want to measure'}`);
      foot.innerHTML = `<p class="ip-length"><b></b> <small></small></p><p class="ip-note"></p><button class="ip-go" data-a="use"></button><button data-a="known">${now.known ? 'Change the known size' : 'Use something I know the size of'}</button>`;
      foot.querySelector('.ip-go').textContent = use;
      setGrips(['One end', 'Other end']); fit(); work();
    }
    const fine = () => { const p = foot.querySelector('.ip-oops'); if (p) p.textContent = ''; };
    /** Works out the length after anything has moved. */
    function work() {
      if (stage === 'ends') {
        const measure = now.known ? fromKnown(now.corners, now.known.w, now.known.h) : fromShot(now.shot);
        result = measure?.(...now.ends, slipsOf('ends', 2), slipsOf('corners', 4)) ?? null;
        foot.querySelector('b').textContent = result ? formatLength(result.length, metric ? 'metric' : 'imperial') : 'Can’t tell';
        foot.querySelector('small').textContent = result ? formatTolerance(result.tolerance, metric ? 'metric' : 'imperial') : '';
        if (!held) foot.querySelector('.ip-note').textContent = !result ? (now.known ? 'Put both ends on the same wall as what you marked.' : 'Too little to go by here. Use something you know the size of.')
          : result.unsure ? 'Things nearer and farther meet here, so this may be off. To be sure, use something you know the size of on this wall.'
          : result.tolerance > 0.02 * result.length && view.k < 2 && !down.size ? 'Zoom in with + to place the ends more exactly.' : now.known ? 'This is right only on the same wall as what you marked.' : '';
        foot.querySelector('.ip-go').disabled = !result;
      }
      draw();
    }

    // ---- fingers, mouse and wheel ----
    const down = new Map(); let held = null, pinch = null;
    const spot = (e) => { const r = area.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const two = () => { const [a, b] = [...down.values()]; return { gap: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; };
    function look() {
      const g = loupe.getContext('2d'), p = marks()[held.index], [x, y] = at(p), k = Math.max(view.k * 3, 0.6), n = 132 / k;
      loupe.hidden = false; loupe.classList.toggle('ip-right', x < area.clientWidth / 2 && y < 190);
      g.fillStyle = '#000'; g.fillRect(0, 0, 264, 264); g.drawImage(now.canvas, p[0] * now.canvas.width - n / 2, p[1] * now.canvas.height - n / 2, n, n, 0, 0, 264, 264);
      for (const [color, width] of [['#000a', 5], ['#ffdb40', 2]]) { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.moveTo(132, 60); g.lineTo(132, 204); g.moveTo(60, 132); g.lineTo(204, 132); g.stroke(); }
    }
    area.onpointerdown = (e) => {
      if (stage === 'choose' || e.target.closest('.ip-zoom')) return;
      area.setPointerCapture(e.pointerId); const s = spot(e); down.set(e.pointerId, s);
      if (down.size === 2) { held = null; loupe.hidden = true; pinch = two(); return; }
      if (down.size > 2) return;
      const closest = (list, within) => { const far = list.map((q) => Math.hypot(q[0] - s[0], q[1] - s[1])), n = far.indexOf(Math.min(...far)); return far[n] < within ? n : -1; };
      const grip = closest(grips.map((g) => g.spot), 32), index = grip < 0 ? closest(marks().map(at), 32) : grip;
      held = index < 0 ? { view: { ...view }, s } : { index, s, time: e.timeStamp };
      if (held.time) look();
    };
    area.onpointermove = (e) => {
      if (!down.has(e.pointerId)) return;
      const s = spot(e); down.set(e.pointerId, s);
      if (pinch && down.size === 2) { const t = two(); view.x += t.middle[0] - pinch.middle[0]; view.y += t.middle[1] - pinch.middle[1]; zoom(t.gap / pinch.gap, t.middle); pinch = t; return; }
      if (!held) return;
      const by = [s[0] - held.s[0], s[1] - held.s[1]];
      if (held.time) {
        // A slow finger moves the mark a third as far as it goes, so the last pixel can be hit.
        const speed = Math.hypot(...by) / Math.max(1, e.timeStamp - held.time), k = Math.min(1, Math.max(0.33, speed / 0.12));
        held.s = s; held.time = e.timeStamp; move(held.index, by.map((v) => v * k)); look();
      } else { view = { ...held.view, x: held.view.x + by[0], y: held.view.y + by[1] }; touched = true; keepNear(); draw(); }
    };
    area.onpointerup = area.onpointercancel = (e) => { down.delete(e.pointerId); held = null; pinch = null; loupe.hidden = true; if (stage !== 'choose') { fine(); work(); } };
    area.addEventListener('wheel', (e) => { if (stage === 'choose') return; e.preventDefault(); zoom(Math.exp(-e.deltaY / 400), spot(e)); work(); }, { passive: false });
    const watch = new ResizeObserver(() => { if (stage === 'choose' || held) return; if (touched) keepNear(); else fit(); work(); }); watch.observe(area);

    const back = () => {
      if (stage === 'choose') return finish(null);
      if (stage === 'ends' && now.known) return corners();
      if (stage === 'corners' && now.shot) { now.known = null; return ends(); }
      return photo ? finish(null) : choose();
    };
    const actions = { back, pick: () => $('input[type=file]').click(), same: () => { now = last; start(); }, closer: () => { zoom(1.6); work(); }, farther: () => { zoom(1 / 1.6); work(); }, next, known: corners, use: () => finish(result && { length: result.length, tolerance: result.tolerance }) };
    box.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button'); if (b?.dataset.kind) { pickKind(b.dataset.kind); fine(); } else if (b?.dataset.a) actions[b.dataset.a](); });
    box.addEventListener('cancel', (e) => { if (e.target !== box) return; e.preventDefault(); back(); });
    box.addEventListener('close', () => { if (box.isConnected) finish(null); }); // Android closes it after a second "back" whatever we say
    $('input[type=file]').onchange = (e) => { const [file] = e.target.files; e.target.value = ''; if (file) open(file); };
    box.showModal();
    if (photo) open(photo); else choose();
  });
}
