// The AR session: shows the live camera and freezes it into a "shot", a still picture
// together with where the camera was and what it knew about surfaces at that moment.
import { matMul, dist } from './math.js';
import { howHeld, heldAs, upFromScreen } from './accuracy.js';
import { through } from './surface.js';
import { Renderer } from './renderer.js';

const GRID = [-0.8, -0.4, 0, 0.4, 0.8].flatMap((x) => [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].map((y) => [x, y]));
const DEPTH_COLS = 40, DEPTH_ROWS = 72;
const WAIT_MS = 900; // longest wait for the phone to be still after the tap

export class ArCamera {
  /** callbacks: onFrame(status), onProblem(text), onEnd() */
  /** `screenAngle` is how far the phone had turned its display, or null if it never does. */
  constructor({ up, flipCamera, screenAngle }, callbacks) {
    this.held = { up: screenAngle === null ? up : upFromScreen(screenAngle), facing: null };
    this.certain = screenAngle !== null;
    this.flipCamera = flipCamera;
    this.cb = callbacks;
    this.request = null;
    this.paused = false;
  }

  async start(overlayRoot) {
    this.session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test', 'dom-overlay', 'local', 'camera-access'],
      optionalFeatures: ['depth-sensing'],
      depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
      domOverlay: { root: overlayRoot },
    });
    this.session.addEventListener('end', () => { this.fail('The camera was closed.'); this.cb.onEnd(); });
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
      this.center = [await this.probe('plane'), await this.probe('point')];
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

  /** Resolves with a shot, taken as soon as the phone is still. */
  freeze() {
    if (this.request || !this.projection) return Promise.reject(new Error('One moment…'));
    return new Promise((resolve, reject) => {
      const request = this.request = { resolve, reject, began: performance.now(), probes: null };
      Promise.all(GRID.flatMap((at) => {
        const d = through(this.projection, at);
        const l = Math.hypot(...d);
        return ['plane', 'point'].map(async (type) => ({ type, at, source: await this.probe(type, d.map((v) => v / l)) }));
      })).then((probes) => { request.probes = probes.filter((p) => p.source); });
    });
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
    if (this.paused) return;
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
    this.target = target;

    const read = (source) => {
      const m = source && frame.getHitTestResults(source)[0]?.getPose(this.space)?.transform.matrix;
      return m && { point: [m[12], m[13], m[14]], normal: [m[4], m[5], m[6]] };
    };
    const depth = this.hasDepth ? frame.getDepthInformation(view) : null;
    const [plane, point] = this.center.map(read);
    const middle = depth?.getDepthInMeters(0.5, 0.5) > 0;
    this.cb.onFrame({
      tracking: true, ready: !!(plane || point || middle), up: this.held.up, busy: !!this.request,
      status: `surface ${plane ? 'yes' : 'no'} · points ${point ? 'yes' : 'no'} · depth ${
        this.hasDepth ? (middle ? 'yes' : 'empty') : 'off'} · camera ${view.camera ? 'yes' : 'no'}`,
    });

    const r = this.request;
    if (!r) return;
    const waited = performance.now() - r.began;
    // The probes need a frame or two before they report anything.
    if (r.probes && !r.readyAt) { r.readyAt = waited; return; }
    if (waited < WAIT_MS && !(r.readyAt && waited - r.readyAt > 60 && moved < 0.0015)) return;
    const image = view.camera && this.binding.getCameraImage(view.camera);
    if (!image) return this.fail('Chrome isn’t sharing the camera picture.');

    const found = (type) => (r.probes ?? []).filter((p) => p.type === type)
      .map((p) => ({ ...read(p.source), at: p.at })).filter((p) => p.point);
    const { width, height } = view.camera;
    const viewMatrix = [...view.transform.inverse.matrix];
    const shot = {
      picture: this.renderer.capture(width, height, () => this.renderer.camera(image)),
      up: this.held.up,
      projection: this.projection, view: viewMatrix, world,
      viewProj: matMul(this.projection, viewMatrix),
      position: [world[12], world[13], world[14]],
      planes: found('plane'), points: found('point'),
      depth: depth && this.copyDepth(depth),
    };
    this.request = null;
    r.probes?.forEach((p) => p.source.cancel?.());
    r.resolve(shot);
  }

  copyDepth(info) {
    const data = new Float32Array(DEPTH_COLS * DEPTH_ROWS);
    for (let y = 0; y < DEPTH_ROWS; y++) for (let x = 0; x < DEPTH_COLS; x++) {
      data[y * DEPTH_COLS + x] = info.getDepthInMeters((x + 0.5) / DEPTH_COLS, (y + 0.5) / DEPTH_ROWS);
    }
    return { cols: DEPTH_COLS, rows: DEPTH_ROWS, data };
  }
}
