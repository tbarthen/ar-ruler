import test from 'node:test';
import assert from 'node:assert/strict';
import { cutOut, findPiece, onto, shapeOf, straighten } from '../src/room/cutout.js';
import { inchesIn, mineOf, mineRef, sizeWords } from '../src/room/mine.js';

/** A made-up shop photo: `inside(x, y)` gives a color or null for the background. */
const photo = (w, h, inside, back = () => [250, 250, 250]) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...(inside(x, y) ?? back(x, y)), 255], (y * w + x) * 4); return d; };
const share = (mask, w, inside) => { let wrong = 0, all = 0; for (let i = 0; i < mask.length; i++) { const t = !!inside(i % w, Math.floor(i / w)); all += t; wrong += t !== !!mask[i]; } return wrong / all; };
const red = (x, y) => [(x + y) % 9 < 4 ? 160 : 120, 50, 40], W = 300, H = 240;

test('a round piece, and one with tassels, come out of a white background with their own outline', () => {
  const round = (x, y) => (Math.hypot(x - 150, y - 120) < 90 ? red(x, y) : null), a = findPiece(photo(W, H, round), W, H); assert.ok(share(a.mask, W, round) < 0.01); assert.ok(a.straight); assert.deepEqual(a.corners.map((p) => p.map((v) => Math.round(v * 100))), [[20, 13], [80, 13], [80, 88], [20, 88]]);
  const tassels = (x, y) => (x > 60 && x < 240 && ((y > 40 && y < 170) || (y >= 170 && y < 205 && x % 8 < 3)) ? red(x, y) : null), b = findPiece(photo(W, H, tassels), W, H); assert.ok(share(b.mask, W, tassels) < 0.02);
  const cut = cutOut(photo(W, H, tassels), b.mask, W, H); assert.equal(cut[(190 * W + 105) * 4 + 3], tassels(105, 190) ? 255 : 0); let kept = 0, there = 0; for (let x = 61; x < 240; x++) { there += !!tassels(x, 190); kept += cut[(190 * W + x) * 4 + 3] > 127; } assert.equal(kept, there);
});

test('a soft shadow is background; a cream rug on white is not', () => {
  const cream = (x, y) => (x > 50 && x < 250 && y > 40 && y < 190 ? ((x * 7 + y * 13) % 5 ? [226, 214, 190] : [212, 199, 172]) : null), shade = (x, y) => { const d = Math.max(0, y - 190, 50 - x, x - 250), v = 250 - Math.max(0, 34 - d); return [v, v, v]; };
  const p = findPiece(photo(W, H, cream, shade), W, H); assert.ok(p); assert.ok(share(p.mask, W, cream) < 0.06, share(p.mask, W, cream));
});

test('a busy background, an empty photo and one filled by the piece are said to have no plain background', () => {
  let s = 7; const dots = () => { s = (s * 48271) % 2147483647; return s % 200 + 30; };
  assert.equal(findPiece(photo(W, H, () => null, () => [dots(), dots(), dots()]), W, H), null); assert.equal(findPiece(photo(W, H, () => null), W, H), null); assert.equal(findPiece(photo(W, H, (x, y) => (x + y) % 40 < 20 ? [30, 60, 90] : [200, 90, 40]), W, H), null);
});

test('a photo with a clear background is taken as it was cut', () => { const d = photo(W, H, red); for (let i = 0; i < W * H; i++) if (Math.hypot(i % W - 150, Math.floor(i / W) - 120) > 80) d[i * 4 + 3] = 0; const p = findPiece(d, W, H); assert.equal(p.mask[0], 0); assert.equal(p.mask[120 * W + 150], 1); });

/** Corners of a flat a × b rectangle seen through a lens of `f`, turned and tilted. */
const seen = (a, b, turn, tilt, f, w, h, far = 5) => [[-a, b], [a, b], [a, -b], [-a, -b]].map(([x, y]) => { x /= 2; y /= 2; const X = x * Math.cos(turn), z1 = x * Math.sin(turn), Y = y * Math.cos(tilt) - z1 * Math.sin(tilt), Z = far + y * Math.sin(tilt) + z1 * Math.cos(tilt); return [0.5 + f * X / Z / w, 0.5 - f * Y / Z / h]; });
test('seen at an angle, its true shape is worked out and it is straightened', () => {
  for (const [a, b] of [[2, 3], [3, 2], [2, 2]]) for (const [turn, tilt] of [[0.5, 0.4], [-0.4, 0.5], [0.3, -0.6], [0, 0]]) { const r = shapeOf(seen(a, b, turn, tilt, 1000, 1200, 900), 1200, 900); assert.ok(Math.abs(r / (a / b) - 1) < 0.02, `${a}×${b} ${turn} ${tilt}: ${r}`); }
  const c = seen(2, 1.6, 0.4, 0.3, 300, W, H, 3), at = onto(c); for (const [i, uv] of [[0, 0], [1, 0], [1, 1], [0, 1]].entries()) at(...uv).forEach((v, k) => assert.ok(Math.abs(v - c[i][k]) < 1e-9));
  const d = photo(W, H, () => null); for (let v = 0; v < 1; v += 0.002) for (let u = 0; u < 1; u += 0.002) { const [x, y] = at(u, v); d.set(u < 0.5 ? [200, 30, 30, 255] : [30, 30, 200, 255], (Math.floor(y * H) * W + Math.floor(x * W)) * 4); }
  const found = findPiece(d, W, H); assert.ok(!found.straight); found.corners.forEach((p, i) => p.forEach((v, k) => assert.ok(Math.abs(v - c[i][k]) < 0.012, `${p} ${c[i]}`)));
  const s = straighten(d, W, H, c, 80, 64), dot = (x, y) => [...s.slice((y * 80 + x) * 4, (y * 80 + x) * 4 + 3)]; for (const y of [3, 32, 60]) { assert.ok(dot(34, y)[0] > 150 && dot(34, y)[2] < 60); assert.ok(dot(46, y)[2] > 150 && dot(46, y)[0] < 60); }
  const o = straighten(d, W, H, c, 80, 64, true); assert.equal(o[3], 0); assert.equal(o[(32 * 80 + 40) * 4 + 3], 255);
});

test('what is kept for an image can be read back, and nonsense is refused', () => {
  const m = { image: 'mabc1230', c: '#b7a282', w: 96, h: 120.26, shape: true, cloth: true }, r = mineRef(m); assert.equal(r, 'mine-b7a282-mabc1230-96x120.5-sc'); assert.ok(r.length <= 48); const o = mineOf(r); assert.deepEqual([o.image, o.c, o.w, o.h, o.shape, o.framed, o.cloth, o.turned], ['mabc1230', '#b7a282', 96, 120.5, true, false, true, false]);
  for (const t of ['cream', 'mine', 'mine-b7a282', 'mine-b7a282-abc123-0x5', 'mine-b7a282-abc123-9999x5', 'mine-b7a282-<b>-5x5', undefined]) assert.equal(mineOf(t), null);
  for (const [t, v] of [['96', 96], ['96"', 96], ["8'", 96], ['8′ 6″', 102], ['8 ft 6 in', 102], ['29 1/2', 29.5], ['29½', 29.5], ['100 cm', 39.37], ['', 0], ['big', 0], ["5' x 8'", 0]]) assert.ok(Math.abs(inchesIn(t) - v) < 0.01, `${t}: ${inchesIn(t)}`);
  assert.equal(sizeWords(60, 96), '5′ × 8′'); assert.equal(sizeWords(24, 36.5), '24″ × 36.5″');
});

const { checkRoom, coverKey, coverSpan, makeRoom, rugPlace, trimOf } = await import('../src/room/plan.js'), { dress, choice, kindOf, kindColors, ownCover, ownWords, ownAs, kindAs, LOOKS, writeIdea, readIdeas } = await import('../src/room/style.js'), { hanging, hangIdeas, hangUp, hungAt, framesOf, ownIdea, pictures, places, whereTo, inShort } = await import('../src/room/wallart.js'), { shopping } = await import('../src/room/shopping.js');
const made = (more = {}) => { const r = makeRoom({ name: 'T', size: { w: 160, d: 170, h: 96 }, things: ['nightstand', 'nightstand', 'low'], openings: [{ kind: 'door', wall: 1, at: 6, width: 32, bottom: 0, top: 80 }, { kind: 'blocked', wall: 2, at: 60, width: 30, bottom: 0, top: 80 }, { kind: 'window', wall: 3, at: 60, width: 48, bottom: 36, top: 80 }], set: { ...LOOKS[0].set, floor: 'oak', wood: 'walnut' } }); r.hung = []; return Object.assign(r, more); };

test('an own rug lies at its real size inside the room, turned if it only fits so, and is left out if it can’t', () => {
  for (const things of [['low'], ['nightstand', 'nightstand', 'wide', 'tall']]) for (const [w, h] of [[24, 36], [96, 30], [60, 96], [96, 120], [120, 96], [108, 144]]) for (const t of ['', '-t']) {
    const r = { ...made(), set: { ...made().set, rug: `mine-b7a282-abc123-${w}x${h}${t}` } }, p = rugPlace(r); if (!p.fits) { assert.ok(w * h > 150 * 90, `${w}×${h}`); continue; }
    assert.deepEqual([p.w, p.y1 - p.y0].sort(), [w, h].sort()); for (const [v, hi] of [[p.place.x0, 160], [p.place.x1, 160], [p.place.y0, 170], [p.place.y1, 170]]) assert.ok(v >= 0 && v <= hi, `${v}`);
  }
  assert.equal(rugPlace({ ...made(), set: { ...made().set, rug: 'mine-b7a282-abc123-200x190' } }).fits, false);
  for (const items of [[], [{ id: 's', kind: 'sofa', w: 84, d: 36, h: 32, x: 80, y: 2, turn: 0 }], [{ id: 't', kind: 'table', w: 60, d: 60, h: 30, x: 80, y: 55, turn: 0 }]]) { const p = rugPlace({ ...made(), items, set: { rug: 'mine-b7a282-abc123-96x60' } }); assert.ok(p.fits && p.y0 >= 0 && p.y1 <= 170); }
});

test('an own rug stays when a look is tried, reads as a kind of its own, and an AI is told its color', () => {
  const ref = 'mine-b7a282-abc123-96x120-s', r = made(); r.set.rug = ref; assert.equal(dress(r, LOOKS[3].set).rug, ref); assert.equal(choice('rug', ref).c, '#b7a282'); assert.equal(kindOf('rug', ref).id, 'mine'); assert.deepEqual(kindColors('rug', kindOf('rug', ref)), []); assert.equal(kindOf('rug', kindAs('rug', ref, 'round')).id, 'round');
  const link = `#ideas=${writeIdea({ name: 'Now', set: r.set })}`; assert.match(link, /cream-b7a282/); assert.equal(readIdeas(link, r.set).length, 1);
  assert.doesNotMatch(JSON.stringify(shopping(r)), /undefined|NaN/); assert.ok(shopping(r).some((i) => /own rug/i.test(i.what)));
});

test('an own hanging covers the unused door or a window at its real size', () => {
  const r = made(), door = r.openings[1], window = r.openings[2], ref = 'mine-b7a282-abc123-40x72-c'; r.set[coverKey(door)] = ref; const z = coverSpan(r, door); assert.equal(z.to - z.from, 40); assert.equal(z.hi - z.lo, 72); assert.ok(z.from < 60 && z.to > 90); assert.equal(Math.round((z.from + z.to) / 2), 75);
  r.set[coverKey(door)] = 'mine-b7a282-abc123-40x94-c'; assert.equal(coverSpan(r, door), null); delete r.set[coverKey(door)]; r.set[coverKey(window)] = ref; const y = coverSpan(r, window); assert.equal(y.to - y.from, 40); assert.equal(y.hi - y.lo, 72); assert.ok(y.hi > window.top); assert.ok(y.bare.side > 0 || window.width <= 40); r.set[coverKey(window)] = `mine-b7a282-abc123-${window.width + 1}x42-c`; assert.ok(Math.abs(coverSpan(r, window).bare.frame - (trimOf(r) - 0.5)) < 0.01, 'its frame shows at the sides'); r.set[coverKey(window)] = ref;
  assert.ok(shopping(r).some((i) => i.what === 'Your own window covering')); assert.equal(coverSpan({ ...r, openings: [{ ...window, kind: 'door' }] }, { ...window, kind: 'door' }), null);
  assert.equal(ownCover(ref).c, '#b7a282'); assert.match(ownWords(ref), /own hanging/); assert.match(ownAs(ref, 'drapes'), /^drapes-/);
});

test('an own picture hangs clear of what stands below; cloth may reach behind it; what is too large says why', () => {
  const r = made(); let n = 0;
  for (const wall of [0, 1, 2, 3]) for (const p of places(r, wall)) for (const ref of ['mine-b7a282-abc123-24x36-f', 'mine-b7a282-abc123-40x60-c', 'mine-b7a282-abc123-20x20-s', 'mine-b7a282-abc123-200x30']) {
    const i = ownIdea(r, p, ref); if (i.no) { assert.match(i.no, /too (wide|tall)/); continue; } n++;
    const o = i.pieces[0]; assert.ok(o.at - o.w / 2 >= p.from - 1 && o.at + o.w / 2 <= p.to + 1 && o.z + o.h / 2 <= 96 && o.z - o.h / 2 > 0); if (!/-c$/.test(ref)) assert.ok(o.z - o.h / 2 >= p.base);
    const up = { ...r, hung: hangUp(r, p, 'own', null, [ref]) }, now = hungAt(up, p); assert.equal(now.idea.id, 'own'); assert.equal(pictures(up).filter((q) => q.key !== 'bed').length, 1); assert.doesNotMatch([...whereTo(up, p, now.idea), inShort(up, p, now.idea), JSON.stringify(shopping(up))].join(), /undefined|NaN/);
  }
  assert.ok(n > 6, `${n}`);
});

test('own images fill the frames of a set, stay when the set changes, and come through a link', () => {
  const r = made(), p = [0, 1, 2, 3].flatMap((w) => places(r, w)).find((q) => hangIdeas(r, q).some((i) => i.id === 'two')), a = 'mine-b7a282-abc123-20x24', b = 'mine-334455-abd124-20x24';
  r.hung = hangUp(r, p, 'two', null, [null, b]); { const { idea, place } = hungAt(r, p), [l, m] = framesOf(idea, place.wall).map((n) => idea.pieces[n]); assert.equal(l.own, undefined); assert.equal(m.own, b); assert.ok(place.wall < 2 ? l.at > m.at : l.at < m.at, 'left to right for someone facing the wall'); } r.hung = hangUp(r, p, 'two', null, [a, b]);
  const next = hangIdeas(r, p).find((i) => framesOf(i).length > 2); if (next) assert.deepEqual(hungAt({ ...r, hung: hangUp(r, p, next.id) }, p).pick.own, [a, b]);
  assert.deepEqual(hanging(checkRoom(JSON.parse(JSON.stringify(r)))).map((o) => o.pick.own), [[a, b]]); assert.equal(hangUp(r, p, 'cloth')[0].own, undefined);
  assert.equal(checkRoom({ ...r, hung: [{ wall: 0, at: 5, id: 'own', own: ['<img>', 7] }] }).hung[0].own, undefined);
});

test('a set of frames with own images that lost its place is left out, like any other', () => {
  const r = made(); r.hung = [{ wall: 0, at: 5, id: 'nosuchset', colors: 'match', own: ['mine-b7a282-abc123-20x24'] }]; assert.deepEqual(hanging(r), []);
});

test('rooms with own images draw, also where an image isn’t on this device', async () => {
  const { build, loadDuvet } = await import('../src/room/build.js'), { hold } = await import('../src/room/images.js'), { readFileSync } = await import('node:fs');
  globalThis.fetch = async () => ({ arrayBuffer: async () => { const b = readFileSync(new URL('../assets/duvet.bin', import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } }); await loadDuvet();
  const old = globalThis.OffscreenCanvas; globalThis.OffscreenCanvas = class { constructor(w, h) { Object.assign(this, { width: w, height: h }); } getContext() { return new Proxy({}, { get: (_, k) => (k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {} })), set: () => true }); } };
  try {
    for (const here of [false, true]) for (const f of ['', '-s', '-t']) {
      const r = made(); if (here) for (let i = 0; i < 26; i++) hold(`abc1${i}`, {}); r.set.rug = `mine-b7a282-abc10-96x120${f}`; r.set[coverKey(r.openings[1])] = `mine-b7a282-abc11-40x76-c${f === '-s' ? 's' : ''}`; let n = 2;
      for (let w = 0; w < 4; w++) for (const p of places(r, w)) { const l = hangIdeas(r, p), i = l.find((q) => framesOf(q).length > 2) ?? l[0]; if (i) r.hung = hangUp(r, p, i.id, null, framesOf(i).map(() => `mine-b7a282-abc1${n++}-20x30`)); }
      const full = build(r); assert.ok(full.shape.pos.every(Number.isFinite) && full.shape.uv.every(Number.isFinite)); assert.ok(full.sheet.used <= full.sheet.high, `${full.sheet.used}`); assert.equal(full.sheet.some((e) => e.kind === 'mine'), here); assert.ok(full.materials.length <= 128);
    }
  } finally { globalThis.OffscreenCanvas = old; }
});
