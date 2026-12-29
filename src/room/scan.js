// Measures the room by aiming at its corners. One thing at a time, explained on a black screen first.
import { matMul } from '../math.js';
import { INCH, bedFrom, fitRoom, heightAbove, furniture, isFloor, lookingAt, onLevel, onWalls, opening, overTop, steady, toWorld } from './measure.js';
import { feet } from './plan.js';

const pic = (body) => `<svg viewBox="0 0 200 130" fill="none" stroke="#f3e9da" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ROOM = '<path d="M20 12 70 32v62L20 122M180 12l-50 20v62l50 28M70 32h60M70 94h60" opacity=".55"/>', ring = (x, y) => `<circle cx="${x}" cy="${y}" r="10" stroke="#ffc46b" stroke-width="4"/><circle cx="${x}" cy="${y}" r="1.500" fill="#ffc46b" stroke="#ffc46b"/>`;
const STEPS = {
  floor: ['First, the floor', 'Point the phone at open floor and move it slowly. It finds the floor by itself.', pic(`${ROOM}<path d="M58 112h84" stroke="#ffc46b" stroke-dasharray="2 9" stroke-width="5"/>`)],
  height: ['How high is it?', 'Find a wall where you can see the floor, like beside a door. Mark where it meets the floor. Then go straight up and mark where it meets the ceiling.', pic(`${ROOM}<path d="M100 84V44m-7 8 7-8 7 8" stroke="#ffc46b"/>${ring(100, 94)}${ring(100, 32)}`)],
  corners: ['Now the four corners', 'Stand near the middle of the room. Mark each corner up at the ceiling, turning to the right.', pic(`${ROOM}${ring(70, 32)}${ring(130, 32)}<path d="M82 60q18 10 36 0m-9-3 9 3-5 8" stroke="#ffc46b"/>`)],
  piece: ['', 'Stand back so you can see all of it. Mark four corners, one at a time, as it asks.', pic(`<path d="M50 40 90 22h70l-34 18zM50 40v66h76V40M126 106l34-20V22M50 62h76M50 84h76" opacity=".7"/>${ring(50, 106)}${ring(126, 106)}${ring(126, 40)}${ring(160, 22)}`)],
  bed: ['Now the bed', 'Stand at its foot. Mark two corners on the floor, the top of the bedding, then the headboard, one at a time as it asks.', pic(`<path d="M46 58 92 34h62l-28 24zM46 58v46h80V58M126 104l28-24V34M92 34V12h62v22" opacity=".7"/>${ring(46, 104)}${ring(126, 104)}${ring(126, 58)}${ring(154, 12)}`)],
  things: ['Doors and windows', 'Pick what it is, then mark two of its corners, inside the trim. Skip any you don’t care about.', pic(`${ROOM}<rect x="84" y="50" width="22" height="44"/>${ring(84, 50)}${ring(106, 50)}`)],
};

export const canScan = async () => { try { return !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch { return false; } };

/** Resolves with { size, openings } in inches, or null if the user leaves. With `piece`, a name like 'tall dresser', it measures that instead: { w, d, h }, and `top` too for a 'bed'. */
export function scan(root, piece) {
  const $ = (q) => root.querySelector(q), canvas = $('canvas'), pen = canvas.getContext('2d');
  return new Promise((resolve, reject) => {
    let session, space, source, stage, rays = [], floor = null, foot = null, ceiling = null, corners = [], fit = null, kind = null, first = null, openings = [], result = null, marks = [], pose = null, seen = 0, waiting = false, view;

    const say = (text) => { if ($('.hint').textContent !== text) $('.hint').textContent = text; };
    const buzz = () => navigator.vibrate?.(35);
    const explain = (name) => { stage = name === 'bed' ? 'piece' : name; waiting = true; const [title, text, picture] = STEPS[name]; $('.step h2').textContent = title || `Now the ${piece}`; $('.step p').textContent = text; $('.step .pic').innerHTML = picture; $('.step').hidden = false; kind = null; first = null; };
    const problem = (text) => { $('.oops').textContent = text; $('.oops').hidden = false; clearTimeout(problem.timer); problem.timer = setTimeout(() => { $('.oops').hidden = true; }, 4000); };

    const hints = () => {
      const picking = stage === 'things' && !kind;
      $('.kinds').hidden = !picking; $('.ring').hidden = picking; $('.mark').hidden = picking || stage === 'floor'; $('.undo').hidden = !(foot || corners.length || first || openings.length || kind || marks.length);
      if (!pose) return say('Move the phone slowly…');
      if (stage === 'floor') return say('Move slowly over the floor…');
      if (stage === 'height') return say(foot ? 'Now straight up, at the ceiling' : 'Where the wall meets the floor');
      if (stage === 'piece' && piece === 'bed') return say(['Left corner of the foot, at the floor', 'Right corner of the foot, at the floor', 'Straight up, top of the bedding', high() ? 'Right corner by the headboard, at the floor' : 'Right corner by the headboard, on top', 'Straight up, top of the headboard'][marks.length]);
      if (stage === 'piece') return say(['Front left corner, at the floor', 'Front right corner, at the floor', 'Straight up, its top edge', high() ? 'Back right corner, at the floor' : 'Back right corner, on top'][marks.length]);
      if (stage === 'corners') return say(`Ceiling corner ${corners.length + 1} of 4`);
      if (picking) return say(openings.length ? `${openings.length} marked. Any more?` : 'What do you want to mark?');
      return say(first ? (kind === 'window' ? 'Bottom right corner, inside the trim' : 'Top right corner, inside the trim') : 'Top left corner, inside the trim');
    };

    const high = () => marks.length > 2 && !overTop(rays.at(-1)?.from[1] ?? 0, floor, marks[2]);
    const piecePoint = (ray) => (marks.length === 4 ? heightAbove(ray, [marks[3][0], floor, marks[3][2]]) : marks.length === 2 ? heightAbove(ray, marks[1]) : onLevel(ray, marks.length < 3 || high() ? floor : floor + marks[2]));
    function mark() {
      if (waiting || !pose || !rays.length || (stage === 'things' && !kind) || stage === 'floor') return;
      const ray = steady(rays, performance.now());
      if (stage === 'height') {
        if (!foot) { foot = onLevel(ray, floor); if (!foot) return problem('Aim lower, at the floor'); buzz(); return hints(); }
        const h = heightAbove(ray, foot);
        if (!h || h < 1.9 || h > 4.5) { problem(h ? `That came out as ${feet(h / INCH)}. Aim at the ceiling, right above your first mark` : 'Step back from the wall a little'); return; }
        ceiling = floor + h; buzz(); return explain('corners');
      }
      if (stage === 'piece') {
        const p = piecePoint(ray), n = marks.length; if (p === null) return problem(n === 2 || n === 4 ? 'Step back a little' : 'Aim lower');
        if (n === 1 && Math.hypot(p[0] - marks[0][0], p[2] - marks[0][2]) < 0.1) return problem('That’s the same corner. Now the right one');
        if (n === 2 && (p < 0.08 || p > 2.6)) return problem('Aim at its top, right above your last mark');
        if (n === 3) { const r = furniture(marks[0], marks[1], marks[2], p); if (r.d < 2 || r.d > 100) return problem('That’s not its back corner. Try again'); if (piece === 'bed') { marks.push(p); buzz(); return hints(); } result = r; buzz(); return session.end(); }
        if (n === 4) { if (p < marks[2] - 0.1 || p > 2.4) return problem('Aim at the headboard’s top, right above your last mark'); result = bedFrom(...marks, p); buzz(); return session.end(); }
        marks.push(p); buzz(); return hints();
      }
      if (stage === 'corners') {
        const p = onLevel(ray, ceiling); if (!p) return problem('Aim up, at a corner of the ceiling');
        if (corners.some((c) => Math.hypot(c[0] - p[0], c[2] - p[2]) < 0.8)) return problem('That’s the same corner. Turn to the next one');
        corners.push(p); buzz();
        if (corners.length === 4) { fit = fitRoom(corners); if (fit.off > 0.16) { corners = []; fit = null; problem('Those don’t make a room. Let’s mark the four corners again'); } else return explain('things'); }
        return hints();
      }
      const spot = onWalls(ray, fit, floor, first?.wall);
      if (!spot) return problem('Aim at the wall');
      if (!first) first = spot; else { openings.push(opening(kind, first, spot, fit)); first = kind = null; }
      buzz(); hints();
    }
    function undo() {
      if (stage === 'height') foot = null; else if (stage === 'piece') marks.pop(); else if (stage === 'corners') { if (corners.length) corners.pop(); } else if (first) first = null; else if (kind) kind = null; else openings.pop();
      hints();
    }

    // ---- lines drawn over the camera picture ----
    function draw(viewProj) {
      const k = devicePixelRatio || 1, w = innerWidth, h = innerHeight;
      if (canvas.width !== Math.round(w * k)) { canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); }
      pen.setTransform(k, 0, 0, k, 0, 0); pen.clearRect(0, 0, w, h); if (waiting) return;
      const clip = (p) => [0, 1, 2, 3].map((r) => viewProj[r] * p[0] + viewProj[r + 4] * p[1] + viewProj[r + 8] * p[2] + viewProj[r + 12]), flat = (c) => [(c[0] / c[3] + 1) * w / 2, (1 - c[1] / c[3]) * h / 2];
      const line = (a, b, label) => {
        let p = clip(a), q = clip(b); const near = 0.05; if (p[3] < near && q[3] < near) return;
        if (p[3] < near) p = p.map((v, i) => v + (q[i] - v) * (near - p[3]) / (q[3] - p[3])); else if (q[3] < near) q = q.map((v, i) => v + (p[i] - v) * (near - q[3]) / (p[3] - q[3]));
        const m = flat(p), n = flat(q); pen.strokeStyle = '#0008'; pen.lineWidth = 7; pen.beginPath(); pen.moveTo(...m); pen.lineTo(...n); pen.stroke(); pen.strokeStyle = '#ffc46b'; pen.lineWidth = 3.5; pen.stroke();
        if (label) { pen.font = '700 19px system-ui'; const c = [w / 2, h / 2 - 54], t = pen.measureText(label).width; pen.fillStyle = '#1c1714d9'; pen.beginPath(); pen.roundRect(c[0] - t / 2 - 12, c[1] - 17, t + 24, 34, 17); pen.fill(); pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillText(label, ...c); }
      };
      const dot = (p) => { const c = clip(p); if (c[3] < 0.05) return; const [x, y] = flat(c); pen.fillStyle = '#ffc46b'; pen.strokeStyle = '#1c1714'; pen.lineWidth = 2; pen.beginPath(); pen.arc(x, y, 8, 0, 7); pen.fill(); pen.stroke(); };
      pen.lineCap = 'round'; const now = rays.at(-1); if (!now) return;
      if (stage === 'height' && foot) { const t = heightAbove(now, foot), top = [foot[0], foot[1] + Math.max(0, Math.min(5, t ?? 0)), foot[2]]; line(foot, top, t > 0.3 && t < 5 ? feet(t / INCH) : ''); dot(foot); }
      if (stage === 'piece' && marks.length) {
        const [a, b, up] = marks, p = piecePoint(now), lift = (q, y) => [q[0], floor + y, q[2]], far = (q, r) => feet(Math.hypot(q[0] - r[0], q[2] - r[2]) / INCH);
        if (!b) { if (p) line(a, p, far(a, p)); } else if (up === undefined) { line(a, b); const t = Math.max(0, Math.min(3, p ?? 0)); line(b, lift(b, t), feet(t / INCH)); line(a, lift(a, t)); line(lift(a, t), lift(b, t)); }
        else { const c = [a, b, lift(b, up), lift(a, up)]; c.forEach((q, i) => line(q, c[(i + 1) % 4])); if (marks[3]) { line(high() ? b : c[2], marks[3]); const t = Math.max(0, Math.min(2.4, p ?? 0)); line(lift(marks[3], up), lift(marks[3], t), feet(t / INCH)); } else if (p) line(high() ? b : c[2], p, far(b, p)); }
        dot(a); if (b) dot(b);
      }
      if (stage === 'corners') { corners.forEach((c, i) => i && line(corners[i - 1], c)); const p = onLevel(now, ceiling); if (p && corners.length) line(corners.at(-1), p, feet(Math.hypot(p[0] - corners.at(-1)[0], p[2] - corners.at(-1)[2]) / INCH)); corners.forEach(dot); }
      if (fit) {
        const c = [[0, 0], [fit.w, 0], [fit.w, fit.d], [0, fit.d]].map(([x, y]) => toWorld(fit, x, y, ceiling)); c.forEach((p, i) => line(p, c[(i + 1) % 4]));
        const place = (wall, along, up) => toWorld(fit, wall === 1 ? fit.w : wall === 3 ? 0 : along, wall === 2 ? fit.d : wall === 0 ? 0 : along, floor + up), box = (wall, a, b, z0, z1) => { const q = [place(wall, a, z0), place(wall, b, z0), place(wall, b, z1), place(wall, a, z1)]; q.forEach((p, i) => line(p, q[(i + 1) % 4])); };
        for (const o of openings) box(o.wall, o.at * INCH, (o.at + o.width) * INCH, o.bottom * INCH, o.top * INCH);
        if (first) { const s = onWalls(now, fit, floor, first.wall); dot(place(first.wall, first.along, first.up)); if (s) box(first.wall, first.along, s.along, kind === 'window' ? s.up : 0, first.up); }
      }
    }

    function frame(time, f) {
      session.requestAnimationFrame(frame);
      const gl = view.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, session.renderState.baseLayer.framebuffer); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      const p = f.getViewerPose(space), v = p?.views[0], had = pose; pose = v ? p : null;
      if (!v) { rays = []; if (had) hints(); return; }
      const now = performance.now(); rays.push({ ...lookingAt(v.transform.matrix), time: now }); rays = rays.filter((r) => now - r.time < 500);
      if (!had) hints();
      if (stage === 'floor' && !waiting && source) {
        const m = f.getHitTestResults(source)[0]?.getPose(space)?.transform.matrix;
        // A bed or a table is level too, but not this far below the phone.
        if (m && isFloor(m) && v.transform.matrix[13] - m[13] > 0.75) { floor = floor === null ? m[13] : Math.min(floor, m[13]); seen++; } 
        if (seen > 25) { buzz(); explain(piece === 'bed' ? 'bed' : piece ? 'piece' : 'height'); hints(); }
      }
      draw(matMul([...v.projectionMatrix], [...v.transform.inverse.matrix]));
    }

    const clicks = {
      ok: () => { $('.step').hidden = true; waiting = false; hints(); }, mark, undo, leave: () => session.end(),
      done: () => { result = { size: { w: Math.round(fit.w / INCH), d: Math.round(fit.d / INCH), h: Math.round((ceiling - floor) / INCH) }, openings }; session.end(); },
    };
    root.onclick = (e) => { const b = e.target.closest('button'); if (b?.dataset.kind) { kind = b.dataset.kind; return hints(); } if (b) return clicks[b.dataset.do]?.(); if (!waiting) mark(); };

    (async () => {
      session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay', 'local'], domOverlay: { root } });
      document.body.classList.add('scanning'); root.hidden = false;
      session.addEventListener('end', () => { document.body.classList.remove('scanning'); root.hidden = true; view?.gl.canvas.remove(); view?.gl.getExtension('WEBGL_lose_context')?.loseContext(); resolve(result); });
      try {
        const gl = document.createElement('canvas').getContext('webgl2', { xrCompatible: true, alpha: true }); await gl.makeXRCompatible?.(); view = { gl };
        session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl, { depth: false }) });
        space = await session.requestReferenceSpace('local'); source = await session.requestHitTestSource({ space: await session.requestReferenceSpace('viewer') });
      } catch (e) { reject(e); await session.end().catch(() => {}); return; }
      explain('floor'); hints(); session.requestAnimationFrame(frame);
    })().catch(reject);
  });
}
