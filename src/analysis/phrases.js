import { lowerBound, percentile } from './dsp.js';
import { popc, laneOf } from './lanes.js';

/** Star phrases: one to two bars of the most rewarding material roughly every 20-30 s, never overlapping, playable on every difficulty. */
export function choosePhrases(bars, notes, sections, duration) {
  const X = notes.expert, ts = X.map(n => n.t), md = notes.medium.map(n => n.t), bg = notes.beginner.map(n => n.t), cnt = (a, t0, t1) => lowerBound(a, t1) - lowerBound(a, t0), out = [], cand = [];
  for (let i = 0; i < bars.length; i++) for (const L of [1, 2, 3]) {
    if (i + L > bars.length) break; const t0 = bars[i].t0 - .03, t1 = Math.min(duration, bars[i + L - 1].t1) - .06, len = t1 - t0; if (len < 2 || len > 6.6) continue; const n = cnt(ts, t0, t1), m = cnt(md, t0, t1), b = cnt(bg, t0, t1); if (n < 5 || m < 3 || b < 1) continue;
    let chord = 0, sus = 0, move = 0, a = lowerBound(ts, t0); const s = sections.find(q => t0 + .1 < q.end) || sections.at(-1); for (let k = a; k < a + n; k++) { chord += popc(X[k].lanes) > 1 ? 1 : 0; sus += Math.min(1.5, X[k].dur); if (k > a) move += X[k].lanes !== X[k - 1].lanes ? 1 : 0; }
    const kind = { solo: .5, drop: .35, chorus: .3, build: .15, verse: .1, breakdown: .1, intro: 0, outro: 0 }[s.kind] ?? 0; const v = Math.min(1, n / len / 5) * .7 + Math.min(1, sus / 2) * .5 + Math.min(1, chord / 3) * .25 + move / n * .4 + kind - Math.abs(len - 4) * .08; cand.push({ t: t0, end: Math.min(duration, Math.max(t1, X[a + n - 1].t + X[a + n - 1].dur + .03)), v });
  }
  if (!cand.length) return out; const target = 24, margin = Math.min(6, duration * .12); let t = Math.max(margin, ts[0] ?? 0);
  while (t < duration - margin) { let best = null, bs = -1e9; for (const c of cand) { if (c.t < t || c.t > t + target) continue; const s = c.v - Math.abs(c.t - (t + 9)) * .045; if (s > bs) { bs = s; best = c; } } if (!best) { t += target; continue; } const nextNote = X[lowerBound(ts, best.end - .03)]; if (nextNote && nextNote.t < best.end) best.end = nextNote.t - .02; out.push({ t: Math.max(0, r4(best.t)), end: r4(best.end) }); t = best.t + 17; }
  return out;
}
const r4 = (x) => Math.round(x * 1e4) / 1e4;

/** 0..10. Strain = weighted notes per second in short windows; the hardest passages count more than the average. */
export function rate(notes) {
  if (notes.length < 2) return 0; const w = [], t = []; for (let i = 0; i < notes.length; i++) { const n = notes[i], p = notes[i - 1]; let v = 1 + (popc(n.lanes) - 1) * .32; if (p) { v += Math.min(4, Math.abs(laneOf(n.lanes) - laneOf(p.lanes))) * .09; } if (n.kind === 1 || n.kind === 2) v *= .82; if (n.kind === 3) v = 1 + n.dur * 3; w.push(v); t.push(n.t); }
  const win = []; let a = 0, s = 0; for (let i = 0; i < t.length; i++) { s += w[i]; while (t[i] - t[a] > 4) s -= w[a++]; win.push(s / 4); } const v = Float32Array.from(win), R = .5 * percentile(v, .93) + .2 * percentile(v, .995) + .3 * percentile(v, .5); return Math.round(100 * (1 - Math.exp(-Math.pow(R / 5.6, 1.15)))) / 10;
}
