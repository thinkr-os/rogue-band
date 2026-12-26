import { OPS } from './render.js';
if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = ({ data: { op, job } }) => { try { const ok = OPS[op](job); self.postMessage({ ok }, ok ? op === 'part' ? (ok.l === ok.r ? [ok.l.buffer] : [ok.l.buffer, ok.r.buffer]) : [ok.mix, ok.lead] : []); } catch (e) { self.postMessage({ err: e?.stack || String(e) }); } };
export default null;
