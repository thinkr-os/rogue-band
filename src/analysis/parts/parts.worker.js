import { chartFromHeard } from './core.js';
import { MODEL } from './model.js';
import { join, pack } from './share.js';
import { PartEars } from './transcribe.js';
/**
 * Hears stems of a song in pieces. Sound is dropped as soon as it has been heard. The worker whose job has a `base` writes the chart once everybody is
 * done and answers with what changes in it; any other answers with a pack of what it heard, which the page hands on ("join").
 */
let ears = null, job = null, packs = [], done = false;
const reset = () => { ears = job = null; packs = []; done = false; };
function write() {
  if (!done || packs.length < job.parts) return; const { heard, ears: e } = join(packs, job.all), c = chartFromHeard({ heard, base: job.base, ears: e }, { onProgress: (progress, phase) => postMessage({ type: 'progress', progress, phase }) }); reset();
  postMessage({ type: 'chart', chart: { analyser: c.analyser, tracks: { guitar: c.tracks.guitar, bass: c.tracks.bass }, rating: c.rating, phrases: c.phrases, parts: c.parts } });
}
onmessage = ({ data: m }) => {
  try {
    if (m.type === 'start') { reset(); job = m; ears = new PartEars({ sampleRate: m.sampleRate, gain: m.gain, seconds: m.seconds, names: m.names, model: MODEL }); }
    else if (m.type === 'pcm' && ears) { ears.push(m.mix, m.stems); postMessage({ type: 'ack', done: m.done }); }
    else if (m.type === 'join' && job) { packs.push(m.pack); write(); }
    else if (m.type === 'end' && ears) { const e = ears, p = pack(e, e.finish()); ears = null; if (job.base) { done = true; packs.push(p.pack); write(); } else { reset(); postMessage({ type: 'heard', pack: p.pack }, p.transfer); } }
  } catch (e) { reset(); postMessage({ type: 'error', message: e?.message || String(e), stack: e?.stack }); }
};
