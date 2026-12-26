import { TPB, locate, quantise } from '../../analysis/groove.js';
export { TPB };
/**
 * From loose hits to something with bars in it.
 * @typedef {{t:number, c:number, p:number, v:number}} Hit  seconds, class (CLASSES), certainty 0..1, loudness 0..1
 */
export const CLASSES = ['kick', 'snare', 'clap', 'hat', 'ohat', 'tom', 'floor', 'crash', 'ride', 'perc', 'bass'];
/** Voices: what the arranger thinks in. */
export const K = 0, S = 1, H = 2, T = 3, F = 4, X = 5, P = 6, B = 7, VOICES = 8;
const VOICE = [K, S, S, H, H, T, F, X, H, P, B];
const JOIN = .034;   // two sounds closer than this are one movement

/** Bars out of the tempo part of any chart. */
export function barsOf(tempo, duration) {
  const beats = tempo.beats, n = beats.length, per = Math.max(1, tempo.beatsPerBar || 4); let downs = tempo.downbeats?.filter(d => d < n); if (!downs?.length) { downs = []; for (let i = tempo.firstDownbeat || 0; i < n; i += per) downs.push(i); }
  const starts = downs[0] > 0 ? [0, ...downs] : downs.length ? downs : [0], tail = n > 1 ? beats[n - 1] + (beats[n - 1] - beats[n - 2]) : duration;
  return starts.map((b, i) => { const e = starts[i + 1] ?? n; return { b0: b, n: e - b, t0: beats[b], t1: e < n ? beats[e] : Math.max(tail, beats[b] + .1) }; });
}

/**
 * Hits on the grid: one moment per tick, every sound of a moment with one common time.
 * @returns {{moments: object[], bars: object[], bpm: number, free: boolean, triplet: number}} moment: {t, k absolute tick, bar, tick in bar, w[voice] certainty, v[voice] loudness, open, ride, clap}
 */
export function listen(hits, tempo, duration) {
  const free = !!tempo.free || tempo.beats.length < 4, bars = barsOf(tempo, duration), grid = { beats: tempo.beats, bpm: tempo.bpm }, ev = hits.filter(h => h.p > 0).map(h => ({ t: h.t, w0: (.25 + .75 * h.p) * (h.c === 3 || h.c === 10 ? .7 : 1), conf: .5, h })).sort((a, b) => a.t - b.t);
  if (!ev.length) return { moments: [], bars, bpm: tempo.bpm, free, triplet: 0, time: null };
  let g = { triplet: 0, time: null }; if (tempo.beats.length > 2) { locate(ev, grid, bars); g = quantise(ev, grid, bars, { free }); } else for (const e of ev) { e.k = Math.round(e.t * 48); e.gt = e.t; e.bar = 0; }
  const by = new Map(); for (const e of ev) { const k = free ? Math.round(e.t * 100) : e.k; let m = by.get(k); if (!m) by.set(k, m = { k: e.k, bar: e.bar, tick: e.k - bars[e.bar].b0 * TPB, l: [] }); m.l.push(e); }
  // neighbours that are one movement become one moment
  const raw = [...by.values()].map(m => { let s = 0, w = 0; for (const e of m.l) { s += e.gt * e.w0; w += e.w0; } return { ...m, t: s / w, W: w }; }).sort((a, b) => a.t - b.t), ms = []; for (const m of raw) { const p = ms.at(-1); if (p && m.t - p.t < JOIN) { p.l.push(...m.l); if (m.W > p.W || (m.tick % 6 === 0 && p.tick % 6)) { p.t = m.t; p.k = m.k; p.bar = m.bar; p.tick = m.tick; p.W = m.W; } } else ms.push(m); }
  const moments = ms.map(({ l, t, k, bar, tick }) => { const m = { t, k, bar, tick, w: new Float32Array(VOICES), v: new Float32Array(VOICES), open: 0, ride: 0, clap: 0, roll: 0 }; for (const { h } of l) { const q = VOICE[h.c]; if (h.p > m.w[q]) m.w[q] = h.p; if (h.v > m.v[q]) m.v[q] = h.v; if (h.c === 4) m.open = Math.max(m.open, h.p); if (h.c === 8) m.ride = Math.max(m.ride, h.p); if (h.c === 2) m.clap = Math.max(m.clap, h.p); } return m; });
  return { moments, bars, bpm: tempo.bpm, free, triplet: g.triplet, time: g.time };
}

/** Runs of hats or snares too fast to be played: each becomes its first hit and the one it lands on, marked `roll`. */
export function foldRolls(hits, { fastest = .088 } = {}) {
  const out = hits.slice().sort((a, b) => a.t - b.t), drop = new Set(), rolls = [];
  for (const set of [[3, 4, 8], [1, 2], [5, 6], [9]]) {
    const l = []; for (const h of out) if (set.includes(h.c)) { const p = l.at(-1); if (p && h.t - p.t < .016) { if (h.p > p.p) l[l.length - 1] = h; } else l.push(h); }
    for (let i = 0; i < l.length - 2;) { let j = i; const d = l[i + 1].t - l[i].t; if (d < fastest) while (j + 1 < l.length && l[j + 1].t - l[j].t < fastest * 1.08 && Math.abs(l[j + 1].t - l[j].t - d) < .022) j++; if (j - i >= 2) { const r = l.slice(i, j + 1), top = Math.max(...r.map(h => h.v)); rolls.push({ t: r[0].t, end: r.at(-1).t, n: r.length, snare: set[0] === 1 }); l[i].roll = r.length; l[i].v = Math.max(l[i].v, top); const t0 = r[0].t; for (const h of out) if (set.includes(h.c) && h.t > t0 + .016 && h.t < r.at(-1).t - .001) drop.add(h); i = j; } else i++; }
  }
  return { hits: out.filter(h => !drop.has(h)), rolls };
}
