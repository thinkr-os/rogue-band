import { getPack } from './fetch.js';
/** The download, away from the page: writing, checking and laying out half a gigabyte would stop a menu. One pack at a time. */
let job = null, held = null, go = null; const gate = () => held;
if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = async ({ data: m }) => {
  if (m.op === 'hold') { if (m.on && !held) held = new Promise(r => { go = r; }); else if (!m.on && held) { held = null; go(); } return; }
  if (m.op === 'stop') { job?.abort(new DOMException('Stopped.', 'AbortError')); return; }
  const mine = job = new AbortController(); let told = 0, last = 0;
  const on = (e) => { const t = performance.now(); if (e.got !== undefined) { last = e.got; if (t - told < 200) return; told = t; } else if (e.phase !== 'download') postMessage({ got: last }); postMessage(e); };
  try { await getPack(m.name, m.pack, { signal: mine.signal, gate, on }); postMessage({ done: true }); } catch (e) { postMessage({ err: e?.message || String(e), name: e?.name, code: e?.code }); }
};
export default null;
