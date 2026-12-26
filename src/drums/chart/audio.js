import { drumsFromHits } from './core.js';
import { hearDrums } from './ears.js';
/** Audio + finished chart → a copy of the chart with drums. Synchronous and DOM-free (worker or Node). */
export function drumsFromAudio(chart, { channels, sampleRate }, { onProgress, debug, plain } = {}) {
  if (sampleRate < 15000) return drumsFromHits(chart, [], { source: 'audio' });
  const { hits, ask, ears } = hearDrums({ channels, sampleRate }, { plain, onProgress: (p) => onProgress?.(.9 * p, 'listening to the drums') }); onProgress?.(.92, 'writing the drum part');
  if (debug) debug.ears = ears; const out = drumsFromHits(chart, hits, { source: 'audio', ask, debug }); onProgress?.(1, 'done'); return out;
}
