import { SR, coef, biquad, mtof, noiseGen, sat } from './dsp.js';
/** Subtractive synth voices, 808s and a formant "voice". All add into stereo buffers. */
const PI2 = Math.PI * 2;
const blep = (t, dt) => t < dt ? (t /= dt, t + t - t * t - 1) : t > 1 - dt ? (t = (t - 1) / dt, t * t + t + t + 1) : 0;

/**
 * One note of a detuned oscillator stack through a resonant low-pass with its own envelope.
 * @param {{midi:number|number[], dur:number, vel?:number, osc?:'saw'|'square'|'pulse', voices?:number, spread?:number, width?:number, sub?:number, cut:number, env?:number, decay?:number, res?:number, a?:number, d?:number, s?:number, r?:number, glideFrom?:number, vib?:number, pan?:number, key?:number}} o
 */
export function synthNote(l, r, at, o) {
  const { dur, vel = 1, osc = 'saw', voices = 1, spread = .12, width = .6, sub = 0, cut, env = 0, decay = .2, res = .3, a = .004, d = .3, s = .7, r: rel = .08, vib = 0, key = .4 } = o, start = Math.round(at * SR), len = Math.min(l.length - start, Math.round((dur + rel * 3) * SR)); if (start < 0 || len <= 0) return;
  const f1 = mtof(o.midi), f0 = o.glideFrom ? mtof(o.glideFrom) : f1, ph = new Float64Array(voices), det = [], gl = [], gr = [], rnd = noiseGen((o.midi * 131 + start + (o.take || 0) * 7919) | 1); for (let v = 0; v < voices; v++) { ph[v] = (rnd() + 1) / 2 * (voices > 1 ? 1 : 0); const u = voices > 1 ? v / (voices - 1) * 2 - 1 : 0; det.push(Math.pow(2, u * spread / 12)); const p = (o.pan || 0) + u * width; gl.push(Math.cos((Math.max(-1, Math.min(1, p)) + 1) * Math.PI / 4)); gr.push(Math.sin((Math.max(-1, Math.min(1, p)) + 1) * Math.PI / 4)); }
  let l1 = 0, l2 = 0, r1 = 0, r2 = 0, sp = 0, amp = 0, f = f1, fc = 0, k = 1.4 - 1.25 * res; const g0 = vel / Math.sqrt(voices) * .8, relAt = dur * SR, rk = Math.exp(-5 / (rel * SR)); let rg = 1; const kf = Math.pow(2, (o.midi - 60) / 12 * key), sq = osc !== 'saw', pw = osc === 'pulse' ? .28 : .5;
  for (let i = 0; i < len; i++) {
    if (i % 16 === 0) { const t = i / SR, gl = o.glideFrom ? Math.min(1, t / (o.glide || .06)) : 1; f = f0 * Math.pow(f1 / f0, gl) * (vib && t > .2 ? 1 + vib * .0058 * Math.min(1, (t - .2) / .3) * Math.sin(PI2 * 5.4 * t) : 1); amp = t < a ? t / a : s + (1 - s) * Math.exp(-(t - a) / d * 3); const c = Math.min(17000, (cut + env * Math.exp(-t / decay * 3)) * kf); fc = Math.tan(Math.PI * Math.min(.45, c / SR)); }
    if (i > relAt) rg *= rk; let L = 0, R = 0; for (let v = 0; v < voices; v++) { const dt = f * det[v] / SR; let p = ph[v]; let y = 2 * p - 1 - blep(p, dt); if (sq) { let p2 = p + pw; if (p2 >= 1) p2 -= 1; y -= 2 * p2 - 1 - blep(p2, dt); } p += dt; ph[v] = p >= 1 ? p - 1 : p; L += y * gl[v]; R += y * gr[v]; }
    if (sub) { const y = Math.sin(PI2 * sp) * sub * Math.sqrt(voices) * .8; sp += f / 2 / SR; if (sp >= 1) sp -= 1; L += y; R += y; }
    const a1 = 1 / (1 + fc * (fc + k)), a2 = fc * a1, a3 = fc * a2; let v3 = L - l2, v1 = a1 * l1 + a2 * v3, v2 = l2 + a2 * l1 + a3 * v3; l1 = 2 * v1 - l1; l2 = 2 * v2 - l2; const g = amp * g0 * rg; l[start + i] += v2 * g; v3 = R - r2; v1 = a1 * r1 + a2 * v3; v2 = r2 + a2 * r1 + a3 * v3; r1 = 2 * v1 - r1; r2 = 2 * v2 - r2; r[start + i] += v2 * g;
  }
}
/** Long 808: sine with a pitch click, optional glide, and saturation that adds harmonics small speakers can play. */
export function sub808(l, r, at, { midi, dur, vel = 1, glideTo, glideAt = .5, drive = 2.2, t60 = 2.2 }) {
  const start = Math.round(at * SR), n = Math.min(l.length - start, Math.round((dur + .04) * SR)), f0 = mtof(midi), f1 = glideTo ? mtof(glideTo) : f0, k = Math.exp(-6.9 / (t60 * SR)); let p = 0, e = 1, lp = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, u = glideTo ? Math.min(1, Math.max(0, (t - dur * glideAt) / .09)) : 0, f = f0 * Math.pow(f1 / f0, u) * (1 + 1.6 * Math.exp(-t / .011)); p += PI2 * f / SR; e *= k; const edge = Math.min(1, i / 60) * Math.min(1, Math.max(0, (dur + .035 - t) / .035)), x = sat(Math.sin(p) * drive * e + .12) - .1195; lp += (x - lp) * .28; const y = lp * edge * vel * .62; l[start + i] += y; r[start + i] += y; }
}
const VOWEL = { a: [[760, 1], [1180, .55], [2600, .32], [3500, .2]], e: [[500, 1], [1850, .5], [2550, .36], [3500, .2]], i: [[300, 1], [2250, .42], [2950, .4], [3600, .22]], o: [[480, 1], [860, .6], [2500, .16], [3300, .1]], u: [[330, 1], [780, .4], [2300, .12], [3200, .08]] };
/**
 * Formant voice for "vox-like" leads and gang shouts: band-limited saw as the glottis, breath noise, four moving formants.
 * events: [{t, dur, midi, vel, vowel:'a'|'ai'.., legato}] monophonic. `size` < 1 is a bigger throat.
 */
export function voice(l, r, events, { size = 1, breath = .06, detune = 0, pan = 0, vib = .22, gain = 1, grit = 0, seed = 5 } = {}) {
  const rnd = noiseGen(seed), pl = Math.cos((pan + 1) * Math.PI / 4), pr = Math.sin((pan + 1) * Math.PI / 4), st = new Float64Array(8), cf = new Float64Array(12); let ph = 0, fPrev = 0, env = 0, lp = 0, v2 = 0;
  for (let e = 0; e < events.length; e++) {
    const ev = events[e], start = Math.round(ev.t * SR), nx = events[e + 1], end = Math.min(l.length, nx ? Math.round(nx.t * SR) : Infinity, Math.round((ev.t + ev.dur + .16) * SR)), rel = Math.round((ev.t + ev.dur) * SR), f1 = mtof(ev.midi + detune / 100), from = ev.legato && fPrev ? fPrev : f1 * .944, A = VOWEL[ev.vowel?.[0] || 'a'], B = VOWEL[ev.vowel?.[1] || ev.vowel?.[0] || 'a'], vel = (ev.vel ?? 1) * gain; if (!ev.legato) env = 0;
    let dt = 0; for (let i = 0, p = start; p < end; i++, p++) {
      if (i % 32 === 0) { const t = i / SR, g = Math.min(1, t / .055), m = Math.min(1, Math.max(0, (t - .05) / Math.min(.35, ev.dur * .7))), vb = Math.min(1, Math.max(0, (t - .24) / .25)) * vib * .0578; v2 += PI2 * 5.3 * 32 / SR; dt = from * Math.pow(f1 / from, g * (2 - g)) * (1 + vb * Math.sin(v2) + rnd() * .0016) / SR; for (let k = 0; k < 4; k++) { const f = (A[k][0] + (B[k][0] - A[k][0]) * m) * size, a = A[k][1] + (B[k][1] - A[k][1]) * m, w = PI2 * f / SR, q = 5 + 3 * k, al = Math.sin(w) / (2 * q), n = 1 / (1 + al); cf[3 * k] = al * n * a * (1.6 + k * .5); cf[3 * k + 1] = 2 * Math.cos(w) * n; cf[3 * k + 2] = -(1 - al) * n; } }
      const tgt = p < rel ? 1 : 0; env += (tgt - env) * (tgt ? .0022 : .0009); ph += dt; if (ph >= 1) ph -= 1; let x = 2 * ph - 1 - blep(ph, dt); lp += (x - lp) * .3; x = lp + rnd() * breath * (1 - ph) * 2; if (grit) x = sat(x * (1 + grit * 3)); let y = x * .08;
      for (let k = 0; k < 4; k++) { const o = cf[3 * k] * x + st[2 * k]; st[2 * k] = cf[3 * k + 1] * o + st[2 * k + 1]; st[2 * k + 1] = -cf[3 * k] * x + cf[3 * k + 2] * o; y += o; }
      y *= env * vel; l[p] += y * pl; r[p] += y * pr;
    }
    fPrev = nx && Math.round(nx.t * SR) <= end + SR * .02 ? f1 : 0;
  }
}
/** A dozen people shouting one syllable. */
export function gang(l, r, hits, { notes = [55, 59, 62], people = 9, vowel = 'ei', seed = 11 } = {}) {
  const rnd = noiseGen(seed), len = .55, sl = new Float32Array(Math.round(len * SR)), sr = new Float32Array(sl.length); for (let i = 0; i < people; i++) voice(sl, sr, [{ t: .004 + Math.abs(rnd()) * .014, dur: .2 + .08 * rnd(), midi: notes[i % notes.length] - (i % 4 === 3 ? 12 : 0) + rnd() * .5, vowel }], { size: .9 + .16 * rnd(), breath: .5, pan: rnd() * .95, vib: 0, gain: .32, grit: .8, seed: seed + i * 7 });
  const n = new Float32Array(sl.length); for (let i = 0; i < n.length; i++) n[i] = rnd() * Math.exp(-i / SR / .06) * Math.min(1, i / 200); biquad(n, coef('bp', 1700, .5)); for (const h of hits) { const at = Math.round(h.t * SR); for (let i = 0; i < sl.length && at + i < l.length; i++) { l[at + i] += (sl[i] + n[i] * .5) * h.v; r[at + i] += (sr[i] + n[i] * .5) * h.v; } }
}
