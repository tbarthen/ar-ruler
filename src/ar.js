// The AR session: shows the live camera and freezes it into a "shot", a still picture
// together with where the camera was and what it knew about surfaces at that moment.
import { matMul, dist, sideways, transformPoint } from './math.js';
import { howHeld, heldAs, upFromScreen } from './accuracy.js';
import { through } from './surface.js';
import { chooseSteps } from './path.js';
import { Renderer } from './renderer.js';

const GRID = [-0.8, -0.4, 0, 0.4, 0.8].flatMap((x) => [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].map((y) => [x, y]));
const DEPTH_COLS = 40, DEPTH_ROWS = 72;
const CELL = 0.01; // feature points closer than this are one point
const CLOUD_MAX = 4000;
const CLOUD_MS = 30000; // forget points not seen for this long
const SMALL = 640; // longest side of the pictures used for measuring by sight
const VIEW_MAX = 40;
// slide: metres the phone must have moved sideways before a picture can be measured
// gap: metres between the small pictures; ms: older ones are dropped
// alike: cosine of the most the phone may have turned since, for a picture to count
const THING = { slide: 0.1, gap: 0.012, ms: 30000, alike: 0.85 };
// Walls are far away, so they need a longer slide. It comes after the tap: a wall in view can be taken at once.
// Turning around must not count as sliding.
const WALL = { slide: 0.2, gap: 0.024, ms: 60000, alike: 0.94 };
const KEEP = 0.6; // once far enough, stay ready down to this share of the slide, so lining up does not undo it
const WAIT_MS = 900; // longest wait for the phone to be still after the tap

export class ArCamera {
  /** callbacks: onFrame(status), onProblem(text), onEnd(). `walls`: for the walls of a room, not one thing. */
  /** `screenAngle` is how far the phone had turned its display, or null if it never does. */
  constructor({ up, flipCamera, screenAngle, walls = false }, callbacks) {
    this.need = walls ? WALL : THING;
    this.enough = false;
    this.walls = walls;
    this.after = null; // { shot, resolve, reject }: a wall just taken, waiting for the slide that measures it
    this.held = { up: screenAngle === null ? up : upFromScreen(screenAngle), facing: null };
    this.certain = screenAngle !== null;
    this.flipCamera = flipCamera;
    this.cb = callbacks;
    this.request = null;
    this.paused = false;
    this.cloud = new Map(); // feature points gathered while the phone moves
    this.views = []; // small pictures from different places
  }

  async start(overlayRoot) {
    this.session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test', 'dom-overlay', 'local', 'camera-access'],
      optionalFeatures: ['depth-sensing'],
      depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
      domOverlay: { root: overlayRoot },
    });
    this.session.addEventListener('end', () => { this.fail('The camera was closed.'); this.drop('The camera was closed.'); this.cb.onEnd(); });
    try {
      const gl = this.gl = document.createElement('canvas').getContext('webgl2', { xrCompatible: true, alpha: true });
      if (!gl) throw new Error('WebGL 2 is not available');
      await gl.makeXRCompatible?.();
      this.renderer = new Renderer(gl, { flipCamera: this.flipCamera });
      this.layer = new XRWebGLLayer(this.session, gl, { depth: false });
      this.session.updateRenderState({ baseLayer: this.layer });
      this.binding = new XRWebGLBinding(this.session, gl);
      this.space = await this.session.requestReferenceSpace('local');
      this.viewer = await this.session.requestReferenceSpace('viewer');
    } catch (e) {
      await this.session.end().catch(() => {});
      throw e;
    }
    try { this.hasDepth = this.session.depthUsage === 'cpu-optimized'; } catch { this.hasDepth = false; }
    this.session.requestAnimationFrame(this.frame);
  }

  stop() { return this.session.end(); }

  probe(type, direction) {
    const [x, y, z] = direction ?? [0, 0, -1];
    return this.session.requestHitTestSource({
      space: this.viewer, entityTypes: [type],
      offsetRay: new XRRay({ x: 0, y: 0, z: 0, w: 1 }, { x, y, z, w: 0 }),
    }).catch(() => null);
  }

  drop(message) {
    this.after?.reject(new Error(message));
    this.after = null;
  }

  /** Resolves with a shot, taken as soon as the phone is still. For walls its `sight` waits until the phone has slid. */
  freeze() {
    if (this.request || !this.projection) return Promise.reject(new Error('One moment…'));
    return new Promise((resolve, reject) => {
      const request = this.request = { resolve, reject, began: performance.now(), probes: null };
      this.probeGrid('plane').then((probes) => { request.probes = probes; });
    });
  }

  async probeGrid(type) {
    const probes = await Promise.all(GRID.map(async (at) => {
      const d = through(this.projection, at);
      const l = Math.hypot(...d);
      return { at, source: await this.probe(type, d.map((v) => v / l)) };
    }));
    return probes.filter((p) => p.source);
  }

  /** Remembers the feature points under the grid. Moving the phone sweeps the grid over the object. */
  gather(read) {
    if (!this.pointProbes) {
      this.pointProbes = [];
      this.probeGrid('point').then((probes) => { this.pointProbes = probes; });
    }
    const now = performance.now();
    for (const { source } of this.pointProbes) {
      const p = read(source)?.point;
      if (!p) continue;
      const key = p.map((v) => Math.round(v / CELL)).join();
      const known = this.cloud.get(key);
      this.cloud.delete(key); // re-adding moves it to the end, so the oldest are first
      const n = Math.min(20, (known?.n ?? 0) + 1);
      this.cloud.set(key, { n, now, point: known ? p.map((v, i) => known.point[i] + (v - known.point[i]) / n) : p });
    }
    for (const [key, p] of this.cloud) {
      if (this.cloud.size <= CLOUD_MAX && now - p.now < CLOUD_MS) break;
      this.cloud.delete(key);
    }
  }

  /** Gathered points that fall within this view, with where they are on screen. */
  cloudIn(viewProj, limit = 1) {
    const out = [];
    for (const { point: p } of this.cloud.values()) {
      const w = viewProj[3] * p[0] + viewProj[7] * p[1] + viewProj[11] * p[2] + viewProj[15];
      if (w < 0.05) continue;
      const q = transformPoint(viewProj, p);
      const at = [q[0] / w, q[1] / w];
      if (Math.abs(at[0]) < limit && Math.abs(at[1]) < limit) out.push({ point: p, at });
    }
    return out;
  }

  fail(message) {
    const r = this.request;
    this.request = null;
    r?.probes?.forEach((p) => p.source.cancel?.());
    r?.reject(new Error(message));
  }

  frame = (time, frame) => {
    this.session.requestAnimationFrame(this.frame);
    try {
      this.update(frame);
    } catch (e) {
      console.error(e);
      if (this.request) this.fail(e.message);
      else this.cb.onProblem(`Something went wrong: ${e.message}`);
    }
  };

  update(frame) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.layer.framebuffer);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.paused) { this.target = null; this.views = []; this.enough = false; return; } // things may have been moved by the next picture
    const pose = frame.getViewerPose(this.space);
    const view = pose?.views[0];
    if (!view) {
      if (this.request) this.fail('Lost track of the room. Move slowly, then try again.');
      return this.cb.onFrame({ tracking: false, up: this.held.up });
    }
    const world = [...view.transform.matrix];
    this.projection = [...view.projectionMatrix];
    if (this.projection[5] > this.projection[0]) this.held = heldAs(world, [0, 1]); // a wide view has turned with the phone
    else {
      if (this.certain) this.held = heldAs(world, this.held.up);
      this.certain = false; // from here on, follow the phone as it is turned
      this.held = howHeld(world, this.held);
    }

    // How far the picture's middle, a metre away, moved since the last frame.
    const target = [12, 13, 14].map((i) => world[i] - world[i - 4]);
    const moved = this.target ? dist(target, this.target) : 1;
    const position = [world[12], world[13], world[14]];
    const jumped = this.target && (this.walls ? dist(position, this.position) : moved) > 0.15; // people turn fast between walls
    this.target = target;
    this.position = position;

    const read = (source) => {
      const m = source && frame.getHitTestResults(source)[0]?.getPose(this.space)?.transform.matrix;
      return m && { point: [m[12], m[13], m[14]], normal: [m[4], m[5], m[6]] };
    };
    const depth = this.hasDepth ? frame.getDepthInformation(view) : null;
    if (jumped) { this.views = []; this.cloud.clear(); this.drop('Lost its place. Tap again'); } // tracking jumped, so earlier positions no longer fit
    this.gather(read);
    const viewMatrix = [...view.transform.inverse.matrix];
    const viewProj = matMul(this.projection, viewMatrix);
    const now = performance.now();
    this.views = this.views.filter((v) => now - v.now < this.need.ms);
    const image = view.camera && this.binding.getCameraImage(view.camera);
    const look = (speed) => {
      const { width: w, height: h } = view.camera, k = SMALL / Math.max(w, h);
      const width = Math.round(w * k), height = Math.round(h * k);
      return { gray: this.renderer.grey(image, width, height), width, height, projection: this.projection, view: viewMatrix, world, position, now, speed };
    };
    if (image) {
      // One picture per step along the way, there and back, the least blurred.
      const last = this.views.at(-1);
      if (!last || dist(last.position, position) >= this.need.gap) this.views.push(look(moved));
      else if (moved < 0.6 * last.speed && dist(last.position, position) < this.need.gap / 3) this.views[this.views.length - 1] = look(moved);
      if (this.views.length > VIEW_MAX) this.views.shift();
    }
    // Only pictures looking the same way count: turning to another wall is not sliding.
    const from = this.after?.shot ?? { world, position };
    const alike = this.views.filter((v) => (!this.after || v.width === this.after.shot.main.width) && [8, 9, 10].reduce((sum, i) => sum + v.world[i] * from.world[i], 0) > this.need.alike);
    const slid = Math.max(0, ...alike.map((v) => sideways(from.world, v.position)));
    const strayed = Math.max(0, ...alike.map((v) => dist(v.position, from.position)));
    this.enough = slid >= this.need.slide * (this.enough ? KEEP : 1);
    this.cb.onFrame({
      tracking: true, ready: this.walls ? !this.after : this.enough, sliding: this.after?.shot, progress: Math.min(1, slid / this.need.slide), world, wrongWay: strayed > this.need.slide && slid < 0.6 * strayed, up: this.held.up, busy: !!this.request,
      status: `moved ${Math.round(slid * 100)} cm · pictures ${this.views.length} · camera ${view.camera ? 'yes' : 'no'}`,
    });

    if (this.after && this.enough) {
      const { shot, resolve } = this.after;
      this.after = null;
      // The path is worked out back in time from the shot. It works the same forward, so mirror the times.
      shot.views = chooseSteps(shot.main, alike.map((v) => ({ ...v, now: 2 * shot.main.now - v.now })));
      resolve(this.bySight(shot.main, shot.views));
    }

    const r = this.request;
    if (!r) return;
    const waited = performance.now() - r.began;
    // The probes need a frame or two before they report anything.
    if (r.probes && !r.readyAt) { r.readyAt = waited; return; }
    if (waited < WAIT_MS && !(r.readyAt && waited - r.readyAt > 60 && moved < 0.0015)) return;
    if (!image) return this.fail('Chrome isn’t sharing the camera picture.');

    const planes = (r.probes ?? [])
      .map((p) => ({ ...read(p.source), at: p.at })).filter((p) => p.point);
    const { width, height } = view.camera;
    const shot = {
      picture: this.renderer.capture(width, height, () => this.renderer.camera(image)),
      up: this.held.up,
      projection: this.projection, view: viewMatrix, world,
      viewProj,
      position,
      planes, points: this.cloudIn(viewProj),
      hasDepth: this.hasDepth,
      depth: depth && this.copyDepth(depth),
    };
    shot.main = look(moved);
    if (this.walls) {
      shot.sight = new Promise((resolve, reject) => { this.after = { shot, resolve, reject }; });
      shot.sight.catch(() => {});
      this.views = [];
      this.enough = false;
      this.target = null; // taking the picture was slow, so the next frame may seem a jump
    } else {
      shot.views = chooseSteps(shot.main, this.views);
      shot.sight = this.bySight(shot.main, shot.views);
    }
    this.request = null;
    r.probes?.forEach((p) => p.source.cancel?.());
    r.resolve(shot);
  }

  /** Resolves with details of the picture whose distance could be told from the pictures around it. */
  bySight(main, views) {
    this.worker ??= new Worker(new URL('./stereo-worker.js', import.meta.url), { type: 'module' });
    const worker = this.worker, id = main.now;
    return new Promise((resolve) => {
      const done = ({ data, message }) => {
        if (data && data.id !== id) return;
        if (!data || data.error) console.warn('Measuring by sight failed:', data?.error ?? message);
        worker.removeEventListener('message', done);
        worker.removeEventListener('error', done);
        resolve({ points: data?.points ?? [], positions: data?.positions ?? [], ms: data?.ms });
      };
      worker.addEventListener('message', done);
      worker.addEventListener('error', done);
      worker.postMessage({ id, main, views });
    });
  }

  copyDepth(info) {
    const data = new Float32Array(DEPTH_COLS * DEPTH_ROWS);
    for (let y = 0; y < DEPTH_ROWS; y++) for (let x = 0; x < DEPTH_COLS; x++) {
      data[y * DEPTH_COLS + x] = info.getDepthInMeters((x + 0.5) / DEPTH_COLS, (y + 0.5) / DEPTH_ROWS);
    }
    return { cols: DEPTH_COLS, rows: DEPTH_ROWS, data };
  }
}
