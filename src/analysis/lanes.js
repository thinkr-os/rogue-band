/** Hand movement: turns a run of notes with a wished-for height into frets that are consistent, follow the contour and are comfortable. */
const RUN = 6;
/**
 * notes: [{x: wished lane 0..n-1, wx: how strongly, p: pitch or 0, t: seconds}] sorted by t. ctx: {lane,t,p} of the note before, or null.
 * Dynamic programme over (lane, how often that lane has just been repeated).
 */
export function assignLanes(notes, nL, ctx = null) {
  const n = notes.length; if (!n) return []; const S = nL * RUN, INF = 1e9; let C = new Float64Array(S).fill(INF); const back = [];
  const unary = (q, l) => q.wx * (l - q.x) * (l - q.x) + (nL === 5 && l === 4 ? .12 : 0);
  const trans = (a, l1, run, b, l2) => {
    const dt = b.t - a.t, d = l2 > l1 ? l2 - l1 : l1 - l2, sp = dt < .13 ? 3 : dt < .2 ? 1.8 : dt < .36 ? 1 : .3, pitched = a.p && b.p, dp = pitched ? b.p - a.p : 0; let c = d < 2 ? 0 : d === 2 ? .12 * sp : d === 3 ? .5 * sp : 1.1 * sp; if (dt < .13 && d > 2) c += 3;
    if (d === 0) { if (pitched) c += dp === 0 ? -.3 + Math.max(0, run - 3) * .45 : dt < 1.2 ? 1.1 : .3; else c += (dt < .35 ? .5 : .2) + run * (dt < .35 ? .45 : .15); }
    else if (pitched && dt < 1.2) { if (dp === 0) c += .8; else if ((dp > 0) !== (l2 > l1)) c += .75; }
    return c;
  };
  for (let l = 0; l < nL; l++) { const u = unary(notes[0], l); if (ctx && notes[0].t - ctx.t < 2) C[l * RUN] = u + trans(ctx, ctx.lane, 0, notes[0], l) * .7; else C[l * RUN] = u; }
  for (let i = 1; i < n; i++) {
    const N = new Float64Array(S).fill(INF), bk = new Int16Array(S); for (let l2 = 0; l2 < nL; l2++) { const u = unary(notes[i], l2); for (let l1 = 0; l1 < nL; l1++) for (let r = 0; r < RUN; r++) { const s = l1 * RUN + r; if (C[s] >= INF) continue; const r2 = l1 === l2 ? Math.min(RUN - 1, r + 1) : 0, v = C[s] + u + trans(notes[i - 1], l1, r, notes[i], l2), k = l2 * RUN + r2; if (v < N[k]) { N[k] = v; bk[k] = s; } } } C = N; back.push(bk);
  }
  let s = 0; for (let k = 1; k < S; k++) if (C[k] < C[s]) s = k; const out = new Array(n); for (let i = n - 1; i >= 0; i--) { out[i] = Math.floor(s / RUN); if (i) s = back[i - 1][s]; } return out;
}

/** Maps pitches to 0..1 by a blend of rank and distance, so that a part uses the whole neck but keeps its shape. Returns fn(pitch) or null when the part is flat. */
export function pitchMap(ps, ws) {
  const m = new Map(); let tot = 0; for (let i = 0; i < ps.length; i++) if (ps[i]) { m.set(ps[i], (m.get(ps[i]) || 0) + ws[i]); tot += ws[i]; } if (m.size < 2) return null;
  const k = [...m.keys()].sort((a, b) => a - b); let c = 0; const cdf = new Map(); for (const p of k) { cdf.set(p, (c + m.get(p) / 2) / tot); c += m.get(p); }
  const q = (f) => { let a = 0; for (const p of k) { a += m.get(p); if (a >= f * tot) return p; } return k[k.length - 1]; }, lo = q(.06), hi = q(.94); if (hi - lo < 2) return null;
  const r0 = cdf.get(k[0]), r1 = cdf.get(k[k.length - 1]), narrow = Math.min(1, (hi - lo) / 7); return (p) => { let r = cdf.get(p); if (r === undefined) { let a = k[0]; for (const x of k) if (Math.abs(x - p) < Math.abs(a - p)) a = x; r = cdf.get(a); } const x = .55 * (r - r0) / (r1 - r0 || 1) + .45 * Math.max(0, Math.min(1, (p - lo) / (hi - lo))); return .5 + (x - .5) * (.55 + .45 * narrow); };
}

const C2 = (l, d, nL) => l + d < nL ? (1 << l) | (1 << (l + d)) : (1 << l) | (1 << (l - d));
/** Fret mask for a chord rooted at lane l. size 2|3; flavour picks the shape so that the same harmony always gets the same hand. */
export function chordMask(l, size, flavour, nL) {
  if (size === 3 && nL >= 4) { const b = Math.min(l, nL - 3); return flavour % 3 === 0 && b + 3 < nL ? (1 << b) | (1 << (b + 1)) | (1 << (b + 3)) : 7 << b; }
  return C2(l, nL > 3 && flavour % 2 ? 2 : 1, nL);
}
export const laneOf = (mask) => mask ? 31 - Math.clz32(mask & -mask) : -1;
export const popc = (m) => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
