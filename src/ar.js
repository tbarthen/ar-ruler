// The WebXR session: tracking, aiming, placing points and drawing. Knows nothing about buttons.
import { add, mul, dot, cross, norm, dist, sub, len, transformPoint, inverseRigidPoint, matMul, project } from './math.js';
import { robustPoint, pickHit, heightAim, foreground, onRay, uprightOnScreen, ScaleCalibration, tolerance } from './accuracy.js';
import { buildRuler, rulerFrame } from './ruler.js';
import { Renderer } from './renderer.js';

const HISTORY_MS = 250; // readings kept from before a tap, and averaged
const TAP_SHAKE_MS = 70; // a tap jolts the phone, so aim from this long before it
const TAP_GAP_MS = 700; // ignores an accidental double tap
const SIDE = 0.55; // crosshair distance from the middle of the screen, in half widths
const MAX_SPREAD = 0.03;
const GRAB = 0.16; // how near a touch must be to an end to move it, in half screen heights
const AROUND = [[0.07, 0], [-0.07, 0], [0, 0.07], [0, -0.07]]; // about a fingertip, in half screen heights
const FINE = 0.35; // a dragged end moves this much of the finger's travel

export class ArMeasure {
  /** callbacks: onFrame(status), onPlaced(ruler|null), onProblem(text), onEnd() */
  constructor(settings, callbacks) {
    this.settings = settings;
    this.cb = callbacks;
    this.calibration = new ScaleCalibration();
    this.ruler = null;
    this.pending = null; // first end of an unfinished ruler
    this.touch = null; // finger dragging an end
    this.history = []; // recent { time, ray, surface } under the crosshair
    this.lastTap = 0;
    this.up = [0, 1]; // which way is up on screen, for a phone held sideways
    this.photoRequest = null;
    this.toAnchor = [];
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
      this.openPlane = (offsetRay) => this.session.requestHitTestSource({
        space: viewer, entityTypes: ['plane'], offsetRay,
      }).catch(() => null);
      this.openRay = async (offsetRay) => {
        const open = (type) => this.session.requestHitTestSource({
          space: viewer, entityTypes: [type], ...(offsetRay && { offsetRay }),
        }).catch(() => null);
        const [plane, point] = await Promise.all([open('plane'), open('point')]);
        return { plane, point };
      };
      this.centerSources = await this.openRay();
    } catch (e) {
      await this.session.end().catch(() => {});
      throw e;
    }
    try { this.hasDepth = this.session.depthUsage === 'cpu-optimized'; } catch { this.hasDepth = false; }
    this.session.requestAnimationFrame(this.frame);
  }

  stop() { return this.session.end(); }

  // ---- actions ----

  // Touch positions are normalized device coordinates: -1..1, y up.

  touchStart(ndc) {
    if (!this.cam || this.touch) return;
    if (!this.ruler) return this.markEnd();
    const place = (end) => project(this.cam.viewProj, end.world);
    const near = (end) => {
      const p = place(end);
      return p ? Math.hypot((p[0] - ndc[0]) * this.aspect, p[1] - ndc[1]) : Infinity;
    };
    const a = near(this.ruler.endA), b = near(this.ruler.endB);
    if (Math.min(a, b) > GRAB) return;
    const target = a < b ? 'endA' : 'endB';
    const base = place(this.ruler[target]);
    this.touch = { target, base, ndc: base, start: ndc, moved: false, done: false };
  }

  touchMove(ndc) {
    const t = this.touch;
    if (!t) return;
    if (Math.hypot(ndc[0] - t.start[0], ndc[1] - t.start[1]) > 0.01) t.moved = true;
    t.ndc = [0, 1].map((i) => t.base[i] + (ndc[i] - t.start[i]) * FINE);
  }

  touchEnd() {
    if (this.touch?.moved) this.touch.done = true;
    else this.touch = null;
  }

  touchCancel() { this.touch = null; }

  closeSources({ plane, point, around = [] } = {}) { for (const s of [plane, point, ...around]) s?.cancel?.(); }

  /** Forget the ruler, finished or not. Calibration stays. */
  clear() {
    this.touch = null;
    this.history = [];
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
      this.cam = null;
      this.touch = null;
      this.history = [];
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
    this.cam = cam;
    for (const end of this.toAnchor.splice(0)) if (!end.released) this.attach(end, frame);
    const vp = this.layer.getViewport(view);
    const aspect = this.aspect = vp.width / vp.height;
    this.center = this.readHits(frame, cam, this.centerSources) ?? null;
    if (this.center) this.lastCenter = { ...this.center, seenAt: performance.now() };
    const [ux, uy] = this.up = uprightOnScreen(cam.world, this.up);
    // Right as the user sees it, so numbers read upright with the phone sideways too.
    cam.right = [0, 1, 2].map((i) => uy * cam.world[i] - ux * cam.world[4 + i]);
    const crosshair = this.ruler ? null : this.crosshair();
    if (crosshair) this.pointSources(cam, crosshair);
    const aim = this.touch ? this.drag(frame, cam) : crosshair && this.aimCrosshair(frame, cam, view, crosshair);
    const image = view.camera && this.binding ? this.binding.getCameraImage(view.camera) : null;

    if (this.photoRequest) this.capture(view, cam, image);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.framebuffer);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    this.renderer.begin();
    const t = this.touch;
    const live = aim && this.liveRuler(t, aim);
    let angle = 0;
    if (live) {
      live.textAxis = this.liveTextAxis;
      this.renderer.ruler(this.geometry(live, cam), cam.viewProj);
      this.liveTextAxis = live.textAxis;
      const { w } = rulerFrame(live, cam.position);
      this.renderer.guide(live.a, w, cam);
      this.renderer.guide(live.b, w, cam);
      const p = project(cam.viewProj, aim.point), q = project(cam.viewProj, add(aim.point, mul(w, 0.01)));
      if (p && q) angle = Math.atan2(q[1] - p[1], (q[0] - p[0]) * aspect);
    } else this.drawRuler(cam);
    // Rings show what can be dragged. They are not part of photos.
    const ends = live ? [] : this.ruler ? [this.ruler.endA, this.ruler.endB] : this.pending ? [this.pending] : [];
    for (const end of ends) this.mark(end.world, end.normal, cam);
    if (aim && !live) this.mark(aim.point, aim.normal, cam);
    const spot = this.touch?.ndc ?? crosshair;
    if (image && spot) {
      // Magnifier, beside the line being measured.
      const h = 0.2, zoom = 6;
      const at = this.up[1] ? [0, 0.6] : [this.up[0] * 0.55, 0];
      this.renderer.camera(image, {
        rect: [...at, h / aspect, h], src: [...spot, h / aspect / zoom, h / zoom], loupe: true,
        angle: live ? angle : Math.atan2(this.up[1], this.up[0]),
      });
    }

    this.cb.onFrame({
      tracking: true,
      ready: !!aim,
      crosshair,
      up: this.up,
      status: `surface ${this.center?.kind === 'plane' ? 'yes' : 'no'} · points ${this.center?.kind === 'point' ? 'yes' : 'no'} · depth ${
        this.hasDepth ? 'on' : 'off'} · camera ${image ? 'yes' : 'no'}${pose.emulatedPosition ? ' · position lost' : ''}`,
      canPhoto: !!image,
      touching: !!this.touch,
      placed: this.ruler ? 2 : this.pending ? 1 : 0,
      measured: !this.ruler ? null : live
        ? { length: dist(live.a, live.b) * this.calibration.scale, tolerance: 0 } : this.measure(this.ruler),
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

  /** The ruler as it would be if the finger lifted now. */
  liveRuler(t, aim) {
    let a, b, normal;
    if (this.ruler) {
      a = t?.target === 'endA' ? aim.point : this.ruler.endA.world;
      b = t?.target === 'endB' ? aim.point : this.ruler.endB.world;
      normal = this.ruler.normal;
    } else if (this.pending) {
      a = this.pending.world;
      b = aim.point;
      normal = this.pending.normal;
    } else return null;
    return dist(a, b) > 0.01 ? { a, b, normal, reversed: this.ruler?.reversed ?? this.settings.reversed } : null;
  }

  mark(p, normal, cam) {
    const r = 0.014 * dist(p, cam.position);
    this.renderer.marker(p, normal, r, cam.viewProj, [1, 0.85, 0.2, 1]);
    this.renderer.marker(p, normal, r * 0.25, cam.viewProj, [1, 0.85, 0.2, 1]);
  }

  /** Direction in camera space through a point on screen. */
  through(cam, [x, y]) {
    const p = cam.projection;
    return [(x + p[8]) / p[0], (y + p[9]) / p[5], -1];
  }

  worldRay(cam, ndc) {
    return { origin: cam.position, direction: norm(sub(transformPoint(cam.world, this.through(cam, ndc)), cam.position)) };
  }

  /** Best surface from a pair of hit test sources; `results` gets the hits for one source. */
  readHits(frame, cam, sources, results = (s) => frame.getHitTestResults(s)) {
    const read = (kind) => {
      const hit = sources?.[kind] && results(sources[kind])?.[0];
      const m = hit?.getPose(this.space)?.transform.matrix;
      if (!m) return null;
      const point = [m[12], m[13], m[14]];
      return { point, normal: [m[4], m[5], m[6]], kind, hit, distance: dist(point, cam.position) };
    };
    return pickHit(read('plane'), read('point'));
  }

  /** Surface from the depth map. Rougher than a hit test, but works where no surface was detected. */
  readDepth(frame, cam, view, [x, y]) {
    const info = this.hasDepth ? frame.getDepthInformation(view) : null;
    if (!info) return null;
    const at = (dx, dy) => {
      const q = [x + dx, y + dy];
      if (Math.abs(q[0]) > 1 || Math.abs(q[1]) > 1) return null;
      const d = info.getDepthInMeters((q[0] + 1) / 2, (1 - q[1]) / 2);
      return d > 0.1 && d < 8 ? transformPoint(cam.world, mul(this.through(cam, q), d)) : null;
    };
    const point = at(0, 0);
    if (!point) return null;
    const toCam = norm(sub(cam.position, point));
    const [l, r, b, t] = [at(-0.08, 0), at(0.08, 0), at(0, -0.05), at(0, 0.05)];
    let normal = l && r && b && t ? norm(cross(sub(r, l), sub(t, b))) : toCam;
    if (len(normal) < 0.5) normal = toCam;
    if (dot(normal, toCam) < 0) normal = mul(normal, -1);
    return { point, normal, kind: 'depth' };
  }

  /** First end on the left as the phone is held, second on the right. */
  crosshair() {
    const [x, y] = this.up;
    const side = this.pending ? SIDE : -SIDE;
    return [y * side, -x * side];
  }

  /** Keeps hit tests running through the crosshair and just around it. */
  pointSources(cam, ndc) {
    if (this.aimed && dist([...this.aimed, 0], [...ndc, 0]) < 1e-6) return;
    this.aimed = ndc;
    this.history = [];
    this.closeSources(this.sources);
    this.sources = undefined;
    const ray = (n) => {
      const [x, y, z] = norm(this.through(cam, n));
      return new XRRay({ x: 0, y: 0, z: 0, w: 1 }, { x, y, z, w: 0 });
    };
    Promise.all([this.openRay(ray(ndc)), ...this.around(ndc).map((n) => this.openPlane(ray(n)))])
      .then(([center, ...around]) => {
        const s = { ...center, around };
        if (this.aimed === ndc) this.sources = s;
        else this.closeSources(s);
      });
  }

  around(ndc) { return AROUND.map(([x, y]) => [ndc[0] + x / this.aspect, ndc[1] + y]); }

  aimCrosshair(frame, cam, view, ndc) {
    const ray = this.worldRay(cam, ndc);
    const planes = (this.sources?.around ?? []).map((plane) => this.readHits(frame, cam, { plane })).filter(Boolean);
    const depths = [ndc, ...this.around(ndc)].map((n) => this.readDepth(frame, cam, view, n));
    const depth = foreground(ray, depths[0], depths.slice(1).filter(Boolean));
    let surface = foreground(ray, this.readHits(frame, cam, this.sources), planes);
    if (surface && depth) surface = foreground(ray, surface, [depth]);
    surface ??= depth ?? this.extended();
    const time = performance.now();
    this.history = this.history.filter((h) => time - h.time < HISTORY_MS + TAP_SHAKE_MS);
    this.history.push({ time, ray, surface });
    return surface && this.resolve(ray, surface, this.pending);
  }

  /** The surface last seen mid-screen, continued past its detected edge. */
  extended() {
    const s = this.lastCenter;
    return s?.kind === 'plane' && performance.now() - s.seenAt < 2000 ? { ...s, kind: 'depth' } : null;
  }

  /** `base` is the other end, if this one may turn out to be the top of a height. */
  resolve(ray, surface, base) {
    const point = onRay(ray, surface);
    const height = base && heightAim(base.world, base.normal, ray.origin, ray.direction, point, false);
    if (height) return { point: height, kind: 'upright', normal: base.normal };
    return point && { point, kind: surface.kind, normal: surface.normal };
  }

  /** Dragging slides an end along the surface it is already on, so what you see is what you get. */
  drag(frame, cam) {
    const t = this.touch;
    const end = this.ruler[t.target], other = this.ruler[t.target === 'endA' ? 'endB' : 'endA'];
    const ray = this.worldRay(cam, t.ndc);
    const aim = this.resolve(ray, { point: end.world, normal: end.normal, kind: end.kind },
      end.kind === 'upright' ? other : null);
    if (!t.done) return aim;
    this.touch = null;
    if (!aim || dist(other.world, aim.point) < 0.01) return null;
    this.release(end);
    this.ruler[t.target] = this.makeEnd([aim], ray, end.spread);
    this.ruler.known = undefined;
    this.attach(this.ruler[t.target], frame);
    return null;
  }

  makeEnd(found, ray, spread) {
    const { point, spread: measured } = robustPoint(found.map((f) => f.point));
    return {
      world: point, spread: spread ?? measured, aim: 0.003 * dist(point, ray.origin), normal: found.at(-1).normal,
      kind: ['depth', 'point'].find((k) => found.some((f) => f.kind === k)) ?? found[0].kind,
      anchor: null, local: null,
    };
  }

  /**
   * Marks what was under the crosshair just before the tap. The surface readings of the last moment
   * are all met with that one line of sight, so neither hand shake nor the tap smears the point.
   */
  markEnd() {
    const now = performance.now();
    if (now - this.lastTap < TAP_GAP_MS) return;
    this.lastTap = now;
    const steady = this.history.findLast((h) => now - h.time >= TAP_SHAKE_MS) ?? this.history[0];
    let found = this.history.map((h) => h.surface && this.resolve(steady.ray, h.surface, this.pending)).filter(Boolean);
    const upright = found.filter((f) => f.kind === 'upright');
    found = upright.length > found.length / 2 ? upright : found.filter((f) => f.kind !== 'upright');
    if (!found.length) return this.cb.onProblem('Can’t see that spot yet. Move the phone side to side, then tap.');
    const end = this.makeEnd(found, steady.ray);
    if (end.spread > MAX_SPREAD) return this.cb.onProblem('Hold it still on the edge, then tap again.');
    if (!this.pending) this.pending = end;
    else {
      if (dist(this.pending.world, end.world) < 0.01) return this.cb.onProblem('That’s the same spot. Line up the other edge.');
      this.ruler = {
        endA: this.pending, endB: end, a: this.pending.world, b: end.world,
        normal: this.pending.normal, reversed: this.settings.reversed,
      };
      this.pending = null;
    }
    this.toAnchor.push(end); // anchors can only be made during a frame
    this.cb.onPlaced();
  }

  attach(end, frame) {
    const [x, y, z] = end.world;
    const made = window.XRRigidTransform && frame.createAnchor?.(new XRRigidTransform({ x, y, z }), this.space);
    made?.then?.((anchor) => {
      if (end.released) anchor.delete();
      else end.anchor = anchor;
    }, () => { /* without an anchor the point simply stays where it was measured */ });
  }

  turnUpright(source) {
    const [x, y] = this.up;
    if (y > 0) return source;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = x ? [source.height, source.width] : [source.width, source.height];
    const ctx = canvas.getContext('2d');
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(x ? -x * Math.PI / 2 : Math.PI);
    ctx.drawImage(source, -source.width / 2, -source.height / 2);
    return canvas;
  }

  capture(view, cam, image) {
    const request = this.photoRequest;
    this.photoRequest = null;
    if (!image) return request.reject(new Error('Chrome is not sharing the camera image, so photos are off.'));
    const { width, height } = view.camera;
    const k = Math.max(1, Math.min(2, 2560 / Math.max(width, height)));
    const w = Math.round(width * k), h = Math.round(height * k);
    const shot = this.turnUpright(this.renderer.capture(w, h, () => { this.renderer.camera(image); this.drawRuler(cam); }));
    const clean = this.renderer.capture(width, height, () => this.renderer.camera(image));
    const meta = {
      version: 1,
      takenAt: new Date().toISOString(),
      image: { width: shot.width, height: shot.height },
      up: this.up, // screen direction turned to the top of `image`; `clean` and the matrices are not turned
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
