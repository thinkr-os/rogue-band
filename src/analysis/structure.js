import { clampInt, lowerBound, mean, movingMax, percentile, smooth } from './dsp.js';
import { PITCH_N, SPEC_SCALE } from './features.js';

const CB = 20, SLOTS = 16, DIM = CB * SLOTS + 48;
const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;

/** Bars from the beat grid's downbeats. A tempo or edit seam may leave a short bar; the pickup before the first downbeat is a bar too. */
export function makeBars(grid, duration) {
  const { beats, downs } = grid, bars = [], starts = downs.length && downs[0] > 0 ? [0, ...downs] : downs.length ? downs : [0], tail = beats.at(-1) + (beats.at(-1) - beats.at(-2));
  starts.forEach((b, i) => { const e = starts[i + 1] ?? beats.length; bars.push({ t0: beats[b], t1: e < beats.length ? beats[e] : Math.max(tail, beats[b] + .1), b0: b, n: e - b }); });
  return bars;
}

/** Per-bar fingerprint: 16 slots x 20 coarse bands (song mean removed) and 4 x chroma. Unit length, so a dot product is a similarity. */
export function barFeatures(fx, bars) {
  const B = fx.nBands, sp = fx.spec.a, nS = fx.spec.n / B, R = fx.specRate, ch = fx.chroma.a, nP = fx.chroma.n / 12, P = fx.pitchRate, nb = bars.length, F = new Float32Array(nb * DIM), bandOf = Uint8Array.from({ length: B }, (_, b) => Math.min(CB - 1, Math.floor(b * CB / B)));
  const cnt = new Float32Array(CB); for (const c of bandOf) cnt[c]++;
  for (let i = 0; i < nb; i++) { const { t0, t1 } = bars[i], o = i * DIM; for (let s = 0; s < SLOTS; s++) { const a = clampInt(Math.round((t0 + (t1 - t0) * s / SLOTS) * R), 0, nS - 1), z = clampInt(Math.round((t0 + (t1 - t0) * (s + 1) / SLOTS) * R), a + 1, nS); for (let f = a; f < z; f++) for (let b = 0; b < B; b++) F[o + s * CB + bandOf[b]] += sp[f * B + b] / (z - a) / cnt[bandOf[b]]; }
    for (let q = 0; q < 4; q++) { const a = clampInt(Math.round((t0 + (t1 - t0) * q / 4) * P), 0, nP - 1), z = clampInt(Math.round((t0 + (t1 - t0) * (q + 1) / 4) * P), a + 1, nP); for (let f = a; f < z; f++) for (let c = 0; c < 12; c++) F[o + CB * SLOTS + q * 12 + c] += ch[f * 12 + c] / (z - a); } }
  const level = new Float32Array(nb), low = new Float32Array(nb), high = new Float32Array(nb); for (let i = 0; i < nb; i++) { let s = 0, l = 0, h = 0; for (let k = 0; k < CB * SLOTS; k++) { const v = F[i * DIM + k]; s += v; const c = k % CB; if (c < 4) l += v; if (c >= 14) h += v; } level[i] = s / (CB * SLOTS); low[i] = l / (4 * SLOTS); high[i] = h / (6 * SLOTS); }
  const mu = new Float32Array(CB), mc = new Float32Array(12); for (let i = 0; i < nb; i++) { for (let k = 0; k < CB * SLOTS; k++) mu[k % CB] += F[i * DIM + k] / (nb * SLOTS); for (let k = 0; k < 48; k++) mc[k % 12] += F[i * DIM + CB * SLOTS + k] / (nb * 4); }
  for (let i = 0; i < nb; i++) { const o = i * DIM; let a = 1e-6, c = 1e-6; for (let k = 0; k < CB * SLOTS; k++) { F[o + k] -= mu[k % CB]; a += F[o + k] ** 2; } for (let k = CB * SLOTS; k < DIM; k++) { F[o + k] -= mc[(k - CB * SLOTS) % 12]; c += F[o + k] ** 2; } const wa = Math.sqrt(.65 / a), wc = Math.sqrt(.35 / c); for (let k = 0; k < CB * SLOTS; k++) F[o + k] *= wa; for (let k = CB * SLOTS; k < DIM; k++) F[o + k] *= wc; }
  return { F, DIM, level, low, high, nb };
}
/** Similarity of bars i,j (only |i-j| <= reach is computed, which keeps an 80-minute mix cheap). */
export function selfSimilarity(bf, reach = 220) {
  const { F, nb } = bf, W = Math.min(nb, reach + 1), S = new Float32Array(nb * W);
  for (let i = 0; i < nb; i++) for (let d = 0; d < W && i + d < nb; d++) { let s = 0; const a = i * DIM, b = (i + d) * DIM; for (let k = 0; k < DIM; k += 4) s += F[a + k] * F[b + k] + F[a + k + 1] * F[b + k + 1] + F[a + k + 2] * F[b + k + 2] + F[a + k + 3] * F[b + k + 3]; S[i * W + d] = s; }
  return (i, j) => { if (j < i) { const t = i; i = j; j = t; } const d = j - i; return d < W ? S[i * W + d] : 0; };
}

/**
 * Splits the spectrogram into the repeating backing (median over the most similar bars, as in REPET-SIM) and what is left, which in loop-based music is the vocal.
 * Returns bg (same layout as fx.spec), vox flux (100/s), and vocal activity 0..1 per spec frame.
 */
export function separate(fx, bars, sim, rigid) {
  const B = fx.nBands, sp = fx.spec.a, nS = fx.spec.n / B, R = fx.specRate, nb = bars.length, bg = new Uint8Array(fx.spec.n), flux = new Float32Array(nS), level = new Float32Array(nS), conf = new Float32Array(nb), bw = new Uint8Array(9);
  bg.set(fx.spec.view()); const v0 = fx.bandHz.findIndex(h => h > 180), v1 = B - [...fx.bandHz].reverse().findIndex(h => h < 5000), lut = new Float32Array(256), prev = [new Float32Array(B), new Float32Array(B), new Float32Array(B)], cur = new Float32Array(B); for (let i = 0; i < 256; i++) lut[i] = Math.pow(10, i / SPEC_SCALE) - 1;
  let nf = 0;
  for (let i = 0; i < nb; i++) {
    const f0 = clampInt(Math.round(bars[i].t0 * R), 0, nS), f1 = clampInt(Math.round(bars[i].t1 * R), 0, nS), len = bars[i].t1 - bars[i].t0, c = [];
    for (let j = Math.max(0, i - 40); j <= Math.min(nb - 1, i + 40); j++) { if (j === i || Math.abs((bars[j].t1 - bars[j].t0) / len - 1) > .04) continue; const s = sim(i, j); if (s > .25) c.push([s - .002 * Math.abs(i - j), j]); }
    c.sort((a, b) => b[0] - a[0]); const K = Math.min(7, c.length & 1 ? c.length : c.length - 1), use = K >= 3 ? c.slice(0, K).map(x => x[1]) : []; conf[i] = use.length ? clamp01((mean(c.slice(0, K).map(x => x[0])) - .2) * 1.8) * Math.min(1, K / 5) : 0;
    const off = use.map(j => Math.round(bars[j].t0 * R)), mid = K >> 1;
    for (let f = f0; f < f1; f++) {
      const o = f * B; let e = 0, tot = 1e-6;
      if (use.length) for (let b = 0; b < B; b++) {
        for (let k = 0; k < use.length; k++) { const q = off[k] + f - f0; let v = 0; if (q >= 1 && q < nS - 1) { const p = q * B + b; v = sp[p]; if (sp[p - B] > v) v = sp[p - B]; if (sp[p + B] > v) v = sp[p + B]; } let m = k; while (m > 0 && bw[m - 1] > v) { bw[m] = bw[m - 1]; m--; } bw[m] = v; }
        const v = bw[mid]; if (v < sp[o + b]) bg[o + b] = v;
      }
      for (let b = v0; b < v1; b++) { const x = lut[sp[o + b]], y = use.length ? Math.max(0, x - 1.25 * lut[bg[o + b]]) : 0; e += y * y; tot += x * x; cur[b] = Math.log10(1 + y); }
      const ref = prev[nf % 3]; let fl = 0; for (let b = v0; b < v1; b++) { const d = cur[b] - Math.max(ref[b], b > v0 ? ref[b - 1] : 0, b + 1 < v1 ? ref[b + 1] : 0); if (d > 0) fl += d; } flux[f] = fl / (v1 - v0); level[f] = Math.sqrt(e / tot); ref.set(cur); nf++;
    }
  }
  const act = smooth(level, Math.round(R * .25)); return { bg, flux, level, act, conf, rigid };
}

/** Per-bar descriptors used for sectioning, part choice and cues. */
export function barStats(fx, bars, bf, events, sep) {
  const loud = fx.loud.view(), R = fx.specRate, db = new Float32Array(loud.length); for (let i = 0; i < db.length; i++) db[i] = 20 * Math.log10(loud[i] + 1e-4);
  const ctr = fx.center.view(), out = [];
  for (let i = 0; i < bars.length; i++) {
    const { t0, t1 } = bars[i], a = clampInt(Math.floor(t0 * R), 0, db.length - 1), z = clampInt(Math.ceil(t1 * R), a + 1, db.length), e0 = lowerBound(events, t0 - .04, e => e.t), e1 = lowerBound(events, t1 - .04, e => e.t), len = Math.max(.2, t1 - t0);
    let l = 0; for (let f = a; f < z; f++) l += Math.pow(10, db[f] / 10); l = 10 * Math.log10(l / (z - a) + 1e-9); let k = 0, s = 0, h = 0, to = 0, st = 0, ba = 0; for (let j = e0; j < e1; j++) { const e = events[j]; k += e.kick > .35 ? e.kick : 0; s += e.snare > .35 ? e.snare : 0; h += e.hat; to += e.tonal * e.str; st += e.str; ba += e.bass > .5 ? 1 : 0; }
    let v = 0, c = 0; for (let f = a; f < z; f++) v += sep ? sep.act[f] : 0; v /= z - a; const c0 = clampInt(Math.floor(t0 * fx.pitchRate), 0, ctr.length - 1), c1 = clampInt(Math.ceil(t1 * fx.pitchRate), c0 + 1, ctr.length); for (let f = c0; f < c1; f++) c += ctr[f] / 255; c /= c1 - c0;
    out.push({ db: l, low: bf.low[i], high: bf.high[i], kick: k / len, snare: s / len, hat: h / len, tonal: to / len, act: st / len, bass: ba / len, vox: v * (.4 + .6 * c), n: e1 - e0, nps: (e1 - e0) / len, e0, e1 });
  }
  return out;
}

/** Loudness/intensity curve 0..1 every `hop` seconds. */
export function energyCurve(fx, duration, hop = .1) {
  const loud = fx.loud.view(), R = fx.specRate, n = Math.max(1, Math.ceil(duration / hop)), v = new Float32Array(n), p2 = new Float32Array(loud.length); for (let i = 0; i < p2.length; i++) p2[i] = loud[i] * loud[i]; const w = Math.round(R * .2);
  for (let i = 0; i < n; i++) { const c = Math.round((i + .5) * hop * R); let s = 0, k = 0; for (let f = Math.max(0, c - w); f <= Math.min(p2.length - 1, c + w); f++) { s += p2[f]; k++; } v[i] = 10 * Math.log10((k ? s / k : 0) + 1e-7); }
  const hi = percentile(v, .95), lo = Math.max(percentile(v, .08), hi - 26), span = Math.max(5, hi - lo), y = smooth(v.map(x => clamp01((x - hi + span) / span)), 2);
  return { hop, values: Array.from(y, x => Math.round(clamp01(Math.pow(x, 1.25)) * 1000) / 1000) };
}

/** Section boundaries: bar-level novelty with a strong preference for 4/8/16-bar phrases, solved exactly by dynamic programming. */
export function findSections(bars, sim, bf, st, seams = []) {
  const n = bars.length; if (n < 6) return [{ i0: 0, i1: n }]; const nov = new Float32Array(n + 1), jump = new Float32Array(n + 1);
  for (let b = 1; b < n; b++) { let v = 0; for (const L of [2, 4, 8]) { let w = 0, c = 0, wn = 0, cn = 0; const lo = Math.max(0, b - L), hi = Math.min(n, b + L); for (let i = lo; i < hi; i++) for (let j = i + 1; j < hi; j++) { const s = sim(i, j); if ((i < b) === (j < b)) { w += s; wn++; } else { c += s; cn++; } } v += (wn ? w / wn : 0) - (cn ? c / cn : 0); } nov[b] = Math.max(0, v / 3); }
  const f = (k, b, L) => { let a = 0, c = 0, na = 0, nc = 0; for (let i = Math.max(0, b - L); i < b; i++) { a += st[i][k]; na++; } for (let i = b; i < Math.min(n, b + L); i++) { c += st[i][k]; nc++; } return na && nc ? c / nc - a / na : 0; };
  for (let b = 1; b < n; b++) jump[b] = Math.min(1, Math.abs(f('db', b, 3)) / 9) * .5 + Math.min(1, Math.abs(f('low', b, 3)) / 45) * .35 + Math.min(1, Math.abs(f('vox', b, 4)) / .3) * .35 + Math.min(1, Math.abs(f('high', b, 3)) / 45) * .25;
  const nn = percentile(nov, .95) || 1, jn = Math.max(.25, percentile(jump, .95)); const g = Float32Array.from(nov, (v, i) => .6 * Math.min(1.3, v / nn) + .55 * Math.min(1.3, jump[i] / jn)); for (const s of seams) if (s > 0 && s < n) g[s] += 1;
  const lenW = (L) => L < 2 ? -1.2 : L < 4 ? -.55 : L % 16 === 0 ? .16 : L % 8 === 0 ? .2 : L % 4 === 0 ? .1 : L % 2 === 0 ? -.1 : -.25, D = new Float32Array(n + 1).fill(-1e9), P = new Int32Array(n + 1); D[0] = 0;
  for (let e = 1; e <= n; e++) for (let s = Math.max(0, e - 32); s < e; s++) { let L = e - s; const edge = s === 0 || e === n; const v = D[s] + (s ? g[s] : 0) - .55 + (edge ? Math.max(-.3, lenW(L)) : lenW(L)) - (L > 16 ? .02 * (L - 16) : 0); if (v > D[e]) { D[e] = v; P[e] = s; } }
  const segs = []; for (let e = n; e > 0; e = P[e]) segs.unshift({ i0: P[e], i1: e });
  while (segs.length > 1 && segs[0].i1 - segs[0].i0 < 3) { segs[1].i0 = segs[0].i0; segs.shift(); } while (segs.length > 1 && segs.at(-1).i1 - segs.at(-1).i0 < 2) { segs.at(-2).i1 = segs.at(-1).i1; segs.pop(); }
  for (const s of segs) s.nov = g[s.i0]; return segs;
}

/** Speech, noise and other beatless material: numbered parts, no verse or drop to announce. */
export function plainSections(segs, bars, energy) {
  return segs.map((s, i) => { const t = bars[s.i0].t0, end = bars[s.i1 - 1].t1, a = clampInt(Math.floor(t / energy.hop), 0, energy.values.length - 1), b = clampInt(Math.ceil(end / energy.hop), a + 1, energy.values.length); let e = 0; for (let k = a; k < b; k++) e += energy.values[k]; return { ...s, t, end, len: s.i1 - s.i0, kind: 'verse', name: segs.length > 1 ? 'Part ' + (i + 1) : 'Whole Track', energy: e / (b - a) }; });
}

/** Names sections by what they do, not by position alone. Mutates and returns the list with {kind,name,energy,label}. */
export function classifySections(segs, bars, sim, st, energy, grid) {
  const n = segs.length, avg = (s, k) => { let a = 0; for (let i = s.i0; i < s.i1; i++) a += st[i][k]; return a / (s.i1 - s.i0); }, en = (t0, t1) => { const a = clampInt(Math.floor(t0 / energy.hop), 0, energy.values.length - 1), b = clampInt(Math.ceil(t1 / energy.hop), a + 1, energy.values.length); let s = 0; for (let i = a; i < b; i++) s += energy.values[i]; return s / (b - a); };
  const q = (k, p) => percentile(Float32Array.from(st, x => x[k]), p);
  const lowHi = q('low', .85), lowLo = q('low', .1), drumHi = Math.max(.5, percentile(Float32Array.from(st, x => x.kick + x.snare), .8)), voxHi = Math.max(.12, q('vox', .85)), actHi = q('act', .85) || 1, highHi = q('high', .85), highLo = q('high', .1);
  for (const s of segs) { s.t = bars[s.i0].t0; s.end = bars[s.i1 - 1].t1; s.len = s.i1 - s.i0; s.energy = en(s.t, s.end); s.low = clamp01((avg(s, 'low') - lowLo) / (lowHi - lowLo + 8)); s.high = clamp01((avg(s, 'high') - highLo) / (highHi - highLo + 8)); s.drum = clamp01((avg(s, 'kick') + avg(s, 'snare')) / drumHi); s.vox = clamp01(avg(s, 'vox') / voxHi); s.act = avg(s, 'act') / actHi; s.tonal = avg(s, 'tonal') / actHi; const h = Math.max(1, s.len >> 1); s.slope = en(bars[s.i1 - h].t0, s.end) - en(s.t, bars[s.i0 + h - 1].t1); s.full = .4 * s.energy + .25 * s.low + .2 * s.drum + .15 * s.high; }
  // cluster by mean best-match similarity
  const seg = (a, b) => { let s = 0; for (let i = a.i0; i < a.i1; i++) { let m = -1; for (let j = b.i0; j < b.i1; j++) if (i !== j) m = Math.max(m, sim(i, j)); s += m; } return s / a.len; }; let labels = 0;
  for (let i = 0; i < n; i++) { let b = -1, bv = .5; for (let j = 0; j < i; j++) { const v = .5 * (seg(segs[i], segs[j]) + seg(segs[j], segs[i])) - Math.abs(segs[i].low - segs[j].low) * .7 - Math.abs(segs[i].high - segs[j].high) * .45 - Math.abs(segs[i].drum - segs[j].drum) * .35 - Math.abs(segs[i].vox - segs[j].vox) * .3; if (v > bv) { bv = v; b = j; } } segs[i].label = b < 0 ? labels++ : segs[b].label; }
  const groups = [...Array(labels)].map((_, l) => segs.filter(s => s.label === l)), tot = segs.reduce((a, s) => a + s.len, 0), mF = percentile(Float32Array.from(segs, s => s.full), .5), hiF = percentile(Float32Array.from(segs, s => s.full), .85);
  // hook = fullest material that comes back
  let hook = -1, hv = -1; groups.forEach((g, l) => { const len = g.reduce((a, s) => a + s.len, 0), f = g.reduce((a, s) => a + s.full * s.len, 0) / len, v = f + (g.length > 1 ? .12 : 0) + Math.min(.06, g.length * .015) - (len / tot > .55 ? .15 : 0); if (v > hv) { hv = v; hook = l; } });
  for (let i = 0; i < n; i++) {
    const s = segs[i], p = segs[i - 1], x = segs[i + 1], dur = s.end - s.t; s.kind = null;
    if (i === 0 && n > 1 && (s.full < mF * .97 || s.vox < .35) && dur < 60) s.kind = 'intro';
    else if (i === n - 1 && n > 2 && (s.full < mF || s.slope < -.08 || s.vox < .3) && dur < 75) s.kind = 'outro';
    else if (x && i > 0 && s.len <= 8 && x.full - s.full > .13 && x.full > mF - .05 && ((s.low < x.low - .15 && (s.slope > .03 || rising(st, s))) || (s.slope > .1 && rising(st, s)))) s.kind = 'build';
    else if (p && s.t > 12 && p.len > 1 && s.full >= hiF - .08 && s.full - p.full > .16 && s.low > .5 && (s.low - p.low > .2 || p.kind === 'build') && s.vox < .7 && s.drum > .4) s.kind = 'drop';
    else if (i > 0 && ((s.full < mF - .16 && s.drum < .5) || (s.full < mF - .1 && s.drum < .15))) s.kind = 'breakdown';
    else if (i > 1 && s.vox < .35 && s.tonal > .45 && groups[s.label].length === 1 && s.full > mF - .1 && i > n * .4 && s.len >= 4 && s.act > .75) s.kind = 'solo';
  }
  segs.forEach((s, i) => { if (!s.kind) s.kind = s.label === hook || (s.full >= hiF - .02 && s.vox > .4) ? 'chorus' : 'verse'; const p = segs[i - 1]; if (s.kind === 'chorus' && p && p.kind === 'build' && s.vox < .4) s.kind = 'drop'; });
  // a song where everything got one name reads badly: split by relative fullness
  const body = segs.filter(s => s.kind === 'verse' || s.kind === 'chorus'); const bLen = body.reduce((a, s) => a + s.len, 0), cLen = body.reduce((a, s) => a + (s.kind === 'chorus' ? s.len : 0), 0); if (body.length > 3 && (cLen === 0 || cLen > .72 * bLen)) { const f = percentile(Float32Array.from(body, s => s.full), .6); for (const s of body) s.kind = s.full >= f ? 'chorus' : 'verse'; }
  // fuse neighbours that ended up with the same role unless the seam is a real change
  const out = []; for (const s of segs) { const p = out[out.length - 1]; if (p && p.kind === s.kind && (s.kind !== 'verse' && s.kind !== 'chorus' ? p.len + s.len <= 24 : p.len + s.len <= 16 && (p.len < 8 || s.len < 8))) { const w = p.len / (p.len + s.len); for (const k of ['energy', 'low', 'high', 'drum', 'vox', 'act', 'tonal', 'full']) p[k] = p[k] * w + s[k] * (1 - w); p.i1 = s.i1; p.end = s.end; p.len += s.len; } else out.push(s); }
  const NAMES = { intro: 'Intro', verse: 'Verse', chorus: 'Chorus', build: 'Build', drop: 'Drop', breakdown: 'Breakdown', solo: 'Solo', outro: 'Outro' }, cnt = {}, total = {}; for (const s of out) total[s.kind] = (total[s.kind] || 0) + 1; for (const s of out) { cnt[s.kind] = (cnt[s.kind] || 0) + 1; s.name = NAMES[s.kind] + (total[s.kind] > 1 ? ' ' + cnt[s.kind] : ''); }
  return out;
}
const rising = (st, s) => { const h = Math.max(1, s.len >> 1); let a = 0, b = 0; for (let i = 0; i < h; i++) { a += st[s.i0 + i].high + st[s.i0 + i].nps * 6; b += st[s.i1 - 1 - i].high + st[s.i1 - 1 - i].nps * 6; } return (b - a) / h > 14; };

/** Drops, builds, breaks (the music cuts out) and big single hits. */
export function findCues(fx, segs, bars, st, events, grid) {
  const cues = [], loud = fx.loud.view(), R = fx.specRate, beat = 60 / grid.bpm, near = (t, d, type) => cues.some(c => Math.abs(c.t - t) < d && (!type || c.type === type));
  const snap = (t) => { const j = lowerBound(events, t - .06, e => e.t); return events[j] && Math.abs(events[j].t - t) < .06 ? events[j].t : t; };
  segs.forEach((s, i) => { const p = segs[i - 1], d = p ? s.full - p.full : 0; if (s.kind === 'build') cues.push({ t: s.t, type: 'build', strength: clamp01(.5 + (segs[i + 1] ? segs[i + 1].full - s.full : 0)) }); else if (s.kind === 'drop') cues.push({ t: snap(s.t), type: 'drop', strength: clamp01(.65 + d) }); else if (p && s.kind === 'chorus' && d > .14 && s.low - p.low > .12) cues.push({ t: snap(s.t), type: 'drop', strength: clamp01(.4 + d) }); else if (s.kind === 'breakdown') cues.push({ t: s.t, type: 'break', strength: clamp01(.45 - d) }); });
  // cut-outs: at least 0.7 beat where level falls 14 dB under its surroundings, then slams back
  const e = new Float32Array(loud.length); for (let i = 0; i < e.length; i++) e[i] = 20 * Math.log10(loud[i] + 1e-5); const w = Math.round(R * .04), sm = smooth(e, w), ctx = smooth(e, Math.round(R * 1.5)), hiAll = percentile(e, .8); let run = -1;
  for (let i = 0; i < sm.length; i++) { const quiet = sm[i] < ctx[i] - 11 && ctx[i] > hiAll - 14; if (quiet && run < 0) run = i; if (!quiet && run >= 0) { const a = run / R, z = i / R; if (z - a > .6 * beat && z - a < 8 * beat && !near(a, 2)) { cues.push({ t: a, type: 'break', strength: clamp01(.5 + (z - a) / beat * .1) }); const h = snap(z); if (!near(h, .5)) cues.push({ t: h, type: 'hit', strength: .9 }); } run = -1; } }
  // hits: the hardest broadband accents, at most one every eight bars
  const c = events.filter(x => x.str > 1.05 && x.kick + x.snare > 1).sort((a, b) => (b.str + b.snare * .3 + b.kick * .3) - (a.str + a.snare * .3 + a.kick * .3)), lim = Math.ceil(bars.length / 10); let k = 0; for (const x of c) { if (k >= lim) break; if (cues.some(q => Math.abs(q.t - x.t) < 32 * beat * .8)) continue; cues.push({ t: x.t, type: 'hit', strength: clamp01(x.str * .7) }); k++; }
  return cues.sort((a, b) => a.t - b.t).map(c => ({ t: c.t, type: c.type, strength: Math.round(c.strength * 100) / 100 }));
}
export { movingMax, PITCH_N };
