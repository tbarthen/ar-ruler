// Draws patterns and unpacks scans beside the page, so that the page stays quick to answer. Asked by warm.js.
import { pattern, unpack } from './textures.js';

self.onmessage = async ({ data: { id, names, file } }) => {
  try { const made = names ? names.map(pattern) : [await unpack(file)]; self.postMessage({ id, made }, made.map((m) => m.buffer)); } catch (error) { self.postMessage({ id, error: String(error) }); }
};
