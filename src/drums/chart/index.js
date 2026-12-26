import makeWorker from './drums.worker.js?worker';
import { levelGain } from '../../analysis/features.js';
import { DRUMS_VERSION } from './core.js';
import { drumsFromAudio } from './audio.js';

export { checkPlayable, DRUMS_VERSION, drumsFromHits, hitsFromScore, rateDrums } from './core.js';
export { drumsFromFile } from './imported.js';
export { StreamingDrums } from './streaming.js';

const PIECE = 8, AHEAD = 3;   // seconds of audio per message, messages in flight

/** Does this chart still need addDrums()? True without drums, and for drums that an older version heard in the audio. */
export const needsDrums = (chart) => !chart?.tracks?.drums?.expert || (chart.drums?.source === 'audio' && chart.drums.v < DRUMS_VERSION);

/**
 * Listens to the song and writes its drum part, in a worker. Works with any chart that has a tempo: analysed, imported or our own.
 * The chart is not changed; the answer is a copy with `tracks.drums` and `drums` ({v, source, kit, rating, hits}). The audio is only read.
 * @param {import('../../core/types.js').Chart} chart
 * @param {{channels: Float32Array[], sampleRate: number}} audio the same audio the chart belongs to, at any rate from 16 kHz up
 * @param {{onProgress?: (p: {progress: number, phase: string}) => void, signal?: AbortSignal}} [opts]
 */
export async function addDrums(chart, { channels, sampleRate }, { onProgress, signal } = {}) {
  if (!channels?.[0]?.length || !(sampleRate > 0)) throw new Error('addDrums: no audio'); if (!chart?.tempo?.beats) throw new Error('addDrums: chart has no tempo'); signal?.throwIfAborted();
  const L = channels[0], R = channels.length > 1 && channels[1] !== L ? channels[1] : null, report = (progress, phase) => { try { onProgress?.({ progress, phase }); } catch (e) { console.error(e); } }; let w = null;
  if (sampleRate >= 15000) try { w = makeWorker(); } catch (e) { console.warn('drum worker unavailable, using the page thread', e); } if (!w) { await new Promise(r => setTimeout(r)); return drumsFromAudio(chart, { channels, sampleRate }, { onProgress: report }); }
  try {
    const { drums, info } = await new Promise((resolve, reject) => {
      const size = Math.round(sampleRate * PIECE); let at = 0, ended = false; signal?.addEventListener('abort', () => reject(signal.reason ?? new DOMException('Aborted', 'AbortError')), { once: true });
      const feed = () => { if (at < L.length) { const z = Math.min(L.length, at + size), l = L.slice(at, z), r = R ? R.slice(at, z) : null; at = z; w.postMessage({ type: 'pcm', l, r, of: L.length }, r ? [l.buffer, r.buffer] : [l.buffer]); } else if (!ended) { ended = true; w.postMessage({ type: 'end' }); } };
      w.onmessage = ({ data: m }) => { if (m.type === 'ack') { report(m.progress, 'listening to the drums'); feed(); } else if (m.type === 'done') resolve(m); else if (m.type === 'error') reject(Object.assign(new Error('Drum charting failed: ' + m.message), { workerStack: m.stack })); };
      w.onerror = (e) => { e.preventDefault?.(); reject(new Error('Drum worker crashed: ' + (e.message || 'unknown'))); };
      const { duration, tempo, sections, cues, energy, phrases, tracks } = chart; w.postMessage({ type: 'start', sampleRate, gain: levelGain(R ? [L, R] : [L]), chart: { duration, tempo, sections, cues, energy, phrases, tracks: { guitar: tracks?.guitar } } }); for (let i = 0; i < AHEAD; i++) feed();
    });
    report(1, 'done'); return { ...chart, tracks: { ...chart.tracks, drums }, drums: info };
  } finally { w.terminate(); }
}
