// A frozen shot with two marks on it: works out the length and draws the ruler over the picture.
import { dist, sideways } from './math.js';
import { locate, depthAt, scaleFromPlanes } from './surface.js';
import { tolerance } from './accuracy.js';
import { buildRuler, rulerFrame } from './ruler.js';
import { Renderer } from './renderer.js';

export class Still {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    this.renderer = new Renderer(this.gl);
    this.texture = this.gl.createTexture();
  }

  /** settings: { system, reversed } is read live. `plain`: only the picture, no ruler. */
  open(shot, settings, calibration, plain = false) {
    shot.sighting = true;
    Object.assign(this, { shot, settings, calibration, plain, ratio: null, textAxis: undefined, found: null });
    const gl = this.gl, { width, height } = shot.picture;
    const k = Math.max(1, Math.min(2, 2560 / Math.max(width, height)));
    this.canvas.width = Math.round(width * k);
    this.canvas.height = Math.round(height * k);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, shot.picture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.resetMarks();
  }

  /** Waits for the distances in the shot. False if another shot was opened meanwhile. */
  async ready() {
    const shot = this.shot;
    const { points, positions, ms } = await shot.sight;
    Object.assign(shot, { ms, sight: points, sighting: false, positions, slid: Math.max(0, ...positions.map((p) => sideways(shot.world, p))) });
    shot.anchor = scaleFromPlanes(shot);
    if (shot.anchor) for (const s of points) s.depth *= shot.anchor;
    if (shot !== this.shot) return false;
    this.update();
    return true;
  }

  /** Marks start left and right of the middle, as the phone was held. */
  resetMarks() {
    const [x, y] = this.shot.up;
    this.marks = [-0.5, 0.5].map((s) => [y * s, -x * s]);
    this.textAxis = undefined;
    this.update();
  }

  /** Quarter turn, for when the way the phone was held was guessed wrong. */
  turn() {
    const [x, y] = this.shot.up;
    this.shot.up = [y, -x].map((v) => v || 0);
    this.resetMarks();
  }

  move(index, mark) {
    this.marks[index] = mark.map((v) => Math.max(-0.99, Math.min(0.99, v)));
    this.update();
  }

  /** Both marks at once, no farther than the picture's edge. */
  shift(from, by) {
    const step = by.map((v, k) => Math.max(-0.99 - Math.min(from[0][k], from[1][k]), Math.min(0.99 - Math.max(from[0][k], from[1][k]), v)));
    this.marks = from.map((mark) => mark.map((v, k) => v + step[k]));
    this.update();
  }

  update() {
    this.found = this.plain || this.shot.sighting ? null : locate(this.shot, ...this.marks);
    this.draw();
  }

  get scale() { return this.ratio ?? this.calibration.scale; }

  measure() {
    if (!this.found) return null;
    const arLength = dist(this.found.a, this.found.b);
    const length = arLength * this.scale;
    return { arLength, length, tolerance: this.ratio ? 0 : tolerance(length, this.found, this.calibration) };
  }

  /** The user knows this length: use it for this photo, and to improve later ones. */
  correct(length) {
    const { arLength } = this.measure();
    if (!this.calibration.addReference(this.shot, length, arLength, this.found)) return false;
    this.ratio = length / arLength;
    this.draw();
    return true;
  }

  draw({ guides = true } = {}) {
    const gl = this.gl, { shot, renderer } = this;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    renderer.begin();
    renderer.camera(this.texture);
    if (!this.found) return;
    const { a, b } = this.found;
    if (dist(a, b) < 0.003) return;
    const [ux, uy] = shot.up;
    // Right as the user sees it, so numbers read upright.
    const right = [0, 1, 2].map((i) => uy * shot.world[i] - ux * shot.world[4 + i]);
    const m = { a, b, reversed: this.settings.reversed, textAxis: this.textAxis };
    renderer.ruler(buildRuler(m, { position: shot.position, right }, { system: this.settings.system, scale: this.scale }), shot.viewProj);
    this.textAxis = m.textAxis;
    if (guides) {
      const { w } = rulerFrame(a, b, shot.position);
      renderer.guide(a, w, shot);
      renderer.guide(b, w, shot);
    }
  }

  /** { image, clean, meta } for saving, turned the way the phone was held. */
  async export() {
    this.draw({ guides: false });
    const image = turn(this.canvas, this.shot.up);
    this.draw();
    const { picture, projection, view, up } = this.shot;
    const meta = {
      version: 2,
      takenAt: new Date().toISOString(),
      image: { width: image.width, height: image.height },
      up, // screen direction turned to the top of `image`; `clean`, marks and matrices are not turned
      camera: { width: picture.width, height: picture.height, projectionMatrix: projection, viewMatrix: view },
      system: this.settings.system,
      scale: this.scale,
      ruler: this.found && { ...this.found, marks: this.marks, reversed: this.settings.reversed, ...this.measure() },
    };
    const { planes, points, depth, hasDepth, position, sight, positions } = this.shot;
    const round = (v) => v.map((x) => +x.toFixed(4));
    // What the distance was worked out from. Goes in the photo too, so a wrong one can be explained.
    meta.evidence = {
      hasDepth, position: round(position), pointCount: points.length, sightCount: sight.length, ms: this.shot.ms, anchor: this.shot.anchor,
      sight: sight.slice(0, 400).map((s) => round([...s.at, s.depth])), positions: positions.map(round),
      planes: planes.map((p) => [round(p.at), round(p.point), round(p.normal)]),
      points: points.slice(-300).map((p) => round(p.point)),
      depth: depth && Array.from({ length: 9 * 15 }, (_, k) =>
        +depthAt(depth, [(k % 9) / 4.5 - 8 / 9, 14 / 15 - Math.floor(k / 9) / 7.5]).toFixed(3)),
    };
    // The small pictures too, so that better ways of measuring can be tried on real ones. The first is this shot.
    const { main, views } = this.shot;
    const some = views.length <= 16 ? views : Array.from({ length: 16 }, (_, k) => views[Math.round(k * (views.length - 1) / 15)]);
    const pictures = [main, ...some];
    const files = await Promise.all(pictures.map((v) => jpeg(greyCanvas(v), 0.92)));
    const exact = (v) => v.map((x) => +x.toFixed(6));
    meta.pictures = pictures.map((v, k) => ({
      bytes: files[k].size, age: Math.round(main.now - v.now), speed: +v.speed.toFixed(4), projection: exact(v.projection), world: exact(v.world),
    }));
    const [i, c] = await Promise.all([jpeg(image, 0.93), jpeg(picture, 0.95)]);
    return { image: await withComments(i, JSON.stringify(meta), new Blob(files)), clean: c, meta };
  }
}

const jpeg = (canvas, quality) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save the photo'))), 'image/jpeg', quality);
});

function greyCanvas({ gray, width, height }) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const image = new ImageData(width, height);
  gray.forEach((v, i) => image.data.set([v, v, v, 255], i * 4));
  canvas.getContext('2d').putImageData(image, 0, 0);
  return canvas;
}

/** Adds text, then data in pieces that each start with "ARR", to a JPEG as standard comments, which photo apps ignore. */
async function withComments(jpegBlob, text, data) {
  const body = new TextEncoder().encode(text);
  if (body.length > 65000) return jpegBlob;
  const head = (length) => new Uint8Array([0xff, 0xfe, (length + 2) >> 8, (length + 2) & 255]);
  const pieces = [];
  for (let at = 0; at < data.size; at += 65000) {
    const piece = data.slice(at, at + 65000);
    pieces.push(head(piece.size + 3), 'ARR', piece);
  }
  return new Blob([jpegBlob.slice(0, 2), head(body.length), body, ...pieces, jpegBlob.slice(2)], { type: 'image/jpeg' });
}

function turn(source, [x, y]) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = x ? [source.height, source.width] : [source.width, source.height];
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(x ? -x * Math.PI / 2 : y > 0 ? 0 : Math.PI);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}
