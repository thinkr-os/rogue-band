import { at, boxBlur, clampInt, lowerBound, mean, percentile } from './dsp.js';

/**
 * Tempo and beat grid.
 * 1. A tempo path (Viterbi over local autocorrelations) at an octave-neutral pulse of 90..180 BPM.
 * 2. Per stable stretch a rigid grid (t = a + T*k) found by phase coherence of the refined onsets; produced music lands on it within a few ms.
 *    Stretches that really drift (live drums) get a dynamic-programming tracker and smoothed beats instead.
 * 3. Metre: which pulses are beats (octave) and which beat is "one", from a backbeat/kick/harmony template.
 */
export const TAU_LO = 60 / 180, TAU_HI = 60 / 90, STEP = 1.012, NT = Math.ceil(Math.log(TAU_HI / TAU_LO) / Math.log(STEP)), TAUS = Array.from({ length: NT }, (_, i) => TAU_LO * Math.pow(STEP, i));

/** Normalised autocorrelation of x (mean removed) up to maxLag. */
export function autocorr(x, maxLag) {
  const n = x.length, m = mean(x), y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = x[i] - m;
  const r = new Float32Array(maxLag + 1); let z = 1e-9; for (let i = 0; i < n; i++) z += y[i] * y[i];
  for (let l = 0; l <= maxLag; l++) { let s = 0; for (let i = l; i < n; i++) s += y[i] * y[i - l]; r[l] = s / z * (l ? n / (n - l * .5) : 1); }
  return r;
}
/** How well pulse period tau (in frames) explains an autocorrelation: multiples up to two bars must line up too. */
export function pulseScore(r, tau) { const pk = (l) => { const t = Math.max(1, l * .006); return Math.max(at(r, l), at(r, l - t), at(r, l + t)); }; const L = r.length - 2, w = [[.5, .18], [1, .5], [2, 1], [4, 1], [8, .6]]; let s = 0, c = 0; for (const [k, a] of w) { const l = tau * k; if (l > L) continue; s += a * pk(l); c += a; } return c ? s / c : 0; }

/** Local tempo path. O: detection curve at 100/s. Returns per-window tau (s) and salience. */
export function tempoPath(O, rate, { win = 12, hop = 3 } = {}) {
  const n = O.length, W = Math.min(n, Math.round(win * rate)), H = Math.round(hop * rate), nw = Math.max(1, Math.floor((n - W) / H) + 1), maxLag = Math.min(W - 2, Math.round(TAU_HI * 8.1 * rate)), sc = [], S = [];
  if (W < rate * 3) return { nw: 0, taus: [], sal: [], hop, win };
  const loc = boxBlur(O, Math.round(rate * .4)), y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = Math.max(0, O[i] - loc[i] * .8);
  for (let w = 0; w < nw; w++) { const r = autocorr(y.subarray(w * H, w * H + W), maxLag); sc.push(Float32Array.from(TAUS, t => pulseScore(r, t * rate))); }
  // the whole song votes too, so that a breakdown cannot wander off to a different pulse
  const g = new Float32Array(NT); for (const s of sc) { const p = percentile(s, .5); for (let i = 0; i < NT; i++) g[i] += Math.max(0, s[i] - p) / nw; } const gm = Math.max(...g) || 1;
  const cost = new Float32Array(NT), back = [];
  for (let w = 0; w < nw; w++) {
    const c2 = new Float32Array(NT), bk = new Uint8Array(NT); let jm = 0; for (let i = 1; i < NT; i++) if (cost[i] > cost[jm]) jm = i;
    for (let i = 0; i < NT; i++) { let b = cost[jm] - .55, bi = jm; for (let d = -3; d <= 3; d++) { const j = i + d; if (j < 0 || j >= NT) continue; const v = cost[j] - .05 * d * d; if (v > b) { b = v; bi = j; } } c2[i] = (w ? b : 0) + sc[w][i] + .25 * g[i] / gm; bk[i] = bi; }
    cost.set(c2); back.push(bk);
  }
  let i = 0; for (let j = 1; j < NT; j++) if (cost[j] > cost[i]) i = j; const path = new Array(nw); for (let w = nw - 1; w >= 0; w--) { path[w] = i; i = back[w][i]; }
  return { nw, taus: path.map(p => TAUS[p]), sal: path.map((p, w) => sc[w][p]), hop: H / rate, win: W / rate };
}

const LUT = 8192, COS = Float32Array.from({ length: LUT }, (_, i) => Math.cos(2 * Math.PI * (i + .5) / LUT)), QUARTER = LUT * 3 / 4;
/** |sum w e^{i 2 pi t f}| over onsets i0..i1 of {t: Float64Array, w: Float32Array}. Table lookup: this is the hot loop of the tempo search. */
function phasor(q, i0, i1, f, t0) {
  const { t, w } = q; let re = 0, im = 0, sw = 0;
  for (let i = i0; i < i1; i++) { const x = (t[i] - t0) * f, k = (x - Math.floor(x)) * LUT | 0, v = w[i]; re += v * COS[k]; im += v * COS[k + QUARTER & LUT - 1]; sw += v; }
  return { re, im, a: Math.hypot(re, im) / (sw || 1), ph: Math.atan2(im, re), sw };
}

/** Finds the pulse period that makes onsets in [t0,t1] coherent, then checks whether one rigid grid holds for all of it. */
export function fitRigid(ev, t0, t1, tau) {
  const i0 = lowerBound(ev, t0, e => e.t), i1 = lowerBound(ev, t1, e => e.t); if (i1 - i0 < 12) return null;
  const L = t1 - t0, f0 = 1 / tau; let sub = ev.slice(i0, i1); if (sub.length > 700) { const th = percentile(Float32Array.from(sub, e => e.w), 1 - 700 / sub.length); sub = sub.filter(e => e.w >= th); }
  const pts = { t: Float64Array.from(sub, e => e.t), w: Float32Array.from(sub, e => e.w) }, obj = (f, l) => { let s = 0; for (const [h, w] of l) s += w * phasor(pts, 0, sub.length, f * h, t0).a; return s; };
  // coarse search on half pulses, then fine on 1/4 pulses
  let best = f0, bv = -1, tri = false; const span = f0 * .022, st = Math.max(span / 260, .12 / L / 2);
  for (const three of [false, true]) { const l = three ? [[1, 1.1], [3, 1.1]] : [[1, .7], [2, 1], [4, .5]]; for (let f = f0 - span; f <= f0 + span; f += st) { const v = obj(f, l); if (v > bv) { bv = v; best = f; tri = three; } } }
  { const l = tri ? [[1, .5], [3, 2]] : [[1, .5], [2, 1], [4, 1]]; bv = -1; for (let step = st / 3; step > 1e-7; step /= 3) { let c = best; for (let k = -3; k <= 3; k++) { const v = obj(best + k * step, l); if (v > bv) { bv = v; c = best + k * step; } } best = c; } }
  // phase: the pulse phase that carries most onset weight, measured on the quarter-pulse lattice so that offbeats help instead of cancelling
  let T = 1 / best; const z4 = phasor(pts, 0, sub.length, best * 4, t0), z2 = phasor(pts, 0, sub.length, best * 2, t0), z3 = phasor(pts, 0, sub.length, best * 3, t0), h = tri && z3.a > z2.a ? 3 : z4.a > .8 * z2.a ? 4 : 2, zh = h === 4 ? z4 : h === 3 ? z3 : z2; let a = t0 + (zh.ph / (2 * Math.PI)) * T / h; // some lattice point
  // least squares on onsets close to the lattice
  for (let it = 0; it < 4; it++) {
    const q = T / h, tol = Math.min(.03, q * .3) * (it ? .7 : 1); let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; for (const e of sub) { const k = Math.round((e.t - a) / q), d = e.t - a - k * q; if (Math.abs(d) > tol) continue; const w = e.w * (1 - (d / tol) ** 2); sw += w; sx += w * k; sy += w * e.t; sxx += w * k * k; sxy += w * k * e.t; }
    const den = sw * sxx - sx * sx; if (den <= 0) break; const b = (sw * sxy - sx * sy) / den; if (Math.abs(b - q) > q * .004) break; a = (sy - b * sx) / sw; T = b * h;
  }
  // rigidity: phase of the onsets against the lattice in sliding 8 s windows. Edited material jumps here, live drums wander.
  const f = h / T, dev = [], wt = []; let hit = 0, all = 0;
  for (let w = t0; w < Math.max(t0 + 1, t1 - 4); w += 4) { const k0 = lowerBound(sub, w, e => e.t), k1 = lowerBound(sub, w + 8, e => e.t); if (k1 - k0 < 6) continue; const p = phasor(pts, k0, k1, f, a); hit += p.a * p.sw; all += p.sw; if (p.a > .3) { dev.push(Math.abs(p.ph / (2 * Math.PI) / f)); wt.push(p.sw * p.a * p.a); } }
  const ix = dev.map((_, i) => i).sort((x, y) => dev[x] - dev[y]); let tw = 0; for (const w of wt) tw += w; let c = 0, drift = dev.length ? 0 : 1; for (const i of ix) { c += wt[i]; if (c >= tw * .88) { drift = dev[i]; break; } }
  const z = phasor(pts, 0, sub.length, best, t0);
  return { T, a, h, coh: hit / (all || 1), drift, z1: z.a, z2: z2.a, z4: z4.a };
}

/** Dynamic-programming beats (Ellis) with a time-varying period; for live or drifting material. */
export function trackDP(O, rate, t0, t1, tauAt) {
  const i0 = Math.max(0, Math.floor(t0 * rate)), i1 = Math.min(O.length, Math.ceil(t1 * rate)), n = i1 - i0; if (n < rate) return [];
  let sd = 1e-6; for (let i = i0; i < i1; i++) sd += O[i] * O[i]; sd = Math.sqrt(sd / n); const C = new Float32Array(n), B = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) { const o = O[i0 + i] / sd, p = tauAt((i0 + i) / rate) * rate, lo = Math.max(0, Math.floor(i - p * 1.35)), hi = Math.floor(i - p * .72); let b = -1e9, bi = -1; for (let j = lo; j <= hi; j++) { const r = Math.log((i - j) / p), v = C[j] - 420 * r * r; if (v > b) { b = v; bi = j; } } C[i] = o + (bi >= 0 && b > 0 ? b : 0); B[i] = bi >= 0 && b > 0 ? bi : -1; }
  let e = n - 1; const tail = Math.round(tauAt(t1) * rate * 1.2); for (let i = Math.max(0, n - tail); i < n; i++) if (C[i] > C[e]) e = i; const out = []; while (e >= 0) { out.push((i0 + e) / rate); e = B[e]; } return out.reverse();
}
/** Pulls tracked beats onto refined onsets and smooths them with a local line fit (+-3 beats), so tempo breathes but does not jitter. */
export function smoothBeats(beats, ev) {
  const n = beats.length, obs = new Float32Array(n), w = new Float32Array(n);
  for (let i = 0; i < n; i++) { obs[i] = beats[i]; w[i] = .05; for (let j = lowerBound(ev, beats[i] - .05, e => e.t); j < ev.length && ev[j].t < beats[i] + .05; j++) { const v = ev[j].w * (1 - Math.abs(ev[j].t - beats[i]) / .07); if (v > w[i]) { w[i] = v; obs[i] = ev[j].t; } } }
  const out = []; for (let i = 0; i < n; i++) { let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; for (let j = Math.max(0, i - 3); j <= Math.min(n - 1, i + 3); j++) { const x = j - i, v = w[j] * (1 - Math.abs(x) / 4.2); sw += v; sx += v * x; sy += v * obs[j]; sxx += v * x * x; sxy += v * x * obs[j]; } const d = sw * sxx - sx * sx; out.push(d > 1e-9 ? (sy * sxx - sx * sxy) / d : obs[i]); }
  for (let i = 1; i < n; i++) if (out[i] <= out[i - 1] + .1) out[i] = out[i - 1] + (beats[i] - beats[i - 1]); return out;
}

/** Max of a per-event score near each time in ts (tolerance tol). */
export function sample(ev, ts, key, tol) { const o = new Float32Array(ts.length); let j = 0; for (let i = 0; i < ts.length; i++) { while (j < ev.length && ev[j].t < ts[i] - tol) j++; for (let k = j; k < ev.length && ev[k].t <= ts[i] + tol; k++) { const v = key(ev[k]) * (1 - .5 * Math.abs(ev[k].t - ts[i]) / tol); if (v > o[i]) o[i] = v; } } return o; }

/** Cosine-style harmonic and timbral novelty at each time: what sounds after vs before, over `span` seconds. */
export function noveltyAt(fx, ts, span) {
  const P = fx.pitchRate, ch = fx.chroma.a, nP = fx.chroma.n / 12, B = fx.nBands, sp = fx.spec.a, nS = fx.spec.n / B, R = fx.specRate, h = new Float32Array(ts.length), tb = new Float32Array(ts.length), a = new Float32Array(12), b = new Float32Array(12), u = new Float32Array(B), v = new Float32Array(B);
  const acc = (arr, w, n, out, i0, i1) => { out.fill(0); i0 = clampInt(i0, 0, n - 1); i1 = clampInt(i1, 0, n - 1); for (let i = i0; i <= i1; i++) for (let k = 0; k < w; k++) out[k] += arr[i * w + k]; for (let k = 0; k < w; k++) out[k] /= i1 - i0 + 1; };
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i]; acc(ch, 12, nP, a, Math.round((t - span) * P), Math.round((t - .04) * P)); acc(ch, 12, nP, b, Math.round((t + .04) * P), Math.round((t + span) * P));
    let ab = 0, aa = 1e-6, bb = 1e-6; for (let k = 0; k < 12; k++) { ab += a[k] * b[k]; aa += a[k] * a[k]; bb += b[k] * b[k]; } h[i] = 1 - ab / Math.sqrt(aa * bb);
    acc(sp, B, nS, u, Math.round((t - span) * R), Math.round((t - .02) * R)); acc(sp, B, nS, v, Math.round((t + .02) * R), Math.round((t + span) * R)); let d = 0; for (let k = 0; k < B; k++) d += Math.abs(u[k] - v[k]); tb[i] = d / B / 40;
  }
  return { harm: h, timb: tb };
}

const prior = (bpm) => { const o = Math.log2(bpm / 101); return Math.exp(-o * o / (2 * .42 * .42)); };

/**
 * Decides octave and bar phase for a run of pulses. Everything is folded on half-pulses so offbeat evidence is available.
 * Returns {mult: 1|2, off} meaning beats are pulses off, off+mult, ... and beat 0 is a downbeat.
 */
export function metre(fx, ev, pulses, { forceMult = 0 } = {}) {
  const n = pulses.length; if (n < 8) return { mult: 1, off: 0, conf: 0, votes: [] };
  const hp = []; for (let i = 0; i < n; i++) { hp.push(pulses[i]); if (i + 1 < n) hp.push((pulses[i] + pulses[i + 1]) / 2); } const T = (pulses[n - 1] - pulses[0]) / (n - 1), tol = Math.min(.045, T * .16);
  const K = sample(ev, hp, e => Math.min(1.1, e.kick), tol), S = sample(ev, hp, e => Math.min(1.1, e.snare) * (e.snare > .35 ? 1 : .4), tol), B = sample(ev, hp, e => e.bass * Math.min(1, e.g[0] + e.g[1]), tol), A = sample(ev, hp, e => e.str, tol);
  // where harmony and timbre change is where bars start; measured over one, two and four beats
  const NOV = [[1, .5, .4], [2, .25, .35], [4, .15, .2]], change = (mult) => { const bar = 4 * mult, o = new Float32Array(bar); for (const [k, wh, wt] of NOV) { const v = noveltyAt(fx, pulses, T * mult * k); for (const [X, w] of [[v.harm, wh], [v.timb, wt]]) { const f = new Float32Array(bar), c = new Float32Array(bar); for (let p = 0; p < n; p++) { f[p % bar] += X[p] * X[p]; c[p % bar]++; } let mx = 1e-6; for (let p = 0; p < bar; p++) { f[p] /= c[p] || 1; mx = Math.max(mx, f[p]); } for (let p = 0; p < bar; p++) { let m = 0; for (let q = 0; q < 4; q++) m += f[(p + q * mult) % bar] / 4; o[p] += w * (f[p] - m) / mx; } } } return o; };
  const all = []; // every hypothesis with its score
  for (const mult of forceMult ? [forceMult] : [1, 2]) {
    const bpm = 60 / (T * mult), bar = 4 * mult, chg = change(mult);
    for (let off = 0; off < bar; off++) {
      const m = (X, beat) => { let s = 0, c = 0; for (let p = off + beat * mult; p < n; p += bar) { s += X[p * 2]; c++; } return c ? s / c : 0; }, half = (X, beat) => { let s = 0, c = 0; for (let p = (off + beat * mult) * 2 + mult; p < hp.length; p += bar * 2) { s += X[p]; c++; } return c ? s / c : 0; };
      const s0 = m(S, 0), s1 = m(S, 1), s2 = m(S, 2), s3 = m(S, 3), k0 = m(K, 0), k1 = m(K, 1), k2 = m(K, 2), k3 = m(K, 3), sh = (half(S, 0) + half(S, 1) + half(S, 2) + half(S, 3)) / 4;
      const back = Math.min(s1, s3) * 1.5 + (s1 + s3) * .25 - (s0 + s2) * .75 - sh * .7, kicks = k0 * .7 + k2 * .3 - (k1 + k3) * .15, bass = m(B, 0) * .6 - (m(B, 1) + m(B, 3)) * .15;
      // four on the floor: a kick on every beat and none between says where the beat is, however loud the offbeats are (dance tempi only: at others it is usually an eighth-note riff)
      const four = Math.exp(-((Math.log2(bpm / 126) / .15) ** 2)) * Math.max(0, Math.min(k0, k1, k2, k3) - (half(K, 0) + half(K, 1) + half(K, 2) + half(K, 3)) / 4), nv = chg[off];
      const acc = (m(A, 0) + m(A, 1) + m(A, 2) + m(A, 3)) / 4 - (half(A, 0) + half(A, 1) + half(A, 2) + half(A, 3)) / 4;
      all.push({ mult, off, bpm, back, kicks, bass, nv, acc, score: back * 1.0 + kicks * .55 + bass * .5 + nv * .8 + acc * .5 + four * 1.3 + prior(bpm) * .75 });
    }
  }
  all.sort((a, b) => b.score - a.score); const o = all[0], alt = all.find(x => x.mult === o.mult && x.off !== o.off); return { mult: o.mult, off: o.off, conf: alt ? o.score - alt.score : 1, bpm: o.bpm, votes: all };
}

/**
 * Bar phase over time: a 4-state HMM over beats. Normally the bar counts on; a short bar (tape edit, half-bar tag) is allowed but expensive,
 * so it only happens when many following bars agree. Returns position in bar per beat.
 */
export function barPhase(fx, ev, beats, { switchCost = 6, vote = -1, bias = .07 } = {}) {
  const n = beats.length, T = (beats[n - 1] - beats[0]) / (n - 1), tol = Math.min(.045, T * .14), D = new Float32Array(n), norm = (x) => { const p = percentile(x, .92) || 1; return x.map(v => Math.min(1.3, v / p)); };
  for (const [k, wh, wt] of [[1, .5, .4], [2, .25, .35], [4, .15, .2]]) { const v = noveltyAt(fx, beats, T * k), h = norm(v.harm.map(x => x * x)), t = norm(v.timb.map(x => x * x)); for (let i = 0; i < n; i++) D[i] += wh * h[i] + wt * t[i]; }
  const K = sample(ev, beats, e => Math.min(1.1, e.kick), tol), S = sample(ev, beats, e => Math.min(1.1, e.snare), tol); let md = 0; for (const d of D) md += d / n; for (let i = 0; i < n; i++) D[i] = (D[i] - md) * .9 + .25 * K[i];
  const C = [0, 0, 0, 0], back = []; for (let i = 0; i < n; i++) { const e = [D[i] - .6 * S[i], .55 * S[i] - .25 * D[i], .25 * K[i] - .5 * S[i], .55 * S[i] - .25 * D[i]]; if (vote >= 0) e[(((i - vote) % 4) + 4) % 4] += bias; const N = [0, 0, 0, 0], b = [0, 0, 0, 0]; for (let q = 0; q < 4; q++) { const p = (q + 3) % 4; let v = C[p], w = p; if (i) for (let j = 0; j < 4; j++) if (C[j] - switchCost > v) { v = C[j] - switchCost; w = j; } N[q] = v + e[q]; b[q] = w; } for (let q = 0; q < 4; q++) C[q] = N[q]; back.push(b); }
  let q = C.indexOf(Math.max(...C)); const out = new Uint8Array(n); for (let i = n - 1; i >= 0; i--) { out[i] = q; q = back[i][q]; } return out;
}

/** Full analysis: returns {beats, bpm, firstDownbeat, beatsPerBar, rigid, conf, segments}. `events` need t,str,conf,kick,snare,bass,g. */
export function analyseTempo(fx, events, D, duration) {
  const rate = fx.fluxRate / 2, O = new Float32Array(D.length >> 1); for (let i = 0; i < O.length; i++) O[i] = Math.max(D[2 * i], D[2 * i + 1]);
  for (const e of events) e.w = e.str * (.3 + .7 * e.conf) * (.6 + .5 * Math.max(e.kick, e.snare) + .15 * e.hat);
  const path = tempoPath(O, rate), sal = path.sal.length ? percentile(Float32Array.from(path.sal), .6) : 0;
  if (!path.nw || events.length < 16 || sal < .07) return fallback(duration, events);
  // stretches of steady pulse
  let segs = []; for (let w = 0; w < path.nw; w++) { const s = segs[segs.length - 1]; if (s && Math.abs(Math.log(path.taus[w] / s.tau)) < .02) { s.w1 = w; s.ts.push(path.taus[w]); s.tau = percentile(Float32Array.from(s.ts), .5); } else segs.push({ w0: w, w1: w, tau: path.taus[w], ts: [path.taus[w]] }); }
  segs = mergeShort(segs, 4); const tEnd = duration + .001; segs.forEach((s, i) => { s.t0 = i ? s.w0 * path.hop + path.win / 2 - path.hop / 2 : 0; }); segs.forEach((s, i) => { s.t1 = i + 1 < segs.length ? segs[i + 1].t0 : tEnd; });
  for (const s of segs) solveSegment(s, events, O, rate, path);
  joinRigid(segs, events); segs = splitDrifting(segs, events, O, rate, path); segs = fuseLive(segs, events, O, rate, path); refineSeams(segs, events);
  const grid = assemble(fx, events, segs, duration); grid.sal = sal; grid.path = path; return grid;
}
function mergeShort(segs, min) { for (; ;) { let k = -1; for (let i = 0; i < segs.length; i++) if (segs.length > 1 && segs[i].w1 - segs[i].w0 + 1 < min && (k < 0 || segs[i].w1 - segs[i].w0 < segs[k].w1 - segs[k].w0)) k = i; if (k < 0) return segs; const s = segs[k], L = segs[k - 1], R = segs[k + 1], toL = L && (!R || Math.abs(Math.log(L.tau / s.tau)) <= Math.abs(Math.log(R.tau / s.tau))); if (toL) L.w1 = s.w1; else R.w0 = s.w0; segs.splice(k, 1); for (let i = 1; i < segs.length; i++) if (Math.abs(Math.log(segs[i].tau / segs[i - 1].tau)) < .02) { segs[i - 1].w1 = segs[i].w1; segs.splice(i, 1); i--; } } }
function solveSegment(s, events, O, rate, path) {
  const r = s.t1 - s.t0 > 6 ? fitRigid(events, s.t0, s.t1, s.tau) : null; s.fit = r; s.rigid = !!r && r.drift < .0095 && r.coh > .42;
  if (!s.rigid) { const tauAt = (t) => { const f = (t - path.win / 2) / path.hop, i = clampInt(Math.round(f), 0, path.nw - 1); const v = path.taus[i]; return Math.abs(Math.log(v / s.tau)) < .12 ? v : s.tau; }; s.beats = smoothBeats(trackDP(O, rate, s.t0, s.t1, tauAt), events); }
}
/** A stretch that is not rigid as a whole may be two rigid ones (tempo change, tape edit): try the best split before accepting drift. */
function splitDrifting(segs, events, O, rate, path) {
  const out = []; for (const s of segs) {
    if (s.rigid || s.t1 - s.t0 < 40) { out.push(s); continue; } const parts = []; let t = s.t0;
    while (t < s.t1 - 1) { let best = null; for (const L of [96, 64, 40, 24]) { const e = Math.min(s.t1, t + L); if (e - t < 16) break; const r = fitRigid(events, t, e, s.tau); if (r && r.drift < .0085 && r.coh > .5) { best = { t0: t, t1: e, r }; break; } } if (!best) { parts.push({ t0: t, t1: Math.min(s.t1, t + 24), r: null }); t += 24; } else { let e = best.t1; while (e < s.t1) { const e2 = Math.min(s.t1, e + 12), r = fitRigid(events, t, e2, best.r.T); if (!r || r.drift > .009 || r.coh < .45) break; best.r = r; e = e2; } best.t1 = e; parts.push(best); t = e; } }
    const good = parts.filter(p => p.r).reduce((a, p) => a + p.t1 - p.t0, 0); if (good > .7 * (s.t1 - s.t0) && parts.length <= Math.max(3, (s.t1 - s.t0) / 45)) { for (const p of parts) { const q = { t0: p.t0, t1: p.t1, tau: p.r ? p.r.T : s.tau, w0: 0, w1: 9 }; if (p.r) { q.fit = p.r; q.rigid = true; } else solveSegment(q, events, O, rate, path); out.push(q); } } else out.push(s);
  } return out;
}
/** Moves the seam between two rigid grids to where the onsets really change allegiance. */
function refineSeams(segs, events) {
  for (let i = 1; i < segs.length; i++) {
    const A = segs[i - 1], B = segs[i]; if (!A.rigid || !B.rigid) continue; const lo = Math.max(A.t0 + 4, A.t1 - 16), hi = Math.min(B.t1 - 4, B.t0 + 16), al = (f, t) => { const q = f.T / f.h, x = (t - f.a) / q, d = (x - Math.round(x)) * q; return Math.exp(-((d / .012) ** 2)); };
    const i0 = lowerBound(events, lo, e => e.t), i1 = lowerBound(events, hi, e => e.t); let run = 0, best = 0, bt = A.t1, any = false; for (let k = i0; k < i1; k++) { const e = events[k]; run += e.w * (al(A.fit, e.t) - al(B.fit, e.t)); if (!any || run > best) { best = run; any = true; bt = k + 1 < events.length ? (e.t + events[k + 1].t) / 2 : e.t + .02; } } A.t1 = B.t0 = Math.max(lo, Math.min(hi, bt));
  }
}
/** Several short stretches at wandering but related tempi are one human performance: track them as a whole. */
function fuseLive(segs, events, O, rate, path) {
  const loose = (s) => !s.rigid || s.t1 - s.t0 < 70, out = [];
  for (const s of segs) { const p = out[out.length - 1], T = (x) => x.rigid ? x.fit.T : x.tau; if (p && Math.abs(Math.log(T(p) / T(s))) < .16 && Math.abs(Math.log(T(p) / T(s))) > (p.rigid && s.rigid ? .0015 : 0) && loose(p) && loose(s) || (p && p.live && loose(s) && Math.abs(Math.log(T(p) / T(s))) < .16)) { const w = (p.t1 - p.t0) / (s.t1 - p.t0); p.tau = T(p) * w + T(s) * (1 - w); p.t1 = s.t1; p.live = true; p.rigid = false; } else out.push({ ...s }); }
  for (const s of out) if (s.live) { const tauAt = (t) => { const i = clampInt(Math.round((t - path.win / 2) / path.hop), 0, path.nw - 1), v = path.taus[i]; return Math.abs(Math.log(v / s.tau)) < .2 ? v : s.tau; }; s.beats = smoothBeats(trackDP(O, rate, s.t0, s.t1, tauAt), events); s.fit = null; }
  return out;
}
/** Neighbouring rigid stretches with the same tempo and phase are one grid (a quiet bridge in between must not break it). */
function joinRigid(segs, events) {
  for (let i = 1; i < segs.length; i++) { const a = segs[i - 1], b = segs[i]; if (!a.rigid || !b.rigid) continue; const q = a.fit.T, mid = b.t0, d = (b.fit.a - a.fit.a) / (q / 2), n = Math.round((mid - a.fit.a) / q), jump = Math.abs((a.fit.a + n * q - b.fit.a) / (b.fit.T / 2) - Math.round((a.fit.a + n * q - b.fit.a) / (b.fit.T / 2))) * b.fit.T / 2; if (Math.abs(a.fit.T / b.fit.T - 1) > .004 || jump > .03 || !Number.isFinite(d)) continue; const r = fitRigid(events, a.t0, b.t1, (a.fit.T * (a.t1 - a.t0) + b.fit.T * (b.t1 - b.t0)) / (b.t1 - a.t0)); if (r && r.drift < .0095) { a.fit = r; a.t1 = b.t1; segs.splice(i, 1); i--; } }
}
/** Turns segments into one contiguous beat list with consistent bars. */
function assemble(fx, events, segs, duration) {
  // rigid segments know the lattice but not which lattice point is a pulse: choose it with the metre vote
  let total = 0; for (const s of segs) {
    if (s.rigid) { const { T, a, h } = s.fit; let best = null; for (let k = 0; k < h; k++) { const p0 = a + k * T / h, first = Math.ceil((s.t0 - p0) / T - 1e-6), ps = []; for (let i = first; p0 + i * T < s.t1; i++) ps.push(p0 + i * T); if (ps.length < 4) continue; const m = metre(fx, events, ps); m.pulses = ps; const c = { ...m, top: m.votes[0]?.score ?? 0 }; if (!best || c.top > best.top) best = c; } s.m = best || { mult: 1, off: 0, pulses: [], conf: 0, top: 0 }; }
    else { s.m = metre(fx, events, s.beats); s.m.pulses = s.beats; s.m.top = s.m.votes[0]?.score ?? 0; }
    s.len = s.t1 - s.t0; total += s.len;
  }
  // octave must not flip between stretches of the same tempo: weigh by length
  for (const s of segs) { let v1 = 0, v2 = 0; for (const o of segs) { const same = Math.abs(Math.log(o.tau / s.tau)) < .04; if (!same || !o.m.votes?.length) continue; const b1 = o.m.votes.find(x => x.mult === 1), b2 = o.m.votes.find(x => x.mult === 2); if (b1 && b2) { v1 += o.len * b1.score; v2 += o.len * b2.score; } } const want = v2 > v1 ? 2 : 1; if (s.m.pulses.length && s.m.mult !== want) { const p = s.m.pulses, alt = metre(fx, events, p, { forceMult: want }); alt.pulses = p; s.m = alt; } }
  const beats = []; let info = []; // info: per output beat whether it is a downbeat by the local vote
  for (const s of segs) {
    const { mult, off, pulses } = s.m; if (!pulses.length) continue; const b = []; for (let p = off % mult; p < pulses.length; p += mult) b.push([pulses[p], 0]); const local = Math.floor(off / mult); if (b.length > 24) { const q = barPhase(fx, events, b.map(x => x[0]), { vote: local, bias: Math.min(.07, .15 * s.m.conf) }); b.forEach((x, i) => { x[1] = q[i]; }); s.m.switches = b.reduce((a, x, i) => a + (i && x[1] !== (b[i - 1][1] + 1) % 4 ? 1 : 0), 0); } else b.forEach((x, i) => { x[1] = ((i - local) % 4 + 4) % 4; });
    // seam between two tempi: fill a gap with evenly spaced beats, never bend real ones
    while (beats.length && b.length && b[0][0] < beats[beats.length - 1] + .5 * (b.length > 1 ? b[1][0] - b[0][0] : .5)) b.shift();
    if (beats.length && b.length) { const last = beats[beats.length - 1], lp = info[info.length - 1], step = b.length > 1 ? b[1][0] - b[0][0] : .5, gap = b[0][0] - last, fit = Math.max(0, Math.round(gap / step) - 1); for (let k = 1; k <= fit; k++) { beats.push(last + gap * k / (fit + 1)); info.push((lp + k) % 4); } }
    for (const [t, q] of b) { beats.push(t); info.push(q); }
  }
  if (beats.length < 2) return fallback(duration, events);
  // extend to cover the whole file
  { const d = beats[1] - beats[0]; while (beats[0] - d > -.02) { beats.unshift(beats[0] - d); info.unshift((info[0] + 3) % 4); } const e = beats.length, d2 = beats[e - 1] - beats[e - 2]; while (beats[beats.length - 1] + d2 < duration) { beats.push(beats[beats.length - 1] + d2); info.push((info[info.length - 1] + 1) % 4); } }
  while (beats.length && beats[0] < 0) { if (beats[0] > -.03) { beats[0] = 0; break; } beats.shift(); info.shift(); }
  const iv = new Float32Array(beats.length - 1); for (let i = 0; i < iv.length; i++) iv[i] = beats[i + 1] - beats[i]; const bpm = 60 / percentile(iv, .5), rigidLen = segs.reduce((a, s) => a + (s.rigid ? s.len : 0), 0);
  return { beats, bpm, firstDownbeat: Math.max(0, info.indexOf(0)), beatsPerBar: 4, downs: info.flatMap((q, i) => q === 0 ? [i] : []), rigid: rigidLen / (total || 1), conf: Math.min(1, segs.reduce((a, s) => a + s.len * (s.rigid ? s.fit.coh : .5), 0) / total), free: false, segments: segs.map(s => ({ t0: s.t0, t1: s.t1, bpm: 60 / ((s.rigid ? s.fit.T : s.tau) * s.m.mult), rigid: s.rigid, drift: s.fit?.drift, coh: s.fit?.coh, barConf: s.m.conf, switches: s.m.switches, mult: s.m.mult, votes: s.m.votes?.slice(0, 4) })) };
}
/** No usable pulse (speech, ambience): a calm neutral grid; the charter then follows the sounds, not the grid. */
export function fallback(duration, events) { const beats = [], b = 60 / 90, t0 = events.length ? events[0].t % b : 0; for (let t = t0; t < Math.max(duration, 2 * b); t += b) beats.push(t); return { beats, bpm: 90, firstDownbeat: 0, beatsPerBar: 4, downs: beats.flatMap((_, i) => i % 4 ? [] : [i]), rigid: 0, conf: 0, free: true, segments: [], sal: 0 }; }
