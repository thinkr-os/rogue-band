// Deterministic synthesised songs with exact ground truth (onsets per part, beats, sections) for testing src/analysis.
import { rng } from '../src/core/rng.js';
export const SR = 44100;
const mtof = m => 440 * 2 ** ((m - 69) / 12);
export class Mix {
  constructor(sec, seed = 1) { this.n = Math.ceil(sec * SR); this.L = new Float32Array(this.n); this.R = new Float32Array(this.n); this.r = rng(seed); this.onsets = []; this.sec = sec; }
  add(t, part, dur, fn, pan = 0, mark = true) { const i0 = Math.round(t * SR); if (i0 < 0) return; if (mark && t < this.sec) this.onsets.push({ t: i0 / SR, part }); const n = Math.min(this.n - i0, Math.ceil(dur * SR)), gl = Math.cos((pan + 1) * Math.PI / 4) * 1.414, gr = Math.sin((pan + 1) * Math.PI / 4) * 1.414; for (let i = 0; i < n; i++) { const v = fn(i / SR, i); this.L[i0 + i] += v * gl; this.R[i0 + i] += v * gr; } }
  kick(t, g = .8) { let ph = 0; this.add(t, 'kick', .3, x => { ph += 2 * Math.PI * (48 + 110 * Math.exp(-x * 45)) / SR; return g * Math.sin(ph) * Math.exp(-x * 11) + g * .25 * (this.r() - .5) * Math.exp(-x * 400); }); }
  snare(t, g = .55) { let z = 0; this.add(t, 'snare', .25, x => { const n = this.r() * 2 - 1; z += .5 * (n - z); return g * (.7 * (n * .6 + z * .4) * Math.exp(-x * 20) + .5 * Math.sin(2 * Math.PI * 190 * x) * Math.exp(-x * 28)); }); }
  hat(t, g = .22, d = 60) { let z = 0, y = 0; this.add(t, 'hat', .12, x => { const n = this.r() * 2 - 1; y = .7 * (y + n - z); z = n; return g * y * Math.exp(-x * d); }, .25); }
  crash(t, g = .3) { let z = 0, y = 0; this.add(t, 'crash', 1.6, x => { const n = this.r() * 2 - 1; y = .6 * (y + n - z); z = n; return g * y * Math.exp(-x * 2.6); }); }
  bass(t, d, m, g = .4) { const f = mtof(m); let ph = 0; this.add(t, 'bass', d + .03, x => { ph += f / SR; const e = Math.min(1, x / .004) * (x > d ? Math.max(0, 1 - (x - d) / .03) : 1) * (.6 + .4 * Math.exp(-x * 4)); return g * e * (Math.sin(2 * Math.PI * ph) + .35 * Math.sin(4 * Math.PI * ph) + .15 * Math.sin(6 * Math.PI * ph)); }); }
  lead(t, d, m, g = .16, vib = 0) { const f = mtof(m); let ph = 0; this.add(t, 'lead', d + .06, x => { ph += f * (1 + vib * .012 * Math.sin(2 * Math.PI * 5.5 * x) * Math.min(1, x * 3)) / SR; const e = Math.min(1, x / .003) * (x > d ? Math.max(0, 1 - (x - d) / .06) : 1) * (.55 + .45 * Math.exp(-x * 7)); let s = 0; for (let h = 1; h < 9; h++) s += Math.sin(2 * Math.PI * ph * h) / h; return g * e * s; }, -.3); }
  pad(t, d, ms, g = .05) { ms.forEach(m => { const f = mtof(m); let ph = 0; this.add(t, 'pad', d + .3, x => { ph += f / SR; const e = Math.min(1, x / .4) * (x > d ? Math.max(0, 1 - (x - d) / .3) : 1); let s = 0; for (let h = 1; h < 6; h++) s += Math.sin(2 * Math.PI * ph * h) / h; return g * e * s; }, 0, false); }); }
  /** Rap/sung-like syllable: glottal pulse through moving formants, 25 ms soft attack. */
  syl(t, d, m, g = .3, vowel = 0) { const f0 = mtof(m), F = [[730, 1090], [270, 2290], [570, 840], [530, 1840]][vowel % 4]; let ph = 0; const st = [0, 0, 0, 0], bp = F.map(f => { const w = 2 * Math.PI * f / SR, r = Math.exp(-Math.PI * 110 / SR); return [2 * r * Math.cos(w), -r * r, (1 - r)]; }); this.add(t, 'vox', d + .05, x => { ph += f0 * (1 + .05 * Math.sin(x * 9)) / SR; const p = (ph % 1) < .12 ? 1 : 0, n = x < .03 ? (this.r() - .5) * .5 : 0, e = Math.min(1, x / .02) * (x > d ? Math.max(0, 1 - (x - d) / .05) : 1); let o = 0; for (let k = 0; k < 2; k++) { const y = (p + n) * bp[k][2] * 12 + bp[k][0] * st[k * 2] + bp[k][1] * st[k * 2 + 1]; st[k * 2 + 1] = st[k * 2]; st[k * 2] = y; o += y; } return g * e * o * .35; }); }
  noise(level = .002) { for (let i = 0; i < this.n; i++) { this.L[i] += (this.r() - .5) * level; this.R[i] += (this.r() - .5) * level; } }
  done(meta) { let p = 0; for (let i = 0; i < this.n; i++) p = Math.max(p, Math.abs(this.L[i]), Math.abs(this.R[i])); const g = p > .98 ? .98 / p : 1; for (let i = 0; i < this.n; i++) { this.L[i] = Math.tanh(this.L[i] * g * 1.2); this.R[i] = Math.tanh(this.R[i] * g * 1.2); } this.onsets.sort((a, b) => a.t - b.t); return { channels: [this.L, this.R], sampleRate: SR, onsets: this.onsets, duration: this.sec, ...meta }; }
}
const grid = (bpm, sec, t0) => { const b = []; for (let t = t0; t < sec; t += 60 / bpm) b.push(t); return b; };

/** 86 BPM boom-bap, swung 16ths, snare 2 & 4, looped riff, "rap" in the verses, sung hook. */
export function hiphop() {
  const bpm = 86, b = 60 / bpm, t0 = .37, bars = 40, m = new Mix(t0 + bars * 4 * b + 1.5, 11), sw = .16; const at = (bar, s16) => t0 + (bar * 4 + Math.floor(s16 / 2) / 2 + (s16 % 2) * .25 * (1 + sw)) * b;
  const kick = [0, 6, 7, 10], riff = [[0, 57], [3, 60], [4, 62], [6, 57], [8, 64], [11, 62], [12, 60], [14, 55]], sections = [];
  const plan = [['intro', 4], ['verse', 12], ['chorus', 8], ['verse', 8], ['chorus', 8]]; let bar = 0;
  for (const [kind, n] of plan) {
    sections.push({ t: at(bar, 0), kind });
    for (let i = 0; i < n; i++, bar++) {
      for (const [s, p] of riff) m.lead(at(bar, s), b * .3, p + (bar % 4 === 3 && s > 8 ? 3 : 0), .13);
      if (kind !== 'intro') { for (const s of kick) m.kick(at(bar, s)); m.snare(at(bar, 4)); m.snare(at(bar, 12)); for (let s = 0; s < 16; s += 2) m.hat(at(bar, s)); if (i % 4 === 3) m.hat(at(bar, 15)); for (const [s, p, d] of [[0, 33, 1.4], [6, 33, .5], [8, 36, 1.2], [14, 31, .4]]) m.bass(at(bar, s), d * b, p); }
      if (kind === 'verse') for (let s = 0; s < 15; s++) if (m.r() < .62) m.syl(at(bar, s) + (m.r() - .5) * .02, b * .2, 45 + m.r.int(0, 5), .28, m.r.int(0, 3));
      if (kind === 'chorus') { if (i % 4 === 0) m.crash(at(bar, 0)); for (const [s, p, d] of [[0, 69, .9], [4, 72, .4], [6, 71, .4], [8, 69, 1.4]]) m.syl(at(bar, s), d * b, p - 12, .4, s / 2); m.pad(at(bar, 0), 3.9 * b, bar % 2 ? [53, 57, 60] : [57, 60, 64], .05); }
    }
  }
  m.noise(); return m.done({ name: 'hiphop86', bpm, beats: grid(bpm, m.sec - 1, t0), sections, t0 });
}
/** Trap: 70 BPM felt (140 written), snare on 3 of the 140 count, 808s, hat rolls. */
export function trap() {
  const bpm = 70, b = 60 / bpm, t0 = .9, bars = 32, m = new Mix(t0 + bars * 4 * b + 1, 5), at = (bar, s) => t0 + (bar * 4 + s / 4) * b, sections = [{ t: t0, kind: 'intro' }, { t: at(4, 0), kind: 'verse' }, { t: at(20, 0), kind: 'chorus' }], rolls = [];
  for (let bar = 0; bar < bars; bar++) {
    const mel = [[0, 69], [2, 72], [5, 71], [8, 67], [10, 69], [13, 64]]; for (const [s, p] of mel) m.lead(at(bar, s), b * .35, p - (bar % 2 ? 2 : 0), .12);
    if (bar >= 4) { m.snare(at(bar, 4)); m.snare(at(bar, 12)); m.kick(at(bar, 0)); m.kick(at(bar, 7)); m.bass(at(bar, 0), 1.6 * b, 29 + (bar % 4 === 3 ? 3 : 0), .5); m.bass(at(bar, 7), 1 * b, 29, .5); if (bar % 2) { m.kick(at(bar, 10)); m.bass(at(bar, 10), 1.2 * b, 32, .5); } for (let s = 0; s < 16; s++) if (!(bar % 2 && s >= 14)) m.hat(at(bar, s), s % 2 ? .14 : .2); if (bar % 2) { rolls.push([at(bar, 14), at(bar, 16)]); for (let k = 0; k < 6; k++) m.hat(at(bar, 14 + k / 3), .2); } }
    if (bar >= 20) m.pad(at(bar, 0), 3.8 * b, [53, 57, 60, 65], .05);
  }
  m.noise(); return m.done({ name: 'trap70', bpm, beats: grid(bpm, m.sec - .5, t0), sections, rolls, t0 });
}
/** 128 BPM four-on-the-floor with build and drop. */
export function dance() {
  const bpm = 128, b = 60 / bpm, t0 = .05, m = new Mix(t0 + 72 * 4 * b + 1, 9), at = (bar, s) => t0 + (bar * 4 + s / 4) * b, sections = []; let bar = 0; const plan = [['intro', 8], ['verse', 16], ['build', 8], ['drop', 16], ['breakdown', 8], ['drop', 12], ['outro', 4]], roots = [45, 41, 48, 43];
  for (const [kind, n] of plan) {
    sections.push({ t: at(bar, 0), kind });
    for (let i = 0; i < n; i++, bar++) {
      const root = roots[i % 4];
      if (['intro', 'verse', 'drop', 'outro'].includes(kind)) { for (let q = 0; q < 16; q += 4) { m.kick(at(bar, q)); m.hat(at(bar, q + 2), .25); } if (kind !== 'intro') { m.snare(at(bar, 4), .4); m.snare(at(bar, 12), .4); } }
      if (kind === 'verse' || kind === 'drop') for (const q of [2, 6, 10, 14]) m.bass(at(bar, q), b * .4, root - 12, .45);
      if (kind === 'drop') { if (i % 8 === 0) m.crash(at(bar, 0)); for (const [s, p] of [[0, 24], [3, 24], [6, 27], [8, 31], [11, 27], [14, 24]]) m.lead(at(bar, s), b * .5, root + p, .2); }
      if (kind === 'breakdown' || kind === 'build') { m.pad(at(bar, 0), 3.9 * b, [root + 12, root + 15 + (i % 4 ? 1 : 0), root + 19], .06); for (const [s, p] of [[0, 24], [6, 27], [12, 31]]) m.lead(at(bar, s), b, root + p, .06); }
      if (kind === 'build') { const step = i < 4 ? 4 : i < 6 ? 2 : 1; for (let s = 0; s < 16; s += step) m.snare(at(bar, s), .15 + .04 * i); }
    }
  }
  m.noise(); return m.done({ name: 'dance128', bpm, beats: grid(bpm, m.sec - .5, t0), sections, t0 });
}
/** Live-feel rock whose tempo drifts 116 -> 124 -> 118 with a guitar solo. */
export function liveRock() {
  const t0 = .8, nBeats = 256, m = new Mix(140, 21), beats = []; let t = t0; for (let i = 0; i <= nBeats; i++) { beats.push(t); const bpm = 118 + 4 * Math.sin(i / nBeats * Math.PI * 2.2) + (m.r() - .5) * 1; t += 60 / bpm; }
  const at = (q) => { const i = Math.floor(q), f = q - i; return beats[i] + (beats[i + 1] - beats[i]) * f; }, j = () => (m.r() - .5) * .012, sections = [];
  for (let bar = 0; bar < 64; bar++) {
    const kind = bar < 4 ? 'intro' : bar < 20 ? 'verse' : bar < 32 ? 'chorus' : bar < 48 ? 'solo' : 'chorus', q = bar * 4; if (!sections.length || sections.at(-1).kind !== kind) sections.push({ t: at(q), kind });
    m.kick(at(q) + j()); m.snare(at(q + 1) + j()); m.kick(at(q + 2) + j()); m.kick(at(q + 2.5) + j()); m.snare(at(q + 3) + j()); for (let e = 0; e < 8; e++) m.hat(at(q + e / 2) + j(), .18);
    const root = [40, 40, 45, 43][bar % 4]; for (let e = 0; e < 8; e++) m.bass(at(q + e / 2) + j(), .2, root - 12, .32);
    if (kind !== 'solo') for (const [s, p] of kind === 'chorus' ? [[0, 0], [1.5, 0], [2, 3], [3, 5]] : [[0, 0], [.5, 0], [1, 7], [1.5, 0], [2, 5], [3, 3]]) for (const o of [0, 7, 12]) m.lead(at(q + s) + j() * .3, .35, root + 12 + p + o, .09);
    else for (let s = 0; s < 16; s++) m.lead(at(q + s / 4) + j() * .4, .12, 64 + [0, 3, 5, 7, 10, 12, 10, 7, 5, 7, 10, 12, 15, 12, 10, 7][(s + bar * 3) % 16], .17);
  }
  m.sec = beats[nBeats] + 1.5; m.n = Math.ceil(m.sec * SR); m.L = m.L.slice(0, m.n); m.R = m.R.slice(0, m.n); m.onsets = m.onsets.filter(o => o.t < m.sec); m.noise(.006); return m.done({ name: 'liverock', bpm: 118, beats, sections, t0, live: true });
}
/** 95 BPM shuffle: triplet subdivision everywhere. */
export function shuffle() {
  const bpm = 95, b = 60 / bpm, t0 = .5, bars = 28, m = new Mix(t0 + bars * 4 * b + 1, 3), at = (bar, tr) => t0 + (bar * 4 + tr / 3) * b;
  for (let bar = 0; bar < bars; bar++) { m.kick(at(bar, 0)); m.kick(at(bar, 5)); m.kick(at(bar, 6)); m.snare(at(bar, 3)); m.snare(at(bar, 9)); for (let q = 0; q < 4; q++) { m.hat(at(bar, q * 3)); m.hat(at(bar, q * 3 + 2), .16); } const l = [[0, 57], [2, 60], [3, 62], [5, 63], [6, 64], [8, 62], [9, 60], [11, 57]]; for (const [s, p] of l) m.lead(at(bar, s), b * .28, p + (bar % 4 === 2 ? 5 : 0), .14); m.bass(at(bar, 0), b * .8, 33 + (bar % 4 === 2 ? 5 : 0)); m.bass(at(bar, 6), b * .8, 40); }
  m.noise(); return m.done({ name: 'shuffle95', bpm, beats: grid(bpm, m.sec - .5, t0), sections: [], t0 });
}
/** Unmetered speech-like babble. */
export function speech() { const m = new Mix(40, 13); let t = 1; while (t < 38) { const n = m.r.int(3, 9); for (let i = 0; i < n && t < 38; i++) { const d = m.r.range(.09, .24); m.syl(t, d, 45 + m.r.range(-3, 5), .5, m.r.int(0, 3)); t += d + m.r.range(.02, .09); } t += m.r.range(.3, 1.1); } m.noise(); return m.done({ name: 'speech', bpm: 0, beats: [], sections: [] }); }
export function silence() { const m = new Mix(20, 1); return m.done({ name: 'silence', bpm: 0, beats: [], sections: [] }); }
export const ALL = [hiphop, trap, dance, liveRock, shuffle, speech, silence];

/** Greedy one-to-one matching of sorted times. */
export function fmeasure(ref, est, tol) { let i = 0, j = 0, tp = 0; const d = []; while (i < ref.length && j < est.length) { const x = est[j] - ref[i]; if (Math.abs(x) <= tol) { while (j + 1 < est.length && Math.abs(est[j + 1] - ref[i]) < Math.abs(est[j] - ref[i])) j++; tp++; d.push(est[j] - ref[i]); i++; j++; } else if (x < 0) j++; else i++; } const p = tp / (est.length || 1), r = tp / (ref.length || 1); d.sort((a, b) => a - b); return { p, r, f: p + r ? 2 * p * r / (p + r) : 0, bias: d.length ? d[d.length >> 1] : 0, mad: d.length ? d.map(x => Math.abs(x - d[d.length >> 1])).sort((a, b) => a - b)[d.length >> 1] : 0, n: tp }; }
/** Merges truth onsets closer than `w` (kick+hat on one beat is one audible event). */
export const mergeTimes = (ts, w = .02) => { const o = []; for (const t of ts) if (!o.length || t - o.at(-1) > w) o.push(t); return o; };
