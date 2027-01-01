// Getting an image of a rug, hanging or picture ready for the room: crop it or follow its edge, straighten it, say how large it is for real.
// Opens over the page, like measuring in a photo.
import { goesRound } from '../flat.js';
import { load } from '../photo.js';
import { icon, Pane, PANE } from '../pane.js';
import { cutOut, findPiece, onto, shapeOf, straighten } from './cutout.js';
import { inchesIn, LARGEST, sizeWords, SMALLEST } from './mine.js';

const WORK = 1600, KEPT = 1400; // dots on the longer side: while working, and of what is kept
const FEET = [[24, 36], [36, 60], [48, 72], [60, 96], [72, 108], [96, 120], [108, 144], [120, 168]], RUNNERS = [[30, 72], [30, 96], [30, 120], [36, 144]], ROUNDS = [48, 60, 72, 96, 120];
const SHAPES = { box: 'Has four corners', oval: 'Round or oval' };
const names = { rug: 'rug', door: 'hanging', window: 'window covering', wall: 'picture', frame: 'picture' };

/** Usual rug sizes with about this shape, the smallest first: [[w, h]] as the image is seen. */
export function usualSizes(ratio) {
  const flip = ratio > 1, r = flip ? 1 / ratio : ratio, list = r > 0.92 ? ROUNDS.map((d) => [d, d]) : r < 0.44 ? RUNNERS : FEET.filter(([a, b]) => Math.abs(Math.log(a / b / r)) < 0.2); return list.map(([a, b]) => (flip ? [b, a] : [a, b]));
}
/** The room's plain color for an image: the one there is most of, not a mix of all, which would make red and blue purple. */
export function mainColor(d) {
  const bins = new Map(); for (let i = 0; i < d.length; i += 4 * 7) if (d[i + 3] > 127) { const key = (d[i] >> 5) << 6 | (d[i + 1] >> 5) << 3 | d[i + 2] >> 5, b = bins.get(key) ?? [0, 0, 0, 0]; b[0]++; for (let k = 0; k < 3; k++) b[k + 1] += d[i + k]; bins.set(key, b); }
  const most = [...bins.values()].reduce((a, b) => (b[0] > a[0] ? b : a), [0, 0, 0, 0]); return most[0] ? `#${most.slice(1).map((v) => Math.round(v / most[0]).toString(16).padStart(2, '0')).join('')}` : '#b7a282';
}
const paper = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, pen = (c) => c.getContext('2d', { willReadFrequently: true });
const smaller = (from, most) => { const k = Math.min(1, most / Math.max(from.width, from.height)); if (k === 1) return from; const c = paper(Math.max(1, Math.round(from.width * k)), Math.max(1, Math.round(from.height * k))), g = pen(c); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height); return c; };
const toFile = async (c, clear) => { const as = (type, quality) => new Promise((r) => { c.toBlob(r, type, quality); }); if (!clear) return as('image/jpeg', 0.9); const b = await as('image/webp', 0.92); return b?.type === 'image/webp' ? b : as('image/png'); };

/**
 * `source`: a picture file to start from, or `again`: { file, w, h, shape, framed, cloth } of an image that is ready, to change only its size.
 * `of`: 'rug', 'door', 'window', 'wall' or 'frame' (one frame of a set, which has a size already). `check(m)` says of { w, h, framed, cloth } whether it fits: { ok, text }.
 * `guess(ratio)` gives the width to start with. Resolves with { file, c, w, h, shape, framed, cloth }, without `file` if the image is the same, or null if the person leaves.
 */
export function fitImage({ source, again, of, check, guess }) {
  const box = document.createElement('dialog'), it = names[of];
  box.className = 'in-photo in-own';
  box.innerHTML = `<div class="ip-head"><button data-a="back" aria-label="Back">${icon('M15 5l-7 7 7 7')}</button><p role="status"></p></div><div class="ip-area">${PANE}</div><div class="ip-foot"></div>`;
  document.body.append(box);
  const $ = (q) => box.querySelector(q), foot = $('.ip-foot'), say = (t) => { $('.ip-head p').textContent = t; };
  let photo = null, dots = null, found = null, shape = 'box', from = 'crop', corners = null, stage = '', result = null, size = null, kind = 'cloth';

  return new Promise((resolve, reject) => {
    const finish = (value) => { pane.close(); box.close(); box.remove(); resolve(value); };
    const pane = new Pane($('.ip-area'), { out: 0, edge: 26, marks: () => (stage === 'crop' ? corners : []), draw, rest: () => pane.draw(), move: (i, to) => { corners[i] = to; const p = foot.querySelector('.ip-oops'); if (p) p.textContent = ''; pane.draw(); } });
    function draw(p, spots) {
      if (stage !== 'crop') { pane.lines.replaceChildren(); return; }
      const to = (q) => q.map((v) => v.toFixed(1)).join(' '), out = `M${p.map(to).join('L')}Z`; let more = '';
      if (shape === 'oval') { const way = onto(corners), at = Array.from({ length: 48 }, (_, i) => pane.at(way(0.5 + Math.cos(i / 24 * Math.PI) / 2, 0.5 + Math.sin(i / 24 * Math.PI) / 2))); more = `M${at.map(to).join('L')}Z`; }
      const line = (d, thin) => (thin ? `<path class="ip-thin" d="${d}"/>` : `<path class="ip-under" d="${d}"/><path d="${d}"/>`);
      pane.lines.innerHTML = p.map((q, i) => line(`M${to(q)}L${to(spots[i])}`, true)).join('') + (shape === 'oval' ? line(out, true) + line(more) : line(out));
    }

    /** The ways out under every step, in words: one step back, where there is one, and out of it all with nothing changed. */
    const ways = (step) => `<div class="ip-ways">${step ? '<button data-a="back">Back</button>' : ''}<button data-a="cancel">Cancel</button></div>`;

    // ---- where it is in the image ----
    async function start() {
      say('Opening…');
      try { photo = smaller((await load(source)).canvas, WORK); } catch (e) { console.warn(e); box.close(); box.remove(); return reject(new Error('That image can’t be opened. A screenshot of it works')); }
      say(`Cutting out your ${it}…`); pane.show(photo); await new Promise((r) => { setTimeout(r, 30); });
      const { width: w, height: h } = photo; dots = pen(photo).getImageData(0, 0, w, h).data; found = findPiece(dots, w, h);
      corners = found?.corners.map((p) => [...p]) ?? [[0.04, 0.04], [0.96, 0.04], [0.96, 0.96], [0.04, 0.96]]; if (found) ask(); else crop();
    }
    /** Shows what was cut out, with nothing of the background left, and asks only whether that is right. */
    function ask() {
      if (cut('edge', found.corners)) { found = null; crop(); return; }
      stage = 'ask'; box.dataset.stage = stage; say(`Did we cut out your ${it} correctly?`); pane.setGrips([]); pane.show(result.canvas); pane.draw();
      foot.innerHTML = `<p class="ip-note">This is what will ${of === 'rug' ? 'be on your floor' : 'hang in your room'}.</p><button class="ip-go" data-a="yes">Yes, use it</button><button data-a="no">No, fix it</button>${ways(false)}`;
    }
    function crop() {
      stage = 'crop'; box.dataset.stage = stage;
      foot.innerHTML = `<p class="ip-ask">What shape is your ${it}?</p><div class="ip-kinds">${Object.entries(SHAPES).map(([k, n]) => `<button data-shape="${k}">${n}</button>`).join('')}</div><p class="ip-oops" role="alert"></p><button class="ip-go" data-a="next">${of === 'frame' ? 'Use it' : 'Next'}</button>${ways(!!found)}`;
      pane.show(photo); pane.setGrips(['Top left corner', 'Top right corner', 'Bottom right corner', 'Bottom left corner']); pickShape(shape); pane.fit(); pane.draw();
    }
    function pickShape(k) {
      shape = k; foot.querySelectorAll('[data-shape]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.shape === k)); foot.querySelector('.ip-oops').textContent = '';
      say(k === 'oval' ? `Drag the four dots until the yellow line follows the edge of your ${it}` : `Drag the four dots to the corners of your ${it}`); pane.draw();
    }
    const small = (q) => { const [a, b, c, d] = q.map(([x, y]) => [x * photo.width, y * photo.height]); return Math.abs((c[0] - a[0]) * (d[1] - b[1]) - (d[0] - b[0]) * (c[1] - a[1])) / 2 < 900; };
    /** Makes `result` from what is between these corners: along its edge ('edge'), or all of it. Says what is wrong if that can't be. */
    function cut(shape, corners) {
      if (!goesRound(corners)) return 'The dots are mixed up. Drag each dot back to its own corner.'; if (small(corners)) return `The dots are too close together. Drag each dot to a corner of your ${it}.`;
      const { width: w, height: h } = photo, edge = shape === 'edge', ratio = Math.max(0.06, Math.min(16, shapeOf(corners, w, h))), p = corners.map(([x, y]) => [x * w, y * h]), side = (i, j) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]), long = Math.min(KEPT, Math.max(side(0, 1), side(3, 2), side(0, 3), side(1, 2)) * 1.1);
      const W = Math.max(16, Math.round(ratio > 1 ? long : long * ratio)), H = Math.max(16, Math.round(ratio > 1 ? long / ratio : long)), d = straighten(edge ? cutOut(dots, found.mask, w, h) : dots, w, h, corners, W, H, shape === 'oval');
      let there = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 127) there++; if (there < W * H * 0.02) return `Nothing is inside the yellow line. Drag the dots around your ${it}.`;
      const c = mainColor(d), clear = there < W * H * 0.985; if (!clear) { const fill = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)); for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 255) { const a = d[i + 3] / 255; for (let k = 0; k < 3; k++) d[i + k] = d[i + k] * a + fill[k] * (1 - a); d[i + 3] = 255; } }
      const canvas = paper(W, H); pen(canvas).putImageData(new ImageData(d, W, H), 0, 0); result = { canvas, c, clear, fringe: edge && clear, ratio: W / H }; return '';
    }
    /** What was cut out is right. */
    function go() {
      if (of === 'frame') return done(); from = stage;
      if (!size || Math.abs(size.w / size.h / result.ratio - 1) > 0.02) { kind = of !== 'wall' ? 'cloth' : result.clear ? 'cloth' : 'framed'; first(); } sizes();
    }
    function next() { const wrong = cut(shape, corners); if (wrong) foot.querySelector('.ip-oops').textContent = wrong; else go(); }

    // ---- how large it is ----
    /** A likely size to start with, made smaller until it fits. */
    function first() {
      const r = result.ratio, usual = of === 'rug' ? usualSizes(r) : [], fits = (w, h) => check(made(w, h)).ok; size = null;
      if (usual.length) { const l = usual.filter(([a, b]) => fits(a, b)), near = (s) => Math.abs(Math.log(s[0] / s[1] / r)); const best = l.filter((s) => near(s) < Math.min(...l.map(near)) + 0.06).at(-1); if (best) { size = { w: best[0], h: best[1] }; return; } }
      let w = guess(r); for (let i = 0; i < 30 && w > 8 && !fits(w, w / r); i++) w *= 0.93; size = { w: Math.round(w), h: Math.round(w / r * 2) / 2 };
    }
    const made = (w, h) => ({ w, h, shape: result.clear, framed: of === 'wall' && kind === 'framed', cloth: of === 'door' || of === 'window' || (of === 'wall' && kind === 'cloth') });
    function sizes() {
      stage = 'size'; box.dataset.stage = stage; say(`What size is your ${it} in real life?`); pane.setGrips([]); pane.show(result.canvas); pane.draw();
      const usual = of === 'rug' ? usualSizes(result.ratio) : [];
      foot.innerHTML = `${of === 'wall' ? `<p class="ip-ask">What is it?</p><div class="ip-kinds">${[['framed', 'Picture in a frame'], ['plain', 'Picture, no frame'], ['cloth', 'Fabric hanging']].map(([k, n]) => `<button data-as="${k}">${n}</button>`).join('')}</div>` : ''}${usual.length ? `<div class="ip-usual">${usual.map(([w, h]) => `<button data-size="${w}x${h}">${sizeWords(w, h, true)}</button>`).join('')}</div>` : ''}
        <div class="ip-size"><label>Side to side <input id="ownW" inputmode="text" autocomplete="off"></label><b>×</b><label>Top to bottom <input id="ownH" inputmode="text" autocomplete="off"></label></div><p class="ip-note"></p><p class="ip-oops" role="status"></p><button class="ip-go" data-a="use">Put it in my room</button>${ways(!again)}`;
      foot.querySelector('.ip-note').textContent = `Type inches, or feet like 5′ 3″.${result.fringe ? ' Include any fringe.' : ''}`;
      const sure = again && !again.fresh ? 1 : 0, typed = { w: sure, h: sure }; let turn = sure; // a size that was entered before stays: changing one number leaves the other
      foot.querySelectorAll('.ip-size input').forEach((f, i) => { const k = 'wh'[i], other = 'hw'[i]; f.onfocus = () => f.select(); f.onchange = () => show(); f.oninput = () => { const v = inchesIn(f.value); typed[k] = ++turn; size[k] = v; if (!typed[other] && v) size[other] = Math.round((k === 'w' ? v / result.ratio : v * result.ratio) * 2) / 2; show(f); }; });
      foot.querySelectorAll('[data-size]').forEach((b) => { b.onclick = () => { [size.w, size.h] = b.dataset.size.split('x').map(Number); typed.w = typed.h = 0; show(); }; }); foot.querySelectorAll('[data-as]').forEach((b) => { b.onclick = () => { kind = b.dataset.as; show(); }; });
      show(); const on = foot.querySelector('.ip-usual [aria-pressed="true"]'); if (on) on.parentElement.scrollLeft = on.offsetLeft - 120;
    }
    /** `but`: the field being typed in, which is left as it is. */
    function show(but) {
      foot.querySelectorAll('.ip-size input').forEach((f, i) => { if (f !== but) { const v = size['wh'[i]]; f.value = v ? words(v) : ''; } });
      foot.querySelectorAll('[data-size]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.size === `${size.w}x${size.h}`)); foot.querySelectorAll('[data-as]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.as === kind));
      const bad = !(size.w >= SMALLEST && size.h >= SMALLEST && size.w <= LARGEST && size.h <= LARGEST), off = bad ? 0 : Math.abs(Math.log(size.w / size.h / result.ratio)), c = bad ? { ok: false, text: size.w && size.h ? `Each number has to be between ${SMALLEST}″ and ${LARGEST / 12}′.` : 'Type both numbers.' } : check(made(size.w, size.h));
      const p = foot.querySelector('.ip-oops'); p.textContent = !c.ok || off <= 0.16 ? c.text : 'These numbers don’t match the shape of your photo, so it will look stretched. Check both numbers.'; p.classList.toggle('ip-fine', c.ok && off <= 0.16 && !c.but); p.classList.toggle('ip-but', !!c.but && off <= 0.16); foot.querySelector('.ip-go').disabled = !c.ok;
    }
    const words = (v) => (of === 'rug' && v >= 24 ? (v % 12 ? `${Math.floor(v / 12)}′ ${+(v % 12).toFixed(1)}″` : `${v / 12}′`) : `${+v.toFixed(1)}″`);

    async function done() {
      const m = of === 'frame' ? { ...made(24, Math.max(SMALLEST, 24 / result.ratio)), cloth: false } : made(size.w, size.h); if (m.h > LARGEST) m.h = LARGEST;
      finish({ ...m, c: result.c, ...(again ? {} : { file: await toFile(result.canvas, result.clear) }) });
    }
    function back() { if (stage === 'size' && !again) (from === 'ask' ? ask : crop)(); else if (stage === 'crop' && found) ask(); else finish(null); }
    box.addEventListener('cancel', (e) => { e.preventDefault(); back(); });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button'), a = b?.dataset.a; if (!b) return; if (b.dataset.shape) pickShape(b.dataset.shape); else if (a === 'back') back(); else if (a === 'cancel') finish(null); else if (a === 'next') next(); else if (a === 'yes') go(); else if (a === 'no') crop(); else if (a === 'use') done(); else if (a === 'closer') pane.zoom(1.5); else if (a === 'farther') pane.zoom(1 / 1.5);
    });
    box.showModal();
    if (again) createImageBitmap(again.file).then((b) => { const c = paper(b.width, b.height); pen(c).drawImage(b, 0, 0); result = { canvas: c, c: again.c, clear: again.shape, ratio: c.width / c.height }; kind = again.framed ? 'framed' : again.cloth || of !== 'wall' ? 'cloth' : 'plain'; size = { w: again.w, h: again.h }; if (of === 'frame') return done(); if (again.fresh) { kind = of !== 'wall' || again.shape ? 'cloth' : 'framed'; first(); } sizes(); }).catch((e) => { pane.close(); box.close(); box.remove(); reject(e); }); else start();
  });
}
