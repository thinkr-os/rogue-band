import { detailArray } from './detail.js';
import { buildCharacter } from '../cast/index.js';
import { buildCrowdBody } from '../crowd/bodies.js';
const bufs = (o, s = new Set()) => { if (o && typeof o === 'object') { if (ArrayBuffer.isView(o)) s.add(o.buffer); else for (const k in o) bufs(o[k], s); } return s; };
self.onmessage = ({ data: { id, job, args } }) => {
  try { const t = performance.now(), r = job === 'detail' ? { data: detailArray() } : job === 'crowd' ? buildCrowdBody(...args) : buildCharacter(...args); r.ms = performance.now() - t; self.postMessage({ id, r }, [...bufs(r)]); }
  catch (e) { self.postMessage({ id, e: String(e.stack || e) }); }
};
