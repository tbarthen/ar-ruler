// Vectors are [x, y, z]; matrices are column-major arrays of 16, as in WebGL.
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => len(sub(a, b));
export const norm = (a) => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [0, 0, 0]; };
export const mid = (a, b) => mul(add(a, b), 0.5);
/** Part of `a` perpendicular to unit vector `n`. */
export const reject = (a, n) => sub(a, mul(n, dot(a, n)));

export function matMul(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3];
  }
  return o;
}
export const transformPoint = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
/** Inverse of a rotation + translation matrix applied to a point. */
export function inverseRigidPoint(m, p) {
  const d = [p[0] - m[12], p[1] - m[13], p[2] - m[14]];
  return [0, 4, 8].map((i) => m[i] * d[0] + m[i + 1] * d[1] + m[i + 2] * d[2]);
}
/** World point to normalized device coordinates, or null if behind the camera. */
export function project(viewProj, p) {
  const w = viewProj[3] * p[0] + viewProj[7] * p[1] + viewProj[11] * p[2] + viewProj[15];
  if (w <= 1e-6) return null;
  const q = transformPoint(viewProj, p);
  return [q[0] / w, q[1] / w];
}
