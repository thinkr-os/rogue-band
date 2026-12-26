import { FeatureExtractor } from './features.js';
import { chartFromFeatures } from './core-analysis.js';
/** Receives a song in pieces and answers with a chart. PCM is dropped as soon as it has been heard, so memory does not grow with the length of the file. */
let fx = null, job = null;
onmessage = ({ data: m }) => {
  try {
    if (m.type === 'start') { job = m; fx = new FeatureExtractor({ sampleRate: m.sampleRate, seconds: m.duration, gain: m.gain }); }
    else if (m.type === 'pcm' && fx) { fx.push(m.l, m.r); postMessage({ type: 'ack', progress: .6 * Math.min(1, fx.duration / job.duration), phase: 'listening' }); }
    else if (m.type === 'end' && fx) { const done = fx.finish(); fx = null; postMessage({ type: 'chart', chart: chartFromFeatures(done, { songId: job.songId, duration: job.duration, onProgress: (progress, phase) => postMessage({ type: 'progress', progress, phase }) }) }); }
  } catch (e) { fx = null; postMessage({ type: 'error', message: e?.message || String(e), stack: e?.stack }); }
};
