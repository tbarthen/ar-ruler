// Everything that turns noisy AR readings into the best available number.
import { add, mul, sub, dist, dot, norm } from './math.js';

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Outlier-resistant average of 3D samples. `spread` is the RMS distance of the kept samples. */
export function robustPoint(samples) {
  const center = [0, 1, 2].map((i) => median(samples.map((s) => s[i])));
  const cutoff = Math.max(0.001, 3 * median(samples.map((s) => dist(s, center))));
  const kept = samples.filter((s) => dist(s, center) <= cutoff);
  const point = mul(kept.reduce(add, [0, 0, 0]), 1 / kept.length);
  const spread = Math.sqrt(kept.reduce((t, s) => t + dist(s, point) ** 2, 0) / kept.length);
  return { point, spread, kept: kept.length };
}

/**
 * Which screen direction is `up` for the user, as [x, y] with one of them 0: a phone may be held sideways
 * while its screen stays upright. Gravity tells, except when the phone points down at something. Then it is
 * the direction the user was last `facing`. Near a diagonal the previous answer stands.
 */
export function howHeld(cameraMatrix, { up, facing }) {
  const right = cameraMatrix.slice(0, 3), top = cameraMatrix.slice(4, 7);
  const forward = [-cameraMatrix[8], 0, -cameraMatrix[10]];
  let x = right[1], y = top[1];
  if (Math.hypot(x, y) > 0.25) {
    if (Math.hypot(forward[0], forward[2]) > 0.25) facing = norm(forward);
  } else if (facing) {
    x = dot(right, facing);
    y = dot(top, facing);
  } else return { up, facing };
  const size = Math.hypot(x, y);
  if (Math.abs(Math.abs(x) - Math.abs(y)) > 0.2 * size) {
    up = Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)];
  }
  return { up, facing };
}

/** Prefer a fitted plane (less noisy) unless a feature point is clearly in front of it. */
export function pickHit(plane, point) {
  if (!plane || !point) return plane || point || null;
  return point.distance < plane.distance - (0.03 + 0.02 * plane.distance) ? point : plane;
}

/** Where a ray meets a measured surface. Feature points have no dependable tilt, so only their distance is used. */
export function onRay({ origin, direction }, { point, normal, kind }) {
  const to = sub(point, origin);
  const slope = dot(direction, normal);
  const t = kind !== 'point' && Math.abs(slope) > 0.1 ? dot(to, normal) / slope : dot(to, direction);
  return t > 0.05 && t < 30 ? add(origin, mul(direction, t)) : null;
}

/**
 * A tap on the edge of something often reads the floor or table behind it. People tap the object, not
 * what is behind it, so take the nearest surface found around the finger, extended to the tapped ray.
 * `center` is the surface straight under the finger, or null.
 */
export function foreground(ray, center, around) {
  const reach = (s) => { const p = s && onRay(ray, s); return p ? dist(p, ray.origin) : Infinity; };
  let best = center, distance = reach(center);
  for (const s of around) {
    const d = reach(s);
    // A surface that only meets the ray far in front of where it was seen is edge-on, not in front.
    if (d < 0.7 * dist(s.point, ray.origin)) continue;
    const margin = s.kind === 'depth' ? 0.05 + 0.05 * d : 0.01;
    if (d < distance - margin) { best = s; distance = d; }
  }
  return distance < Infinity ? best : null;
}

/** Point on the vertical line through `base` closest to the aiming ray; null if looking along the line. */
export function uprightPoint(base, origin, direction) {
  const d = norm(direction);
  const b = d[1];
  const denom = 1 - b * b;
  if (denom < 0.02) return null;
  const w = sub(base, origin);
  const alongRay = (dot(w, d) - b * w[1]) / denom;
  if (alongRay <= 0) return null;
  return [base[0], origin[1] + alongRay * b, base[2]];
}

/**
 * Decides without asking whether the user is measuring a height: the first end is on something level,
 * and they now aim straight above it rather than further along the same surface.
 * `active` is the previous answer, and widens the zone so it does not flicker.
 */
export function heightAim(base, normal, origin, direction, hit, active) {
  if (Math.abs(normal[1]) < 0.7) return null;
  if (hit && Math.abs(hit[1] - base[1]) < 0.05) return null;
  const point = uprightPoint(base, origin, direction);
  if (!point || point[1] - base[1] < 0.05) return null;
  const angle = Math.acos(Math.min(1, dot(norm(sub(point, origin)), norm(direction))));
  return angle < (active ? 0.12 : 0.08) ? point : null;
}

// Assumed one-sigma errors. These are engineering estimates, not measured on a device.
export const SIGMA = { plane: 0.003, point: 0.007, depth: 0.02, upright: 0.005, calibrationAim: 0.003, scale: 0.01 };

/**
 * AR tracking has a scale error that is constant within one session and different in the next.
 * Each measured reference refines the estimate, weighted by how precisely its length pins it down,
 * so a credit card barely moves the scale and a door height nearly fixes it.
 */
export class ScaleCalibration {
  constructor() { this.references = new Map(); }
  get precision() {
    return [...this.references.values()].reduce((t, r) => t + r.precision, 1 / SIGMA.scale ** 2);
  }
  get scale() {
    const sum = [...this.references.values()].reduce((t, r) => t + r.precision * r.ratio, 1 / SIGMA.scale ** 2);
    return sum / this.precision;
  }
  get sigma() { return 1 / Math.sqrt(this.precision); }
  /**
   * `key` identifies the measurement, so correcting it twice replaces the first correction.
   * Returns false, changing nothing, if the reading cannot plausibly be that length.
   */
  addReference(key, known, measured) {
    const ratio = known / measured;
    const sigma = (SIGMA.calibrationAim * Math.SQRT2) / known;
    if (!Number.isFinite(ratio) || Math.abs(ratio - 1) > 0.06 + 2 * sigma) return false;
    this.references.set(key, { ratio, precision: 1 / sigma ** 2 });
    return true;
  }
}

/** Estimated error of a length, two sigma. */
export function tolerance(length, endA, endB, calibration) {
  const end = (e) => SIGMA[e.kind] ** 2 + e.spread ** 2 + (e.aim ?? 0) ** 2;
  return 2 * Math.sqrt(end(endA) + end(endB) + (length * calibration.sigma) ** 2);
}
