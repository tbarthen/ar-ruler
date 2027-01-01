// Draws the room, and works out its light.
// Light is found by sending many tiny lights round the room: from every lamp, and from the places that
// lamplight lands on. Each adds what it can see to a light map. The camera then moves freely at no cost,
// and the picture settles from rough to soft within a few seconds after a change.
import { LAYER, SCAN, SCANNED, SIZE } from './textures.js';
import { surfaces } from './warm.js';

export const FLAG = { metal: 1, cutout: 2, mirror: 4, paper: 8, art: 16, sky: 32, lampshade: 64, shape: 128 };
const TILE = 256, NEAR = 0.4, FAR = 700;
const A = (FAR + NEAR) / (FAR - NEAR), B = -2 * FAR * NEAR / (FAR - NEAR);

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp samplerCube; precision highp sampler2DArray; precision highp sampler2DShadow; // phones read coarsely unless told not to
`;
const MATERIAL = `uniform sampler2D uMats; uniform sampler2DArray uPatterns, uScans; uniform sampler2D uPaper, uArt;
struct Look { vec3 colour; float height, rough, bump, sheen, glow; int flags; vec2 tilt; bool gap; float there; };
Look look(int m, vec2 uv) {
  vec4 a = texelFetch(uMats, ivec2(0, m), 0), b = texelFetch(uMats, ivec2(1, m), 0), c = texelFetch(uMats, ivec2(2, m), 0), d = texelFetch(uMats, ivec2(3, m), 0);
  int flags = int(d.w);
  vec4 t = (flags & ${FLAG.paper}) != 0 ? texture(uPaper, uv / 48.) : texture(uPatterns, vec3(uv / b.w, a.w));
  vec3 col = mix(mix(a.rgb, b.rgb, t.g), c.rgb, t.a) * t.r * 1.992;
  float there = 1.; bool art = (flags & ${FLAG.art}) != 0;
  if (art) { vec4 s = texture(uArt, uv); col = s.rgb / max(s.a, .02); if ((flags & ${FLAG.shape}) != 0) there = s.a; } // a picture cut out along its own edge is only there where it is
  // A scanned surface: how light each spot is, which way it tilts, and how much of the second colour it takes, or how tall its pile is.
  vec4 e = texelFetch(uMats, ivec2(4, m), 0), f = texelFetch(uMats, ivec2(5, m), 0); vec2 tilt = vec2(0.); bool gap = false;
  if (e.x > 0.) {
    vec4 q = texture(uScans, vec3((art ? uv * vec2(textureSize(uArt, 0)) : uv) / e.y, e.x - 1.)); tilt = (q.gb - .502) * e.z; float light = mix(1., q.r * 1.992, f.z);
    if (f.x > 0.) col = mix(a.rgb, b.rgb, q.a);
    if (f.y > 0.) { gap = q.a < f.y - .02; light *= .5 + .62 * f.y + .25 * q.a; }
    col *= light;
  }
  return Look(col, t.b, c.w, d.y, d.z, d.x, flags, tilt, gap || there < .5, there);
}`;
// Seen from outside, the walls between the eye and the room are left out, with what hangs on them, and so is anything right in front of the eye.
const OPEN = `uniform vec3 uFromEye, uSize; uniform int uOpen, uHide;
bool leftOut(vec3 P, int O) {
  if (uOpen == 0) return false;
  if (O >= 20) return O < 51 && (uHide >> (O - 20) & 1) == 1;
  if (O == 0 || (O >= 4 && O <= 7) || O == 9 || O == 11) return false;
  float reach = O <= 2 ? 2.5 : O == 10 ? 4. : 9.;
  for (int k = 0; k < 2; k++) if ((uFromEye[k] < 4. && P[k] < reach) || (uFromEye[k] > uSize[k] - 4. && P[k] > uSize[k] - reach)) return true;
  return O == 10 && uFromEye.z > uSize.z - 4. && P.z > uSize.z - 4.;
}`;
const VERT = `${HEAD}
layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec2 uv; layout(location=3) in vec2 light; layout(location=4) in uvec4 tag;
uniform mat4 uView; out vec3 P, N; centroid out vec2 UV, L; // centroid: never read beside a chart at an outline
 flat out int M; flat out int O; flat out int G;
uniform vec4 uFromTo[8], uSpin[8]; // pieces being moved by hand: from x, y to x, y; their group and how far they turned
void main() {
  P = pos; N = nor; UV = uv; L = light; M = int(tag.x); O = int(tag.y); G = int(tag.z);
  if (G > 0) for (int i = 0; i < 8; i++) if (int(uSpin[i].x) == G) {
    mat2 r = mat2(uSpin[i].y, uSpin[i].z, -uSpin[i].z, uSpin[i].y); P.xy = r * (P.xy - uFromTo[i].xy) + uFromTo[i].zw; N.xy = r * N.xy; break;
  }
  gl_Position = uView * vec4(P, 1.);
}`;

const DRAW = `${HEAD}${MATERIAL}${OPEN}
in vec3 P, N; centroid in vec2 UV, L; flat in int M; flat in int O; flat in int G; out vec4 colour;
uniform vec4 uWas[4], uWarn[2]; // group, and how red or amber it glows
uniform sampler2D uLight, uToward, uMirror; uniform samplerCube uProbe;
uniform vec3 uEye, uRoom, uProbeAt; uniform vec2 uScreen; uniform vec4 uClip; uniform float uMean, uSky, uShine, uPicked; uniform int uPick;
uniform mat4 uView; uniform sampler2D uDeep, uFloor, uGarden; uniform float uStill, uLens; uniform int uHeight;
float spin(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec2 chance(float n) { return fract(vec2(spin(gl_FragCoord.xy + n * 5.7), spin(gl_FragCoord.yx + 47. + n * 11.3)) + (uStill + n * 7.) * vec2(.7548777, .5698403)); }
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
void main() {
  if (dot(vec4(P, 1.), uClip) < 0. || leftOut(P, O)) discard;
  Look k = look(M, UV);
  if (uStill > 0. && k.there < 1.) k.gap = k.there < .1 + .8 * chance(5.).x; // its edge gets smooth over many pictures
  if (k.gap || ((k.flags & ${FLAG.cutout}) != 0 && k.height < .2)) discard;
  if ((k.flags & ${FLAG.mirror}) != 0) { colour = vec4(texture(uMirror, gl_FragCoord.xy / uScreen).rgb * .93, 1.); return; }
  if ((k.flags & ${FLAG.sky}) != 0) {
    // A garden, as far off as it looks: which part shows depends on where the eye is. Bright, the way a camera set for the room sees it.
    vec3 o = normalize(P - uEye), out1 = -normalize(N); vec2 q = vec2(.5 + atan(dot(o, cross(out1, vec3(0., 0., 1.))), max(dot(o, out1), .001)) / 3.267, (asin(o.z) + .611) / 1.571);
    vec3 s = texture(uGarden, clamp(q, .002, .998)).rgb; s = mix(s * 3.6, vec3(1.9, 2., 2.1), .05 + .4 * smoothstep(.36, .7, q.y));
    colour = vec4(s * uSky, 1.); return;
  }
  vec3 V = normalize(uEye - P), n = normalize(N);
  vec3 g = n;
  if (k.bump > 0.) { // tiny relief from the pattern's height
    vec3 px = dFdx(P), py = dFdy(P); float hx = dFdx(k.height), hy = dFdy(k.height);
    vec3 r1 = cross(py, n), r2 = cross(n, px); float det = dot(px, r1);
    vec3 grad = sign(det) * (hx * r1 + hy * r2) * k.bump;
    g = normalize(abs(det) * n - grad + n * 1e-9);
    if (dot(g, n) < .2) g = normalize(g + n * .5);
  }
  if (k.tilt != vec2(0.)) {
    vec3 px = dFdx(P), py = dFdy(P), b1 = cross(py, n), b2 = cross(n, px); vec2 dots = (k.flags & ${FLAG.art}) != 0 ? vec2(textureSize(uArt, 0)) : vec2(1.), ux = dFdx(UV) * dots, uy = dFdy(UV) * dots;
    vec3 T = b1 * ux.x + b2 * uy.x, B = b1 * ux.y + b2 * uy.y; float big = max(dot(T, T), dot(B, B));
    if (big > 0.) { g = normalize(g + (T * k.tilt.x - B * k.tilt.y) / sqrt(big)); if (dot(g, V) < .05) g = normalize(g + V * (.05 - dot(g, V))); }
  }
  vec3 E = texture(uLight, L).rgb;
  for (int i = 0; i < 4; i++) if (uWas[i].z > uWas[i].x) { // no light was worked out for where a piece stood that is being moved
    vec2 far = max(uWas[i].xy - P.xy, P.xy - uWas[i].zw); E = max(E, vec3(1., .84, .68) * uMean * .8 * smoothstep(9., 1., max(far.x, far.y)));
  } vec4 t = texture(uToward, L);
  vec3 toward = t.xyz / max(t.w, 1e-9); float focus = clamp(length(toward), 0., 1.); vec3 D = focus > .01 ? toward / focus : n;
  float shape = mix(1., clamp((max(dot(g, D), 0.) + .12) / (max(dot(n, D), 0.) + .12), 0., 1.9), focus * .92);
  E *= shape;
  if (uStill > 0. && k.glow <= 0.) { // Where things touch: is something close by in the way of the light?
    vec2 c = chance(0.); float a = c.x * 6.2832, up = sqrt(1. - c.y), out1 = sqrt(c.y); vec3 t1 = normalize(abs(n.z) < .9 ? cross(n, vec3(0., 0., 1.)) : cross(n, vec3(1., 0., 0.))), t2 = cross(n, t1), d = n * up + (t1 * cos(a) + t2 * sin(a)) * out1;
    float start = chance(1.).x, dim = 0.;
    for (int i = 0; i < 7; i++) { float q = (float(i) + start) / 7., far = .12 + 7. * q * q; vec4 h = uView * vec4(P + n * .12 + d * far, 1.); vec2 at = h.xy / h.w * .5 + .5; if (at.x < 0. || at.y < 0. || at.x > 1. || at.y > 1.) break; float seen = texture(uDeep, at).r; if (seen < h.w * .997 - .08 - far * .02 && seen > h.w - 5. - far) { dim = 1. - far / 9.; break; } }
    E *= 1. - dim * .8;
  }
  float facing = max(dot(g, V), 0.); bool metal = (k.flags & ${FLAG.metal}) != 0;
  vec3 col = metal ? vec3(0.) : k.colour * E;
  float gloss = 1. - k.rough;
  if (uShine > 0. && k.rough < 1.) { // at 1 it is dead flat, like wall paint
    vec3 R = reflect(-V, g), inv = 1. / R, hi = (uRoom - P) * inv, lo = -P * inv, far = max(hi, lo);
    vec3 hit = P + R * min(min(far.x, far.y), far.z) - uProbeAt;
    vec3 mirror = textureLod(uProbe, hit, k.rough * 6.).rgb;
    vec3 F0 = metal ? k.colour : vec3(.04);
    vec3 F = F0 + (max(vec3(gloss), F0) - F0) * pow(1. - facing, 5.);
    float open = clamp(lum(E) / (uMean * .7 + 1e-9), .12, 1.);
    vec3 H = normalize(V + D); float a2 = pow(k.rough, 4.) + .0004, nh = max(dot(g, H), 0.), den = nh * nh * (a2 - 1.) + 1.;
    vec3 shown = mirror * F * open * (metal ? 1. : gloss * gloss * 1.6 + .1);
    if (uStill > 0. && P.z < .02 && n.z > .9 && k.rough < .7) { // the floor mirrors what stands on it, sharp where it touches and softer the higher up
      vec2 at = gl_FragCoord.xy / uScreen, c = chance(2.); at -= g.xy * .012; float z = texture(uFloor, at).a, l = z / max(facing, .08), wide = k.rough * k.rough * 1.5 * sqrt(-log(1. - c.y * .96)) * l / (distance(uEye, P) + l) * uLens;
      at += wide * vec2(cos(c.x * 6.2832) * uScreen.y / uScreen.x, sin(c.x * 6.2832) * 1.7); shown = min(texture(uFloor, clamp(at, .002, .998)).rgb, vec3(uMean * 14.)) * F * 1.15;
    }
    col += shown + E * F * min(a2 / (den * den) * .06, 3.) * focus * (metal ? 1. : gloss);
  }
  col += k.sheen * E * mix(vec3(1.), k.colour * 3., .8) * pow(1. - max(dot(normalize(n * 2.5 + g), V), 0.), 3.) * .42;
  if (k.glow > 0.) col = k.colour * k.glow * (.72 + .28 * facing) * ((k.flags & ${FLAG.lampshade}) != 0 ? .42 + .8 * exp(-pow((UV.y - 5.) / 4.2, 2.)) : 1.);
  if (O == uPick) col = mix(col, vec3(1., .82, .5) * uMean * 1.3, uPicked * (.16 + .5 * pow(1. - facing, 2.)));
  for (int i = 0; i < 2; i++) if (G > 0 && O != 5 && int(uWarn[i].x) == G) col = mix(col, vec3(1., uWarn[i].z, .05) * uMean * 1.6, uWarn[i].y * (.55 + .45 * pow(1. - facing, 2.)));
  colour = vec4(col, uHeight > 0 ? P.z : 1.);
}`;

const SHADOW_V = `${HEAD}
layout(location=0) in vec3 pos; uniform vec3 uFrom; uniform int uFace;
void main() { vec3 d = pos - uFrom; int k = uFace >> 1; float w = (uFace & 1) == 0 ? d[k] : -d[k]; vec2 q = k == 0 ? d.yz : k == 1 ? d.xz : d.xy; gl_Position = vec4(q, ${A.toFixed(8)} * w + ${B.toFixed(8)}, w); }`;
const BAKE_V = `${HEAD}
layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=3) in vec2 light; out vec3 P, N;
void main() { P = pos; N = nor; gl_Position = vec4(light * 2. - 1., 0., 1.); }`;
const BAKE_F = `${HEAD}
in vec3 P, N; layout(location=0) out vec4 light; layout(location=1) out vec4 toward;
uniform vec3 uFrom, uFlux, uAxis; uniform float uNear2; uniform sampler2DShadow uShadow;
void main() {
  vec3 n = normalize(N), v = uFrom - P; float d2 = dot(v, v); vec3 l = v / sqrt(d2);
  float c = max(dot(n, l), 0.), spread = dot(uAxis, uAxis) > 0. ? max(dot(uAxis, -l), 0.) * 4. : 1.;
  float f = c * spread / max(d2, uNear2);
  if (f > 0.) {
    vec3 d = P + n * .45 - uFrom, a = abs(d); int k = a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2;
    float w = a[k]; int face = k * 2 + (d[k] < 0. ? 1 : 0); vec2 q = (k == 0 ? d.yz : k == 1 ? d.xz : d.xy) / w * .5 + .5;
    q = clamp(q, ${(1 / TILE).toFixed(6)}, ${(1 - 1 / TILE).toFixed(6)});
    float near = max(w - .35 - w * .008, ${NEAR.toFixed(2)}), z = (${A.toFixed(8)} * near + ${B.toFixed(8)}) / near * .5 + .5;
    f *= texture(uShadow, vec3((q + vec2(face % 3, face / 3)) / vec2(3., 2.), z));
  }
  vec3 e = uFlux * f; float y = dot(e, vec3(.2126, .7152, .0722));
  light = vec4(e, 1.); toward = vec4(l * y, y);
}`;
const FULL = `${HEAD}out vec2 uv; void main() { uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(uv * 2. - 1., 0., 1.); }`;
const MIX = `${HEAD}in vec2 uv; uniform sampler2D uA, uB; uniform float uShare; layout(location=0) out vec4 light; layout(location=1) out vec4 toward; uniform sampler2D uA2, uB2;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); light = mix(texelFetch(uA, p, 0), texelFetch(uB, p, 0), uShare); toward = mix(texelFetch(uA2, p, 0), texelFetch(uB2, p, 0), uShare); }`;
// Dots between charts take their neighbours' light, so none shows as a dark line.
const SPREAD = `${HEAD}in vec2 uv; uniform sampler2D uA, uA2; layout(location=0) out vec4 light; layout(location=1) out vec4 toward;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); light = texelFetch(uA, p, 0); toward = texelFetch(uA2, p, 0);
  if (light.a <= 0.) { vec4 s = vec4(0.), t = vec4(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 q = clamp(p + ivec2(x, y), ivec2(0), textureSize(uA, 0) - 1); vec4 c = texelFetch(uA, q, 0); if (c.a > 0.) { s += c; t += texelFetch(uA2, q, 0); } } if (s.a > 0.) { light = s / s.a; toward = t / s.a; } } }`;
const DOWN = `${HEAD}in vec2 uv; uniform sampler2D uA; uniform float uFirst; out vec4 c;
void main() { vec2 t = 1. / vec2(textureSize(uA, 0)); vec3 s = vec3(0.); float n = 0.; for (int y = -1; y <= 1; y += 2) for (int x = -1; x <= 1; x += 2) { vec3 q = texture(uA, uv + vec2(x, y) * t).rgb; float w = uFirst > 0. ? 1. / (1. + max(q.r, max(q.g, q.b)) * uFirst) : 1.; s += q * w; n += w; } c = vec4(s / n, 1.); }`;
const UP = `${HEAD}in vec2 uv; uniform sampler2D uA; uniform float uAmount; out vec4 c;
void main() { vec2 t = 1. / vec2(textureSize(uA, 0)); vec3 s = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture(uA, uv + vec2(x, y) * t).rgb * float((2 - abs(x)) * (2 - abs(y))); c = vec4(s / 16. * uAmount, 1.); }`;
// AgX: bright lamps fade to white the way they do in a photo. After Troy Sobotka; fit by Benjamin Wrensch.
const FINISH = `${HEAD}in vec2 uv; uniform sampler2D uA, uB, uOld; uniform float uExposure, uFade, uTime; uniform vec3 uWhite; out vec4 c;
uniform sampler2D uMarks; uniform vec4 uMark; // what is where, and how strong and wide the outline of movable pieces is, in shares of the picture
int piece(vec2 p) { vec4 k = texture(uMarks, p) * 255.; int o = int(k.r + .5), g = int(k.b + .5); return o == 5 || o == 8 || g > 199 ? 0 : g; } // rugs and pictures come along, but nobody drags by them
vec3 agx(vec3 v) {
  v = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * v;
  v = clamp((log2(max(v, 1e-10)) + 12.47393) / 16.5, 0., 1.); vec3 x2 = v * v, x4 = x2 * x2;
  v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + .4298 * x2 + .1191 * v - .00232;
  v = pow(max(v, 0.), vec3(1.22)); v = mix(vec3(dot(v, vec3(.2126, .7152, .0722))), v, .97);
  return clamp(mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * v, 0., 1.);
}
void main() {
  vec3 s = mix(texture(uA, uv).rgb, texture(uB, uv).rgb, .055) * uWhite * uExposure;
  vec2 q = uv - .5; s *= 1. - dot(q, q) * .38;
  vec3 o = agx(s);
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + uTime) * 43758.5453); o += (g - .5) / 170.;
  if (uMark.x > 0.) {
    int me = piece(uv); float other = 0., dark = 0.;
    for (int i = 0; i < 10; i++) { float a = float(i) * .6283; vec2 r = vec2(cos(a), sin(a)) * uMark.yz; if (piece(uv + r * .5) != me) other += .05; if (piece(uv + r) != me) other += .05; if (piece(uv + r * 2.2) != me) dark += .1; }
    if (other > .9) other = dark = 0.; // a pinhole between two shapes, not an outline
    o = mix(o, o * .6, uMark.x * smoothstep(0., .5, dark) * .5); o = mix(o, vec3(1., .82, .5), uMark.x * smoothstep(.05, .4, other));
  }
  c = vec4(o, 1.);
}`;
const CROSS = `${HEAD}in vec2 uv; uniform sampler2D uA; uniform float uAmount; out vec4 c; void main() { c = vec4(texture(uA, uv).rgb, uAmount); }`;
// A still picture gathers from many, each a hair's breadth apart. Bright dots count for less, so that edges beside lamps come out smooth.
const GATHER = `${HEAD}in vec2 uv; uniform sampler2D uA; uniform float uAmount, uFirst; out vec4 c; void main() { vec3 v = texture(uA, uv).rgb; c = vec4(v / (1. + uFirst * max(v.r, max(v.g, v.b))), uAmount); }`;
const GATHERED = `${HEAD}in vec2 uv; uniform sampler2D uA; uniform float uFirst; out vec4 c; void main() { vec3 v = texture(uA, uv).rgb; c = vec4(v / max(1e-4, 1. - uFirst * max(v.r, max(v.g, v.b))), 1.); }`;
const PICK = `${HEAD}${MATERIAL}${OPEN} in vec3 P, N; centroid in vec2 UV, L; flat in int M; flat in int O; flat in int G; out vec4 c; uniform vec4 uClip;
void main() { if (dot(vec4(P, 1.), uClip) < 0. || leftOut(P, O)) discard; Look k = look(M, UV); if (k.gap || ((k.flags & ${FLAG.cutout}) != 0 && k.height < .2)) discard; c = vec4(float(O) / 255., float(M) / 255., float(G) / 255., 1.); }`;

// How far off the first thing seen is, in inches: that keeps its precision on every phone, which a depth buffer does not.
const DEEP = `${HEAD}${MATERIAL}${OPEN} in vec3 P, N; centroid in vec2 UV, L; flat in int M; flat in int O;
out vec4 c;
void main() { if (leftOut(P, O)) discard; Look k = look(M, UV); if (k.gap || ((k.flags & ${FLAG.cutout}) != 0 && k.height < .2)) discard; c = vec4(1. / gl_FragCoord.w); }`;

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const bright = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export class Painter {
  /** `onLost()` is called if the phone takes the graphics away; make a new Painter then. */
  constructor(canvas, { mapSize = 1536, onLost } = {}) {
    this.canvas = canvas; this.mapSize = mapSize;
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('This phone’s graphics can’t draw the room.');
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; onLost?.(); });
    gl.getExtension('OES_texture_float_linear'); gl.getExtension('EXT_float_blend');
    this.anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
    this.programs = {}; this.scene = null; this.rounds = 0; this.goal = 0; this.queue = []; this.fade = 0;
    this.none = gl.createVertexArray();
    this.mats = this.texture(gl.TEXTURE_2D, gl.NEAREST);
    // Until there is wallpaper or a picture, one dot stands in.
    for (const k of ['paper', 'art']) { this[k] = this.texture(gl.TEXTURE_2D, gl.LINEAR, gl.REPEAT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 0, 128, 0])); }
    this.shadow = this.texture(gl.TEXTURE_2D, gl.LINEAR); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, TILE * 3, TILE * 2);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.shadowTo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadow, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    [this.batch, this.sum, this.sum2, this.shown] = [0, 1, 2, 3].map(() => this.target(mapSize, mapSize, 2));
    this.probeSize = 128;
    this.probe = this.texture(gl.TEXTURE_CUBE_MAP, gl.LINEAR_MIPMAP_LINEAR); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 8, gl.RGBA16F, 128, 128);
    this.blank = this.texture(gl.TEXTURE_CUBE_MAP, gl.LINEAR); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.RGBA8, 1, 1);
    this.probeTo = gl.createFramebuffer(); this.probeDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.probeDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, 128, 128);
    this.pickTo = this.target(1, 1, 1, gl.RGBA8, true);
  }

  async load(progress) {
    const gl = this.gl, n = Object.keys(LAYER).length, count = Object.keys(SCANNED).length;
    this.scans = this.texture(gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 11, gl.RGBA8, SCAN, SCAN, count);
    this.garden = this.texture(gl.TEXTURE_2D, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([190, 215, 235, 255]));
    this.patterns = this.texture(gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, SIZE, SIZE, n);
    const put = (to, size) => (k, dots) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, to); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, dots ?? plain()); };
    const plain = () => { const all = new Uint8Array(SCAN * SCAN * 4).fill(128); for (let i = 3; i < all.length; i += 4) all[i] = 255; return all; };
    await Promise.all([surfaces(put(this.patterns, SIZE), put(this.scans, SCAN), progress), this.outside()]);
    for (const t of [this.scans, this.patterns]) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); this.sharpen(gl.TEXTURE_2D_ARRAY); }
  }

  /** What the window looks out on. Without it there is just sky. */
  async outside() {
    try {
      const response = await fetch(new URL('../../assets/garden.webp', import.meta.url)); if (!response.ok) throw new Error(`garden: ${response.status}`);
      const picture = await createImageBitmap(await response.blob(), { imageOrientation: 'flipY' }), gl = this.gl;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.garden); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, picture); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); picture.close();
    } catch (error) { console.warn(error); }
  }

  sharpen(kind) { const a = this.anisotropy; if (a) this.gl.texParameterf(kind, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, this.gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); }
  texture(kind, filter, wrap) {
    const gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(kind, t);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? filter : gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(kind, k, wrap ?? gl.CLAMP_TO_EDGE);
    return t;
  }
  target(w, h, layers = 1, format = this.gl.RGBA16F, depth = false) {
    const gl = this.gl, to = { w, h, fb: gl.createFramebuffer(), tex: [] };
    for (let i = 0; i < layers; i++) { to.tex.push(this.texture(gl.TEXTURE_2D, gl.LINEAR)); gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    to.tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(to.tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (depth) { to.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, to.depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, to.depth); }
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('This phone’s graphics can’t draw the room.');
    return to;
  }
  drop(to) { if (!to) return; const gl = this.gl; to.tex.forEach((t) => gl.deleteTexture(t)); gl.deleteFramebuffer(to.fb); if (to.depth) gl.deleteRenderbuffer(to.depth); }

  use(name, vertex, fragment, set) {
    const gl = this.gl;
    let p = this.programs[name];
    if (!p) {
      const part = (kind, code) => { const s = gl.createShader(kind); gl.shaderSource(s, code); gl.compileShader(s); return s; };
      const program = gl.createProgram(), v = part(gl.VERTEX_SHADER, vertex), f = part(gl.FRAGMENT_SHADER, fragment);
      gl.attachShader(program, v); gl.attachShader(program, f); gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(v)}${gl.getShaderInfoLog(f)}${gl.getProgramInfoLog(program)}`);
      const at = {}; for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const u = gl.getActiveUniform(program, i); at[u.name] = { at: gl.getUniformLocation(program, u.name), type: u.type }; }
      p = this.programs[name] = { program, at };
    }
    gl.useProgram(p.program); this.now = p; this.unit = 0;
    this.set(set);
  }
  set(values) {
    const gl = this.gl;
    for (const [name, v] of Object.entries(values)) {
      const u = this.now.at[name]; if (!u) continue;
      switch (u.type) {
        case gl.FLOAT: gl.uniform1f(u.at, v); break;
        case gl.INT: gl.uniform1i(u.at, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.at, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.at, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.at, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.at, false, v); break;
        default: { const kind = u.type === gl.SAMPLER_2D_ARRAY ? gl.TEXTURE_2D_ARRAY : u.type === gl.SAMPLER_CUBE ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D; gl.activeTexture(gl.TEXTURE0 + this.unit); gl.bindTexture(kind, v); gl.uniform1i(u.at, this.unit++); }
      }
    }
  }
  onto(to, x = 0, y = 0, w = to?.w ?? this.canvas.width, h = to?.h ?? this.canvas.height) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null); gl.viewport(x, y, w, h); }
  full() { const gl = this.gl; gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3); }

  /**
   * scene: { shape (from Shapes.pack), materials, lamps, size: [w, d, h], mirror?: [a, b, c, d], sky, key }
   * `keep`: go on showing the old light until the new has taken shape.
   */
  setScene(scene, quality = 1) {
    const gl = this.gl; this.shift();
    if (this.scene) { for (const b of this.scene.buffers) gl.deleteBuffer(b); gl.deleteVertexArray(this.scene.vao); }
    const { shape } = scene, vao = gl.createVertexArray(), buffers = [];
    gl.bindVertexArray(vao);
    const put = (i, data, n, int) => { const b = gl.createBuffer(); buffers.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); if (int) gl.vertexAttribIPointer(i, n, gl.UNSIGNED_BYTE, 0, 0); else gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0); };
    put(0, shape.pos, 3); put(1, shape.nor, 3); put(2, shape.uv, 2); put(3, shape.light, 2); put(4, shape.tag, 4, true);
    const e = gl.createBuffer(); buffers.push(e); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shape.index, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.scene = { ...scene, vao, buffers, count: shape.index.length };
    this.setMaterials(scene.materials);
    if (scene.paper) { gl.bindTexture(gl.TEXTURE_2D, this.paper); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, scene.paper.size, scene.paper.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, scene.paper.data); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); this.sharpen(gl.TEXTURE_2D); }
    if (scene.art) { gl.bindTexture(gl.TEXTURE_2D, this.art); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, scene.art); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); this.sharpen(gl.TEXTURE_2D); }
    this.relight(quality);
  }

  setMaterials(list) {
    const gl = this.gl, d = new Float32Array(128 * 24);
    list.forEach((m, i) => d.set([...m.colour, LAYER[m.pattern ?? 'plain'], ...(m.second ?? m.colour), m.scale ?? 48, ...(m.third ?? m.colour), m.rough ?? 0.85, m.glow ?? 0, m.bump ?? 0, m.sheen ?? 0, m.flags ?? 0,
      m.scan ? SCANNED[m.scan] + 1 : 0, m.size ?? 12, m.tilt ?? 1, 0, m.mixes ? 1 : 0, m.pile ?? 0, m.stain ?? 1, 0], i * 24));
    gl.bindTexture(gl.TEXTURE_2D, this.mats); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 6, 128, 0, gl.RGBA, gl.FLOAT, d);
    // What light bouncing off each one keeps.
    this.albedo = list.map((m) => m.colour.map((v, k) => Math.min(0.85, m.average?.[k] ?? v * 0.75 + (m.second?.[k] ?? v) * 0.25)));
  }

  /** Starts working out the light again. */
  relight(quality = 1) {
    const { lamps, size: [w, d, h] } = this.scene, total = lamps.reduce((s, l) => s + bright(l.flux), 0);
    this.rounds = 0; this.goal = Math.round(48 * quality); this.queue = []; this.paths = 0; this.probed = -1;
    const area = 2 * (w * d + w * h + d * h), wall = this.albedo[0], back = Math.min(0.8, (bright(wall) + 0.5) / 2.2);
    // The bake keeps flux / d²; averaged over the room that is 4π·flux / area, and again for every bounce.
    this.mean = total * 4 * Math.PI / area / (1 - back) * 0.8;
    const tint = lamps.reduce((s, l) => s.map((v, k) => v + l.flux[k]), [0, 0, 0]).map((v) => v / total);
    this.white = tint.map((v, k) => v ** -0.55 * [1.03, 0.975, 1.04][k]); const y = bright(this.white); this.white = this.white.map((v) => v / y);
  }
  get settled() { return this.rounds >= this.goal; }

  /** The tiny lights for one round: every lamp once, and where the light of two rays lands, three times over. */
  plan() {
    const { lamps, size, shape } = this.scene, out = [], turn = this.rounds;
    const pick = (l, i) => {
      const u = halton(i + 1, 2), v = halton(i + 1, 3);
      if (l.kind === 'ball') { const z = 1 - 2 * u, r = Math.sqrt(1 - z * z), a = v * 2 * Math.PI; return l.at.map((c, k) => c + l.r * 0.8 * [r * Math.cos(a), r * Math.sin(a), z][k]); }
      if (l.kind === 'ring') { const a = (u + i * 0.618) * 2 * Math.PI; return l.at.map((c, k) => c + l.r * (Math.cos(a) * l.a[k] + Math.sin(a) * l.b[k])); }
      return l.at.map((c, k) => c + (u - 0.5) * l.a[k] + (v - 0.5) * l.b[k]);
    };
    for (const l of lamps) {
      const n = l.often ?? 1;
      for (let j = 0; j < n; j++) out.push({ at: pick(l, turn * n + j), flux: l.flux.map((v) => v / n), axis: l.axis, near2: l.near ?? 9 });
    }
    const total = lamps.reduce((s, l) => s + bright(l.flux), 0), PATHS = 3;
    for (let q = 0; q < PATHS; q++) {
      const i = this.paths++; let c = halton(i + 1, 5) * total, l = lamps[0];
      for (const o of lamps) { l = o; if ((c -= bright(o.flux)) <= 0) break; }
      let at = pick(l, i * 7 + 3), axis = l.axis, flux = l.flux.map((v) => v * total / bright(l.flux) / PATHS);
      for (let b = 0; b < 3; b++) {
        const dir = aim(axis, halton(i + 1, [7, 13, 19][b]), halton(i + 1, [11, 17, 23][b]));
        const hit = trace(at, dir, size, shape.blocks); if (!hit) break;
        const keep = this.albedo[hit.mat ?? 0];
        flux = flux.map((v, k) => v * keep[k]);
        at = hit.at; axis = hit.axis;
        // The last bounce also stands for all that would follow.
        out.push({ at, axis, flux: b === 2 ? flux.map((v, k) => v / (1 - keep[k] * 0.75)) : flux, near2: 500 });
      }
    }
    return out;
  }

  /** Adds up to `count` tiny lights. Returns true when the picture changed. */
  bake(count) {
    const gl = this.gl, s = this.scene;
    if (!s || this.settled || this.lost) return false;
    if (!this.queue.length) { this.queue = this.plan(); this.onto(this.batch); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.bindVertexArray(s.vao);
    for (; count > 0 && this.queue.length; count--) this.shine(this.queue.pop());
    if (this.queue.length) return false;
    this.rounds++;
    this.onto(this.sum2); gl.disable(gl.BLEND);
    this.use('mix', FULL, MIX, { uA: this.sum.tex[0], uA2: this.sum.tex[1], uB: this.batch.tex[0], uB2: this.batch.tex[1], uShare: 1 / this.rounds }); this.full();
    [this.sum, this.sum2] = [this.sum2, this.sum];
    this.onto(this.shown); this.use('spread', FULL, SPREAD, { uA: this.sum.tex[0], uA2: this.sum.tex[1] }); this.full();
    if (this.rounds === 1 || this.rounds === 6 || this.settled) this.capture();
    return true;
  }

  shine({ at, flux, axis, near2 }) {
    const gl = this.gl, s = this.scene;
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true);
    this.onto({ fb: this.shadowTo, w: TILE * 3, h: TILE * 2 }); gl.clear(gl.DEPTH_BUFFER_BIT);
    this.use('shadow', SHADOW_V, `${HEAD}void main() {}`, { uFrom: at });
    for (let f = 0; f < 6; f++) {
      const k = f >> 1, sign = f & 1 ? -1 : 1, a = k === 0 ? 1 : 0, b = k === 2 ? 1 : 2;
      if (axis && axis[k] * sign < -0.5) continue; // behind it
      let begin = -1, end = -1, any = false;
      const flush = () => { if (begin >= 0) { if (!any) { gl.viewport(f % 3 * TILE, (f / 3 | 0) * TILE, TILE, TILE); this.set({ uFace: f }); any = true; } gl.drawElements(gl.TRIANGLES, end - begin, gl.UNSIGNED_INT, begin * 4); } begin = -1; };
      for (const p of s.shape.parts) {
        const far = (sign > 0 ? p.max[k] : -p.min[k]) - sign * at[k]; // farthest reach into this face's direction
        const seen = p.casts && far > 0 && p.min[a] - at[a] < far && at[a] - p.max[a] < far && p.min[b] - at[b] < far && at[b] - p.max[b] < far;
        if (!seen) { flush(); continue; }
        if (begin < 0) begin = p.start;
        end = p.start + p.count;
      }
      flush();
    }
    this.onto(this.batch); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    this.use('bake', BAKE_V, BAKE_F, { uFrom: at, uFlux: flux, uAxis: axis ?? [0, 0, 0], uNear2: near2, uShadow: this.shadow });
    gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_INT, 0);
    gl.disable(gl.BLEND);
  }

  paint(view, eye, { screen, clip = [0, 0, 0, 1], shine = true, mirror = null, pick = -1, picked = 0, open = false, hide = 0, still = 0, lens = 1, heights = false }) {
    const gl = this.gl, s = this.scene, around = open ? [0.27, 0.18, 0.11].map((v) => v * this.mean) : [0, 0, 0];
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(...around, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(s.vao);
    this.use('draw', VERT, DRAW, {
      ...this.shifted, 'uWarn[0]': this.warned, 'uWas[0]': this.were,
      uFromEye: eye, uSize: s.size, uOpen: open ? 1 : 0, uHide: hide,
      uView: view, uEye: eye, uMats: this.mats, uPatterns: this.patterns, uScans: this.scans, uStill: still, uLens: lens, uHeight: heights ? 1 : 0, uDeep: still ? this.deep.tex[0] : this.pickTo.tex[0], uFloor: still ? this.floor.tex[0] : this.pickTo.tex[0], uGarden: this.garden, uPaper: this.paper, uArt: this.art, uLight: this.shown.tex[0], uToward: this.shown.tex[1],
      uMirror: mirror ?? this.pickTo.tex[0], uProbe: shine ? this.probe : this.blank, uShine: shine ? 1 : 0, uRoom: s.size, uProbeAt: this.probeAt ?? [1, 1, 1],
      uScreen: screen, uClip: clip, uMean: this.mean, uSky: (s.sky ?? 0) * this.mean, uPick: pick, uPicked: picked,
    });
    gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_INT, 0);
  }

  /**
   * Shows furniture somewhere else than it was built, until the next scene: [{ group, from, to, turn, was }], `turn` in quarters, `was` the floor it covered.
   * The light stays as it was. `warn`: up to two groups that glow, [{ group, red }], amber if not `red`.
   */
  shift(moves = [], warn = []) {
    const ft = new Float32Array(32), spin = new Float32Array(32), glow = new Float32Array(8), was = new Float32Array(16);
    moves.slice(0, 8).forEach(({ group, from, to, turn, was: f }, i) => { const a = turn * Math.PI / 2; if (f && i < 4) was.set([f.x0, f.y0, f.x1, f.y1], i * 4); ft.set([...from, ...to], i * 4); spin.set([group, Math.cos(a), Math.sin(a), 0], i * 4); });
    warn.slice(0, 2).forEach(({ group, red }, i) => glow.set([group, red ? 0.5 : 0.2, red ? 0.1 : 0.55, 0], i * 4));
    this.shifted = { 'uFromTo[0]': ft, 'uSpin[0]': spin }; this.warned = glow; this.were = was;
  }

  /** What shiny things reflect: the room as seen from its middle. */
  capture() {
    const gl = this.gl, [w, d, h] = this.scene.size; this.probeAt = [w * 0.5, d * 0.52, h * 0.55];
    for (let f = 0; f < 6; f++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.probeTo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, this.probe, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.probeDepth);
      gl.viewport(0, 0, 128, 128);
      const [dir, up] = [[[1, 0, 0], [0, -1, 0]], [[-1, 0, 0], [0, -1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, -1, 0]], [[0, 0, -1], [0, -1, 0]]][f];
      this.paint(camera(this.probeAt, dir, up, 90, 1), this.probeAt, { screen: [128, 128], shine: false });
    }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.probe); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  }

  /** Every point's object, material and group, as the view shows them. */
  tag(to, cam, view) {
    const gl = this.gl, s = this.scene;
    this.onto(to); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(s.vao);
    this.use('pick', VERT, PICK, { ...this.shifted, uView: view, uMats: this.mats, uPatterns: this.patterns, uScans: this.scans, uPaper: this.paper, uArt: this.art, uClip: cam.clip ?? [0, 0, 0, 1], uFromEye: cam.eye, uSize: s.size, uOpen: cam.open ? 1 : 0, uHide: cam.hide ?? 0 });
    gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_INT, 0);
  }

  sized(w, h) {
    if (this.out?.w === w && this.out.h === h) return;
    const gl = this.gl;
    for (const t of [this.out, this.reflection, this.all, this.one, this.floor, this.deep, this.marks, ...(this.glow ?? [])]) this.drop(t);
    this.deep = this.all = this.one = this.floor = this.marks = null; this.stills = 0;
    if (this.many) { gl.deleteFramebuffer(this.many.fb); this.many.rb.forEach((r) => gl.deleteRenderbuffer(r)); }
    this.out = this.target(w, h); this.reflection = this.target(w >> 1, h >> 1, 1, gl.RGBA16F, true);
    this.glow = []; for (let i = 0, a = w >> 1, b = h >> 1; i < 5 && Math.min(a, b) > 8; i++, a >>= 1, b >>= 1) this.glow.push(this.target(a, b));
    const n = Math.min(4, ...(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) ?? [0]).slice(0, 1));
    const fb = gl.createFramebuffer(), rb = [gl.RGBA16F, gl.DEPTH_COMPONENT24].map((format) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, w, h); return r; });
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb[0]); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb[1]);
    this.many = { fb, rb, w, h };
  }

  /** Draws the room as seen by `cam`: { eye, dir, up, fov (of the longer side's opposite, vertical), aspect }. `outline`: how wide a line goes round what can be moved, in dots. */
  render(cam, { pick = -1, picked = 0, exposure = 1, outline = 0 } = {}) {
    const gl = this.gl, s = this.scene; if (!s || this.lost || !this.rounds) return false;
    const w = this.canvas.width, h = this.canvas.height; this.sized(w, h);
    const view = camera(cam.eye, cam.dir, cam.up ?? [0, 0, 1], cam.fov, w / h, cam.near, cam.shift);
    const mirror = this.mirrored(view, cam);
    this.onto(this.many); this.paint(view, cam.eye, { screen: [w, h], mirror, pick, picked, clip: cam.clip, open: cam.open, hide: cam.hide });
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.many.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.out.fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    if (outline) {
      if (!this.marks) { this.marks = this.target(w, h, 1, gl.RGBA8, true); gl.bindTexture(gl.TEXTURE_2D, this.marks.tex[0]); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); }
      this.tag(this.marks, cam, view);
    }
    this.stills = 0; this.finish(exposure, outline);
    return true;
  }
  /** What the mirror on the wall shows. */
  mirrored(view, cam, still = 0) {
    const s = this.scene, { w, h } = this.reflection; if (!s.mirror || dot4(s.mirror, cam.eye) <= 0 || cam.clip) return null;
    const flip = (v) => { const t = 2 * dot4(s.mirror, v); return v.map((q, k) => q - t * s.mirror[k]); };
    this.onto(this.reflection); this.paint(times(view, reflect(s.mirror)), flip(cam.eye), { screen: [w, h], clip: s.mirror });
    return this.reflection.tex[0];
  }
  /**
   * One more picture for a view that has stopped moving, on top of the ones before: with smooth edges, true reflections in the floor,
   * and shade where things touch. Call after render() with the same `cam`.
   */
  still(cam, { exposure = 1, outline = 0 } = {}) {
    const gl = this.gl, s = this.scene, w = this.canvas.width, h = this.canvas.height; if (!s || this.lost || !this.out) return;
    const view = camera(cam.eye, cam.dir, cam.up ?? [0, 0, 1], cam.fov, w / h, cam.near, cam.shift), rare = 0.35 / this.mean * (s.key ?? 0.22), lens = 0.5 / Math.tan(cam.fov * Math.PI / 360);
    if (!this.stills) {
      if (!this.all) {
        this.all = this.target(w, h); this.one = this.target(w, h, 1, gl.RGBA16F, true); this.floor = this.target(w >> 1, h >> 1, 1, gl.RGBA16F, true);
        this.deep = this.target(w, h, 1, gl.RGBA16F, true); gl.bindTexture(gl.TEXTURE_2D, this.deep.tex[0]); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      }
      this.onto(this.deep); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clearColor(6e4, 6e4, 6e4, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.bindVertexArray(s.vao);
      this.use('deep', VERT, DEEP, { ...this.shifted, uView: view, uMats: this.mats, uPatterns: this.patterns, uScans: this.scans, uPaper: this.paper, uArt: this.art, uFromEye: cam.eye, uSize: s.size, uOpen: cam.open ? 1 : 0, uHide: cam.hide ?? 0 });
      gl.drawElements(gl.TRIANGLES, s.count, gl.UNSIGNED_INT, 0);
      this.onto(this.all); gl.disable(gl.BLEND); this.use('gather', FULL, GATHER, { uA: this.out.tex[0], uAmount: 1, uFirst: rare }); this.full();
    }
    const n = ++this.stills, jolt = [(halton(n, 2) - 0.5) * 2 / w, (halton(n, 3) - 0.5) * 2 / h], now = times([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...jolt, 0, 1], view);
    const under = [0, 0, 1, 0]; if (!cam.clip) { this.onto(this.floor); this.paint(times(now, reflect(under)), [cam.eye[0], cam.eye[1], -cam.eye[2]], { screen: [w >> 1, h >> 1], clip: [0, 0, 1, -0.02], heights: true }); }
    const mirror = this.mirrored(now, cam);
    this.onto(this.one); this.paint(now, cam.eye, { screen: [w, h], mirror, clip: cam.clip, open: cam.open, hide: cam.hide, still: n, lens });
    this.onto(this.all); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); this.use('gather', FULL, GATHER, { uA: this.one.tex[0], uAmount: 1 / (n + 2), uFirst: rare }); this.full(); gl.disable(gl.BLEND);
    this.onto(this.out); this.use('gathered', FULL, GATHERED, { uA: this.all.tex[0], uFirst: rare }); this.full();
    this.finish(exposure, outline);
  }
  /** Adds the glow round lamps, and turns light into colours for the screen. */
  finish(exposure, outline = 0) {
    const gl = this.gl, s = this.scene;
    let from = this.out;
    this.glow.forEach((g, i) => { this.onto(g); this.use('down', FULL, DOWN, { uA: from.tex[0], uFirst: i ? 0 : 0.05 / this.mean }); this.full(); from = g; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.glow.length - 1; i > 0; i--) { this.onto(this.glow[i - 1]); this.use('up', FULL, UP, { uA: this.glow[i].tex[0], uAmount: 0.75 }); this.full(); }
    gl.disable(gl.BLEND);
    this.onto(null); this.use('finish', FULL, FINISH, { uA: this.out.tex[0], uB: this.glow[0].tex[0], uExposure: (s.key ?? 0.22) * exposure / this.mean, uWhite: this.white, uTime: 0, uMarks: (this.marks ?? this.pickTo).tex[0], uMark: [outline && this.marks ? 0.9 : 0, outline / this.canvas.width, outline / this.canvas.height, 0] }); this.full();
  }

  /** The same from the outlines last drawn, without drawing anything: quick enough to follow a mouse. */
  marked(x, y) {
    if (!this.marks) return { object: 0, group: 0 }; const gl = this.gl, { fb, w, h } = this.marks, d = new Uint8Array(4), on = (v, n) => Math.max(0, Math.min(n - 1, Math.floor(v * n)));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.readPixels(on(x, w), on(1 - y, h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); return { object: d[0], group: d[2] };
  }

  /** What is at a point of the screen (0..1 from the top left): { object, material }. */
  find(cam, x, y) {
    const gl = this.gl, s = this.scene; if (!s) return { object: 0, material: 0 };
    const w = this.canvas.width, h = this.canvas.height, view = camera(cam.eye, cam.dir, cam.up ?? [0, 0, 1], cam.fov, w / h, cam.near, cam.shift);
    const zoom = [w, 0, 0, 0, 0, h, 0, 0, 0, 0, 1, 0, -(x * 2 - 1) * w, -(1 - y * 2) * h, 0, 1];
    this.tag(this.pickTo, cam, times(zoom, view));
    const d = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, d);
    return { object: d[0], material: d[1], group: d[2] };
  }
}

// ---- geometry of light ----

/** A direction: anywhere, or spread about `axis` as light leaves a matt surface. */
function aim(axis, u, v) {
  const a = v * 2 * Math.PI;
  if (!axis) { const z = 1 - 2 * u, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; }
  const r = Math.sqrt(u), z = Math.sqrt(1 - u), t = Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  let e = [axis[1] * t[2] - axis[2] * t[1], axis[2] * t[0] - axis[0] * t[2], axis[0] * t[1] - axis[1] * t[0]]; const l = Math.hypot(...e); e = e.map((q) => q / l);
  const f = [axis[1] * e[2] - axis[2] * e[1], axis[2] * e[0] - axis[0] * e[2], axis[0] * e[1] - axis[1] * e[0]];
  return axis.map((q, k) => q * z + r * (Math.cos(a) * e[k] + Math.sin(a) * f[k]));
}
/** First thing a ray meets: a block, or the room's own walls. */
export function trace(from, dir, size, blocks) {
  let best = Infinity, axis = null, mat = 0;
  for (let k = 0; k < 3; k++) if (Math.abs(dir[k]) > 1e-9) {
    const t = ((dir[k] > 0 ? size[k] : 0) - from[k]) / dir[k];
    if (t < best) { best = t; axis = [0, 0, 0]; axis[k] = -Math.sign(dir[k]); mat = k === 2 ? (dir[k] > 0 ? 1 : 2) : 0; }
  }
  if (!(best > 0) || best === Infinity) return null;
  for (const b of blocks) {
    let lo = 0.05, hi = best, side = -1;
    for (let k = 0; k < 3 && lo < hi; k++) {
      let t = (b.min[k] - from[k]) / dir[k], u = (b.max[k] - from[k]) / dir[k]; if (t > u) [t, u] = [u, t];
      if (Number.isNaN(t)) continue;
      if (t > lo) { lo = t; side = k; } hi = Math.min(hi, u);
    }
    if (lo < hi && side >= 0) { best = lo; axis = [0, 0, 0]; axis[side] = -Math.sign(dir[side]); mat = b.mat; }
  }
  return { at: from.map((v, k) => v + dir[k] * best + axis[k] * 0.6), axis, mat };
}

const dot4 = (p, v) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2] + p[3];
const reflect = ([a, b, c, d]) => [1 - 2 * a * a, -2 * a * b, -2 * a * c, 0, -2 * a * b, 1 - 2 * b * b, -2 * b * c, 0, -2 * a * c, -2 * b * c, 1 - 2 * c * c, 0, -2 * a * d, -2 * b * d, -2 * c * d, 1];
export function times(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3]; return o; }
/** View and projection in one. */
export function camera(eye, dir, up, fov, aspect, near = 3, shift = 0) { // `shift`: how far above the middle of the picture `dir` ends up, 1 at the top
  const n = (v) => { const l = Math.hypot(...v); return v.map((q) => q / l); }, x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const f = n(dir), r = n(x(f, up)), u = x(r, f), d = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]), t = 1 / Math.tan(fov * Math.PI / 360), far = 2400;
  return times([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, -shift, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0],
    [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, d(r), d(u), -d(f), 1]);
}
