import { popcount5 } from '../../core/math.js';
/** 0..10 difficulty of a note list: sustained density blended with the hardest four seconds, weighted for chords, movement and picking. */
export function rateNotes(notes) {
  if (!notes?.length) return 0; const n = notes.length, w = new Float64Array(n);
  for (let i = 0; i < n; i++) { const a = notes[i], p = notes[i - 1], c = popcount5(a.lanes); let v = a.kind === 1 ? .78 : a.kind === 2 ? .7 : a.kind === 3 ? 1.5 : 1; if (c > 1) v += .22 * (c - 1); if (p && p.lanes !== a.lanes) { const hi = (m) => 31 - Math.clz32(m || 1), d = Math.abs(hi(a.lanes) - hi(p.lanes)); v += .06 * d + (a.t - p.t < .2 ? .1 : 0); } if (c && (a.lanes & 17) === 17) v += .15; w[i] = v; }
  const span = Math.max(8, notes[n - 1].t - notes[0].t), mean = w.reduce((a, b) => a + b, 0) / span; const win = []; let j = 0, s = 0;
  for (let i = 0; i < n; i++) { s += w[i]; while (notes[i].t - notes[j].t > 4) s -= w[j++]; win.push(s / 4); }
  win.sort((a, b) => a - b); const peak = win[Math.floor(win.length * .96)]; return +(10 * (1 - Math.exp(-(.45 * mean + .55 * peak) / 4.8))).toFixed(1);
}
export const rateTracks = (guitar) => Object.fromEntries(Object.entries(guitar).map(([d, notes]) => [d, rateNotes(notes)]));
