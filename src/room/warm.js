// Gets the surfaces of a room ready before one is opened: patterns are drawn and scans unpacked in the background,
// several at a time, while the person is still looking at the list of rooms.
import { LAYER, pattern, SCANNED, unpack } from './textures.js';

// The patterns woven on linen go together, so the linen is drawn once.
const LINENS = ['linen', 'stripes', 'ticking', 'plaid', 'quilt', 'sprigs'], BATCHES = [LINENS, ...Object.keys(LAYER).filter((n) => !LINENS.includes(n)).map((n) => [n])];

const waiting = [], idle = [], asked = new Map(); let count = 0, hired = false, hands = 0;
function hire() {
  if (hired) return; hired = true;
  for (let n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)); n > 0; n--) try {
    const w = new Worker(new URL('./textures-worker.js', import.meta.url), { type: 'module' }); hands++; idle.push(w);
    w.onmessage = ({ data }) => { const a = asked.get(data.id); asked.delete(data.id); idle.push(w); if (data.error) a.fail(new Error(data.error)); else a.done(data.made); next(); };
    w.onerror = (e) => { // it never started, or broke off: what it was doing is done on the page instead
      e.preventDefault?.(); w.terminate(); hands--; if (idle.includes(w)) idle.splice(idle.indexOf(w), 1);
      for (const [id, a] of asked) if (a.by === w) { asked.delete(id); a.fail(new Error('The helper stopped')); }
      next();
    };
  } catch (error) { console.warn(error); break; }
}
function next() {
  if (!hands) { for (const a of waiting.splice(0)) a.fail(new Error('No helpers')); return; }
  while (idle.length && waiting.length) { const a = waiting.shift(), w = idle.pop(), id = count++; a.by = w; asked.set(id, a); w.postMessage({ id, ...a.work }); }
}
const help = (work) => { hire(); return new Promise((done, fail) => { waiting.push({ work, done, fail }); next(); }); };
let turn = Promise.resolve(); // without helpers: one by one, with a pause after each, so the page can still draw
const here = (make) => { const made = turn.then(() => new Promise((r) => setTimeout(r))).then(make); turn = made.catch(() => {}); return made; };

const draw = (names) => help({ names }).catch(() => here(() => names.map(pattern)));
async function scan(name) {
  const response = await fetch(new URL(`../../assets/${name}.webp`, import.meta.url)); if (!response.ok) throw new Error(`${name}: ${response.status}`);
  const file = await response.blob(); return help({ file }).catch(() => here(async () => [await unpack(file)])).then(([dots]) => dots);
}

let drawn = null, scanned = null, taken = false, loaded;
/** Starts on all of it, unless that is under way or done. Answers when the scans are there, or can't be had. */
export function warm() { if (!taken) begin(); return loaded; }
function begin() {
  drawn ??= BATCHES.map((names) => { const made = draw(names); made.catch(() => {}); return made; });
  scanned ??= Object.fromEntries(Object.keys(SCANNED).map((name) => { const made = scan(name); made.catch(() => {}); return [name, made]; }));
  loaded ??= Promise.allSettled(Object.values(scanned));
}
/** Hands everything over: `putPattern(number, dots)` and `putScan(number, dots)` get each one as it is ready. A scan that can't be had is left out (`null`), and the room still shows. */
export async function surfaces(putPattern, putScan, progress = () => {}) {
  begin(); taken = true; const patterns = drawn, scans = scanned, all = patterns.length + Object.keys(scans).length; let n = 0; drawn = scanned = null; // not kept: they are big
  await Promise.all([
    ...patterns.map(async (made, k) => { (await made).forEach((dots, i) => putPattern(LAYER[BATCHES[k][i]], dots)); progress(++n / all); }),
    ...Object.entries(scans).map(async ([name, made]) => { const dots = await made.catch(() => scan(name)).catch((error) => { console.warn(error); return null; }); putScan(SCANNED[name], dots); progress(++n / all); }),
  ]);
  for (const w of idle.splice(0)) { w.terminate(); hands--; } hired = hands > 0; // nothing more to do, so their memory is given back
}
