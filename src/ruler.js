// Pure geometry: turns a measurement into triangles and text placements. No WebGL or DOM here,
// so the same ruler can be drawn live, in a photo, or later over some other image.
import { add, sub, mul, dot, cross, norm, len, mid, reject, dist } from './math.js';
import { SCALES, formatLength } from './units.js';

const COLORS = {
  body: [1, 0.86, 0.25, 0.86], tick: [0.08, 0.08, 0.1, 1], major: [0.78, 0.08, 0.08, 1],
};

const divides = (step, v) => Math.abs(v / step - Math.round(v / step)) < 1e-6;

/** Direction the ruler faces and the side its body extends to. */
export function rulerFrame({ a, b, normal, flat, side = 1 }, camera) {
  const d = norm(sub(b, a));
  const toCam = sub(camera, mid(a, b));
  let n = null;
  if (flat && normal && len(reject(normal, d)) > 0.5) {
    n = norm(reject(normal, d));
    if (dot(n, toCam) < 0) n = mul(n, -1);
  }
  if (!n) n = norm(reject(toCam, d));
  if (len(n) < 0.5) n = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  return { d, n, w: mul(cross(d, n), side) };
}

export function chooseSteps(system, scale, distance) {
  const s = SCALES[system];
  const angle = (v) => (v * s.base) / scale / distance;
  const label = s.labels.find((v) => angle(v) > 0.035) ?? s.labels.at(-1);
  const tick = s.ticks.find((v) => angle(v) > 0.0045 && divides(v, label)) ?? label;
  return { label, tick };
}

/**
 * m: { a, b, normal, flat, side, reversed }  world positions in metres
 * view: { position, right }                  camera position and its right-hand direction
 * opts: { system, scale }                    scale = true length / AR length
 */
export function buildRuler(m, view, { system, scale }) {
  const s = SCALES[system];
  const { a, b } = m;
  const arLength = dist(a, b);
  const { d, n, w } = rulerFrame(m, view.position);
  const raw = Math.max(0.1, dist(view.position, mid(a, b)));
  const distance = 2 ** (Math.round(Math.log2(raw) * 4) / 4); // stepped, to avoid flicker
  const W = Math.min(0.5, 0.075 * distance);
  const total = (arLength * scale) / s.base;
  const step = chooseSteps(system, scale, distance);

  const vertices = [];
  const quad = (o, u, v, color) => {
    const p = [o, add(o, u), add(add(o, u), v), add(o, v)];
    for (const i of [0, 1, 2, 0, 2, 3]) vertices.push(...p[i], ...color);
  };
  // `value` is the number printed on the ruler; the result is the position on the a-b line.
  const at = (value) => {
    const along = (value * s.base) / scale;
    return add(a, mul(d, m.reversed ? arLength - along : along));
  };

  // Text runs along whichever ruler axis is closest to level on screen, and never mirrored.
  const axes = [d, w, mul(d, -1), mul(w, -1)];
  const scores = axes.map((x, i) => dot(x, view.right) + (i === m.textAxis ? 0.12 : 0));
  m.textAxis = scores.indexOf(Math.max(...scores));
  const right = axes[m.textAxis];
  const up = cross(n, right);
  const alongLine = m.textAxis % 2 === 0;

  quad(a, mul(d, arLength), mul(w, W), COLORS.body);
  const tw = 0.0014 * distance;
  const count = Math.min(4000, Math.floor(total / step.tick + 1e-6));
  for (let i = 0; i <= count; i++) {
    const v = i * step.tick;
    const major = divides(s.major, v);
    const level = s.levels.find(([size]) => divides(size, v))?.[1] ?? 0.2;
    quad(sub(at(v), mul(d, tw / 2)), mul(d, tw), mul(w, W * 0.5 * level), major ? COLORS.major : COLORS.tick);
  }
  // Both ends are marked exactly.
  for (const end of [a, b]) quad(sub(end, mul(d, tw)), mul(d, tw * 2), mul(w, W), COLORS.tick);

  const labels = [];
  for (let v = 0; v <= total + 1e-6 && labels.length < 300; v += step.label) {
    const text = s.label(v);
    const height = Math.min(0.36 * W, (0.44 * W) / (0.6 * text.length));
    const half = ((alongLine ? 0.6 * text.length * height : height) / 2) * 1.15;
    if (half * 2 > arLength) break;
    const x = Math.min(arLength - half, Math.max(half, dot(sub(at(v), a), d)));
    labels.push({
      text, height, right, up, style: v && divides(s.major, v) ? 'major' : 'plain',
      center: add(add(a, mul(d, x)), mul(w, 0.74 * W)),
    });
  }
  const text = formatLength(arLength * scale, system);
  const height = 0.62 * W;
  // The length always runs along the ruler, so it stays close to it and on screen.
  const [pillRight, pillUp] = alongLine ? [right, up] : [up, mul(right, -1)];
  labels.push({
    text, height, right: pillRight, up: pillUp, style: 'pill', center: add(mid(a, b), mul(w, W * 1.2 + height / 2)),
  });

  return { vertices: new Float32Array(vertices), labels, length: arLength * scale };
}

/** Where the zero sits on screen, given both ends in normalized device coordinates. */
export function zeroSide(ndcA, ndcB, reversed, aspect) {
  const [z, o] = reversed ? [ndcB, ndcA] : [ndcA, ndcB];
  const dx = (z[0] - o[0]) * aspect;
  const dy = z[1] - o[1];
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'bottom' : 'top');
}
