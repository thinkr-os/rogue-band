import { bisectL, clampInt } from './dsp.js';
/** Ticks per beat: divisible by 16ths, 32nds, triplets and sextuplets. */
export const TPB = 24;

/** Places events on the beat grid. Adds bar, tick (within bar) and beat position. Events before beat 0 or after the end are extrapolated. */
export function locate(events, grid, bars) {
  const b = grid.beats, n = b.length; let bi = 0;
  for (const e of events) { let i = clampInt(bisectL(b, e.t + 1e-6), 0, n - 2); const len = b[i + 1] - b[i]; e.pos = i + (e.t - b[i]) / len; if (e.pos >= n) e.pos = n - 1e-3; }
  const start = bars.map(q => q.b0);
  for (const e of events) { let k = Math.round(e.pos * TPB); while (bi > 0 && start[bi] * TPB > k) bi--; while (bi + 1 < bars.length && start[bi + 1] * TPB <= k) bi++; e.bar = bi; e.beatI = Math.floor(e.pos); }
}

/**
 * Chooses the subdivision per beat (straight 16ths, triplets, or 32nds) from the onsets themselves, with inertia over neighbouring beats,
 * and learns the groove: where this song really puts each 16th (swing, laid-back snares). Sets e.k (absolute tick) and e.gt (time to use).
 */
export function quantise(events, grid, bars, { free = false } = {}) {
  const b = grid.beats, nb = b.length, len = (i) => { const j = clampInt(i, 0, nb - 2); return b[j + 1] - b[j]; }, T = 60 / grid.bpm;
  const time = (k) => { const i = clampInt(Math.floor(k / TPB), 0, nb - 1), f = k / TPB - i; return b[i] + f * len(i); };
  if (free) { for (const e of events) { e.k = Math.round(e.pos * TPB); e.gt = e.t; e.on = 0; } return { time, swing: 0, triplet: 0 }; }
  // swing: common offset of the odd 16ths, triplet or straight
  const h = [], hw = []; for (const e of events) { const f = e.pos - Math.floor(e.pos), x = f % .5; if (x > .19 && x < .4 && e.w0 > .25) { h.push(x); hw.push(e.w0); } }
  const med = wmed(h, hw), near = h.reduce((a, x, i) => a + (Math.abs(x - med) < .03 ? hw[i] : 0), 0) / (hw.reduce((a, x) => a + x, 0) || 1), sw = h.length > 12 && near > .55 ? med - .25 : 0;
  const G = [Array.from({ length: 5 }, (_, i) => [i * 6, i / 4 + (i % 2 ? sw : 0)]), [[0, 0], [8, 1 / 3], [16, 2 / 3], [24, 1]], Array.from({ length: 9 }, (_, i) => [i * 3, i / 8]), Array.from({ length: 7 }, (_, i) => [i * 4, i / 6])], PEN = [0, .05, .16, .2];
  const byBeat = Array.from({ length: nb + 1 }, () => []); for (const e of events) byBeat[clampInt(e.beatI, 0, nb)].push(e);
  const cost = byBeat.map(l => G.map((g, q) => { let c = 0; for (const e of l) { const f = e.pos - Math.floor(e.pos); let m = 1; for (const [, x] of g) m = Math.min(m, Math.abs(f - x)); m *= T; c += Math.min(1, (m / .032) ** 2) * (e.w0 + .15); } return c + PEN[q] * (l.length ? 1 : .2); }));
  // triplets are a property of a passage, not of a stray late note: over +-8 beats they must explain the off-beat onsets better than 16ths do
  const lead = cost.map((c, i) => byBeat[i].some(e => { const f = e.pos - Math.floor(e.pos); return f > .12 && f < .88 && Math.abs(f - .5) > .08; }) ? Math.max(-1, Math.min(1, Math.min(c[0], c[2]) - Math.min(c[1], c[3]))) : 0);
  for (let i = 0, s = 0, n = 0; i <= nb; i++) { s = n = 0; for (let k = Math.max(0, i - 8); k <= Math.min(nb, i + 8); k++) if (lead[k]) { s += lead[k]; n++; } const p = n ? Math.max(0, .45 - 1.6 * s / n) : .45; cost[i][1] += p; cost[i][3] += p; }
  let C = [0, .3, .3, .5], bk = []; for (let i = 0; i <= nb; i++) { const N = [], k = []; for (let q = 0; q < 4; q++) { let v = 1e9, w = 0; for (let p = 0; p < 4; p++) { const x = C[p] + (p === q ? 0 : (p === 1) !== (q === 1) ? .28 : .1); if (x < v) { v = x; w = p; } } N.push(v + cost[i][q]); k.push(w); } C = N; bk.push(k); }
  const fam = new Uint8Array(nb + 1); let q = C.indexOf(Math.min(...C)); for (let i = nb; i >= 0; i--) { fam[i] = q; q = bk[i][q]; }
  for (const e of events) { const i = clampInt(e.beatI, 0, nb), f = e.pos - Math.floor(e.pos); let m = 9, t = 0, x0 = 0; for (const [k, x] of G[fam[i]]) if (Math.abs(f - x) < m) { m = Math.abs(f - x); t = k; x0 = x; } e.k = Math.floor(e.pos) * TPB + t; e.ideal = b[clampInt(Math.floor(e.pos), 0, nb - 1)] + x0 * len(Math.floor(e.pos)); e.dev = e.t - e.ideal; }
  // groove template per bar position (16 slots, straight beats only)
  const slot = (e) => { const k = e.k - bars[e.bar].b0 * TPB; return k >= 0 && k < 96 && k % 6 === 0 ? k / 6 : -1; }, obs = Array.from({ length: 16 }, () => [[], []]); for (const e of events) { const s = slot(e); if (s >= 0 && Math.abs(e.dev) < .035 && e.conf > .4 && !e.soft) { obs[s][0].push(e.dev); obs[s][1].push(e.w0); } }
  const off = obs.map(([d, w]) => { if (d.length < 6) return 0; const m = wmed(d, w), spread = wmed(d.map(x => Math.abs(x - m)), w); return spread < .009 ? m : 0; });
  for (const e of events) {
    const s = slot(e), g = e.ideal + (s >= 0 ? off[s] : 0), d = Math.abs(e.t - g), tol = e.soft ? .04 : e.conf > .6 ? .014 : .024;
    e.gt = d <= tol ? g : e.t; e.on = d < .02 ? 1 : d < .035 ? .6 : 0;
    // a confident onset in between: stay on the sound but lean towards the grid
    if (d > tol && d < .03 && !e.soft) e.gt = e.t + (g - e.t) * .3;
  }
  let tri = 0; for (const f of fam) tri += f === 1 || f === 3 ? 1 : 0; return { time, swing: sw, triplet: tri / (nb + 1), off, fam };
}
function wmed(v, w) { if (!v.length) return 0; const ix = v.map((_, i) => i).sort((a, b) => v[a] - v[b]); let t = 0; for (const x of w) t += x; let c = 0; for (const i of ix) { c += w[i]; if (c >= t / 2) return v[i]; } return v[ix[ix.length - 1]]; }
