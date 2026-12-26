import { drumsFromHits } from './core.js';
import { DrumEars, tidy } from './ears.js';
/** Gets the chart, then the song in pieces, and answers with the drum part. PCM is dropped as soon as it has been heard. */
let ears = null, job = null, got = 0;
onmessage = ({ data: m }) => {
  try {
    if (m.type === 'start') { job = m; got = 0; ears = new DrumEars({ sampleRate: m.sampleRate, gain: m.gain }); }
    else if (m.type === 'pcm' && ears) { ears.push(m.l, m.r); got += m.l.length; postMessage({ type: 'ack', progress: .9 * Math.min(1, got / m.of) }); }
    else if (m.type === 'end' && ears) { ears.finish(); const c = drumsFromHits(job.chart, tidy(ears.drain().filter(h => h.t < job.chart.duration)), { source: 'audio', ask: ears.ask }); ears = null; postMessage({ type: 'done', drums: c.tracks.drums, info: c.drums }); }
  } catch (e) { ears = null; postMessage({ type: 'error', message: e?.message || String(e), stack: e?.stack }); }
};
