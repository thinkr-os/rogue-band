import { bisect } from '../../core/math.js';
/** Derives easier charts from a harder one by metrical weight, for customs that only ship Expert. */
const RULES = { hard: { gap: .15, lanes: 5, chord: 2, hopo: true, min: 1 }, medium: { gap: .28, lanes: 4, chord: 2, hopo: false, min: 1.6 }, easy: { gap: .5, lanes: 3, chord: 2, hopo: false, min: 2 }, beginner: { gap: .9, lanes: 3, chord: 1, hopo: false, min: 3 } };
const bits = (m) => { const o = []; for (let i = 0; i < 5; i++) if (m >> i & 1) o.push(i); return o; };
export function reduceNotes(src, beats, difficulty, from = 'expert') {
  const r = RULES[difficulty], fromLanes = { expert: 5, hard: 5, medium: 4, easy: 3 }[from] ?? 5; if (!r) return src.map(n => ({ ...n }));
  const weight = src.map((n, i) => { const j = Math.max(0, Math.min(beats.length - 2, bisect(beats, n.t + .01))), f = (n.t - beats[j]) / (beats[j + 1] - beats[j]), near = (x) => Math.abs(f - x) < .07; let w = near(0) || near(1) ? 4 : near(.5) ? 2.5 : near(.25) || near(.75) || near(1 / 3) || near(2 / 3) ? 1.2 : .6; if (n.dur > .3) w += 1; if (bits(n.lanes).length > 1) w += .4; if (!i || n.t - src[i - 1].t > .6) w += .8; return w; });
  const order = src.map((_, i) => i).sort((a, b) => weight[b] - weight[a] || a - b), keep = new Uint8Array(src.length);
  for (const i of order) { let ok = true; for (let k = i - 1; k >= 0 && src[i].t - src[k].t < r.gap; k--) if (keep[k]) { ok = false; break; } for (let k = i + 1; ok && k < src.length && src[k].t - src[i].t < r.gap; k++) if (keep[k]) ok = false; if (ok) keep[i] = 1; }
  const out = []; let pSrc = -1, pDst = -1;
  src.forEach((n, i) => {
    if (!keep[i]) return; const b = bits(n.lanes), scale = (l) => fromLanes > r.lanes ? Math.round(l * (r.lanes - 1) / (fromLanes - 1)) : l; let lanes = 0;
    if (b.length) { const lead = b[0]; let d = scale(lead); if (pSrc >= 0 && lead !== pSrc && d === pDst) d = Math.max(0, Math.min(r.lanes - 1, d + Math.sign(lead - pSrc))); lanes = 1 << d; if (b.length > 1 && r.chord > 1) { const e = Math.min(r.lanes - 1, Math.max(d + 1, scale(b.at(-1)))); if (e > d && e - d <= 2) lanes |= 1 << e; } pSrc = lead; pDst = d; }
    else if (difficulty === 'beginner' || difficulty === 'easy') lanes = 1; // open strums confuse new players
    out.push({ t: n.t, dur: n.dur > .25 ? n.dur : 0, lanes, kind: r.hopo ? n.kind : n.kind === 3 && difficulty === 'medium' ? 3 : 0 });
  });
  for (let i = 1; i < out.length; i++) { const p = out[i - 1], c = out[i]; if (c.kind === 1 && (c.lanes === p.lanes || c.t - p.t > .22)) c.kind = 0; }
  return trimSustains(out);
}
/** A sustain must release before the next note; crumbs become plain notes. */
export function trimSustains(notes, gap = .05, min = .1) { for (let i = 0; i < notes.length; i++) { const n = notes[i], x = notes[i + 1]; if (!n.dur) continue; if (x && n.t + n.dur > x.t - gap) n.dur = x.t - n.t - gap; if (n.dur < min) n.dur = 0; } return notes; }
export function fillDifficulties(track, beats) {
  const chain = ['expert', 'hard', 'medium', 'easy', 'beginner']; let top = chain.find(d => track[d]?.length); if (!top) return track;
  if (top !== 'expert') for (const d of chain) { if (d === top) break; track[d] = track[top].map(n => ({ ...n })); }
  let from = 'expert'; for (const d of chain) { if (track[d]?.length) from = d; else track[d] = reduceNotes(track[from], beats, d, from); } return Object.fromEntries([...chain].reverse().map(d => [d, track[d]]));
}
