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

/** Prefer a fitted plane (less noisy) unless a feature point is clearly in front of it. */
export function pickHit(plane, point) {
  if (!plane || !point) return plane || point || null;
  return point.distance < plane.distance - (0.03 + 0.02 * plane.distance) ? point : plane;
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

// Assumed one-sigma errors. These are engineering estimates, not measured on a device.
export const SIGMA = { plane: 0.003, point: 0.007, upright: 0.005, calibrationAim: 0.003, scale: 0.01 };

/**
 * AR tracking has a scale error that is constant within one session and different in the next.
 * Each measured reference refines the estimate, weighted by how precisely its length pins it down,
 * so a credit card barely moves the scale and a door height nearly fixes it.
 */
export class ScaleCalibration {
  constructor() { this.reset(); }
  reset() {
    this.precision = 1 / SIGMA.scale ** 2;
    this.weighted = this.precision;
    this.count = 0;
  }
  get scale() { return this.weighted / this.precision; }
  get sigma() { return 1 / Math.sqrt(this.precision); }
  /** Returns false, changing nothing, if the reading cannot plausibly be that object. */
  addReference(known, measured) {
    const ratio = known / measured;
    const sigma = (SIGMA.calibrationAim * Math.SQRT2) / known;
    if (!Number.isFinite(ratio) || Math.abs(ratio - 1) > 0.06 + 2 * sigma) return false;
    const p = 1 / sigma ** 2;
    this.precision += p;
    this.weighted += p * ratio;
    this.count++;
    return true;
  }
}

/** Estimated error of a length, two sigma. */
export function tolerance(length, endA, endB, calibration) {
  const end = (e) => SIGMA[e.kind] ** 2 + e.spread ** 2;
  return 2 * Math.sqrt(end(endA) + end(endB) + (length * calibration.sigma) ** 2);
}
