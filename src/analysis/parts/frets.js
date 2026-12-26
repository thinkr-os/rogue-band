/**
 * Pitches to frets the way a hand-made chart does it: inside a bar the neck is cut into lanes at fixed pitches, so the same pitch is always the same
 * fret and up is always up; the cuts are chosen so that steps that follow each other land on different frets and wide leaps look wide. Bars that are
 * the same music share one cut, and neighbouring bars agree on the pitches they share, unless the melody has moved out of reach.
 */
const want = (d, nL) => { const a = d < 0 ? -d : d; return (a <= 2 ? 1 : a <= 4 ? 1.35 : a <= 7 ? 1.9 : a <= 11 ? 2.6 : 3.4) * (nL - 1) / 4 + (nL < 5 ? .15 : 0); };
/** cost of playing pitch p2 on l2 after p1 on l1, dt seconds later */
export function step(p1, l1, p2, l2, dt, nL) {
  const d = p2 - p1, j = l2 - l1, near = dt > 1.6 ? .45 : dt > .8 ? .75 : 1; if (d === 0) return j ? 2.6 * near : 0; if (j === 0) return near * (Math.abs(d) >= 5 ? 1.9 : 1.35);
  if ((d > 0) !== (j > 0)) return 3 * near; const w = want(d, nL), a = Math.abs(j), e = a - w; return near * .24 * e * e + (dt < .135 && a > 2 ? .9 : dt < .2 && a > 3 ? .5 : 0);
}
const laneAt = (cuts, p) => { let l = 0; while (l < cuts.length && p >= cuts[l]) l++; return l; };

/**
 * bars: [{ g, notes: [{ p, ch, dt (seconds into the bar), w }], len }] in playing order; bars with the same g are the same music and get the same frets.
 * p 0 = no pitch. Returns Map g -> { cuts, lane(p) }.
 */
export function cutNeck(bars, nL, { keep = 28, rounds = 5, reach = 2.5 } = {}) {
  const G = new Map(), seq = [];
  for (const b of bars) { let g = G.get(b.g); if (!g) { g = { id: b.g, n: 0, notes: b.notes.filter(x => x.p), next: new Map(), prev: new Map() }; G.set(b.g, g); } g.n++; seq.push(g); }
  // where a pitch lies in everything this part plays: low riffs live on the left of the neck, solos on the right
  const every = bars.flatMap(b => b.notes.map(x => x.p)).filter(Boolean).sort((a, b) => a - b), place = (p) => { let lo = 0, hi = every.length; while (lo < hi) { const m = (lo + hi) >> 1; if (every[m] < p) lo = m + 1; else hi = m; } const a = lo; hi = every.length; while (lo < hi) { const m = (lo + hi) >> 1; if (every[m] <= p) lo = m + 1; else hi = m; } return a / Math.max(1, every.length - (lo - a)); };
  for (const g of G.values()) candidates(g, nL, keep, place);
  // who follows whom, how often, and how long after
  let last = null, lastEnd = 0; bars.forEach((b, i) => { const g = seq[i]; if (!g.notes.length) return; const t = b.t0 + g.notes[0].dt; if (last && t - lastEnd < reach) { const k = last.next.get(g) ?? { n: 0, dt: 0 }; k.n++; k.dt = t - lastEnd; last.next.set(g, k); g.prev.set(last, k); } last = g; lastEnd = b.t0 + g.notes.at(-1).dt; });
  const all = [...G.values()].filter(g => g.notes.length), join = (a, ca, b, cb, dt) => {
    const x = a.notes.at(-1).p, y = b.notes[0].p; let c = step(x, laneAt(ca, x), y, laneAt(cb, y), dt, nL); let s = 0, n = 0; for (const p of a.ps) if (b.set.has(p)) { const d = Math.abs(laneAt(ca, p) - laneAt(cb, p)); s += d ? .5 + .35 * d : 0; n++; } if (n) c += s / Math.sqrt(n) * 1.3; return c;
  };
  for (const g of all) g.cut = g.c[0];
  for (let r = 0; r < rounds; r++) { let moved = false; for (const g of all) { let best = g.cut, bv = 1e9; for (const c of g.c) { let v = c.v * g.n; for (const [o, k] of g.next) v += k.n * join(g, c.cuts, o, o === g ? c.cuts : o.cut.cuts, k.dt); for (const [o, k] of g.prev) if (o !== g) v += k.n * join(o, o.cut.cuts, g, c.cuts, k.dt); if (v < bv - 1e-9) { bv = v; best = c; } } if (best !== g.cut) { g.cut = best; moved = true; } } if (!moved) break; }
  const out = new Map(); for (const g of G.values()) out.set(g.id, { cuts: g.cut?.cuts ?? null, flat: (g.ps?.length ?? 0) < 2, lane: (p) => g.cut && p ? laneAt(g.cut.cuts, p) : -1 }); return out;
}
/** The best ways to cut the neck for one bar of notes, taken alone. */
function candidates(g, nL, keep, place) {
  const N = g.notes, ps = g.ps = [...new Set(N.map(x => x.p))].sort((a, b) => a - b); g.set = new Set(ps); if (!ps.length) { g.c = []; return; }
  const K = ps.length, idx = new Map(ps.map((p, i) => [p, i])), pair = new Map(); for (let i = 1; i < N.length; i++) { const k = idx.get(N[i - 1].p) * 64 + idx.get(N[i].p), dt = N[i].dt - N[i - 1].dt, o = pair.get(k); if (o) { o.n++; o.dt = Math.min(o.dt, dt); } else pair.set(k, { a: N[i - 1].p, b: N[i].p, i: idx.get(N[i - 1].p), j: idx.get(N[i].p), n: 1, dt }); }
  const P = [...pair.values()], ch = new Float32Array(K), cnt = new Float32Array(K); for (const x of N) { cnt[idx.get(x.p)]++; if (x.ch) ch[idx.get(x.p)]++; } const mid = (ps[0] + ps[K - 1]) / 2, span = Math.max(1, ps[K - 1] - ps[0]), lanes = new Uint8Array(K), all = [], wide = Math.min(1, .35 + span / 14), home = ps.map(p => .43 * (.5 + (K > 1 ? (p - mid) / span : 0) * wide) + .42 * place(p));
  const score = () => { let v = 0; for (const q of P) v += Math.min(4, q.n) ** .7 * step(q.a, lanes[q.i], q.b, lanes[q.j], q.dt, nL); for (let i = 0; i < K; i++) { const d = lanes[i] - home[i] * (nL - 1); v += .05 * d * d * Math.min(3, cnt[i]) + (ch[i] && lanes[i] === nL - 1 ? .7 * Math.min(3, ch[i]) : 0) + (lanes[i] === 4 ? .04 * cnt[i] : 0); } return v; };
  // non-decreasing lanes over the sorted pitches; long scales are thinned to what can be told apart
  const go = (i, from) => { if (i === K) { all.push({ v: score(), l: lanes.slice() }); return; } for (let l = from; l < nL; l++) { if (i && l - lanes[i - 1] > 3) break; lanes[i] = l; go(i + 1, l); } };
  if (K <= 9) go(0, 0); else { // many pitches: choose the borders on a coarse scale first, then polish
    const B = 9, block = ps.map((_, i) => Math.floor(i * B / K)), bl = new Uint8Array(B), rec = (i, from) => { if (i === B) { for (let k = 0; k < K; k++) lanes[k] = bl[block[k]]; all.push({ v: score(), l: lanes.slice() }); return; } for (let l = from; l < nL; l++) { if (i && l - bl[i - 1] > 2) break; bl[i] = l; rec(i + 1, l); } }; rec(0, 0); all.sort((a, b) => a.v - b.v); all.length = Math.min(all.length, 12); for (const c of all) for (let r = 0; r < 3; r++) for (let i = 0; i < K; i++) for (const d of [-1, 1]) { const x = c.l[i] + d; if (x < 0 || x >= nL || (i && c.l[i - 1] > x) || (i + 1 < K && c.l[i + 1] < x)) continue; lanes.set(c.l); lanes[i] = x; const v = score(); if (v < c.v) { c.v = v; c.l = lanes.slice(); } } }
  all.sort((a, b) => a.v - b.v); g.c = all.slice(0, keep).map(({ v, l }) => { const cuts = []; for (let q = 1; q < nL; q++) { let i = 0; while (i < K && l[i] < q) i++; cuts.push(i === K ? 999 : i === 0 ? -1 : Math.ceil((ps[i - 1] + ps[i]) / 2 + .01)); } return { v, cuts }; });
}
