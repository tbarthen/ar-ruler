// A frozen shot with two marks on it: works out the length and draws the ruler over the picture.
import { dist } from './math.js';
import { locate } from './surface.js';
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

  /** settings: { system, reversed } is read live. */
  open(shot, settings, calibration) {
    Object.assign(this, { shot, settings, calibration, ratio: null, textAxis: undefined, found: null });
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

  update() {
    this.found = locate(this.shot, ...this.marks);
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
    const [i, c] = await Promise.all([jpeg(image, 0.93), jpeg(picture, 0.95)]);
    return { image: i, clean: c, meta };
  }
}

const jpeg = (canvas, quality) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save the photo'))), 'image/jpeg', quality);
});

function turn(source, [x, y]) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = x ? [source.height, source.width] : [source.width, source.height];
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(x ? -x * Math.PI / 2 : y > 0 ? 0 : Math.PI);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return canvas;
}
