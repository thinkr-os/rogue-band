import { lowerBound } from '../../analysis/dsp.js';
/**
 * Lines to sing. Cut where the singer breathes: at long gaps always, otherwise at the best mix of gap, line end in the lyrics, end of a word and
 * a comfortable length. One best set of cuts for the whole song.
 * @param U sung or spoken units in time order: [{t, end, join?, lineEnd?, wordEnd?}]  @returns {[number, number][]} first and last unit of each phrase
 */
export function cutPhrases(U, { bars = null, ideal = 3.4, longest = 5.5, always = 1.1 } = {}) {
  const n = U.length; if (!n) return []; const D = new Float64Array(n + 1).fill(1e18), B = new Int32Array(n + 1); D[0] = 0;
  const gapAfter = (i) => i >= n - 1 ? 9 : U[i + 1].t - U[i].end, near = (t) => { if (!bars?.length) return .3; const k = lowerBound(bars, t); return Math.min(Math.abs((bars[k] ?? 1e9) - t), Math.abs(t - (bars[k - 1] ?? -1e9))); };
  const cutCost = U.map((u, i) => { if (i === n - 1) return 0; const g = gapAfter(i), nx = U[i + 1]; let c = 2.1 - Math.min(2.6, Math.max(0, g) * 5.2); if (nx.join) c += 6; if (u.text && !nx.text && g < .4) c += 1.5; /* the tail of a word stays with it */ if (u.lineEnd) c -= 1.5; if (g < .06 && !u.lineEnd) c += 1.2; c += Math.min(.35, near(nx.t)) * 1.6 - Math.min(.5, Math.max(0, u.end - u.t - .2)) * 1.6; /* no breath: then after a long note, at the bar line */ return c; });
  for (let j = 1; j <= n; j++) for (let i = j - 1; i >= 0; i--) { const L = U[j - 1].end - U[i].t; if (L > longest * 1.6 && i < j - 1) break; if (i < j - 1 && gapAfter(i) > always && i >= 0) { let ok = true; for (let k = i; k < j - 1; k++) if (gapAfter(k) > always) { ok = false; break; } if (!ok) break; } const r = Math.log(Math.max(.25, L) / ideal), c = D[i] + (r > 0 ? 1.5 : .8) * r * r + (L > longest ? (L - longest) * 1.5 : 0) + (j - i < 2 ? .5 : 0) + cutCost[j - 1]; if (c < D[j]) { D[j] = c; B[j] = i; } }
  const out = []; for (let j = n; j > 0; j = B[j]) out.push([B[j], j - 1]); return out.reverse();
}

/** Star phrases: about one in 25 s, the ones worth it, and where the guitar has one too, so a band can take it together. Never the first line of the song. */
export function chooseStars(P, notes, chart) {
  for (const p of P) p.star = false; if (P.length < 2) return; const end = P.at(-1).end, kind = { chorus: .5, drop: .35, solo: .1, build: .15, verse: .1, breakdown: .1 }, sec = (t) => chart?.sections?.find(s => t < s.end), G = chart?.phrases || [];
  const worth = P.map((p, i) => { const L = p.end - p.t, n = p.last - p.first + 1; if (L < 1.3 || L > 9 || n < 3 || (i === 0 && P.length > 3)) return -9; let same = 0; for (const g of G) same = Math.max(same, Math.min(p.end, g.end) - Math.max(p.t, g.t)); let long = 0; for (let k = p.first; k <= p.last; k++) long = Math.max(long, notes[k].dur); return Math.min(1, same / Math.min(L, 2.5)) * 1.3 + (kind[sec(p.t)?.kind] || 0) + Math.min(.5, n / 16) + Math.min(.3, long * .25) - Math.abs(L - 4) * .05; });
  let t = P[0].t + 6; while (t < end) { let b = -1, v = 0; for (let i = 0; i < P.length; i++) { if (P[i].t < t || P[i].t > t + 26) continue; const s = worth[i] - Math.abs(P[i].t - t - 8) * .03; if (s > v) { v = s; b = i; } } if (b < 0) { t += 20; continue; } P[b].star = true; t = P[b].end + 14; }
  if (!P.some(p => p.star)) { let b = 0; worth.forEach((w, i) => { if (w > worth[b]) b = i; }); if (worth[b] > -5) P[b].star = true; }
}
/** Stretches where the band plays and nobody sings: open for shouts and ad-libs. Whole bars, clear of the lines around them. */
export function freestyle(P, chart, duration, { min = 5.5, max = 16 } = {}) {
  const out = [], E = chart?.energy, level = (a, b) => { if (!E?.values?.length) return .5; let s = 0, n = 0; for (let i = Math.floor(a / E.hop); i < b / E.hop && i < E.values.length; i++) { s += E.values[i]; n++; } return n ? s / n : 0; }, beats = chart?.tempo?.beats || [], bpb = chart?.tempo?.beatsPerBar || 4, fd = chart?.tempo?.firstDownbeat || 0, bars = beats.filter((_, i) => i >= fd && (i - fd) % bpb === 0);
  const add = (a, b) => { let t = a + .9, e = b - 1.4; if (bars.length) { t = bars[lowerBound(bars, t)] ?? t; const k = lowerBound(bars, e + .01) - 1; e = bars[k] ?? e; } if (e - t < min) return; if (e - t > max) e = bars.length ? bars[lowerBound(bars, t + max + .01) - 1] ?? t + max : t + max; if (level(t, e) > .3) out.push({ t: r3(t), end: r3(e) }); };
  for (let i = 0; i + 1 < P.length; i++) add(P[i].end, P[i + 1].t); if (P.length) { if (P[0].t > 14) add(P[0].t - 13, P[0].t); add(P.at(-1).end, duration - 4); } return out;
}
const r3 = (x) => Math.round(x * 1000) / 1000;
/** 0..10: how hard this part is to sing, from pace, leaps, range and long breaths. */
export function rateVocals(P, notes) {
  if (!P.length) return 0; const v = P.map(p => { let leap = 0, sung = 0, talk = 0, lo = 200, hi = 0; for (let i = p.first; i <= p.last; i++) { const n = notes[i]; if (n.kind === 'spoken') { talk++; continue; } sung++; lo = Math.min(lo, n.midi); hi = Math.max(hi, n.midi); if (i > p.first && notes[i - 1].kind === 'sung') leap += Math.min(12, Math.abs(n.midi - notes[i - 1].midi)); } const L = Math.max(.6, p.end - p.t); return talk > sung ? 1.1 * (talk / L) ** 1.05 : .55 * (sung / L) + .13 * leap / L + (hi > lo ? (hi - lo) * .1 : 0) + Math.max(0, L - 5) * .12 + (hi > 71 ? (hi - 71) * .1 : 0); }).sort((a, b) => a - b), q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))]; return Math.round(Math.min(10, (q(.5) * .5 + q(.9) * .5) * 1.25) * 10) / 10;
}
