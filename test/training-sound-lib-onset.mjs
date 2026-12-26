/** Where a new note starts near sample `at`: the point where the energy of the slope jumps most against the moment before. -1 if nothing does. */
export function onset(x, at, back = 480, fwd = 960) {
  const W = 96, H = 24, a = Math.max(W + 1, at - back), e = (i) => { let s = 0; for (let j = Math.max(1, i); j < i + W; j++) { const d = (x[j] || 0) - (x[j - 1] || 0); s += d * d; } return Math.sqrt(s / W); }; let pk = 0, best = 0, where = -1; const p = []; for (let i = a; i < at + fwd; i += H) p.push(e(i)); pk = Math.max(...p); if (pk < 1e-3) return -1;
  for (let k = 0; k < p.length; k++) { const i = a + k * H, was = e(i - W) + pk * .04, s = p[k] / was * Math.sqrt(p[k] / pk); if (s > best) { best = s; where = i; } } if (best < 1.5) return -1; for (let j = where; j < where + W; j++) if (Math.abs(x[j] - x[j - 1]) > e(where) * .5) return j; return where;
}
