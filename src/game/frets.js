import { FRET_STYLES } from '../core/frets.js';
import { DIFFICULTIES, KIND } from '../core/types.js';

const bits = (m) => { let n = 0; for (; m; m &= m - 1) n++; return n; }, top = (m) => 31 - Math.clz32(m), low = (m) => top(m & -m), mid = (m) => { let s = 0, n = 0; for (let l = 0; l < 5; l++) if (m >> l & 1) { s += l; n++; } return n ? s / n : 0; };
/** Every shape of `size` fingers on n frets. */
const shapes = (n, size) => { const out = []; for (let m = 1; m < 1 << n; m++) if (bits(m) === size) out.push({ m, at: mid(m), wide: top(m) - low(m) }); return out; };
const SHAPES = Object.fromEntries(FRET_STYLES.map(n => [n, Array.from({ length: 6 }, (_, k) => k ? shapes(n, Math.min(k, n)) : [{ m: 0, at: 0, wide: 0 }])]));
const near = (list, t) => { let a = 0, b = list.length; while (a < b) { const c = a + b >> 1; if (list[c].t < t - .012) a = c + 1; else b = c; } return a < list.length && Math.abs(list[a].t - t) <= .012 ? list[a] : null; };

/**
 * The same notes, at the same moments and just as long, on n frets.
 * Where a difficulty that already lives on n frets has the note too, it goes where the charter put it there, by its pitch. Elsewhere it keeps its place on a neck of another width.
 * One path is looked for through the whole song, so what goes up still goes up, what repeats still repeats, a hammer-on never lands on the fret it comes from, and quick notes never need a leap.
 */
export function onFrets(notes, n, guides = []) {
  if (!notes?.length) return notes || []; let hi = 0; for (const x of notes) hi |= x.lanes; const from = Math.max(3, hi ? top(hi) + 1 : 1), k = (n - 1) / (from - 1);
  const N = notes.length, src = notes.map(x => { let g = null; for (const l of guides) if ((g = near(l, x.t)) && g.lanes && x.lanes) break; else g = null; return g ? { at: mid(g.lanes), sure: 1, m: g.lanes } : { at: mid(x.lanes) * k, sure: 0, m: x.lanes }; });
  const back = new Array(N); let cost = null, prev = null;
  for (let i = 0; i < N; i++) {
    const x = notes[i], S = SHAPES[n][bits(x.lanes)], w = src[i], c = new Float64Array(S.length), b = back[i] = new Int8Array(S.length), p = notes[i - 1], legato = x.kind === KIND.HOPO || x.kind === KIND.TAP;
    const gap = p ? x.t - p.t : 9, close = gap < 1.2 ? 1 : .15, open = !p || !p.lanes || !x.lanes, both = p && w.sure && src[i - 1].sure, same = p && (both ? w.m === src[i - 1].m && p.lanes === x.lanes : p.lanes === x.lanes), move = p ? both ? w.at - src[i - 1].at : (mid(x.lanes) - mid(p.lanes)) * k : 0;
    for (let j = 0; j < S.length; j++) {
      const s = S[j], own = x.lanes ? Math.abs(s.at - w.at) * (w.sure ? 1.5 : .8) + (bits(x.lanes) > 1 ? Math.abs(s.wide - (top(w.m) - low(w.m))) * .5 : 0) + s.at * 1e-3 : 0; if (!cost) { c[j] = own; continue; }
      let best = Infinity; for (let q = 0; q < prev.length; q++) {
        const o = prev[q]; let e = cost[q]; if (!open) {
          const d = s.at - o.at, eq = s.m === o.m;
          if (legato && eq) e += 60; if (same) { if (!eq) e += 4 * close; } else { if (eq) e += 3.5 * close; else if (Math.abs(move) > .1 && d * move <= 0) e += 2 * close; e += Math.abs(Math.abs(d) - Math.abs(move)) * .5 * close; }
          if (gap < .17 && Math.abs(d) > 2) e += (Math.abs(d) - 2) * 3;
        }
        if (e < best) { best = e; b[j] = q; }
      }
      c[j] = own + best;
    }
    cost = c; prev = S;
  }
  let j = 0; for (let q = 1; q < cost.length; q++) if (cost[q] < cost[j]) j = q; const out = new Array(N);
  for (let i = N - 1; i >= 0; i--) { const m = SHAPES[n][bits(notes[i].lanes)][j].m; out[i] = m === notes[i].lanes ? notes[i] : { ...notes[i], lanes: m }; j = back[i][j]; } return out;
}

const made = new WeakMap(), written = new WeakMap();
/** A chart with every guitar and bass part on n frets (3, 4 or 5). 0 leaves each difficulty its own number and gives the chart back untouched, as does a chart that is still being written.
 * A chart that was already moved to another neck is moved from the one that was written, so 3 frets for one and 5 for the other lose nothing. */
export function withFrets(chart, n) {
  if (!chart || !FRET_STYLES.includes(n) || chart.source === 'live' || chart.frets === n) return chart; chart = written.get(chart) || chart; let by = made.get(chart); if (!by) made.set(chart, by = {}); if (by[n]) return by[n];
  const tracks = { ...chart.tracks };
  for (const id of ['guitar', 'bass']) {
    const t = chart.tracks[id]; if (!t) continue; const used = (d) => { let m = 0; for (const x of t[d] || []) m |= x.lanes; return m ? top(m) + 1 : 0; }, homes = DIFFICULTIES.filter(d => used(d) === n);
    tracks[id] = Object.fromEntries(Object.entries(t).map(([d, notes]) => { const i = DIFFICULTIES.indexOf(d); return [d, used(d) === n ? notes : onFrets(notes, n, homes.sort((a, b) => Math.abs(DIFFICULTIES.indexOf(a) - i) - Math.abs(DIFFICULTIES.indexOf(b) - i)).map(h => t[h]))]; }));
  }
  written.set(by[n] = { ...chart, tracks, frets: n }, chart); return by[n];
}
