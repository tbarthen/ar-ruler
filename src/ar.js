// The WebXR session: tracking, aiming, placing points and drawing. Knows nothing about buttons.
import { mul, dot, cross as crossProduct, norm, dist, sub, len, transformPoint, inverseRigidPoint, matMul } from './math.js';
import { robustPoint, pickHit, heightAim, ScaleCalibration, tolerance } from './accuracy.js';
import { buildRuler } from './ruler.js';
import { Renderer } from './renderer.js';

const SAMPLES = 30;
const MIN_SAMPLES = 10;
const SAMPLE_MS = 1500;
const MAX_SPREAD = 0.015;
const DEPTH_AFTER_MS = 2000; // give the more precise plane and point hits a chance first

export class ArMeasure {
  /** callbacks: onFrame(status), onPlaced(ruler|null), onProblem(text), onEnd() */
  constructor(settings, callbacks) {
    this.settings = settings;
    this.cb = callbacks;
    this.calibration = new ScaleCalibration();
    this.ruler = null;
    this.pending = null; // first end of an unfinished ruler
    this.sampling = null;
    this.photoRequest = null;
    this.seen = {};
  }

  async start(overlayRoot) {
    this.session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test', 'dom-overlay', 'local'],
      optionalFeatures: ['anchors', 'camera-access', 'depth-sensing'],
      depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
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
    try { this.hasDepth = this.session.depthUsage === 'cpu-optimized'; } catch { this.hasDepth = false; }
    this.lastHit = performance.now();
    this.session.requestAnimationFrame(this.frame);
  }

  stop() { return this.session.end(); }

  // ---- actions ----

  place() {
    if (this.sampling || this.ruler || !this.aim) return;
    this.sampling = { points: [], kinds: [], start: performance.now(), hit: null, normal: null };
  }

  /** Forget the ruler, finished or not. Calibration stays. */
  clear() {
    this.sampling = null;
    if (this.pending) this.release(this.pending);
    if (this.ruler) { this.release(this.ruler.endA); this.release(this.ruler.endB); }
    this.pending = this.ruler = null;
  }

  /** The user knows the true length: use it for this ruler and to improve later ones. */
  correct(length) {
    if (!this.calibration.addReference(this.ruler, length, this.measure(this.ruler).arLength)) return false;
    this.ruler.known = length;
    return true;
  }

  release(end) { end.released = true; end.anchor?.delete(); end.anchor = null; }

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
    const length = ruler.known ?? arLength * this.calibration.scale;
    return {
      arLength, length, tolerance: ruler.known ? 0 : tolerance(length, ruler.endA, ruler.endB, this.calibration),
    };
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
    if (!view) {
      this.aim = null;
      this.sampling = null;
      this.cb.onFrame({ tracking: false });
      return;
    }
    const world = view.transform.matrix;
    const cam = {
      position: [world[12], world[13], world[14]],
      right: [world[0], world[1], world[2]],
      world,
      view: view.transform.inverse.matrix,
      projection: view.projectionMatrix,
    };
    cam.viewProj = matMul(cam.projection, cam.view);

    if (this.ruler) { this.track(frame, this.ruler.endA); this.track(frame, this.ruler.endB); }
    if (this.pending) this.track(frame, this.pending);
    if (this.ruler) this.lastHit = performance.now();
    this.aim = this.ruler ? null : this.findAim(frame, cam, view);
    if (this.sampling) this.sample(frame);

    // The aiming ray leaves along -z, which is off-centre if the projection is.
    const cross = [-cam.projection[8], -cam.projection[9]];
    const vp = this.layer.getViewport(view);
    const aspect = vp.width / vp.height;
    const image = view.camera && this.binding ? this.binding.getCameraImage(view.camera) : null;

    if (this.photoRequest) this.capture(view, cam, image);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.framebuffer);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    this.renderer.begin();
    this.drawRuler(cam);
    if (this.aim) {
      this.renderer.marker(this.aim.point, this.aim.normal, 0.018 * this.aim.distance, cam.viewProj,
        this.sampling ? [1, 0.8, 0.1, 1] : [1, 1, 1, 0.9]);
      if (this.pending) {
        const live = { a: this.pending.world, b: this.aim.point, normal: this.pending.normal };
        live.textAxis = this.liveTextAxis;
        if (dist(live.a, live.b) > 0.01) this.renderer.ruler(this.geometry(live, cam), cam.viewProj);
        this.liveTextAxis = live.textAxis;
      }
    }
    if (image && !this.ruler) {
      const h = 0.15, zoom = 4;
      this.renderer.camera(image, {
        rect: [0, 0.6, h / aspect, h],
        src: [cross[0], cross[1], h / aspect / zoom, h / zoom],
        loupe: true,
      });
    }

    this.cb.onFrame({
      tracking: true,
      ready: !!this.aim,
      // Shown on screen if no surface turns up, so a screenshot says what is missing.
      status: `surface ${this.seen.plane ? 'yes' : 'no'} · points ${this.seen.point ? 'yes' : 'no'} · depth ${
        this.hasDepth ? (this.seen.depth ? 'yes' : 'empty') : 'off'} · camera ${image ? 'yes' : 'no'}${
        pose.emulatedPosition ? ' · position lost' : ''}`,
      crosshair: cross,
      canPhoto: !!image,
      sampling: this.sampling ? this.sampling.points.length / SAMPLES : null,
      placed: this.ruler ? 2 : this.pending ? 1 : 0,
      measured: this.ruler ? this.measure(this.ruler) : null,
    });
  }

  geometry(m, cam) {
    return buildRuler(m, cam, { system: this.settings.system, scale: m.known ? m.known / dist(m.a, m.b) : this.calibration.scale });
  }

  drawRuler(cam) {
    const r = this.ruler;
    if (!r) return;
    r.a = r.endA.world;
    r.b = r.endB.world;
    this.renderer.ruler(this.geometry(r, cam), cam.viewProj);
  }

  /** Follow the anchor, so the point moves with ARCore's corrections to its map. */
  track(frame, end) {
    if (!end.anchor) return;
    const m = frame.getPose(end.anchor.anchorSpace, this.space)?.transform.matrix;
    if (!m) return;
    if (end.local) end.world = transformPoint(m, end.local);
    else end.local = inverseRigidPoint(m, end.world);
  }

  /** Distance straight ahead from the depth map. Rougher than a hit test, but works on plainer surfaces. */
  readDepth(frame, cam, view) {
    const info = this.hasDepth ? frame.getDepthInformation(view) : null;
    if (!info) return null;
    const p = cam.projection;
    const at = (dx, dy) => {
      const nx = dx - p[8], ny = dy - p[9];
      const d = info.getDepthInMeters((nx + 1) / 2, (1 - ny) / 2);
      return d > 0.1 && d < 8 ? transformPoint(cam.world, [(dx * d) / p[0], (dy * d) / p[5], -d]) : null;
    };
    const point = at(0, 0);
    if (!point) return null;
    const toCam = norm(sub(cam.position, point));
    const [l, r, b, t] = [at(-0.08, 0), at(0.08, 0), at(0, -0.05), at(0, 0.05)];
    let normal = l && r && b && t ? norm(crossProduct(sub(r, l), sub(t, b))) : toCam;
    if (len(normal) < 0.5) normal = toCam;
    if (dot(normal, toCam) < 0) normal = mul(normal, -1);
    return { point, normal, kind: 'depth', hit: null, distance: dist(point, cam.position) };
  }

  findAim(frame, cam, view) {
    const read = (kind) => {
      const hit = this.sources[kind] && frame.getHitTestResults(this.sources[kind])[0];
      const m = hit?.getPose(this.space)?.transform.matrix;
      if (!m) return null;
      const point = [m[12], m[13], m[14]];
      return { point, normal: [m[4], m[5], m[6]], kind, hit, distance: len(sub(point, cam.position)) };
    };
    const plane = read('plane'), feature = read('point');
    let aim = pickHit(plane, feature);
    const now = performance.now();
    if (aim) this.lastHit = now;
    const depth = aim ? null : this.readDepth(frame, cam, view);
    this.seen = { plane: !!plane, point: !!feature, depth: !!depth };
    if (now - this.lastHit > DEPTH_AFTER_MS) aim ??= depth;
    if (!this.pending) return aim;
    const { world: base, normal } = this.pending;
    const forward = [-cam.view[2], -cam.view[6], -cam.view[10]];
    const point = heightAim(base, normal, cam.position, forward, aim?.point, this.aim?.kind === 'upright');
    return point ? { point, kind: 'upright', normal, hit: null, distance: dist(point, cam.position) } : aim;
  }

  sample(frame) {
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
    if (spread > MAX_SPREAD * (s.kinds.includes('depth') ? 2 : 1)) return this.cb.onProblem('Too much movement. Hold steadier and try again.');
    const kind = ['depth', 'point'].find((k) => s.kinds.includes(k)) ?? s.kinds[0];
    const end = { world: point, spread, kind, normal: s.normal, anchor: null, local: null };
    if (!this.pending) {
      this.pending = end;
      this.attach(end, s.hit, frame);
      return this.cb.onPlaced();
    }
    if (dist(this.pending.world, point) < 0.01) {
      return this.cb.onProblem('That is the same spot. Aim at the other end.');
    }
    this.attach(end, s.hit, frame);
    this.ruler = {
      endA: this.pending, endB: end, a: this.pending.world, b: end.world,
      normal: this.pending.normal, reversed: this.settings.reversed,
    };
    this.pending = null;
    this.cb.onPlaced();
  }

  attach(end, hit, frame) {
    // createAnchor is only legal while this frame is active, which it is here.
    const made = hit?.createAnchor
      ? hit.createAnchor()
      : window.XRRigidTransform && frame.createAnchor?.(
        new XRRigidTransform({ x: end.world[0], y: end.world[1], z: end.world[2] }), this.space);
    made?.then?.((anchor) => {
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
    const shot = this.renderer.capture(w, h, () => { this.renderer.camera(image); this.drawRuler(cam); });
    const clean = this.renderer.capture(width, height, () => this.renderer.camera(image));
    const meta = {
      version: 1,
      takenAt: new Date().toISOString(),
      image: { width: w, height: h },
      camera: { width, height, projectionMatrix: [...cam.projection], viewMatrix: [...cam.view] },
      system: this.settings.system,
      scale: this.calibration.scale,
      rulers: [this.ruler].filter(Boolean).map((r) => ({
        a: r.endA.world, b: r.endB.world, normal: [...r.normal],
        reversed: r.reversed, ...this.measure(r),
      })),
    };
    const blob = (c, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not save the image'))), 'image/jpeg', q));
    Promise.all([blob(shot, 0.93), blob(clean, 0.95)])
      .then(([img, cl]) => request.resolve({ image: img, clean: cl, meta }), request.reject);
  }
}
