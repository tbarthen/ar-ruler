// What the Room Ideas browser tests share: a small web server and a pretend phone.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = process.env.SHOTS || path.join(require('os').tmpdir(), 'room-ideas-shots');
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => {
  let f = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (f === '/') f = '/index.html'; f = path.join(root, f);
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
});

const PHONE = 'Mozilla/5.0 (Linux; Android 15; Pixel) Chrome/150 Mobile';
function fakePhone() {
  // Stands 1.45 m above the floor of a turned room, 3.9 by 3.4 by 2.44 m.
  const T = 0.4, W = 3.9, D = 3.4, H = 2.44, EYE = 1.45;
  const world = (x, y, up) => [Math.cos(T) * (x - 1.8) - Math.sin(T) * (y - 1.5), up - EYE, -(Math.sin(T) * (x - 1.8) + Math.cos(T) * (y - 1.5))];
  const sim = window.sim = { dir: [0, -0.7, -0.7], W, D, H, tracking: true, aim: (x, y, up) => { const p = world(x, y, up), l = Math.hypot(...p); sim.dir = p.map((v) => v / l); } };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
  const pose = () => { const z = sim.dir.map((v) => -v), x = unit(cross([0, 1, 0], z)), y = cross(z, x); return { matrix: [...x, 0, ...y, 0, ...z, 0, 0, 0, 0, 1], inverse: { matrix: [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, 0, 0, 0, 1] } }; };
  WebGL2RenderingContext.prototype.makeXRCompatible = async () => {};
  window.XRWebGLLayer = class { constructor() { this.framebuffer = null; } };
  const f = 1 / Math.tan(0.6), P = [f * innerHeight / innerWidth, 0, 0, 0, 0, f, 0, 0, 0, 0, -1, -1, 0, 0, -0.02, 0];
  if (location.protocol === 'about:') return;
  if (!localStorage.noAR) Object.defineProperty(navigator, 'xr', { value: { isSessionSupported: async () => true, requestSession: async () => {
    const s = new EventTarget(); let done = false; s.renderState = {};
    s.updateRenderState = (r) => Object.assign(s.renderState, r); s.requestReferenceSpace = async (t) => ({ t }); s.requestHitTestSource = async () => ({});
    s.end = async () => { done = true; s.dispatchEvent(new Event('end')); };
    s.requestAnimationFrame = (cb) => requestAnimationFrame((t) => { if (!done) cb(t, {
      getViewerPose: () => (sim.tracking ? { views: [{ projectionMatrix: P, transform: pose() }] } : null),
      getHitTestResults: () => (sim.dir[1] < -0.2 ? [{ getPose: () => { const k = -EYE / sim.dir[1]; return { transform: { matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...sim.dir.map((v) => v * k), 1] } }; } }] : []),
    }); });
    return s;
  } } });
  localStorage.roomQuality ??= '0.06';
  window.sent = []; navigator.canShare = () => true; navigator.share = async (d) => { sent.push({ ...d, files: d.files?.map((x) => ({ name: x.name, size: x.size, type: x.type })) }); if (d.files) window.lastFile = d.files[0]; };
}

const TEAL = /-(1f|20)(6f|70)6[a-d]/; // the photo's color, give or take the blending at its edges
const start = async () => {
  await new Promise((r) => server.listen(0, r));
  return { base: `http://localhost:${server.address().port}/`, browser: await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }) };
};
/** Answers the question that comes when a page with changes on it is left, if it is there: saves them to the layout, or not. */
const answer = async (p, save) => {
  await p.waitForTimeout(300); if (!await p.locator('#sheet [data-do=pageSave]').count() || !await p.evaluate(() => document.querySelector('#sheet').open)) return;
  await p.click(save ? '[data-do=pageSave]' : '[data-do=pageDrop]'); await p.waitForTimeout(300); if (!save) return;
  await p.waitForFunction(() => document.querySelector('#sheet[open] [data-offer]') || (!document.querySelector('#toast').hidden && /^Saved/.test(document.querySelector('#toast').innerText))); if (await p.locator('#sheet[open] [data-offer]').count()) await p.click('#sheet [data-do=closeSheet]'); await p.waitForTimeout(300);
};
/** Taps one of the controls over the room. On a phone most are in the corner menu, which is opened for it and closed again. */
const tool = async (p, s) => {
  const open = () => p.evaluate(() => document.querySelector('#modes').classList.contains('open')); if (!await p.isVisible(s) && await p.isVisible('#corner') && !await open()) await p.click('#corner');
  await p.click(s); if (await p.isVisible('#corner') && await open()) await p.click('#corner');
};
module.exports = { answer, tool, start, server, root, out, PHONE, TEAL, fakePhone };
