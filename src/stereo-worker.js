// Runs the matching off the main thread, so the screen stays responsive.
import { triangulate } from './stereo.js';

onmessage = ({ data: { id, main, views } }) => {
  try { postMessage({ id, points: triangulate(main, views) }); } catch (e) { postMessage({ id, points: [], error: e.message }); }
};
