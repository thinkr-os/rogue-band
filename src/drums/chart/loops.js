import { B, F, H, K, P, S, T, TPB, VOICES, X } from './listen.js';
/**
 * Produced music repeats itself, and a drummer hears that. Bars that sound the same are put in a group; the group then outvotes single bars: what was
 * missed once under a vocal is added, what appeared once out of nowhere is dropped. A fill, which is loud and sure of itself, stays.
 */
const W = [1.2, 1.3, .45, .8, .8, .3, .4, .35], RES = 3;
// found by spoiling the known scores of the demo songs with 10% missed and 10% imagined strokes: rare = share below which a stroke is doubted, sure = unless the ears were this certain, add = share from which a missing one is expected
const RARE = .34, SURE = .9, ADD = .55;
export function groupBars(moments, bars, { reach = 64, like = .8, upTo = Infinity } = {}) {
  const at = bars.map(() => []); for (const m of moments) at[m.bar]?.push(m);
  const size = (b) => Math.ceil(Math.max(1, bars[b].n) * TPB / RES) + 1, vec = bars.map((_, b) => { const n = size(b), v = new Float32Array(n * VOICES); let s = 1e-6; for (const m of at[b]) { const i = Math.max(0, Math.min(n - 1, Math.round(m.tick / RES))); for (let q = 0; q < VOICES; q++) { const w = m.w[q] * W[q] * (.6 + .4 * m.v[q]); if (!w) continue; v[i * VOICES + q] += w; if (i) v[(i - 1) * VOICES + q] += w * .3; if (i + 1 < n) v[(i + 1) * VOICES + q] += w * .3; } } for (const x of v) s += x * x; return { v, s: Math.sqrt(s) }; });
  const groups = [], of = new Int32Array(bars.length).fill(-1);
  for (let b = 0; b < bars.length; b++) {
    if (bars[b].t1 > upTo + .02) {   // live: this bar is still being heard. Its beginning is compared with the beginnings of the others
      const cut = Math.floor((upTo - bars[b].t0) / (bars[b].t1 - bars[b].t0) * bars[b].n * TPB / RES) * VOICES; if (cut < 6 * VOICES) continue; const v = vec[b].v; let vv = 1e-6; for (let i = 0; i < cut; i++) vv += v[i] * v[i]; if (vv < .2) continue; let best = -1, bv = like;
      for (let g = groups.length - 1; g >= 0; g--) { const G = groups[g]; if (G.n !== bars[b].n || !G.s) continue; let d = 0, s = 1e-6; for (let i = 0; i < cut; i++) { d += v[i] * G.c[i]; s += G.c[i] * G.c[i]; } d /= Math.sqrt(vv * s); if (d > bv) { bv = d; best = g; } } if (best >= 0) { (groups[best].part ??= []).push(b); of[b] = best; } continue;
    }
    let best = -1, bv = like; if (vec[b].s > .3) for (let g = groups.length - 1; g >= 0; g--) { const G = groups[g]; if (G.n !== bars[b].n || b - G.m.at(-1) > reach || !G.s) continue; let d = 0; const v = vec[b].v; for (let i = 0; i < v.length; i++) d += v[i] * G.c[i]; d /= vec[b].s * G.s; if (d > bv) { bv = d; best = g; } }
    if (best < 0) { groups.push({ m: [b], n: bars[b].n, c: Float32Array.from(vec[b].v), s: vec[b].s > .3 ? vec[b].s : 0 }); of[b] = groups.length - 1; continue; }
    const G = groups[best]; G.m.push(b); of[b] = best; let s = 1e-6; for (let i = 0; i < G.c.length; i++) { G.c[i] += vec[b].v[i]; s += G.c[i] * G.c[i]; } G.s = Math.sqrt(s);
  }
  return { groups, of, at };
}

/**
 * Lets the groups vote. ask(t, voice) = how sure the ears were at a time where nothing was picked (0..1), or null when the hits are known to be exact.
 * Returns the moments with .freq[voice] = share of the matching bars that have this sound here.
 */
export function vote(moments, bars, time, ask, { from = -1, upTo = Infinity } = {}) {
  const g = groupBars(moments, bars, { upTo }), { groups, of, at } = g, extra = [];
  for (const m of moments) { m.freq = m.w.map(w => w > 0 ? 1 : 0); m.n = 1; }   // a bar on its own, or one that has only just begun, is its own measure
  for (const G of groups) {
    const n = G.m.length, sum = new Map(); for (const b of G.m) for (const m of at[b]) { const s = sum.get(m.tick) || sum.set(m.tick, { c: new Float32Array(VOICES), v: new Float32Array(VOICES), open: 0, ride: 0, clap: 0 }).get(m.tick); for (let q = 0; q < VOICES; q++) if (m.w[q] > 0) { s.c[q]++; s.v[q] += m.v[q]; } s.open += m.open; s.ride += m.ride; s.clap += m.clap; }
    G.sum = sum; for (const b of G.m) for (const m of at[b]) { const s = sum.get(m.tick), a = sum.get(m.tick - 1), z = sum.get(m.tick + 1); m.freq = s.c.map((c, q) => Math.min(1, (c + (a?.c[q] || 0) + (z?.c[q] || 0)) / n)); m.n = n; }
    for (const b of G.part || []) for (const m of at[b]) { const s = sum.get(m.tick), a = sum.get(m.tick - 1), z = sum.get(m.tick + 1); m.freq = m.w.map((w, q) => Math.min(1, ((s?.c[q] || 0) + (a?.c[q] || 0) + (z?.c[q] || 0) + (w > 0 ? 1 : 0)) / (n + 1))); m.n = n + 1; }
    if (!ask || n < 3) continue;
    for (const b of G.part ? [...G.m, ...G.part] : G.m) {
      const have = new Map(at[b].map(m => [m.tick, m]));
      // a fill is several new strokes close together towards the end of the bar: from there on nothing is taken away
      const half = bars[b].n * TPB / 2 - 1, fresh = at[b].filter(m => m.tick >= half && [S, T, F].some(q => m.w[q] >= .5 && m.freq[q] < RARE)), fill = fresh.length >= 3 ? fresh[0].tick : Infinity;
      if (n >= 4) for (const m of at[b]) if (m.tick < fill) for (let q = 0; q < VOICES; q++) if (m.w[q] && m.freq[q] < RARE && m.w[q] < (q === X ? .55 : SURE)) { m.w[q] = 0; m.v[q] = 0; }
      for (const [tick, s] of sum) for (let q = 0; q < VOICES; q++) {
        if (s.c[q] / n < ADD || q === X || tick >= fill || q === P || q === B) continue; const near = have.get(tick) || have.get(tick - 1) || have.get(tick + 1); if (near?.w[q]) continue; const t = near ? near.t : time(bars[b].b0 * TPB + tick); if (t <= from) continue;
        const heard = ask(t, q), share = s.c[q] / n; if (heard < .3 - .28 * share) continue; const v = s.v[q] / s.c[q] * .92;
        if (near) { near.w[q] = .5; near.v[q] = v; near.freq[q] = share; } else { const m = { t, k: bars[b].b0 * TPB + tick, bar: b, tick, w: new Float32Array(VOICES), v: new Float32Array(VOICES), open: 0, ride: 0, clap: 0, roll: 0, freq: s.c.map(c => c / n), n }; m.w[q] = .5; m.v[q] = v; if (q === H) { m.open = s.open / n; m.ride = s.ride / n; } if (q === S) m.clap = s.clap / n; have.set(tick, m); extra.push(m); }
      }
    }
  }
  const all = moments.concat(extra).filter(m => m.w.some(w => w > 0)).sort((a, b) => a.t - b.t), out = []; for (const m of all) { const p = out.at(-1); if (p && m.t - p.t < .034) { for (let q = 0; q < VOICES; q++) if (m.w[q] > p.w[q]) { p.w[q] = m.w[q]; p.v[q] = m.v[q]; p.freq[q] = m.freq[q]; } p.open = Math.max(p.open, m.open); p.ride = Math.max(p.ride, m.ride); } else out.push(m); }
  return { moments: out, groups, of };
}
