import makeWorker from './analysis.worker.js?worker';
import { chartFromFeatures } from './core-analysis.js';
import { FeatureExtractor, levelGain } from './features.js';

export { analyzeCore, chartFromFeatures } from './core-analysis.js';
export { FeatureExtractor } from './features.js';
export { StreamingCharter } from './streaming.js';

const PIECE = 6, AHEAD = 4, IDLE = 20000;   // seconds per message, messages in flight, ms before a resting worker is let go
const resting = [];

/**
 * Any audio → a complete chart, computed in a worker.
 * The caller's arrays are only read (copied piece by piece), never detached, and may be the very buffers that are playing.
 *
 * @param {{channels: Float32Array[], sampleRate: number, songId?: string}} input 1 or 2 channels at any rate from 8 kHz up
 * @param {{onProgress?: (p: {progress: number, phase: string}) => void, signal?: AbortSignal}} [opts]
 * @returns {Promise<import('../core/types.js').Chart>}
 */
export async function analyzeSong({ channels, sampleRate, songId = 'song' }, { onProgress, signal } = {}) {
  if (!channels?.[0]?.length || !(sampleRate > 0)) throw new Error('analyzeSong: no audio'); signal?.throwIfAborted();
  const L = channels[0], R = channels.length > 1 && channels[1] !== L ? channels[1] : null, song = { songId, sampleRate, duration: L.length / sampleRate, gain: levelGain(R ? [L, R] : [L]) };
  const pieces = pieceReader(L, R, Math.max(1024, Math.round(sampleRate * PIECE))), report = (progress, phase) => { try { onProgress?.({ progress, phase }); } catch (e) { console.error(e); } };
  let w = null; try { w = resting.pop() || makeWorker(); } catch (e) { console.warn('analysis worker unavailable, using the page thread', e); }
  if (!w) return onThisThread(song, pieces, report, signal);
  clearTimeout(w.idle);
  return new Promise((resolve, reject) => {
    let sent = 0; const off = () => { w.onmessage = w.onerror = null; signal?.removeEventListener('abort', abort); }, fail = (e) => { off(); w.terminate(); reject(e); }, abort = () => fail(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    const feed = () => { const p = pieces(); if (p) w.postMessage({ type: 'pcm', ...p }, p.r ? [p.l.buffer, p.r.buffer] : [p.l.buffer]); else if (sent++ === 0) w.postMessage({ type: 'end' }); };
    w.onmessage = ({ data: m }) => {
      if (m.type === 'ack') { report(m.progress, m.phase); feed(); } else if (m.type === 'progress') report(m.progress, m.phase);
      else if (m.type === 'chart') { off(); resting.push(w); w.idle = setTimeout(() => { const i = resting.indexOf(w); if (i >= 0) resting.splice(i, 1); w.terminate(); }, IDLE); resolve(m.chart); }
      else if (m.type === 'error') fail(Object.assign(new Error('Analysis failed: ' + m.message), { workerStack: m.stack }));
    };
    w.onerror = (e) => { e.preventDefault?.(); fail(new Error('Analysis worker crashed: ' + (e.message || 'unknown'))); }; signal?.addEventListener('abort', abort, { once: true });
    w.postMessage({ type: 'start', ...song }); for (let i = 0; i < AHEAD; i++) feed();
  });
}

function pieceReader(L, R, size) { let at = 0; return () => { if (at >= L.length) return null; const z = Math.min(L.length, at + size), p = { l: L.slice(at, z), r: R ? R.slice(at, z) : null }; at = z; return p; }; }

/** Same result without a worker, giving the page a breath between pieces. */
async function onThisThread(song, pieces, report, signal) {
  const fx = new FeatureExtractor({ ...song, seconds: song.duration }); for (let p; (p = pieces());) { fx.push(p.l, p.r); report(.6 * Math.min(1, fx.duration / song.duration), 'listening'); await new Promise(r => setTimeout(r)); signal?.throwIfAborted(); }
  return chartFromFeatures(fx.finish(), { songId: song.songId, duration: song.duration, onProgress: report });
}
