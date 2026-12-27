// Runs the matching off the main thread, so the screen stays responsive.
import { triangulate } from './stereo.js';
import { correctPath } from './path.js';

onmessage = ({ data: { id, main, views } }) => {
  try {
    const began = performance.now();
    const path = correctPath(main, views);
    const points = path.views.length ? triangulate(main, path.views, path.range) : [];
    postMessage({ id, points, positions: path.views.map((v) => v.position), ms: Math.round(performance.now() - began) });
  } catch (e) { postMessage({ id, points: [], error: e.message }); }
};
