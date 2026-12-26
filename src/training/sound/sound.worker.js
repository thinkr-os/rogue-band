import { renderBack, renderLead, warmStyle } from './render.js';
import { openPcm, openSong, renderSong } from './song.js';
/** Renders on its own thread and hands the sound straight to the audio thread; the main thread only hears that it is done. */
let stage = null, busy = false; const queue = [];
const own = (x) => x.byteLength === x.buffer.byteLength ? x : x.slice();
function ship(id, m) {
  const list = []; let bytes = 0, end = 0; for (const v of m.voices || [m]) { const mono = v.R === v.L; v.L = own(v.L); v.R = mono ? v.L : own(v.R); list.push(v.L.buffer); if (!mono) list.push(v.R.buffer); bytes += v.L.byteLength * (mono ? 1 : 2); end = Math.max(end, v.L.length + (v.at ?? -m.pre)); }
  stage.postMessage({ t: 'buf', id, ...m }, list); return { bytes, end };
}
export const DO = {
  back: (j) => ({ ...ship(j.id, renderBack(j)) }),
  lead: (j) => { const r = renderLead(j); return { ...ship(j.id, { voices: r.voices }), fx: r.fx }; },
  song: async (j) => { const r = await renderSong(j), a = ship(j.id, r.back), b = ship(j.leadId, r.lead); return { bytes: a.bytes + b.bytes, end: a.end, loudness: r.loudness }; },
  open: (j) => openSong(j.songId, j.buffer), pcm: (j) => { openPcm(j.songId, j.channels, j.rate); return {}; }, warm: (j) => { warmStyle(j.style); return {}; }
};
async function pump() {
  if (busy) return; busy = true;
  while (queue.length) { const j = queue.shift(), t = performance.now(); try { const r = await DO[j.op](j); postMessage({ n: j.n, ok: { ...r, ms: performance.now() - t } }, r.buffer ? [r.buffer] : []); } catch (e) { postMessage({ n: j.n, err: String(e?.message || e) }); } }
  busy = false;
}
/** Preparations wait behind anything that will be heard soon. */
onmessage = ({ data: m }) => { if (m.op === 'port') { stage = m.port; return; } const k = m.later ? -1 : queue.findIndex(q => q.later); if (k < 0) queue.push(m); else queue.splice(k, 0, m); pump(); };
