import makeWorker from './words.worker.js?worker';
import { abortError, hasPack, loadPack } from '../../../stems/packs.js';
/**
 * The word recogniser from the page's side. Its pack ("words") is optional, everything works without it. One song at a time; the net stays on the graphics
 * card (about 2 GB) for a few seconds after a song, so that a library is not loaded anew for every file, and goes at once on freeWords().
 */
const REST = 8000; let worker = null, ready = null, calls = new Map(), id = 0, timer = 0, turn = Promise.resolve(), progress = null, engine = null, held = false;
/** Installed, and a graphics card that can run it. @returns {Promise<boolean>} */
export async function wordsReady() { if (!await hasPack('words')) return false; engine ??= (async () => { try { const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); return !!a && !a.info?.isFallbackAdapter && a.features.has('shader-f16') && a.limits.maxComputeWorkgroupStorageSize >= 32768 && a.limits.maxStorageBufferBindingSize >= 7e8; } catch { return false; } })(); return engine; }
/** Gives the graphics memory back now. A song that is being heard is given up with an AbortError. */
export function freeWords() { clearTimeout(timer); const w = worker; if (!w) return; worker = ready = null; w.postMessage({ op: 'stop' }); setTimeout(() => w.terminate(), 60); for (const c of calls.values()) c.rej(abortError()); calls.clear(); }
/** Quiet within one batch (under 15 ms), goes on later where it stopped. For a song that starts meanwhile; the memory stays taken, so freeWords() is the better choice for a long one. */
export function holdWords(on = true) { held = !!on; worker?.postMessage({ op: 'hold', arg: held }); }
function start() {
  const w = worker = makeWorker(), mine = calls = new Map(); w.onmessage = ({ data: m }) => { if (m.progress !== undefined) return progress?.(m.progress, m.phase); const c = mine.get(m.id); mine.delete(m.id); if (!c) return; if (m.err !== undefined) c.rej(Object.assign(new Error(m.err), { name: m.name || 'Error' })); else c.res(m.ok); };
  w.onerror = (e) => { e.preventDefault?.(); if (worker === w) worker = ready = null; for (const c of mine.values()) c.rej(new Error(e.message || 'The word recogniser stopped.')); mine.clear(); w.terminate(); }; if (held) w.postMessage({ op: 'hold', arg: true });
}
const call = (op, arg, move = []) => new Promise((res, rej) => { const k = ++id; calls.set(k, { res, rej }); worker.postMessage({ id: k, op, arg }, move); });
/**
 * @param {{x: Float32Array, runs: [number, number][], lang?: string}} voice x: 16 kHz mono, is handed over
 * @returns {Promise<{words: {t, end, text, p, lineEnd?}[], lang: string}>}
 */
export function hearWords(voice, { signal, pace = 'quiet', onProgress } = {}) {
  const job = turn.then(async () => {
    if (signal?.aborted) throw abortError(); clearTimeout(timer); const stop = () => freeWords(); signal?.addEventListener('abort', stop);
    try {
      let from = 0; if (!worker) { start(); const w = worker; from = .35; progress = (p) => onProgress?.(from * (.6 + .4 * p), 'loading the listener'); ready = (async () => { const buffer = await loadPack('words', { signal, onProgress: (p) => onProgress?.(from * .6 * p, 'loading the listener') }); if (worker !== w) throw abortError(); await call('load', { buffer }, [buffer]); })(); ready.catch(() => { }); }
      await ready; worker.postMessage({ op: 'pace', arg: pace }); progress = (p) => onProgress?.(from + (1 - from) * p, 'hearing the words'); const r = await call('hear', voice, [voice.x.buffer]); if (!r) throw abortError(); return r;
    } catch (e) { if (e.name !== 'AbortError') freeWords(); throw signal?.aborted ? abortError() : e; } // a broken device or pack: the next song starts afresh
    finally { signal?.removeEventListener('abort', stop); progress = null; clearTimeout(timer); timer = setTimeout(freeWords, REST); }
  }); turn = job.catch(() => { }); return job;
}
