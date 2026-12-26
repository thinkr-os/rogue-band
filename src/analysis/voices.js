import { clampInt, lowerBound, movingMax, percentile, smooth } from './dsp.js';
import { GROUPS, PITCH_LO, PITCH_N } from './features.js';
import { describe, refineOnset, scoreDrums } from './events.js';

const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
/** Voice indices used throughout the charter. */
export const RIFF = 0, VOX = 1, BASS = 2, DRUM = 3, VOICES = ['riff', 'vox', 'bass', 'drums'];

/** Adds syllable onsets that only the vocal residual shows, marks each event as backing (loop) or vocal (vox), and settles pitches. */
export function annotate(fx, events, sep, drumRefs, strRef) {
  const R = fx.specRate, B = fx.nBands, sp = fx.spec.a, bg = sep?.bg, nS = fx.spec.n / B; let ev = events;
  if (sep) {
    const f = sep.flux, n = f.length, top = movingMax(f, Math.round(R * .12)), ref = Math.max(.02, percentile(top, .85)), loc = smooth(f, Math.round(R * .2)), add = [];
    const ctr = fx.center.view(), voxAt = (t) => { const i = clampInt(Math.round(t * R), 0, n - 1), c = ctr[clampInt(Math.round(t * fx.pitchRate), 0, ctr.length - 1)] / 255; return clamp01(sep.act[i] * 1.5) * (.45 + .55 * c); };
    for (const e of ev) { let m = 0; const i = Math.round(e.t * R); for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, i + 4); k++) if (f[k] > m) m = f[k]; e.vox = Math.min(1.2, m / ref) * voxAt(e.t + .05); }
    for (let i = 3; i < n - 3; i++) {
      const v = f[i]; if (v < ref * .42 || v < loc[i] * 1.5 || v <= f[i - 1] || v < f[i + 1] || v < f[i - 2] || v < f[i + 2] || v < f[i - 3] || v < f[i + 3]) continue; const t = i / R, act = voxAt(t + .05); if (act < .3) continue;
      const j = lowerBound(ev, t - .06, e => e.t); let close = false; for (let k = j; k < ev.length && ev[k].t < t + .05; k++) close = true; if (close) continue;
      const g = new Float32Array(GROUPS); g[2] = g[3] = .6; const r = refineOnset(fx, t, g, .04, .03); add.push({ t: r.t, conf: r.conf * .6, str: Math.min(1, v / ref) * .8 * strRef, g, f: i * 2, vox: Math.min(1.1, v / ref) * act, loop: 0, soft: true });
    }
    if (add.length) { ev = ev.concat(add).sort((a, b) => a.t - b.t); const keep = []; for (const e of ev) { const p = keep[keep.length - 1]; if (p && e.t - p.t < .045 && (e.soft || p.soft)) { if (p.soft && !e.soft) { e.vox = Math.max(e.vox, p.vox); keep[keep.length - 1] = e; } else p.vox = Math.max(p.vox, e.vox); } else keep.push(e); } ev = keep; for (let i = 0; i < ev.length; i++) if (ev[i].soft) { describe(fx, ev[i], ev[i + 1]?.t ?? 1e9); ev[i].str /= strRef; } scoreDrums(ev, drumRefs); }
    // share of the attack that the repeating backing accounts for
    for (const e of ev) { const a = clampInt(Math.round((e.t - .035) * R), 0, nS - 1), z = clampInt(Math.round((e.t + .03) * R), 0, nS - 1); let s = 0, b = 0; for (let k = 2; k < B; k++) { const x = sp[z * B + k] - sp[a * B + k]; if (x <= 0) continue; const y = bg[z * B + k] - bg[a * B + k]; s += x; b += Math.max(0, Math.min(x, y)); } e.loop = s > 0 ? b / s : 0; }
  } else for (const e of ev) { e.vox = 0; e.loop = 1; }
  settlePitches(ev);
  const BP = fx.pitchRate, bs = fx.bassSal, bAt = (t) => bs.a[clampInt(Math.round(t * BP), 0, bs.n - 1)] || 0;
  for (const e of ev) {
    // a kick alone dies within ~120 ms; a bass note keeps its low partial
    const rest = bAt(e.t + .19) - Math.max(bAt(e.t + .07), bAt(e.t + .1)), ring = clamp01(1 + (rest + .1) / .45); e.ring = ring;
    const tonal = e.tonal * Math.min(1.2, .35 + .75 * e.str); e.w = [tonal * (.55 + .45 * e.loop) * (1 - .35 * Math.min(1, e.vox)), Math.min(1.1, e.vox) * (e.vox > .25 ? 1 : .5), e.bass * Math.min(1.1, .3 + .55 * e.str + .4 * e.kick) * (e.soft ? .3 : 1) * (.45 + .55 * ring), Math.max(e.kick, e.snare * 1.1, e.hat * .42)];
  }
  // voices compete on equal terms: each is measured against its own typical strong hit, within reason
  const FL = [.5, .6, .85, .9]; for (let v = 0; v < 4; v++) { const x = ev.map(e => e.w[v]).filter(q => q > .2), k = 1 / Math.max(FL[v], x.length > 8 ? percentile(Float32Array.from(x), .85) : 1); for (const e of ev) e.w[v] = Math.min(1.2, e.w[v] * k); }
  return ev;
}

/** Viterbi over each event's strongest pitch candidates: prefers strong salience growth, small leaps, and returning to pitches just heard. */
function settlePitches(ev) {
  const K = 4; let prev = null, back = []; const all = ev.filter(e => e.tonal > .12 && e.inc);
  const cands = all.map(e => { const c = []; for (let s = 1; s < PITCH_N - 1; s++) { const v = e.inc[s]; if (v > 5 && v >= e.inc[s - 1] && v > e.inc[s + 1]) c.push([v * (s < 6 ? .75 : s > 40 ? .85 : 1), PITCH_LO + s]); } c.sort((a, b) => b[0] - a[0]); if (!c.length) c.push([1, e.pitch || 60]); c.length = Math.min(K, c.length); const m = c[0][0]; for (const x of c) x[0] /= m; return c; });
  all.forEach((e, i) => { const c = cands[i], sc = c.map(x => x[0] * 1.4), bk = c.map(() => 0); if (prev) { const dt = e.t - all[i - 1].t, k = Math.exp(-dt / .8); for (let a = 0; a < c.length; a++) { let bv = -1e9; for (let b = 0; b < prev.sc.length; b++) { const d = Math.abs(c[a][1] - cands[i - 1][b][1]), v = prev.sc[b] - k * (d === 0 ? 0 : d <= 4 ? .12 : d <= 7 ? .22 : d === 12 ? .55 : .3 + d * .025); if (v > bv) { bv = v; bk[a] = b; } } sc[a] += bv; } } prev = { sc }; back.push(bk); });
  if (!all.length) return; let q = prev.sc.indexOf(Math.max(...prev.sc)); for (let i = all.length - 1; i >= 0; i--) { all[i].pitch = cands[i][q][1]; q = back[i][q]; }
}

/** When does the sound that started with e stop? voice: RIFF|VOX|BASS. Returns an end time (>= e.t). */
export function holdEnd(fx, e, voice, limit) {
  const P = fx.pitchRate, t1 = Math.min(limit, e.t + 8);
  if (voice === BASS) { const n = fx.bassPitch.n, i0 = Math.round((e.t + .09) * P); let ref = 0; for (let i = i0; i < Math.min(n, i0 + 4); i++) ref = Math.max(ref, fx.bassSal.a[i]); let bad = 0, i = i0; for (; i < n && i / P < t1; i++) { const off = fx.bassSal.a[i] < ref - .38 || (e.bpitch && Math.abs(fx.bassPitch.a[i] - e.bpitch) > .9); bad = off ? bad + 1 : 0; if (bad >= 4) break; } return Math.max(e.t, (i - bad) / P); }
  if (!e.pitch) return e.t; const s = clampInt(e.pitch - PITCH_LO, 1, PITCH_N - 2), n = fx.sal.n / PITCH_N, sal = fx.sal.a, i0 = Math.round((e.t + .05) * P), lv = (i) => { const o = i * PITCH_N + s; return Math.max(sal[o - 1], sal[o], sal[o + 1]); }; let ref = 0; for (let i = i0; i < Math.min(n, i0 + 6); i++) ref = Math.max(ref, lv(i)); if (ref < 14) return e.t;
  let bad = 0, i = i0; for (; i < n && i / P < t1; i++) { bad = lv(i) < ref * .5 ? bad + 1 : 0; if (bad >= 4) break; } return Math.max(e.t, (i - bad) / P);
}

/** Fast even repetitions of a hat or snare (faster than the song's 16ths, or a snare build): [{t,end,n,dt,kind}]. */
export function findRolls(events, grid) {
  const out = [], beat = 60 / grid.bpm, s16 = beat / 4; const hit = events.filter(e => (e.hat > .22 || e.snare > .25) && !e.soft); let i = 0;
  while (i < hit.length - 4) {
    let j = i + 1; const d0 = hit[j].t - hit[i].t; if (d0 > .135 || d0 < .028) { i++; continue; }
    let sum = d0; while (j + 1 < hit.length) { const d = hit[j + 1].t - hit[j].t, m = sum / (j - i); if (Math.abs(d - m) > Math.max(.012, m * .2)) break; sum += d; j++; }
    const n = j - i + 1, dt = sum / (n - 1), run = hit.slice(i, j + 1), sn = run.reduce((a, e) => a + (e.snare > e.hat ? 1 : 0), 0) / n; const fast = dt < s16 * .8 && dt < .1, build = sn > .7 && dt < .126 && n >= 8;
    const steady = run.every(e => e.tonal < .75 || e.hat + e.snare > .6); if (((fast && n >= 5) || build) && steady) { out.push({ t: hit[i].t, end: hit[j].t + dt * .6, n, dt, kind: sn > .5 ? 'snare' : 'hat' }); i = j + 1; } else i = Math.max(i + 1, j - 1);
  }
  return out.filter(r => r.end - r.t >= .26);
}
