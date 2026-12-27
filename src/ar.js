// The WebXR session: tracking, aiming, placing points and drawing. Knows nothing about buttons.
import { add, mul, dot, cross, norm, dist, sub, len, transformPoint, inverseRigidPoint, matMul, project } from './math.js';
import { robustPoint, pickHit, heightAim, foreground, onRay, ScaleCalibration, tolerance } from './accuracy.js';
import { buildRuler, rulerFrame } from './ruler.js';
import { Renderer } from './renderer.js';

const SAMPLES = 12; // readings taken after the finger lifts
const SAMPLE_MS = 700;
const MAX_SPREAD = 0.03;
const GRAB = 0.16; // how near a touch must be to an end to move it, in half screen heights
const AROUND = [[0.07, 0], [-0.07, 0], [0, 0.07], [0, -0.07]]; // about a fingertip, in half screen heights
const ABOVE = 0.18; // while held, the point floats this far above the finger, in half screen heights
const HOLD_MS = 200; // a quicker tap marks exactly where it lands
const FINE = 0.35; // a dragged end moves this much of the finger's travel

export class ArMeasure {
  /** callbacks: onFrame(status), onPlaced(ruler|null), onProblem(text), onEnd() */
  constructor(settings, callbacks) {
    this.settings = settings;
    this.cb = callbacks;
    this.calibration = new ScaleCalibration();
    this.ruler = null;
    this.pending = null; // first end of an unfinished ruler
    this.touch = null; // finger on the picture, until its point is worked out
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
      // Follows the finger, for the live preview.
      const follow = async (type) => {
        try {
          return await this.session.requestHitTestSourceForTransientInput({ profile: 'generic-touchscreen', entityTypes: [type] });
        } catch { return null; }
      };
      this.fingerSources = { plane: await follow('plane'), point: await follow('point') };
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
    if (this.touch || !this.cam) return;
    const place = (end) => project(this.cam.viewProj, end.world);
    const near = (end) => {
      const p = place(end);
      return p ? Math.hypot((p[0] - ndc[0]) * this.aspect, p[1] - ndc[1]) : Infinity;
    };
    let target = 'new', end = null;
    if (this.ruler) {
      const a = near(this.ruler.endA), b = near(this.ruler.endB);
      if (Math.min(a, b) > GRAB) return;
      target = a < b ? 'endA' : 'endB';
      end = this.ruler[target];
    } else if (this.pending && near(this.pending) < GRAB / 2) {
      target = 'pending';
      end = this.pending;
    }
    // A grabbed end keeps its place under the ring instead of jumping to the finger.
    const own = end && { point: end.world, normal: end.normal, kind: end.kind, hit: null };
    this.touch = {
      own,      ndc: end ? place(end) : ndc, base: end && place(end), start: ndc, finger: ndc,
      target, down: true, moved: false, held: false, began: performance.now(), ray: null, hits: [], depths: [], after: 0,
    };
  }

  touchMove(ndc) {
    const t = this.touch;
    if (!t?.down) return;
    t.finger = ndc;
    if (Math.hypot(ndc[0] - t.start[0], ndc[1] - t.start[1]) > 0.01) t.moved = true;
    if (t.moved) this.hold(t);
    this.aimTouch(t);
  }

  hold(t) { if (!t.base) t.held = true; }

  aimTouch(t) {
    const f = t.finger;
    t.ndc = t.base ? [0, 1].map((i) => t.base[i] + (f[i] - t.start[i]) * FINE)
      : t.held ? [f[0], Math.min(0.97, f[1] + ABOVE)] : f;
    t.hits = t.hits.slice(-1); // older readings may belong to another surface
    t.depths = t.depths.slice(-1);
  }

  touchEnd() {
    const t = this.touch;
    if (!t?.down) return;
    if (t.base && !t.moved) return this.dropTouch(); // only touched, not dragged
    t.down = false;
    t.lifted = performance.now();
  }

  touchCancel() { if (this.touch) this.dropTouch(); }

  dropTouch() {
    const t = this.touch;
    this.touch = null;
    t.done = true;
    this.closeSources(t.sources);
  }

  closeSources({ plane, point, around = [] } = {}) { for (const s of [plane, point, ...around]) s?.cancel?.(); }

  /** Forget the ruler, finished or not. Calibration stays. */
  clear() {
    if (this.touch) this.dropTouch();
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
      if (this.touch) this.dropTouch();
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
    const vp = this.layer.getViewport(view);
    const aspect = this.aspect = vp.width / vp.height;
    this.center = this.readHits(frame, cam, this.centerSources) ?? null;
    if (this.center) this.lastCenter = this.center;
    const aim = this.touch && this.followTouch(frame, cam, view);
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
    for (const end of ends) if (!aim || t.target !== 'pending') this.mark(end.world, end.normal, cam);
    if (aim && !live) this.mark(aim.point, aim.normal, cam);
    if (image && t) {
      // Magnifier, kept clear of the finger.
      const h = 0.2, zoom = 6;
      const x = Math.max(t.ndc[1], t.finger[1]) > 0.3 ? (t.ndc[0] > 0 ? -0.5 : 0.5) : 0;
      this.renderer.camera(image, {
        rect: [x, 0.6, h / aspect, h], src: [t.ndc[0], t.ndc[1], h / aspect / zoom, h / zoom], loupe: true, angle,
      });
    }

    this.cb.onFrame({
      tracking: true,
      ready: !!this.center || !!this.readDepth(frame, cam, view, [0, 0]),
      status: `surface ${this.center?.kind === 'plane' ? 'yes' : 'no'} · points ${this.center?.kind === 'point' ? 'yes' : 'no'} · depth ${
        this.hasDepth ? 'on' : 'off'} · camera ${image ? 'yes' : 'no'}${pose.emulatedPosition ? ' · position lost' : ''}`,
      canPhoto: !!image,
      touching: !!t?.down,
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
      a = t.target === 'endA' ? aim.point : this.ruler.endA.world;
      b = t.target === 'endB' ? aim.point : this.ruler.endB.world;
      normal = this.ruler.normal;
    } else if (this.pending && t.target === 'new') {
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

  /**
   * The ray is fixed in the world when the finger lifts. Surface readings go on for a moment after that
   * and are all intersected with that one ray, so shake from the tap does not move the point.
   */
  followTouch(frame, cam, view) {
    const t = this.touch;
    if (t.down && !t.held && !t.base && performance.now() - t.began > HOLD_MS) {
      this.hold(t);
      this.aimTouch(t);
    }
    if (t.down || !t.ray) t.ray = this.worldRay(cam, t.ndc);
    if (t.own) {
      // Dragging slides an end along the surface it is already on, so what you see is what you get.
      if (!t.down) { this.finishTouch(frame, null); return null; }
      return this.resolve(t, t.own);
    }
    const near = AROUND.map(([x, y]) => [t.ndc[0] + x / this.aspect, t.ndc[1] + y]);
    if (!t.down && !t.sources && window.XRRay) {
      t.sources = {};
      const ray = (ndc) => {
        const [x, y, z] = norm(this.through(cam, ndc));
        return new XRRay({ x: 0, y: 0, z: 0, w: 1 }, { x, y, z, w: 0 });
      };
      Promise.all([this.openRay(ray(t.ndc)), ...near.map((n) => this.openPlane(ray(n)))]).then(([center, ...around]) => {
        const s = { ...center, around };
        t.hits = []; // readings from under the moving finger did not check around it
        if (t.done) this.closeSources(s);
        else t.sources = s;
      });
    }
    const depths = [t.ndc, ...near].map((n) => this.readDepth(frame, cam, view, n));
    const depth = foreground(t.ray, depths[0], depths.slice(1).filter(Boolean));
    // The finger's own hit test looks under the finger, so it only helps before the point floats off it.
    const center = t.down && t.held ? this.known(t)
      : t.down
      ? this.readHits(frame, cam, this.fingerSources, (s) => frame.getHitTestResultsForTransientInput(s)[0]?.results)
      : this.readHits(frame, cam, t.sources);
    const planes = (t.sources?.around ?? []).map((plane) => this.readHits(frame, cam, { plane })).filter(Boolean);
    let surface = foreground(t.ray, center, planes);
    if (surface && depth) surface = foreground(t.ray, surface, [depth]);
    if (surface) {
      t.hits.push(surface);
      if (!t.down) t.after++;
    }
    if (depth) t.depths.push(depth);
    if (t.down) { t.hits = t.hits.slice(-10); t.depths = t.depths.slice(-10); }

    if (!t.down && (t.after >= SAMPLES || performance.now() - t.lifted > SAMPLE_MS)) {
      this.finishTouch(frame, surface?.hit);
      return null;
    }
    const best = t.hits.at(-1) ?? t.depths.at(-1) ?? this.extended();
    return best ? this.resolve(t, best) : null;
  }

  /** While sliding, preview on the surface already in view. The exact reading is taken on letting go. */
  known(t) {
    const seen = [this.center, this.pending && { point: this.pending.world, normal: this.pending.normal, kind: this.pending.kind }];
    return seen.find((s) => s && onRay(t.ray, s)) ?? null;
  }

  /** The surface last seen mid-screen, continued past its detected edge. */
  extended() { return this.lastCenter?.kind === 'plane' ? { ...this.lastCenter, kind: 'depth' } : null; }

  resolve(t, surface) {
    const point = onRay(t.ray, surface);
    // The top of a height stays above its base while it is dragged.
    const base = t.target === 'new' ? this.pending
      : this.ruler?.[t.target]?.kind === 'upright' ? this.ruler[t.target === 'endA' ? 'endB' : 'endA'] : null;
    const height = base && heightAim(base.world, base.normal, t.ray.origin, t.ray.direction, point, false);
    if (height) return { point: height, kind: 'upright', normal: base.normal };
    return point && { point, kind: surface.kind, normal: surface.normal };
  }

  finishTouch(frame, hit) {
    const t = this.touch;
    this.dropTouch();
    const surfaces = t.own ? [t.own] : [t.hits, t.depths, [this.extended()].filter(Boolean)].find((list) => list.length) ?? [];
    let found = surfaces.map((s) => this.resolve(t, s)).filter(Boolean);
    const upright = found.filter((f) => f.kind === 'upright');
    found = upright.length > found.length / 2 ? upright : found.filter((f) => f.kind !== 'upright');
    if (!found.length) return this.cb.onProblem('Couldn’t read that spot. Move a little and tap it again.');
    const { point, spread } = robustPoint(found.map((f) => f.point));
    if (spread > MAX_SPREAD) return this.cb.onProblem('Couldn’t read that spot clearly. Tap it again.');
    const end = {
      world: point, spread, aim: 0.004 * dist(point, t.ray.origin), normal: found.at(-1).normal,
      kind: ['depth', 'point'].find((k) => found.some((f) => f.kind === k)) ?? found[0].kind,
      anchor: null, local: null,
    };
    if (this.ruler) {
      const other = this.ruler[t.target === 'endA' ? 'endB' : 'endA'];
      if (dist(other.world, point) < 0.01) return;
      this.release(this.ruler[t.target]);
      this.ruler[t.target] = end;
      this.ruler.known = undefined;
    } else if (t.target === 'pending' || !this.pending || dist(this.pending.world, point) < 0.01) {
      if (this.pending) this.release(this.pending);
      this.pending = end;
    } else {
      this.ruler = {
        endA: this.pending, endB: end, a: this.pending.world, b: end.world,
        normal: this.pending.normal, reversed: this.settings.reversed,
      };
      this.pending = null;
    }
    this.attach(end, hit, frame);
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
