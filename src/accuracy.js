// Scale correction, error estimate, and how the phone is held.
import { dot, norm } from './math.js';

export const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Which screen direction is `up` for the user, as [x, y] with one of them 0: a phone may be held sideways
 * while its screen stays upright. Gravity tells, except when the phone points down at something. Then it is
 * the direction the user was last `facing`. Near a diagonal the previous answer stands.
 */
export function howHeld(cameraMatrix, { up, facing }) {
  const right = cameraMatrix.slice(0, 3), top = cameraMatrix.slice(4, 7);
  const forward = [-cameraMatrix[8], -cameraMatrix[9], -cameraMatrix[10]];
  // 1 when the camera looks at the horizon, 0 when it looks straight down: how much gravity can tell.
  const level = Math.hypot(forward[0], forward[2]);
  let x = right[1], y = top[1];
  if (level > 0.5) facing = norm([forward[0], 0, forward[2]]);
  else if (facing) {
    // Pointing down, a slight tilt of the hand outweighs gravity's faint hint, so facing decides.
    const sign = forward[1] < 0 ? 1 : -1;
    x += sign * dot(right, facing);
    y += sign * dot(top, facing);
  } else if (level < 0.3) return { up, facing };
  if (Math.abs(Math.abs(x) - Math.abs(y)) > 0.2 * Math.hypot(x, y)) {
    up = Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)];
  }
  return { up, facing };
}

/**
 * The phone's own answer: how far the display was turned (screen.orientation.angle) when AR was started.
 * AR may then show an upright-only view, so this says which side of that view is up.
 */
export const upFromScreen = (angle) => ({ 90: [1, 0], 180: [0, -1], 270: [-1, 0] })[angle] ?? [0, 1];

/** The answer when `up` is known, from the phone or the user, so this is the way the user faces. */
export function heldAs(cameraMatrix, up) {
  const [x, y, z] = [0, 1, 2].map((i) => up[0] * cameraMatrix[i] + up[1] * cameraMatrix[4 + i]);
  return { up, facing: Math.hypot(x, z) > 0.3 ? norm(cameraMatrix[9] > 0 ? [x, 0, z] : [-x, 0, -z]) : null };
}

// Assumed one-sigma errors, in metres. Engineering estimates, not measured on a device.
// `plane` and `point` are how far off the surface may be, `sight` the share by which the
// phone misjudges its own movement;// `mark` grows with distance.
const SIGMA = { plane: 0.01, point: 0.025, sight: 0.02, mark: 0.0015, scale: 0.01 };

/** Relative error of one reading, before the scale error all readings share. */
function readingError(length, { kind, distance, anchored, slid }) {
  // Without a detected surface to go by, a short slide tells less about a far thing.
  const sight = SIGMA.sight * (anchored || !slid ? 1 : Math.max(1, distance / slid / 4));
  return Math.hypot((SIGMA.mark * distance * Math.SQRT2) / length, kind === 'sight' ? sight : SIGMA[kind] / distance);
}

/**
 * AR tracking has a scale error that is constant within one session and different in the next.
 * Each length the user knows refines the estimate, weighted by how precisely it was read,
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
  /** `key` identifies the photo, so correcting it twice replaces the first correction. */
  addReference(key, known, measured, reading) {
    const ratio = known / measured;
    if (!Number.isFinite(ratio) || Math.abs(ratio - 1) > 0.25) return false;
    const error = readingError(known, reading);
    // Too far off to be the shared scale: a bad reading of this photo only, so do not spread it.
    if (Math.abs(ratio - 1) < 0.03 + 2 * error) this.references.set(key, { ratio, precision: 1 / error ** 2 });
    return true;
  }
}

/** Estimated error of a length, two sigma. */
export const tolerance = (length, reading, calibration) =>
  2 * length * Math.hypot(readingError(length, reading), calibration.sigma);
