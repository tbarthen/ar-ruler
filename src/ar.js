// The WebXR session: tracking, aiming, placing points and drawing. Knows nothing about buttons.
import { dist, sub, len, transformPoint, inverseRigidPoint, matMul, project } from './math.js';
import { robustPoint, pickHit, uprightPoint, ScaleCalibration, tolerance } from './accuracy.js';
import { buildRuler, zeroSide } from './ruler.js';
import { Renderer } from './renderer.js';

const SAMPLES = 30;
const MIN_SAMPLES = 10;
const SAMPLE_MS = 1500;
const MAX_SPREAD = 0.015;

export class ArMeasure {
  /** callbacks: onFrame(status), onPlaced(ruler|null), onProblem(text), onEnd() */
  constructor(settings, callbacks) {
    this.settings = settings;
    this.cb = callbacks;
    this.calibration = new ScaleCalibration();
    this.rulers = [];
    this.pending = null; // first end of an unfinished ruler
    this.sampling = null;
    this.photoRequest = null;
  }

  async start(overlayRoot) {
    this.session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test', 'dom-overlay', 'local'],
      optionalFeatures: ['anchors', 'camera-access'],
      domOverlay: { root: overlayRoot },
    });
    this.session.addEventListener('end', () => this.cb.onEnd());
    try {
      const canvas = document.createElement('canvas');
      const gl = this.gl = canvas.getContext('webgl2', { xrCompatible: true, alpha: true, antialias: true });
      if (!gl) throw new Error('WebGL 2 is not available');
      await gl.makeXRCompatible?.();
      this.renderer = new Renderer(gl, { flipCamera: this.settings.flipCamera });
      this.layer = new XRWebGLLayer(this.session, gl, { antialias: true, depth: false });
      this.session.updateRenderState({ baseLayer: this.layer });
      if (window.XRWebGLBinding) this.binding = new XRWebGLBinding(this.session, gl);
      this.space = await this.session.requestReferenceSpace('local');
      const viewer = await this.session.requestReferenceSpace('viewer');
      const source = (type) => this.session.requestHitTestSource({ space: viewer, entityTypes: [type] });
      this.sources = { plane: await source('plane'), point: await source('point').catch(() => null) };
    } catch (e) {
      await this.session.end().catch(() => {});
      throw e;
    }
    this.session.requestAnimationFrame(this.frame);
  }

  stop() { return this.session.end(); }

  // ---- actions ----

  place() {
    if (this.sampling) return;
    if (!this.aim) return this.cb.onProblem('No surface found here yet. Move the phone slowly.');
    this.sampling = { points: [], kinds: [], start: performance.now(), hit: null, normal: null };
  }

  undo() {
    if (this.sampling) this.sampling = null;
    else if (this.pending) { this.release(this.pending); this.pending = null; }
    else this.remove(this.rulers.at(-1));
  }

  clear() {
    this.sampling = null;
    if (this.pending) { this.release(this.pending); this.pending = null; }
    while (this.rulers.length) this.remove(this.rulers.at(-1));
  }

  remove(ruler) {
    if (!ruler) return;
    this.release(ruler.endA);
    this.release(ruler.endB);
    this.rulers = this.rulers.filter((r) => r !== ruler);
  }

  release(end) { end.released = true; end.anchor?.delete(); end.anchor = null; }

  get current() { return this.rulers.at(-1) ?? null; }

  /** Resolves with { image, clean, meta }. */
  takePhoto() {
    if (this.photoRequest) return this.photoRequest.promise;
    let resolve, reject;
    const promise = new Promise((a, b) => { resolve = a; reject = b; });
    this.photoRequest = { promise, resolve, reject };
    return promise;
  }

  measure(ruler) {
    const arLength = dist(ruler.endA.world, ruler.endB.world);
    const length = arLength * this.calibration.scale;
    return { arLength, length, tolerance: tolerance(length, ruler.endA, ruler.endB, this.calibration) };
  }

  // ---- per frame ----

  frame = (time, frame) => {
    this.session.requestAnimationFrame(this.frame);
    try {
      this.update(frame);
    } catch (e) {
      console.error(e);
      this.photoRequest?.reject(e);
      this.photoRequest = null;
      this.cb.onProblem(`Something went wrong: ${e.message}`);
    }
  };

  update(frame) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.framebuffer);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const pose = frame.getViewerPose(this.space);
    const view = pose?.views[0];
    if (!view || pose.emulatedPosition) {
      this.aim = null;
      this.sampling = null;
      this.cb.onFrame({ tracking: false });
      return;
    }
    const world = view.transform.matrix;
    const cam = {
      position: [world[12], world[13], world[14]],
      right: [world[0], world[1], world[2]],
      view: view.transform.inverse.matrix,
      projection: view.projectionMatrix,
    };
    cam.viewProj = matMul(cam.projection, cam.view);

    for (const r of this.rulers) { this.track(frame, r.endA); this.track(frame, r.endB); }
    if (this.pending) this.track(frame, this.pending);
    this.aim = this.findAim(frame, cam);
    if (this.sampling) this.sample();

    // The aiming ray leaves along -z, which is off-centre if the projection is.
    const cross = [-cam.projection[8], -cam.projection[9]];
    const vp = this.layer.getViewport(view);
    const aspect = vp.width / vp.height;
    const image = view.camera && this.binding ? this.binding.getCameraImage(view.camera) : null;

    if (this.photoRequest) this.capture(view, cam, image);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.framebuffer);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    this.renderer.begin();
    this.drawRulers(cam);
    if (this.aim) {
      this.renderer.marker(this.aim.point, this.aim.normal, 0.018 * this.aim.distance, cam.viewProj,
        this.sampling ? [1, 0.8, 0.1, 1] : [1, 1, 1, 0.9]);
      if (this.pending) {
        const live = { a: this.pending.world, b: this.aim.point, normal: this.pending.normal, ...this.settings.style };
        live.textAxis = this.liveTextAxis;
        if (dist(live.a, live.b) > 0.01) this.renderer.ruler(this.geometry(live, cam), cam.viewProj);
        this.liveTextAxis = live.textAxis;
      }
    }
    if (image && this.settings.loupe) {
      const h = 0.15, zoom = 4;
      this.renderer.camera(image, {
        rect: [0, 0.58, h / aspect, h],
        src: [cross[0], cross[1], h / aspect / zoom, h / zoom],
        loupe: true,
      });
    }

    const c = this.current;
    const a = c && project(cam.viewProj, c.endA.world);
    const b = c && project(cam.viewProj, c.endB.world);
    this.cb.onFrame({
      tracking: true,
      aim: this.aim,
      crosshair: cross,
      canPhoto: !!image,
      sampling: this.sampling ? this.sampling.points.length / SAMPLES : null,
      liveLength: this.pending && this.aim
        ? dist(this.pending.world, this.aim.point) * this.calibration.scale : null,
      current: c ? this.measure(c) : null,
      zero: a && b ? zeroSide(a, b, c.reversed, aspect) : null,
    });
  }

  geometry(m, cam) {
    return buildRuler(m, cam, { system: this.settings.system, scale: this.calibration.scale });
  }

  drawRulers(cam) {
    for (const r of this.rulers) {
      r.a = r.endA.world;
      r.b = r.endB.world;
      this.renderer.ruler(this.geometry(r, cam), cam.viewProj);
    }
  }

  /** Follow the anchor, so the point moves with ARCore's corrections to its map. */
  track(frame, end) {
    if (!end.anchor) return;
    const m = frame.getPose(end.anchor.anchorSpace, this.space)?.transform.matrix;
    if (!m) return;
    if (end.local) end.world = transformPoint(m, end.local);
    else end.local = inverseRigidPoint(m, end.world);
  }

  findAim(frame, cam) {
    if (this.pending && this.settings.upright) {
      const forward = [-1, -1, -1].map((s, i) => s * cam.view[2 + i * 4]);
      const point = uprightPoint(this.pending.world, cam.position, forward);
      return point && {
        point, kind: 'upright', normal: this.pending.normal, distance: dist(point, cam.position), hit: null,
      };
    }
    const read = (kind) => {
      const hit = this.sources[kind] && frame.getHitTestResults(this.sources[kind])[0];
      const m = hit?.getPose(this.space)?.transform.matrix;
      if (!m) return null;
      const point = [m[12], m[13], m[14]];
      return { point, normal: [m[4], m[5], m[6]], kind, hit, distance: len(sub(point, cam.position)) };
    };
    return pickHit(read('plane'), read('point'));
  }

  sample() {
    const s = this.sampling;
    if (this.aim) {
      s.points.push(this.aim.point);
      s.kinds.push(this.aim.kind);
      s.normal = this.aim.normal;
      s.hit = this.aim.hit ?? s.hit;
    }
    const late = performance.now() - s.start > SAMPLE_MS;
    if (s.points.length < SAMPLES && !late) return;
    this.sampling = null;
    if (s.points.length < MIN_SAMPLES) return this.cb.onProblem('Lost the surface. Try again.');
    const { point, spread } = robustPoint(s.points);
    if (spread > MAX_SPREAD) return this.cb.onProblem('Too much movement. Hold steadier and try again.');
    const kind = s.kinds.includes('point') ? 'point' : s.kinds[0];
    const end = { world: point, spread, kind, normal: s.normal, anchor: null, local: null };
    if (!this.pending) {
      this.pending = end;
      this.attach(end, s.hit);
      return this.cb.onPlaced(null);
    }
    if (dist(this.pending.world, point) < 0.01) {
      return this.cb.onProblem('That is the same spot. Aim at the other end.');
    }
    this.attach(end, s.hit);
    const ruler = {
      endA: this.pending, endB: end, a: this.pending.world, b: end.world,
      normal: this.pending.normal, ...this.settings.style,
    };
    this.pending = null;
    this.rulers.push(ruler);
    this.cb.onPlaced(ruler);
  }

  attach(end, hit) {
    // createAnchor is only legal while this frame is active, which it is here.
    hit?.createAnchor?.().then((anchor) => {
      if (end.released) anchor.delete();
      else end.anchor = anchor;
    }, () => { /* without an anchor the point simply stays where it was measured */ });
  }

  capture(view, cam, image) {
    const request = this.photoRequest;
    this.photoRequest = null;
    if (!image) return request.reject(new Error('Chrome is not sharing the camera image, so photos are off.'));
    const { width, height } = view.camera;
    const k = Math.max(1, Math.min(2, 2560 / Math.max(width, height)));
    const w = Math.round(width * k), h = Math.round(height * k);
    const shot = this.renderer.capture(w, h, () => { this.renderer.camera(image); this.drawRulers(cam); });
    const clean = this.renderer.capture(width, height, () => this.renderer.camera(image));
    const meta = {
      version: 1,
      takenAt: new Date().toISOString(),
      image: { width: w, height: h },
      camera: { width, height, projectionMatrix: [...cam.projection], viewMatrix: [...cam.view] },
      system: this.settings.system,
      scale: this.calibration.scale,
      rulers: this.rulers.map((r) => ({
        a: r.endA.world, b: r.endB.world, normal: [...r.normal],
        flat: r.flat, side: r.side, reversed: r.reversed, ...this.measure(r),
      })),
    };
    const blob = (c, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not save the image'))), 'image/jpeg', q));
    Promise.all([blob(shot, 0.93), blob(clean, 0.95)])
      .then(([img, cl]) => request.resolve({ image: img, clean: cl, meta }), request.reject);
  }
}
