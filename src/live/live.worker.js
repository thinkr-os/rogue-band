import { CharterHost } from './charter-host.js';
import { Segmenter } from './segmenter.js';
import { findChirps } from './loopback-probe.js';
import { LeadSplitter } from './lead.js';
/** Audio arrives directly from the AudioWorklet through a MessagePort, so a busy main thread cannot delay charting. */
let host, seg, lead, sr, port, cost = 0, audio = 0, since = 0, warned = false;
const send = (m) => postMessage(m);
onmessage = ({ data: m }) => {
  try {
    if (m.type === 'init') {
      sr = m.sampleRate; port = m.port; seg = new Segmenter(sr);
      if (m.lead !== false) try { lead = new LeadSplitter(sr, (at, stem) => port.postMessage({ type: 'lead', at, stem }, [stem.buffer])); } catch (e) { send({ type: 'note', text: 'lead split off: ' + e }); }
      host = new CharterHost({ difficulties: m.difficulties, sampleRate: sr, frets: m.frets, fallback: m.fallback, onSwitch: (why) => send({ type: 'switch', why }) }); port.onmessage = (e) => pcm(e.data); send({ type: 'ready', charter: host.name });
    } else if (m.type === 'probe') send({ type: 'probe', ...findChirps({ ...m, sampleRate: sr }) });
    else if (m.type === 'retune') host.retune(m.difficulties);
  } catch (e) { send({ type: 'fatal', why: String(e.stack || e) }); }
};
let mono = new Float32Array(1024);
function pcm({ at, n, pcm: buf, last }) {
  const t0 = performance.now();
  try {
    if (n) {
      const half = buf.length / 2; if (mono.length !== n) mono = new Float32Array(n); for (let i = 0; i < n; i++) mono[i] = (buf[i] + buf[half + i]) * .5;
      for (const e of seg.push(mono)) { if (e.type === 'song') host.newSong(); send({ type: 'segment', event: e }); }
      host.push(mono); if (lead) try { lead.push(buf, n, at); } catch (e) { lead = null; send({ type: 'note', text: 'lead split off: ' + e }); }
      port.postMessage(buf, [buf.buffer]);
    }
    if (last) { for (let k = 0; k < 90; k++) host.push(new Float32Array(1024)); lead?.end(); }      // push the last decisions out of the charter's look-back
    since += n; audio += n / sr; cost += performance.now() - t0;
    if (since >= 2048 || last) { since = 0; const t1 = performance.now(); for (const b of host.drain()) { seg.beats(b.beats || []); if (b.lead || b.notes.length) send({ type: 'batch', batch: b, captured: (at + n) / sr, load: audio > 5 ? cost / (audio * 1000) : 0 }); } cost += performance.now() - t1; if (audio > 20) { audio /= 2; cost /= 2; } }
    if (last) send({ type: 'last' });
  } catch (e) { if (!warned) { warned = true; send({ type: 'fatal', why: String(e.stack || e) }); } }
}
