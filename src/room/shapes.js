// Builds the room's shapes. Inches; x goes right and y up the plan, z up from the floor.
// Everything is made of grids. Each grid gets its own rectangle ("chart") in the light map, so light can
// be worked out once for every spot in the room and then looked at from anywhere.

export class Shapes {
  constructor() {
    this.pos = []; this.nor = []; this.uv = []; this.chartUv = []; this.mat = []; this.obj = []; this.chartOf = []; this.goes = [];
    this.index = []; this.charts = []; this.parts = []; this.blocks = [];
    this.turn = [1, 0, 0, 0]; // cos, sin, x, y
    this.object = 0; this.group = 0; this.casts = true; this.finer = 1;
  }

  /** Runs `make` with everything it builds turned by `degrees` and moved to x, y. */
  at(x, y, degrees, make) {
    const old = this.turn, a = degrees * Math.PI / 180;
    this.turn = [Math.round(Math.cos(a) * 1e9) / 1e9, Math.round(Math.sin(a) * 1e9) / 1e9, x, y];
    make();
    this.turn = old;
  }

  /** Tags what `make` builds: `object` is what a tap finds; `casts` whether it blocks light; `finer` light map detail; what has the same `group` can be moved as one. */
  as({ object = this.object, group = this.group, casts = this.casts, finer = this.finer }, make) {
    const old = [this.object, this.group, this.casts, this.finer];
    [this.object, this.group, this.casts, this.finer] = [object, group, casts, finer];
    make();
    [this.object, this.group, this.casts, this.finer] = old;
  }

  world([x, y, z]) { const [c, s, tx, ty] = this.turn; return [c * x - s * y + tx, s * x + c * y + ty, z]; }

  /** A box used only to bounce light: rough, but quick to trace. */
  block(x0, x1, y0, y1, z0, z1, mat) {
    const a = this.world([x0, y0, z0]), b = this.world([x1, y1, z1]);
    this.blocks.push({ min: a.map((v, i) => Math.min(v, b[i])), max: a.map((v, i) => Math.max(v, b[i])), mat });
  }

  /**
   * A sheet of (nu+1)×(nv+1) points. `at(u, v)` gives { p, uv?, n? } for u, v in 0..1; uv is in inches.
   * `side` flips the normals that are worked out from the points; `round` joins the u ends smoothly.
   */
  grid(nu, nv, at, mat, { su, sv, side = 1, round = false, detail = 1 } = {}) {
    const P = [], first = this.pos.length / 3, chart = this.charts.length;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(at(i / nu, j / nv, i, j));
    const p = (i, j) => P[j * (nu + 1) + i].p;
    if (su === undefined) su = longest(nv, nu, (k, l) => p(l, k));
    if (sv === undefined) sv = longest(nu, nv, (k, l) => p(k, l));
    const [c, s, tx, ty] = this.turn;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const g = P[j * (nu + 1) + i];
      let n = g.n;
      if (!n) {
        const l = i ? p(i - 1, j) : round ? p(nu - 1, j) : p(i, j), r = i < nu ? p(i + 1, j) : round ? p(1, j) : p(i, j);
        const d = p(i, Math.max(0, j - 1)), t = p(i, Math.min(nv, j + 1));
        const a = [r[0] - l[0], r[1] - l[1], r[2] - l[2]], b = [t[0] - d[0], t[1] - d[1], t[2] - d[2]];
        n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const m = Math.hypot(...n) * side;
        n = Math.abs(m) > 1e-9 ? n.map((v) => v / m) : [0, 0, 1];
      }
      const [x, y, z] = g.p;
      this.pos.push(c * x - s * y + tx, s * x + c * y + ty, z);
      this.nor.push(c * n[0] - s * n[1], s * n[0] + c * n[1], n[2]);
      this.uv.push(...(g.uv ?? [i / nu * su, j / nv * sv]));
      this.chartUv.push(i / nu, j / nv);
      this.mat.push(mat); this.obj.push(this.object); this.goes.push(this.group); this.chartOf.push(chart);
    }
    const start = this.index.length;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = first + j * (nu + 1) + i, b = a + 1, d = a + nu + 1, e = d + 1;
      this.index.push(a, b, e, a, e, d);
    }
    this.charts.push({ su: Math.max(su, 0.1), sv: Math.max(sv, 0.1), detail: detail * this.finer });
    // Neighbouring grids of one object are drawn together.
    const last = this.parts.at(-1);
    if (last && last.object === this.object && last.casts === this.casts && last.group === this.group) last.count += this.index.length - start;
    else this.parts.push({ object: this.object, casts: this.casts, group: this.group, start, count: this.index.length - start });
  }

  /** A flat rectangle: corner o, edges a and b. The normal is a × b. */
  quad(o, a, b, mat, { uv, detail } = {}) {
    const la = Math.hypot(...a), lb = Math.hypot(...b);
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map((v) => v / la / lb);
    this.grid(1, 1, (u, v) => ({ p: o.map((q, i) => q + a[i] * u + b[i] * v), n, uv: uv ? uv(u, v) : [u * la, v * lb] }), mat, { su: la, sv: lb, detail });
  }

  /** A box, with rounded edges if r > 0. `skip`: faces never seen, such as '-z'. `grain`: axis the texture runs along. */
  box(x0, x1, y0, y1, z0, z1, mat, { r = 0, skip = '', grain, detail, light = true, steps } = {}) {
    const lo = [x0, y0, z0], hi = [x1, y1, z1], c = lo.map((v, i) => (v + hi[i]) / 2), h = lo.map((v, i) => (hi[i] - v) / 2);
    r = Math.min(r, ...h.map((v) => v * 0.98));
    const n = steps ?? (r > 1.2 ? 5 : r > 0.35 ? 2 : 1);
    const long = grain ?? h.indexOf(Math.max(...h));
    // Where along a face the points go: close together over the rounded edges.
    const stops = (half) => {
      if (!r) return [-half, half];
      const edge = []; for (let k = 0; k <= n; k++) edge.push(half - r + r * Math.tan(k / n * Math.PI / 4));
      return [...edge.map((v) => -v).reverse(), ...edge];
    };
    for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
      if (skip.includes((sign < 0 ? '-' : '+') + 'xyz'[axis])) continue;
      const a = (axis + 1) % 3, b = (axis + 2) % 3, A = stops(h[a]), B = stops(h[b]);
      const swap = b === long && a !== long;
      this.grid(A.length - 1, B.length - 1, (_, __, i, j) => {
        const p = [0, 0, 0]; p[axis] = sign * h[axis]; p[a] = A[i]; p[b] = B[j];
        const q = p.map((v, k) => Math.max(-(h[k] - r), Math.min(h[k] - r, v))), d = p.map((v, k) => v - q[k]), l = Math.hypot(...d);
        const nn = r && l > 1e-6 ? d.map((v) => v / l) : [0, 1, 2].map((k) => (k === axis ? sign : 0));
        const e = r ? q.map((v, k) => v + r * nn[k]) : p;
        const s = p[a] + c[a], t = p[b] + c[b], shift = (axis * 7.3 + sign * 2.1);
        return { p: e.map((v, k) => v + c[k]), n: nn, uv: swap ? [t, s + shift] : [s, t + shift] };
      }, mat, { su: h[a] * 2, sv: h[b] * 2, detail });
    }
    if (light && Math.min(...h) > 1.2) this.block(x0, x1, y0, y1, z0, z1, mat);
  }

  /** A turned shape: `profile` is [radius, height] pairs. */
  lathe(x, y, profile, mat, { n = 28, detail, tilt, flat } = {}) {
    let len = 0; const run = [0];
    for (let i = 1; i < profile.length; i++) run.push(len += Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
    const wide = Math.max(...profile.map((q) => q[0]));
    // A normal for each side of a sharp corner needs its own points, so the outline is cut there.
    const cuts = [0];
    for (let i = 1; i < profile.length - 1; i++) {
      const a = Math.atan2(profile[i][1] - profile[i - 1][1], profile[i][0] - profile[i - 1][0]), b = Math.atan2(profile[i + 1][1] - profile[i][1], profile[i + 1][0] - profile[i][0]);
      if (Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > 0.9) cuts.push(i);
    }
    cuts.push(profile.length - 1);
    for (let k = 0; k + 1 < cuts.length; k++) {
      const from = cuts[k], m = cuts[k + 1] - from;
      this.grid(n, m, (u, v, i, j) => {
        const [r, z] = profile[from + j], a = u * Math.PI * 2;
        const before = profile[from + Math.max(0, j - 1)], after = profile[from + Math.min(m, j + 1)];
        const dr = after[0] - before[0], dz = after[1] - before[1], l = Math.hypot(dr, dz) || 1;
        let p = [x + r * Math.cos(a), y + r * Math.sin(a), z], q = [dz / l * Math.cos(a), dz / l * Math.sin(a), -dr / l];
        if (tilt) { p = tilt(p); q = tilt(q, true); }
        return { p, n: q, uv: flat ? [r * Math.cos(a), r * Math.sin(a)] : [u * Math.max(1, Math.round(wide * 6.283)), run[from + j]] };
      }, mat, { su: Math.max(wide * 4, 0.5), sv: Math.max(run[cuts[k + 1]] - run[from], 0.2), detail });
    }
  }

  ball(x, y, z, r, mat, { n = 20, squash = 1 } = {}) {
    this.grid(n, n >> 1, (u, v) => {
      const a = u * Math.PI * 2, b = (v - 0.5) * Math.PI, q = [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)];
      return { p: [x + r * q[0], y + r * q[1], z + r * squash * q[2]], n: q, uv: [u * r * 6, v * r * 3] };
    }, mat, { su: r * 4, sv: r * 2.5 });
  }

  /** A rod or stem through `points`, `r` thick (or r(t) along it). */
  tube(points, r, mat, { n = 6, detail = 0.5 } = {}) {
    const R = typeof r === 'function' ? r : () => r, m = points.length - 1;
    const dir = points.map((_, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(m, i + 1)], d = b.map((v, k) => v - a[k]), l = Math.hypot(...d) || 1; return d.map((v) => v / l); });
    this.grid(n, m, (u, v, i, j) => {
      const d = dir[j], up = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
      let e = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]; const l = Math.hypot(...e); e = e.map((q) => q / l);
      const f = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]];
      const a = u * Math.PI * 2, q = e.map((g, k) => g * Math.cos(a) + f[k] * Math.sin(a)), t = R(v);
      return { p: points[j].map((g, k) => g + q[k] * t), n: q };
    }, mat, { detail });
  }

  /** Finished arrays, with every chart given its place in a `size`² light map. */
  pack(size) {
    const order = this.charts.map((_, i) => i);
    let density = 3, place;
    for (;; density *= 0.94) {
      const w = this.charts.map((c) => Math.min(size - 4, Math.max(1, Math.round(c.su * c.detail * density)) + 1));
      const h = this.charts.map((c) => Math.min(size - 4, Math.max(1, Math.round(c.sv * c.detail * density)) + 1));
      order.sort((a, b) => h[b] - h[a] || w[b] - w[a]);
      let x = 1, y = 1, row = 0;
      place = new Array(order.length);
      for (const i of order) {
        if (x + w[i] + 2 > size) { x = 1; y += row + 2; row = 0; }
        place[i] = [x, y, w[i], h[i]];
        x += w[i] + 2; row = Math.max(row, h[i]);
      }
      if (y + row + 1 <= size) break;
    }
    const n = this.mat.length, light = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      // From the middle of the first light map dot to the middle of the last, so reading between dots never leaves the chart.
      const [x, y, w, h] = place[this.chartOf[i]];
      light[i * 2] = (x + 0.5 + this.chartUv[i * 2] * (w - 1)) / size;
      light[i * 2 + 1] = (y + 0.5 + this.chartUv[i * 2 + 1] * (h - 1)) / size;
    }
    return {
      pos: new Float32Array(this.pos), nor: new Float32Array(this.nor), uv: new Float32Array(this.uv), light,
      tag: new Uint8Array(this.mat.flatMap((m, i) => [m, this.obj[i], this.goes[i], 0])), index: new Uint32Array(this.index),
      parts: this.parts.map((p) => ({ ...p, ...this.bounds(p) })), blocks: this.blocks, density,
    };
  }

  bounds({ start, count }) {
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (let k = start; k < start + count; k++) for (let a = 0; a < 3; a++) {
      const v = this.pos[this.index[k] * 3 + a]; if (v < min[a]) min[a] = v; if (v > max[a]) max[a] = v;
    }
    return { min, max };
  }
}

/** Length of the longest of the lines across a grid. */
function longest(lines, steps, p) {
  let best = 0;
  for (const k of new Set([0, lines >> 1, lines])) {
    let l = 0;
    for (let s = 0; s < steps; s++) { const a = p(k, s), b = p(k, s + 1); l += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
    best = Math.max(best, l);
  }
  return best;
}

/** The same "random" numbers every time, so a room looks the same whenever it is opened. */
export function dice(seed) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
