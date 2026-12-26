import makeWorker from './character.worker.js?worker';
// A small shared pool: figures, crowd bodies and the detail array build in parallel, then the workers go away.
let pool = null, idle = 0;
export function run(job, ...args) {
  if (!pool) pool = { ws: [], q: [], n: 0, cb: new Map(), max: Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)) };
  clearTimeout(idle); const p = pool;
  return new Promise((ok, no) => { const id = p.n++; p.cb.set(id, [ok, no]); p.q.push({ id, job, args }); pump(p); });
}
function pump(p) {
  while (p.q.length) {
    let w = p.ws.find(w => !w.busy); if (!w) { if (p.ws.length >= p.max) return; w = makeWorker(); w.busy = false; p.ws.push(w); w.onmessage = ({ data }) => { w.busy = false; const [ok, no] = p.cb.get(data.id); p.cb.delete(data.id); data.e ? no(new Error(data.e)) : ok(data.r); pump(p); if (!p.cb.size) idle = setTimeout(() => { p.ws.forEach(x => x.terminate()); if (pool === p) pool = null; }, 1500); }; w.onerror = (e) => { const m = e.message; for (const [, no] of p.cb.values()) no(new Error(m)); p.cb.clear(); }; }
    w.busy = true; w.postMessage(p.q.shift());
  }
}
