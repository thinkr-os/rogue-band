import makeWorker from './vocals.worker.js?worker';
import { parseLrc, parsePlain } from './text/lrc.js';
import { hearWords, wordsReady } from './words/index.js';
export { parseLrc, parsePlain, parseSylt, readLyrics } from './text/lrc.js';
export { VOCALS_VERSION } from './core.js';
export { wordsReady, freeWords, holdWords } from './words/index.js';
/**
 * Turns the separated voice of a song into something to sing and hangs it on the chart. The caller's audio is only read, never detached.
 *
 * @param {object} chart the song's chart (tempo, sections and star phrases are used, nothing in it is changed)
 * @param {{vocals: Part|Float32Array[]|null, mix?: Float32Array[]|null, sampleRate: number, tags?: object, lrc?: string}} song
 *   vocals: `stems.parts.vocals` or bare channels. null = this song has no voice.  mix: only its loudness is used, to tell a voice from leftovers of the band.
 *   tags: what readLyrics(file) returned.  lrc: text of an .lrc file next to the song.
 * @param {{onProgress?: (p:{progress:number, phase:string})=>void, signal?: AbortSignal, words?: 'auto'|'off', lang?: string, pace?: 'quiet'|'full'}} [o]
 *   words 'auto' runs the local word recogniser when its pack is installed and the song brings no timed words. lang: 'en', 'de' … when known.
 * @returns {Promise<object>} the chart with `vocals: VocalChart | null`
 */
export async function addVocals(chart, { vocals, mix = null, sampleRate, tags = null, lrc = null }, { onProgress, signal, words = 'auto', lang, pace = 'quiet' } = {}) {
  signal?.throwIfAborted(); const ch = vocals?.channels || vocals, say = (progress, phase) => { try { onProgress?.({ progress: Math.min(1, progress), phase }); } catch (e) { console.error(e); } };
  if (!ch?.[0]?.length || (vocals.present !== undefined && vocals.present < .12)) return { ...chart, vocals: null };
  const lyrics = pickLyrics(tags, lrc), ask = words !== 'off' && lyrics?.data.timed !== 'words' && await wordsReady().catch(() => false); signal?.throwIfAborted();
  const L = ch[0], R = ch.length > 1 && ch[1] !== L ? ch[1] : null, M = mix?.[0]?.length ? mix : null, w = makeWorker(); let wait = null, dead = null; const share = ask ? .3 : .85;
  const next = (type) => new Promise((res, rej) => { if (dead) return rej(dead); wait = { type, res, rej }; }), stop = (e) => { dead = e; w.terminate(); wait?.rej(e); }, abort = () => stop(signal.reason ?? new DOMException('Aborted', 'AbortError'));
  w.onmessage = ({ data: m }) => { if (m.type === 'progress') say(.1 + (share - .1) * m.progress, m.phase); else if (m.type === 'error') stop(Object.assign(new Error('Vocals failed: ' + m.message), { workerStack: m.stack })); else if (wait?.type === m.type) { const r = wait.res; wait = null; r(m); } }; w.onerror = (e) => { e.preventDefault?.(); stop(new Error('Vocals worker crashed: ' + (e.message || 'unknown'))); }; signal?.addEventListener('abort', abort, { once: true });
  try {
    w.postMessage({ type: 'start', sampleRate, seconds: L.length / sampleRate, stereo: !!R }); const step = Math.max(4096, Math.round(sampleRate * 3)), level = M ? new Float32Array(Math.ceil(M[0].length / sampleRate * 10)).fill(-90) : null;
    for (let a = 0; a < L.length; a += step) { const z = Math.min(L.length, a + step), l = L.slice(a, z), r = R ? R.slice(a, z) : null, ack = next('ack'); w.postMessage({ type: 'pcm', l, r }, r ? [l.buffer, r.buffer] : [l.buffer]); if (level) loudness(M[0], sampleRate, a, z, level); await ack; say(.1 * z / L.length, 'listening'); }
    const ear = next('heard'); w.postMessage({ type: 'end', mixLevel: level, wantSound: !!ask }, level ? [level.buffer] : []); const got = await ear; let heard = null;
    if (ask && got.voiced > 2) { try { const given = new Promise((_, rej) => { wait = { type: '', rej }; }); heard = await Promise.race([hearWords({ x: got.x, runs: got.runs, lang: lang || lyrics?.data.lang }, { signal, pace, onProgress: (p, phase) => say(share + (.9 - share) * p, phase) }), given]); } catch (e) { if (signal?.aborted || dead) throw dead ?? e; console.warn('The words could not be heard, going on without them', e); } }
    const out = next('vocals'); say(.92, 'writing the part'); w.postMessage({ type: 'write', lyrics, heard, lang, chart: { tempo: chart?.tempo, sections: chart?.sections, phrases: chart?.phrases, energy: chart?.energy } }); const { vocals: V } = await out; say(1, 'done'); return { ...chart, vocals: V };
  } finally { signal?.removeEventListener('abort', abort); w.terminate(); }
}
/** Best words the song brings: timed ones first, wherever they come from. */
function pickLyrics(tags, lrc) {
  const all = []; if (lrc) { const d = parseLrc(lrc); all.push({ source: 'lrc', data: d.lines.length ? d : parsePlain(lrc) }); } if (tags?.synced) all.push({ source: 'tags', data: tags.synced }); if (tags?.plain) all.push({ source: 'tags', data: tags.plain }); else if (typeof tags?.lyrics === 'string') all.push({ source: 'tags', data: parsePlain(tags.lyrics) });
  const rank = { words: 0, lines: 1, none: 2 }; return all.filter(a => a.data.lines.length).sort((a, b) => rank[a.data.timed] - rank[b.data.timed])[0] || null;
}
/** dB per 100 ms from every 8th sample: enough to know how loud the band is. */
function loudness(x, rate, from, to, out) { const w = rate / 10; for (let k = Math.floor(from / w); k * w < to && k < out.length; k++) { const a = Math.max(from, Math.round(k * w)), z = Math.min(to, x.length, Math.round((k + 1) * w)); let s = 0, n = 0; for (let i = a; i < z; i += 8) { s += x[i] * x[i]; n++; } if (n) out[k] = Math.max(out[k], 10 * Math.log10(s / n + 1e-10)); } }
