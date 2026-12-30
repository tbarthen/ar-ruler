// Measuring something in a photo that was already taken: pick it, put two ends on the edges, read the length.
// Used by the ruler and by the rooms. The geometry is in flat.js.
import { fromKnown, fromShot, goesRound, metaIn, shotOf } from './flat.js';
import { formatLength, formatTolerance, INCH } from './units.js';
import { listPhotos } from './store.js';
import { icon, Pane, PANE } from './pane.js';

const LONGEST = 4096; // pixels kept of a photo's longer side
const system = () => { try { return JSON.parse(localStorage.getItem('settings') ?? '{}').system ?? 'imperial'; } catch { return 'imperial'; } };
const KINDS = { door: ['Door', '', 80], paper: ['Sheet of paper', 8.5, 11], other: ['Something else', '', ''] };

let last = null; // the photo used before, with what is known in it, so a second gap in it takes one step less

/** A saved ruler photo without the ruler, turned upright; or any picture file. */
export async function load(source) {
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
    <div class="ip-area">${PANE}</div>
    <div class="ip-choose"></div><div class="ip-foot"></div><input type="file" accept="image/*" hidden>`;
  document.body.append(box);
  const $ = (q) => box.querySelector(q), area = $('.ip-area'), foot = $('.ip-foot');
  let now = null, stage = 'choose', kind = 'door', size = ['', ''], result = null, urls = [];

  return new Promise((resolve) => {
    const finish = (value) => { pane.close(); urls.forEach((u) => URL.revokeObjectURL(u)); box.close(); box.remove(); resolve(value); };
    const say = (text) => { $('.ip-head p').textContent = text; };

    // ---- choosing a photo ----
    async function choose(problem = '') {
      stage = 'choose'; box.dataset.stage = stage; foot.replaceChildren(); pane.show(null);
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
    function start() { pane.show(now.canvas); now.shot || now.known ? ends() : corners(); }

    // ---- marking ----
    const marks = () => (stage === 'corners' ? now.corners : now.ends);
    const slipsOf = (which, n) => Array.from({ length: n }, (_, i) => now.slips[which][i] ?? pane.slip()); // as well as each was placed when it was
    const pane = new Pane(area, { marks: () => (stage === 'choose' ? [] : marks()), draw, rest: () => { if (stage !== 'choose') { work(); } }, move: (i, to, slip) => { fine(); now.slips[stage][i] = slip; marks()[i] = to; work(); } });
    function draw(p, spots) {
      if (stage === 'choose') return;
      const path = (d) => `<path class="ip-under" d="${d}"/><path d="${d}"/>`, to = (q) => q.map((v) => v.toFixed(1)).join(' ');
      let lines = p.map((q, i) => `<path class="ip-thin" d="M${to(q)}L${to(spots[i])}"/>`).join('');
      if (p.length === 4) lines += path(`M${p.map(to).join('L')}Z`);
      else {
        const l = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) || 1, n = [-(p[1][1] - p[0][1]) / l * 22, (p[1][0] - p[0][0]) / l * 22];
        lines += path(`M${to(p[0])}L${to(p[1])}${p.map((q) => `M${to([q[0] - n[0], q[1] - n[1]])}L${to([q[0] + n[0], q[1] + n[1]])}`).join('')}`);
      }
      pane.lines.innerHTML = lines;
    }

    function corners() {
      stage = 'corners'; box.dataset.stage = stage;
      now.corners ??= [[0.35, 0.3], [0.65, 0.3], [0.65, 0.7], [0.35, 0.7]];
      say('Drag the four corners onto something flat on the same wall whose size you know');
      foot.innerHTML = `<div class="ip-kinds">${Object.entries(KNOWN).map(([k, [name]]) => `<button data-kind="${k}">${name}</button>`).join('')}</div>
        <div class="ip-size"><label>Width <input inputmode="decimal" autocomplete="off"></label><b>×</b><label>Height <input inputmode="decimal" autocomplete="off"></label><span>${metric ? 'cm' : 'inches'}</span></div><p class="ip-note"></p>
        <p class="ip-oops" role="alert"></p><button class="ip-go" data-a="next">Next</button>`;
      if (!size[0] && !size[1]) pickKind(kind); else showSize();
      foot.querySelectorAll('input').forEach((f, i) => { f.oninput = () => { size[i] = f.value; fine(); }; });
      pane.setGrips(['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner']); pane.fit(); work();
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
      stage = 'ends'; box.dataset.stage = stage;
      now.ends ??= [[0.38, 0.5], [0.62, 0.5]];
      say(`Drag the two ends to the edges of ${what || 'what you want to measure'}`);
      foot.innerHTML = `<p class="ip-length"><b></b> <small></small></p><p class="ip-note"></p><button class="ip-go" data-a="use"></button><button data-a="known">${now.known ? 'Change the known size' : 'Use something I know the size of'}</button>`;
      foot.querySelector('.ip-go').textContent = use;
      pane.setGrips(['One end', 'Other end']); pane.fit(); work();
    }
    const fine = () => { const p = foot.querySelector('.ip-oops'); if (p) p.textContent = ''; };
    /** Works out the length after anything has moved. */
    function work() {
      if (stage === 'ends') {
        const measure = now.known ? fromKnown(now.corners, now.known.w, now.known.h) : fromShot(now.shot);
        result = measure?.(...now.ends, slipsOf('ends', 2), slipsOf('corners', 4)) ?? null;
        foot.querySelector('b').textContent = result ? formatLength(result.length, metric ? 'metric' : 'imperial') : 'Can’t tell';
        foot.querySelector('small').textContent = result ? formatTolerance(result.tolerance, metric ? 'metric' : 'imperial') : '';
        if (!pane.held?.time) foot.querySelector('.ip-note').textContent = !result ? (now.known ? 'Put both ends on the same wall as what you marked.' : 'Too little to go by here. Use something you know the size of.')
          : result.unsure ? 'Things nearer and farther meet here, so this may be off. To be sure, use something you know the size of on this wall.'
          : result.tolerance > 0.02 * result.length && pane.view.k < 2 && !pane.down.size ? 'Zoom in with + to place the ends more exactly.' : now.known ? 'This is right only on the same wall as what you marked.' : '';
        foot.querySelector('.ip-go').disabled = !result;
      }
      pane.draw();
    }

    const back = () => {
      if (stage === 'choose') return finish(null);
      if (stage === 'ends' && now.known) return corners();
      if (stage === 'corners' && now.shot) { now.known = null; return ends(); }
      return photo ? finish(null) : choose();
    };
    const actions = { back, pick: () => $('input[type=file]').click(), same: () => { now = last; start(); }, closer: () => { pane.zoom(1.6); work(); }, farther: () => { pane.zoom(1 / 1.6); work(); }, next, known: corners, use: () => finish(result && { length: result.length, tolerance: result.tolerance }) };
    box.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('button'); if (b?.dataset.kind) { pickKind(b.dataset.kind); fine(); } else if (b?.dataset.a) actions[b.dataset.a](); });
    box.addEventListener('cancel', (e) => { if (e.target !== box) return; e.preventDefault(); back(); });
    box.addEventListener('close', () => { if (box.isConnected) finish(null); }); // Android closes it after a second "back" whatever we say
    $('input[type=file]').onchange = (e) => { const [file] = e.target.files; e.target.value = ''; if (file) open(file); };
    box.showModal();
    if (photo) open(photo); else choose();
  });
}
