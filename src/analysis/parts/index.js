import { audible, chartFromHeard, gainSteps, piece, withParts } from './core.js';
import { MODEL } from './model.js';
import makeWorker from './parts.worker.js?worker';
import { halves } from './share.js';
import { PartEars } from './transcribe.js';

export { ANALYSER, chartFromHeard, chartFromStemsCore } from './core.js';

const PIECE = 1.5, AHEAD = 4, IDLE = 20000;   // seconds per message, messages in flight to each worker, ms before a resting worker is let go
const resting = [];
/** Lets the page draw and answer before the next bit of work; unlike a timer this is not slowed down in a background tab. */
const breath = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

/**
 * Separated stems + the chart of the mix → a chart whose notes are the notes of the instruments. In two workers that share the instruments; the stems are only read, piece by piece,
 * and may be the very buffers that are playing. Tempo, sections, cues, energy, drums and vocals of `base` are kept, guitar and bass are written anew,
 * star phrases move only where they no longer fit, `parts` says which instrument leads when. No usable stem: `base` again, marked as the chart of the mix.
 *
 * @param {{stems: import('../../stems/index.js').Stems, base: import('../../core/types.js').Chart}} input
 * @param {{onProgress?: (p: {progress: number, phase: string}) => void, signal?: AbortSignal}} [opts] aborting ends the workers at once and rejects with the reason
 * @returns {Promise<import('../../core/types.js').Chart>}
 */
export async function chartFromStems({ stems, base }, { onProgress, signal } = {}) {
  if (!base?.tracks?.guitar || !(stems?.sampleRate > 0)) throw new Error('chartFromStems: stems and a base chart are needed'); signal?.throwIfAborted();
  const names = audible(stems), n = Math.max(0, ...Object.values(stems.parts).map(p => p?.channels?.[0]?.length ?? 0)); if (!names.length || !n) return withParts(base);
  const report = (progress, phase) => { try { onProgress?.({ progress, phase }); } catch (e) { console.error(e); } };
  let gain = 1; for (const g = gainSteps(stems); ;) { const r = g.next(); if (r.done) { gain = r.value; break; } await breath(); } signal?.throwIfAborted();
  const size = Math.round(stems.sampleRate * PIECE), { songId, duration, tempo, sections, energy, phrases, rating, tracks } = base, merge = (c) => ({ ...base, ...c, tracks: { ...tracks, ...c.tracks } });
  const cutter = (list) => { let at = 0; return () => { if (at >= n) return null; const z = Math.min(n, at + size), p = piece(stems, list, at, z); at = z; return { ...p, done: z / n }; }; };
  const job = { sampleRate: stems.sampleRate, gain, seconds: n / stems.sampleRate }, own = { songId, duration, tempo, sections, energy, phrases, rating, tracks: { guitar: tracks.guitar, bass: tracks.bass } }, teams = halves(names), workers = [];
  try { for (const _ of teams) workers.push(resting.pop() || makeWorker()); } catch (e) { workers.forEach(w => w.terminate()); workers.length = 0; console.warn('parts worker unavailable, using the page thread', e); }
  if (!workers.length) return merge(await onThisThread({ ...job, names, base: own }, cutter(names), report, signal));
  for (const w of workers) clearTimeout(w.idle);
  return new Promise((resolve, reject) => {
    const part = teams.map(() => 0), off = () => { for (const w of workers) w.onmessage = w.onerror = null; signal?.removeEventListener('abort', abort); }, fail = (e) => { off(); for (const w of workers) w.terminate(); reject(e); }, abort = () => fail(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    const rest = (w) => { resting.push(w); w.idle = setTimeout(() => { const i = resting.indexOf(w); if (i >= 0) resting.splice(i, 1); w.terminate(); }, IDLE); };
    workers.forEach((w, i) => {
      const next = cutter(teams[i]); let ended = false; const feed = () => { const p = next(); if (p) w.postMessage({ type: 'pcm', ...p }, [p.mix.buffer, ...p.stems.map(x => x.buffer)]); else if (!ended) { ended = true; w.postMessage({ type: 'end' }); } };
      w.onmessage = ({ data: m }) => {
        if (m.type === 'ack') { part[i] = m.done; report(.9 * part.reduce((a, x) => a + x, 0) / part.length, 'listening to each instrument'); feed(); } else if (m.type === 'progress') report(m.progress, m.phase);
        else if (m.type === 'heard') workers[0].postMessage({ type: 'join', pack: m.pack }, m.pack.ears.flatMap(e => [e.on.buffer, e.heads.buffer, ...e.bands.map(b => b.buffer)]));
        else if (m.type === 'chart') { off(); workers.forEach(rest); resolve(merge(m.chart)); }
        else if (m.type === 'error') fail(Object.assign(new Error('Writing the chart failed: ' + m.message), { workerStack: m.stack }));
      };
      w.onerror = (e) => { e.preventDefault?.(); fail(new Error('Parts worker crashed: ' + (e.message || 'unknown'))); };
      w.postMessage({ type: 'start', ...job, names: teams[i], ...(i ? {} : { base: own, all: names, parts: teams.length }) }); (async () => { for (let k = 0; k < AHEAD; k++) { feed(); await breath(); if (signal?.aborted) return; } })();
    });
    signal?.addEventListener('abort', abort, { once: true });
  });
}

/** Same result without a worker, giving the page a breath between pieces. */
async function onThisThread(job, next, report, signal) {
  const ears = new PartEars({ ...job, model: MODEL }); for (let p; (p = next());) { ears.push(p.mix, p.stems); report(.9 * p.done, 'listening to each instrument'); await breath(); signal?.throwIfAborted(); }
  const { analyser, tracks: { guitar, bass }, rating, phrases, parts } = chartFromHeard({ heard: ears.finish(), base: job.base, ears }, { onProgress: report }); return { analyser, tracks: { guitar, bass }, rating, phrases, parts };
}
