import { rng } from '../src/core/rng.js';
/** Synthesised music with exactly known onsets. Used by the Node tests and by the pages that play the "other tab". No DOM. */
export function synth({ bpm = 124, bars = 16, sampleRate = 48000, seed = 3, swing = 0, style = 'house', lead = .5, gain = 1, tail = .5 } = {}) {
  const r = rng(seed), b = 60 / bpm, dur = bars * 4 * b + lead + tail, L = new Float32Array(Math.ceil(dur * sampleRate)), R = new Float32Array(L.length), onsets = [], beats = [];
  const add = (t, len, fn, pan = 0) => { const s = Math.round(t * sampleRate), n = Math.min(L.length - s, Math.round(len * sampleRate)), gl = Math.min(1, 1 - pan), gr = Math.min(1, 1 + pan); for (let i = 0; i < n; i++) { const v = fn(i / sampleRate, i) * gain; L[s + i] += v * gl; R[s + i] += v * gr; } };
  const kick = (t, g = 1) => { let ph = 0; add(t, .28, (x) => { ph += 2 * Math.PI * (48 + 110 * Math.exp(-x * 38)) / sampleRate; return Math.sin(ph) * Math.exp(-x * 11) * .62 * g; }); onsets.push({ t, kind: 'kick' }); };
  const snare = (t, g = 1) => { let lp = 0; add(t, .2, (x) => { const n = r() * 2 - 1; lp += (n - lp) * .5; return ((n - lp * .4) * Math.exp(-x * 24) * .34 + Math.sin(2 * Math.PI * 190 * x) * Math.exp(-x * 26) * .3) * g; }); onsets.push({ t, kind: 'snare' }); };
  const hat = (t, g = 1) => { let p = 0; add(t, .06, (x) => { const n = r() * 2 - 1, o = n - p; p = n; return o * Math.exp(-x * 80) * .13 * g; }, .3); onsets.push({ t, kind: 'hat' }); };
  const pluck = (t, f, len, g = 1) => { add(t, len + .05, (x) => { const e = Math.min(1, x / .003) * Math.exp(-x * 2.2) * (x > len ? Math.max(0, 1 - (x - len) / .05) : 1); let v = 0; for (let h = 1; h < 7; h++) v += Math.sin(2 * Math.PI * f * h * x) / h ** 1.3; return v * e * .15 * g; }, -.2); onsets.push({ t, kind: 'lead', f, len }); };
  const bass = (t, f, len) => add(t, len, (x) => Math.sin(2 * Math.PI * f * x + Math.sin(2 * Math.PI * f * x) * .8) * Math.min(1, x / .004) * Math.min(1, (len - x) / .02) * .26);
  const scale = [0, 3, 5, 7, 10, 12, 15], riff = Array.from({ length: 8 }, () => ({ s: r.int(0, 15), n: r.pick(scale), l: r.pick([.25, .5, 1]) })).sort((x, y) => x.s - y.s), at = (bar, s) => lead + (bar * 4 + s / 4 + (s % 2 ? swing / 4 : 0)) * b;
  for (let bar = 0; bar < bars; bar++) {
    for (let k = 0; k < 4; k++) beats.push(lead + (bar * 4 + k) * b);
    const quiet = style === 'drop' && bar >= bars / 2 - 4 && bar < bars / 2;
    if (style === 'trap') { for (const s of [0, 6, 10]) kick(at(bar, s)); snare(at(bar, 8)); for (let s = 0; s < 16; s += 2) hat(at(bar, s)); if (bar % 4 === 3) for (let k = 1; k < 12; k++) hat(at(bar, 12) + k * b / 12, .9); }
    else { if (!quiet) for (let s = 0; s < 16; s += 4) kick(at(bar, s)); if (!quiet) for (const s of [4, 12]) snare(at(bar, s)); for (let s = 2; s < 16; s += 4) hat(at(bar, s), quiet ? .8 + (bar % 4) * .3 : 1); }
    const root = 110 * 2 ** ([0, 0, -4, -2][bar % 4] / 12); if (!quiet) for (const s of [0, 6, 10]) bass(at(bar, s), root / 2, b * .9);
    for (const n of riff) pluck(at(bar, n.s), root * 4 * 2 ** (n.n / 12), n.l * b * .9);
  }
  onsets.sort((x, y) => x.t - y.t); const uniq = []; for (const o of onsets) if (!uniq.length || o.t - uniq.at(-1).t > .012) uniq.push(o); else uniq.at(-1).kind += '+' + o.kind;
  return { L, R, mono: L.map((v, i) => (v + R[i]) * .5), sampleRate, onsets: uniq, beats, bpm, duration: dur };
}
/** Matches charted note times against true onsets. Returns errors in ms. */
export function score(notes, onsets, offset = 0, win = .06) {
  const err = []; let miss = 0, j = 0; for (const n of notes) { const t = n.t - offset; while (j < onsets.length - 1 && onsets[j + 1].t <= t) j++; const a = onsets[j], b = onsets[j + 1], o = b && Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a, e = t - o.t; if (Math.abs(e) <= win) err.push(e * 1000); else miss++; }
  const abs = err.map(Math.abs).sort((x, y) => x - y), q = (p) => abs.length ? +abs[Math.min(abs.length - 1, Math.floor(p * abs.length))].toFixed(2) : NaN;
  return { notes: notes.length, matched: err.length, stray: miss, meanMs: +(err.reduce((s, x) => s + x, 0) / (err.length || 1)).toFixed(2), medianAbsMs: q(.5), p95Ms: q(.95), maxMs: q(1) };
}
