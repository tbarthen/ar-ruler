// Works out the room from where the phone was aimed. Metres in; +y is up, as in WebXR.
import { dot, norm } from '../math.js';

export const INCH = 0.0254;
const at = (ray, t) => ray.from.map((v, i) => v + ray.dir[i] * t);

/** Where the phone was aimed: the middle one of the last few, so the jolt of the tap itself does not count. */
export function steady(rays, now) {
  const calm = rays.filter((r) => now - r.time > 60 && now - r.time < 320), list = calm.length > 2 ? calm : rays.slice(-3);
  const sum = norm([0, 1, 2].map((i) => list.reduce((t, r) => t + r.dir[i], 0)));
  return { from: [0, 1, 2].map((i) => list.reduce((t, r) => t + r.from[i], 0) / list.length), dir: sum };
}
/** Where a line of sight meets the level `y`, or null if it never does or very far off. */
export function onLevel(ray, y) {
  const t = (y - ray.from[1]) / ray.dir[1];
  return t > 0.1 && t < 15 ? at(ray, t) : null;
}
/** The height at which a line of sight passes a spot on the floor, seen as standing on a wall there. */
export function heightAbove(ray, foot) {
  const flat = Math.hypot(ray.dir[0], ray.dir[2]), away = Math.hypot(foot[0] - ray.from[0], foot[2] - ray.from[2]);
  return flat < 0.05 ? null : ray.from[1] + ray.dir[1] * away / flat - foot[1];
}

/** Four corners of the ceiling, going round → a rectangle. `off` is how far from square they were, 0 to 1. */
export function fitRoom(points) {
  const p = points.map(([x, , z]) => [x, -z]), mid = [0, 1].map((k) => p.reduce((t, q) => t + q[k], 0) / 4);
  // Clockwise seen from above, starting with the first one marked.
  const turn = (q) => (Math.atan2(p[0][1] - mid[1], p[0][0] - mid[0]) - Math.atan2(q[1] - mid[1], q[0] - mid[0]) + 4 * Math.PI) % (2 * Math.PI);
  const c = [p[0], ...p.slice(1).sort((a, b) => turn(a) - turn(b))], side = (i) => [c[(i + 1) % 4][0] - c[i][0], c[(i + 1) % 4][1] - c[i][1]], long = [0, 1, 2, 3].map((i) => Math.hypot(...side(i)));
  let u = 0, v = 0; for (let i = 0; i < 4; i++) { const a = Math.atan2(side(i)[1], side(i)[0]) + i * Math.PI / 2; u += Math.cos(a) * long[i]; v += Math.sin(a) * long[i]; }
  const angle = Math.atan2(v, u), w = (long[0] + long[2]) / 2, d = (long[1] + long[3]) / 2, x = [Math.cos(angle), Math.sin(angle)], y = [-x[1], x[0]];
  const uneven = Math.max(Math.abs(long[0] - long[2]) / w, Math.abs(long[1] - long[3]) / d), skew = Math.max(...[0, 1, 2, 3].map((i) => Math.abs((side(i)[0] * side((i + 1) % 4)[0] + side(i)[1] * side((i + 1) % 4)[1]) / (long[i] * long[(i + 1) % 4]))));
  return { origin: [mid[0] - x[0] * w / 2 - y[0] * d / 2, mid[1] - x[1] * w / 2 - y[1] * d / 2], x, y, w, d, off: Math.max(uneven, skew) };
}
/** A place in the world → the room's own x and y. */
export const toRoom = (fit, [px, , pz]) => { const a = px - fit.origin[0], b = -pz - fit.origin[1]; return [a * fit.x[0] + b * fit.x[1], a * fit.y[0] + b * fit.y[1]]; };
export const toWorld = (fit, x, y, height) => [fit.origin[0] + x * fit.x[0] + y * fit.y[0], height, -(fit.origin[1] + x * fit.x[1] + y * fit.y[1])];

/** Which wall the phone was aimed at, and where on it: { wall, along, up }. Pass `wall` to stay on one. */
export function onWalls(ray, fit, floor, wall) {
  const [x, y] = toRoom(fit, ray.from), far = toRoom(fit, at(ray, 1)), dx = far[0] - x, dy = far[1] - y;
  const reach = [dy < 0 ? -y / dy : Infinity, dx > 0 ? (fit.w - x) / dx : Infinity, dy > 0 ? (fit.d - y) / dy : Infinity, dx < 0 ? -x / dx : Infinity];
  const k = wall ?? reach.indexOf(Math.min(...reach)), t = reach[k];
  if (!Number.isFinite(t) || t < 0 || t > 15) return null;
  return { wall: k, along: k % 2 ? y + t * dy : x + t * dx, up: ray.from[1] + t * ray.dir[1] - floor };
}
/** Two marked corners → a door, closet or window, in inches. */
export function opening(kind, a, b, fit) {
  const L = (a.wall % 2 ? fit.d : fit.w) / INCH, along = [a.along, b.along].map((v) => Math.max(0, Math.min(L, v / INCH))).sort((p, q) => p - q), ups = [a.up, b.up].map((v) => v / INCH);
  const width = Math.max(12, along[1] - along[0]), window = kind === 'window';
  return { kind, wall: a.wall, at: Math.round(Math.max(1, Math.min(along[0], L - width - 1))), width: Math.round(Math.min(width, L - 2)), bottom: window ? Math.round(Math.max(0, Math.min(...ups))) : 0, top: Math.round(window ? Math.max(...ups) : (ups[0] + ups[1]) / 2) };
}
/** Where the back corner is marked: on top if the phone looks down on it well enough, else at the floor. */
export const overTop = (eye, floor, height) => eye - floor - height > 0.2;
/** A piece of furniture from its two front corners, its height and one back corner, in inches. */
export function furniture(left, right, height, back) {
  const w = Math.hypot(right[0] - left[0], right[2] - left[2]), x = [(right[0] - left[0]) / w, (right[2] - left[2]) / w], b = [back[0] - right[0], back[2] - right[2]];
  return { w: Math.round(w / INCH), d: Math.round(Math.abs(b[0] * x[1] - b[1] * x[0]) / INCH), h: Math.round(height / INCH) };
}
/** A bed: the same from its foot, then the headboard's height above its back corner. `top` is how high one lies. */
export const bedFrom = (left, right, top, back, headboard) => { const { w, d } = furniture(left, right, top, back), up = Math.round(top / INCH); return { w, d, h: Math.max(up, Math.round(headboard / INCH)), top: up }; };
export const lookingAt = (matrix) => ({ from: [matrix[12], matrix[13], matrix[14]], dir: norm([-matrix[8], -matrix[9], -matrix[10]]) });
/** Whether a surface found by the phone is level and facing up. */
export const isFloor = (matrix) => dot(norm([matrix[4], matrix[5], matrix[6]]), [0, 1, 0]) > 0.95;
