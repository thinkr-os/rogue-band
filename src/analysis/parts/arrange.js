import { hash } from '../../core/rng.js';
import { D, DIFFS, metrical } from '../arrange.js';
import { clampInt, lowerBound, percentile } from '../dsp.js';
import { TPB } from '../groove.js';
import { chordMask, laneOf, popc } from '../lanes.js';
import { cutNeck } from './frets.js';

/** Notes per second a hand can follow at energy 0 and 1. Expert is what is really played; the others keep the densities the game is tuned to. */
const CAP = { ...Object.fromEntries(DIFFS.map(d => [d, [D[d].lo, D[d].hi]])), expert: [12.5, 12.5] };
const GAP = { expert: .068, hard: D.hard.gap, medium: D.medium.gap, easy: D.easy.gap, beginner: D.beginner.gap };
/** Off-grid notes per difficulty: how much a syncopation loses against the beat. A real riff lives off the beat, so this is milder than for a mix. */
const OFF = { expert: 0, hard: .1, medium: .75, easy: 1.2, beginner: 1.2 };
const TREM = { fast: .088, run: 6 };
/** How long (s) after a note of the lead line, and before the next, the accompaniment stays silent. */
export const WAIT = { after: .2, before: .15 };
const byT = (x) => x.t;

/** Tremolo: the same pitch struck faster than a strum bar can follow becomes one note to be rolled, a new one in every bar. A stroke missed or misheard on the way does not matter. */
export function findTremolo(list) {
  const out = [], N = list.length, near = (i) => { let n = 0, m = 0; for (let j = Math.max(0, i - 3); j <= Math.min(N - 1, i + 3); j++) { m++; if (list[j].key === list[i].key || !list[j].key) n++; } return n / m; }; for (const e of list) e.roll = null;
  for (let i = 0; i < N;) {
    let j = i, slip = 0, key = list[i].key; while (j + 1 < N) { const a = list[j], b = list[j + 1], g = b.t - a.t; if (g > TREM.fast * (j - i >= 3 ? 2.1 : 1.25) || b.bar !== a.bar) break; if (!key) key = b.key; if (b.key && b.key !== key) { if (near(j + 1) >= .5 || ++slip > 1) break; } else slip = 0; j++; }
    while (j > i && list[j].key && list[j].key !== key) j--; const n = j - i + 1, len = list[j].t - list[i].t, dt = n > 1 ? len / (n - 1) : 1; if (n >= TREM.run && dt < TREM.fast * 1.12) { const r = { t: list[i].t, end: list[j].t + dt * .7, first: list[i], key, n }; out.push(r); list[i].key = key; for (let k = i; k <= j; k++) list[k].roll = r; } i = j + 1;
  }
  return out;
}
/** Two players in one stem, or two hands on the keys: while a line sings on top, the line is the part and what lies under it is accompaniment. */
export function foreground(list, bars, source) {
  const top = (e) => e.ps.at(-1) || 0, low = (e) => e.ps[0] || 0; for (const e of list) { e.back = false; e.key = source === 'keys' || source === 'other' ? top(e) : low(e); e.sing = e.ps; }
  if (source === 'bass') return; const t = list.map(byT);
  for (let b = 0; b < bars.length; b += 2) {
    const a = bars[b].t0, z = bars[Math.min(bars.length - 1, b + 1)].t1, i0 = lowerBound(t, a - 1e-3), i1 = lowerBound(t, z - 1e-3), l = list.slice(i0, i1), len = z - a; if (l.length < 4) continue;
    // a line is made of single notes, or of notes that stand well clear of a chord beneath them; the top of a strummed chord is not a line
    const line = (e) => e.ps.length === 1 || (e.ps.length > 1 && top(e) - e.ps.at(-2) >= 8), hi = l.filter(e => e.ps.length && line(e)).map(top), lo = l.filter(e => e.ps.length).map(low); if (hi.length < 3) continue; const ml = percentile(Float32Array.from(lo), .4), cut = Math.max(57, ml + 8);
    const up = l.filter(e => top(e) >= cut && line(e)), dn = l.filter(e => !(top(e) >= cut && line(e))); if (up.length / len < 1 || !dn.length || new Set(up.map(top)).size < 3 || up.every(e => e.ps.length === 1 && dn.some(o => o.ps.includes(e.ps[0])))) continue;
    // once somebody sings up there, every stroke that reaches that high carries a note of the line, chord beneath it or not; the rest is accompaniment as long as the line sounds or is about to go on
    const front = l.filter(e => top(e) >= cut), under = l.filter(e => top(e) < cut); for (const e of front) { const c = e.ps.filter(p => p >= cut && top(e) - p <= 9); e.key = top(e); e.sing = c.length ? c : [top(e)]; }
    for (const e of under) { const k = front.findIndex(u => u.t > e.t), p = k < 0 ? front.at(-1) : front[k - 1], n = k < 0 ? null : front[k]; if ((p && e.t > p.t && e.t - p.t < WAIT.after) || (n && n.t - e.t < WAIT.before)) e.back = true; }
  }
}

/** Two strokes the hand would play the same: the leading note counts most, so a riff and the solo above it are two different things. */
const same = (x, y) => { const a = x.sing, b = y.sing; if (!a.length || !b.length) return .6; if (x.key === y.key) return 1; let v = Math.abs(x.key - y.key) === 1 ? .35 : (x.key - y.key) % 12 === 0 ? .55 : .1; return b.includes(x.key) || a.includes(y.key) ? Math.max(v, .7) : v; };
/** How much two bars are the same music, 0..1: strokes in the same places with the same pitches. Two sure notes that differ speak against it: a riff with another ending is another bar. */
function alike(A, B) { if (!A.length || !B.length) return A.length === B.length ? 1 : 0; let m = 0, wa = 0, wb = 0, j = 0; for (const x of A) wa += x.w; for (const y of B) wb += y.w; const used = new Set(); for (const x of A) { while (j < B.length && B[j].k < x.k - 1) j++; for (let i = j; i < B.length && B[i].k <= x.k + 1; i++) if (!used.has(i)) { used.add(i); const v = same(x, B[i]); m += Math.min(x.w, B[i].w) * (v < .4 && Math.min(x.conf, B[i].conf) > .5 ? -.7 : v); break; } } return 2 * m / (wa + wb); }

/**
 * Real notes → five playable difficulties. lists: { source: Heard[] per bar, each with k (tick in the bar), gt (time to use), key, sing }.
 * plan: source per bar. hint(source, t): how likely a stroke is there although none was called.
 */
export function writeTrack({ lists, plan, rank, bars, sections, grid, energyAt, hint, time, fallback, seed, solo = true, topUp = false }) {
  const nB = bars.length, secOf = new Int16Array(nB); sections.forEach((s, i) => { for (let b = s.i0; b < s.i1; b++) secOf[b] = i; });
  const beat = 60 / grid.bpm, free = grid.free, barLen = (b) => bars[b].t1 - bars[b].t0, ticks = (b) => bars[b].n * TPB;
  // 1. the notes of every bar from the source that leads there; whoever is only accompanying stays out
  const hits = Array.from({ length: nB }, (_, b) => plan[b] === 'mix' ? [] : lists[plan[b]][b].filter(e => !e.back && !(e.roll && e.roll.first !== e)).map(e => ({ e, k: e.k, t: e.gt, ps: e.ps, sing: e.sing, key: e.key, conf: e.conf, w: .35 + .65 * Math.min(1, e.conf), src: e.src ?? plan[b], roll: e.roll?.first === e ? e.roll : null })));
  // 2. the same music gets the same notes
  const groups = [], groupOf = new Int32Array(nB); for (let b = 0; b < nB; b++) { let best = -1, bv = free ? 2 : .7; for (let g = groups.length - 1, seen = 0; g >= 0 && seen < 400; g--, seen++) { const G = groups[g]; if (G.src !== plan[b] || G.n !== bars[b].n) continue; const s = Math.max(alike(G.model, hits[b]), G.m.length > 1 ? alike(hits[G.m.at(-1)], hits[b]) - .04 : 0); if (s > bv) { bv = s; best = g; } } if (best < 0 || !hits[b].length) { groups.push({ m: [b], src: plan[b], n: bars[b].n, model: hits[b] }); groupOf[b] = groups.length - 1; } else { groups[best].m.push(b); groupOf[b] = best; if (groups[best].m.length % 2) groups[best].model = pattern(groups[best], hits, beat); } }
  for (const G of groups) { G.slots = pattern(G, hits, beat); G.en = G.m.reduce((a, b) => a + energyAt(b), 0) / G.m.length; }
  // 3. repeats vote: a doubtful note nobody else has goes, a note every other time has comes back if there is any trace of it
  if (!free) for (const G of groups) { const N = G.m.length; if (N < 2) { for (const b of G.m) hits[b] = hits[b].filter(h => h.e.conf > .42 || h.roll); continue; } for (const b of G.m) { const l = hits[b]; for (const h of l) { const s = slotOf(G, h.k); h.share = s ? s.n / N : 0; } hits[b] = l.filter(h => h.roll || h.e.conf > .72 - .5 * h.share - (N > 2 ? 0 : .12)); for (const s of G.slots) { if (s.n / N < (N > 3 ? .6 : .9) || N < 3 || hits[b].some(h => Math.abs(h.k - s.k) <= 2)) continue; const t = time(bars[b].b0 * TPB + s.k) + s.off, c = hint(G.src, t); if (c < .13) continue; if (hits[b].some(h => Math.abs(h.t - t) < .06)) continue; hits[b].push({ e: { t, end: t + s.dur, ps: s.ps, sing: s.sing, key: s.key, conf: c, str: s.str * .8, slur: s.slur, mute: s.mute, on: 1 }, k: s.k, t, ps: s.ps, sing: s.sing, key: s.key, conf: c, w: .35 + .65 * c, src: G.src, roll: null }); } hits[b].sort((x, y) => x.t - y.t); } G.slots = pattern(G, hits, beat); }
  // 4. a low string that keeps hammering between other notes is played open, which leaves all five frets to what moves above it
  { const c = new Map(), all = hits.flat().filter(h => h.key && h.key <= 47); for (const h of all) c.set(h.src + h.key, (c.get(h.src + h.key) || 0) + 1); const low = {}; for (const h of all) if (c.get(h.src + h.key) > .06 * all.length && !(low[h.src] <= h.key)) low[h.src] = h.key; const state = (G) => { const p = low[G.src], S = G.slots; if (!p || S.length < 5 || G.src === 'keys') return 0; const len = barLen(G.m[0]), q = S.map((s, i) => i ? (s.k - S[i - 1].k) / ticks(G.m[0]) * len : 9), own = S.filter(s => s.key === p && s.sing.length < 2), n = own.length / S.length; if (n < .22 || q.filter(x => x < .19).length < S.length * .3) return 0; return S.some(s => s.key !== p && s.key) ? 1 : .5; };
    for (const G of groups) G.st = state(G); for (const G of groups) if (G.st === 1 || (G.st === .5 && G.m.some(b => [b - 1, b + 1].some(o => groups[groupOf[o]]?.st === 1)))) G.pedal = low[G.src]; }
  // 5. which slots of the pattern survive on which difficulty
  for (const G of groups) choose(G, bars, beat, free, sections[secOf[G.m[0]]]?.kind);
  // 6. frets: one neck per difficulty
  const out = {}; for (const d of DIFFS) out[d] = level(d);
  return { notes: out, groups, groupOf, hits };

  function level(d) {
    const X = D[d], nL = X.n, gap = Math.max(GAP[d], (d === 'expert' ? 0 : X.gapB) * beat) - .012; let N = [];
    for (let b = 0; b < nB; b++) {
      const G = groups[groupOf[b]]; for (const h of hits[b]) { const s = slotOf(G, h.k); const on = s?.d[d], extra = !s && ((d === 'expert') || (d === 'hard' && h.e.str > .7 && h.e.conf > .6 && h.k % 6 === 0)); if (!on && !extra) continue; N.push({ t: h.t, h, s, b, src: h.src, key: s?.key || h.e.key, ps: s?.sing ?? h.e.sing, dur: 0, kind: h.roll ? 3 : 0, end: h.roll?.end, imp: s ? s.v : .3 }); }
    }
    if (d === 'beginner') for (const n of N) n.kind = 0; else for (const n of N) if (n.kind === 3 && n.end - n.t < (d === 'easy' ? .6 : .26)) n.kind = 0;
    N = space(N, gap, d);
    // frets for every bar of the lead part, then whatever has to be lent from others
    const necks = cutNeck(perBar(N).map(({ b, l }) => { const S = groups[groupOf[b]].slots.filter(s => s.d[d] && s.key && !opens(s, groups[groupOf[b]], d)); return { g: groupOf[b], t0: bars[b].t0, notes: S.length > 1 ? S.map(s => ({ p: s.key, ch: chordSize({ s, ps: s.sing }, d) > 1, dt: s.dt })) : l.map(n => ({ p: n.key, ch: chordSize(n, d) > 1, dt: n.t - bars[b].t0 })) }; }), nL);
    for (const n of N) n.lane = n.key ? necks.get(groupOf[n.b]).lane(n.key) : -1;
    unpitched(N, nL); for (const n of N) { const c = chordSize(n, d); n.lanes = c > 1 ? shape(n, c, nL) : opens(n, groups[groupOf[n.b]], d) ? 0 : 1 << n.lane; }
    N = lend(N, d, X, gap, nL); easy(N, nL, d); spice(N, nL); kinds(N, d); sustain(N, d, X); return N.map(n => ({ t: r4(n.t), dur: r4(n.dur), lanes: n.lanes, kind: n.kind, midi: n.ps?.[0] ?? n.midi ?? 0, src: n.src }));
  }
  function perBar(N) { const o = []; for (const n of N) { const p = o.at(-1); if (p && p.b === n.b) p.l.push(n); else o.push({ b: n.b, l: [n] }); } return o; }

  /** Spacing: where two notes are too close the one that matters more stays. */
  function space(N, gap, d) { const o = []; for (const n of N) { const p = o.at(-1); if (p) { if (p.kind === 3 && n.t < p.end + .05) { if (n.kind === 3 && n.t - p.t > .3) p.end = n.t - .05; else continue; } if (n.t - p.t < gap) { if (p.kind !== 3 && (n.kind === 3 || n.imp + .3 * metrical(n.h.k) > p.imp + .3 * metrical(p.h.k))) { o[o.length - 1] = n; } continue; } } o.push(n); } return o; }
  /** Where the lead part rests for long, or there is nobody to follow, others help out: first the other instruments, then the chart of the mix. */
  function lend(N, d, X, gap, nL) {
    const F = fallback?.[d] ?? [], add = [], hole = (a, z) => {
      if (z - a < X.hole) return; let from = a; const b0 = barAt(a), b1 = barAt(z); const pool = [];
      for (let b = b0; b <= b1; b++) { if (plan[b] === 'mix') continue; for (const s of [plan[b], ...(rank[b] || [])].slice(0, 3)) for (const e of lists[s]?.[b] ?? []) if (e.gt > a + gap && e.gt < z - gap && e.conf > .4 && !(e.roll && e.roll.first !== e)) pool.push({ t: e.gt, e, src: s, v: (s === plan[b] ? 1 : .6) * (.3 + e.str * .7) + .4 * metrical(e.k), b }); }
      pool.sort((x, y) => y.v - x.v); const sp = { expert: .28, hard: .4, medium: .5, easy: .9, beginner: 1.3 }[d], got = [], max = Math.ceil((z - a) / (X.hole * .55)); for (const q of pool) { if (got.length >= max) break; if (got.every(g => Math.abs(g.t - q.t) > sp)) got.push(q); }
      got.sort((x, y) => x.t - y.t); for (const g of got) { add.push({ t: g.t, h: { e: g.e, k: g.e.k, src: g.src }, b: g.b, src: g.src, key: g.e.key, ps: g.e.sing, dur: 0, kind: 0, imp: .2, lane: -1, lent: true }); if (g.t - from > X.hole) mix(from, g.t); from = g.t; } if (z - from > X.hole) mix(from, z);
    }, mix = (a, z) => { for (let i = lowerBound(F, a + gap, byT); i < F.length && F[i].t < z - gap; i++) add.push(borrowed(F[i], 'mix')); };
    // bars of the mix are taken over as they are
    for (const s of spansOf(b => plan[b] === 'mix')) { const a = s.a ? bars[s.a].t0 - .02 : -1, z = s.z < nB ? bars[s.z].t0 - .02 : 1e9; for (let i = lowerBound(F, a, byT); i < F.length && F[i].t < z; i++) add.push(borrowed(F[i], 'mix')); }
    // a lone 808 carries the part, the beat around it fills up to the usual density
    if (topUp) for (const s of spansOf(b => plan[b] === 'bass')) { const a = bars[s.a].t0 - .02, z = s.z < nB ? bars[s.z].t0 - .02 : 1e9, own = N.filter(n => n.t >= a && n.t < z), len = Math.min(z, bars[nB - 1].t1) - a, goal = (X.lo + (X.hi - X.lo) * energyAt(s.a)) * .92; let need = Math.round(goal * len - own.length); if (need > 0) { const c = []; for (let i = lowerBound(F, a, byT); i < F.length && F[i].t < z; i++) if (F[i].kind !== 3) c.push(F[i]); const ts = own.map(byT), ok = c.filter(n => { const k = lowerBound(ts, n.t); return Math.min(Math.abs((ts[k] ?? 1e9) - n.t), Math.abs((ts[k - 1] ?? -1e9) - n.t)) >= gap; }), keepEvery = Math.min(1, need / Math.max(1, ok.length)); let acc = .5; for (const n of ok) { acc += keepEvery; if (acc >= 1) { acc -= 1; add.push(borrowed(n, 'mix')); } } } }
    let p = bars[0].t0; if (N.length || add.length) { const all = [...N, ...add].sort((x, y) => x.t - y.t); for (const n of all) { hole(p, n.t); p = n.t + (n.kind === 3 ? n.end - n.t || n.dur : Math.min(n.dur || (n.h?.e ? Math.min(1.5, n.h.e.end - n.t) : 0), 3)); } hole(p, bars[nB - 1].t1); }
    if (!add.length) return N; const all = [...N, ...add].sort((x, y) => x.t - y.t || (x.fixed ? 1 : -1)), o = []; for (const n of all) { const q = o.at(-1); if (q && (n.t - q.t < gap || (q.kind === 3 && n.t < (q.end ?? q.t + q.dur) + .05))) { if ((q.fixed || q.lent) && !(n.fixed || n.lent)) o[o.length - 1] = n; continue; } o.push(n); }
    // lent notes sit where their pitch would be, seen from the neighbours
    for (let i = 0; i < o.length; i++) { const n = o[i]; if (!n.lent) continue; const q = o[i - 1], l = q ? Math.max(0, q.lane ?? laneOf(q.lanes)) : 1; n.lane = clampInt(!q || !q.key || !n.key ? 1 + (hash(seed + i) % Math.max(1, nL - 2)) : n.key === q.key ? l : l + Math.sign(n.key - q.key) * (Math.abs(n.key - q.key) > 6 ? 2 : 1), 0, nL - 1); const c = chordSize(n, d); n.lanes = c > 1 ? shape(n, c, nL) : 1 << n.lane; } return o;
  }
  function borrowed(n, src) { return { ...n, midi: n.midi ?? 0, src: n.src ?? src, fixed: true, b: barAt(n.t), lane: laneOf(n.lanes), key: 0, imp: .1 }; }
  function barAt(t) { let lo = 0, hi = nB - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].t0 <= t) lo = m; else hi = m - 1; } return lo; }
  function spansOf(f) { const o = []; for (let b = 0; b < nB; b++) if (f(b)) { const p = o.at(-1); if (p && p.z === b) p.z = b + 1; else o.push({ a: b, z: b + 1 }); } return o; }
  /** Strokes without a pitch stay with the hand; a bar of nothing else walks with the rhythm, the same way every time. */
  function unpitched(N, nL) { for (let i = 0; i < N.length; i++) { const n = N[i]; if (n.lane >= 0) continue; const p = N[i - 1], near = p && n.t - p.t < .9 ? p.lane : -1; n.lane = near >= 0 && n.kind !== 3 ? near : [0, 1, 2, 3][(Math.floor(n.h.k / TPB) >> 1) + n.b & 3] % nL; } }

  function chordSize(n, d) { if (n.fixed) return popc(n.lanes); if (d === 'beginner' || d === 'easy' || n.kind === 3) return 1; const c = n.s ? n.s.chord : new Set(n.ps.map(p => p % 12)).size > 1 || n.ps.length > 1 ? 2 : 1; if (c < 2) return 1; if (d === 'expert') return n.s ? Math.min(n.s.size, !n.h || new Set(n.h.e.sing.map(p => p % 12)).size > 2 ? 3 : 2) : 2; if (d === 'hard') return 2; return n.s?.pair ? 2 : 1; }
  function shape(n, c, nL) { const ps = n.ps, iv = ps.length > 1 ? (ps[1] - ps[0]) : 7, fl = iv === 12 || iv >= 8 ? 1 : c === 3 ? 1 : 0, l = Math.min(n.lane, c === 3 ? nL - 3 : nL - 1); return chordMask(l, c, c === 3 ? (ps[0] % 3) : fl, nL); }
  /** Fast changes a hand cannot make shrink to ones it can. */
  function easy(N, nL, d) { for (let i = 1; i < N.length; i++) { const p = N[i - 1], n = N[i], g = n.t - p.t; if (n.kind === 3 || n.lanes <= 0 || p.lanes <= 0) continue; if (g < .15 && popc(n.lanes) > 1 && popc(p.lanes) > 1 && n.lanes !== p.lanes) n.lanes = n.lanes & -n.lanes; const a = laneOf(p.lanes), b = laneOf(n.lanes); if (g < .13 && Math.abs(a - b) > 2) n.lanes = 1 << (a + (b > a ? 2 : -2)); if (d === 'medium' && g < .3 && popc(n.lanes) > 1 && n.lanes !== p.lanes && popc(p.lanes) > 1) n.lanes = n.lanes & -n.lanes; } }
  /** x: a note or a slot of the pattern. */
  function opens(x, G, d) { return !!G.pedal && (d === 'expert' || d === 'hard') && x.key === G.pedal && x.kind !== 3 && !x.roll && (x.s?.sing ?? x.sing ?? x.ps).length < 2; }
  /** One pitch for ages is honest but dull: after sixteen in a row the last beat of every other bar steps aside. */
  function spice(N, nL) { const was = N.map(n => n.lanes); let run = 0; for (let i = 1; i < N.length; i++) { const n = N[i]; run = was[i] === was[i - 1] && n.t - N[i - 1].t < 1 ? run + 1 : 0; if (run >= 15 && was[i] > 0 && n.kind !== 3 && n.h && Math.floor(n.h.k / TPB) === 3 && n.b & 1) n.lanes = was[i] << 1 < 1 << nL ? was[i] << 1 : was[i] >> 1 || was[i]; } }
  /** Hammer-ons where the player slurs, and where a run is faster than a strum bar likes to go. */
  function kinds(N, d) {
    if (d === 'beginner' || d === 'easy') return; const lim = Math.min(.205, Math.max(.125, beat * .36)); for (let i = 1; i < N.length; i++) { const p = N[i - 1], n = N[i]; if (n.fixed) { if ((n.kind === 1 || n.kind === 2) && (p.lanes & n.lanes || !p.lanes || !n.lanes || p.kind === 3)) n.kind = 0; continue; } if (n.kind === 3 || p.kind === 3 || n.lanes <= 0 || p.lanes <= 0) continue; const g = n.t - p.t; if (popc(n.lanes) !== 1 || p.lanes & n.lanes) continue; const e = n.h.e, slur = n.s ? Math.max(n.s.slur, e.slur * .8) : e.slur; if (d === 'medium' && (g < .2 || popc(p.lanes) > 1)) continue; if ((slur > .5 && g < .36) || (g < Math.min(lim, .118) && slur > .12) || (g < lim && slur > .3) || (n.src !== 'guitar' && g < lim && e.str < 1.05)) n.kind = 1; }
    if (d !== 'expert' || !solo) return; for (let i = 0; i < N.length;) { let j = i; while (j + 1 < N.length && N[j + 1].t - N[j].t < .128 && popc(N[j + 1].lanes) === 1 && N[j + 1].kind !== 3 && !N[j + 1].fixed) j++; const n = j - i + 1, nps = n > 1 ? (n - 1) / (N[j].t - N[i].t) : 0; if (n >= 8 && nps > 9.5) for (let k = i + 1; k <= j; k++) if (N[k].lanes !== N[k - 1].lanes && N[k - 1].lanes) N[k].kind = 2; i = j + 1; }
  }
  /** Held as long as it really rings, let go early enough to breathe before the next note. */
  function sustain(N, d, X) {
    const lift = Math.max(.085, Math.min(.16, beat * .22)), last = bars[nB - 1].t1; for (let i = 0; i < N.length; i++) { const n = N[i], nx = N[i + 1], room = (nx ? nx.t : last) - n.t - lift; if (n.kind === 3) { n.dur = Math.max(.1, Math.min((n.end ? n.end - n.t : n.dur), room + lift - .04)); continue; } if (n.fixed) { if (n.dur > room) n.dur = room >= X.sus ? room : 0; continue; } if (n.lanes === 0) continue; let dur = n.h.e.end - n.h.e.t; if (n.s && n.s.n > 1) dur = Math.min(dur * 1.3 + .04, Math.max(n.s.dur, dur * .85)); if (dur < Math.max(.29, Math.min(.5, beat * .78)) || (n.h.e.mute > .5 && dur < .7)) continue; n.dur = Math.min(room, dur - .06); if (n.dur < X.sus * .62) n.dur = 0; }
  }
}
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const slotOf = (G, k) => { let b = null; for (const s of G.slots) { const d = Math.abs(s.k - k); if (d <= 1 && (!b || d < Math.abs(b.k - k))) b = s; } return b; };

/** What the bars of one group have in common: [{k, n, ps, sing, key, dt, dur, str, slur, mute, conf, off, d:{}}] in time order. */
function pattern(G, hits, beat) {
  const at = []; for (const b of G.m) for (const h of hits[b]) { let s = null; for (const x of at) if (Math.abs(x.k - h.k) <= 1 && x.last !== b) { if (!s || Math.abs(x.k - h.k) < Math.abs(s.k - h.k)) s = x; } if (!s) at.push(s = { k: h.k, n: 0, l: [], last: -1, ks: new Map() }); s.last = b; s.n++; s.l.push(h); s.ks.set(h.k, (s.ks.get(h.k) || 0) + 1); }
  const med = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; }, N = G.m.length; return at.map(s => {
    let k = s.k, kn = 0; for (const [q, c] of s.ks) if (c > kn) { kn = c; k = q; } const vote = new Map(), sing = new Map(), keys = new Map(); let pn = 0; for (const h of s.l) { const w = h.e.conf + .1; if (h.ps.length) pn++; for (const p of h.ps) vote.set(p, (vote.get(p) || 0) + 1); for (const p of h.e.sing) sing.set(p, (sing.get(p) || 0) + 1); if (h.e.key) keys.set(h.e.key, (keys.get(h.e.key) || 0) + w); }
    const ps = [...vote].filter(x => x[1] >= pn * .5).map(x => x[0]).sort((a, b) => a - b), sg = [...sing].filter(x => x[1] >= pn * .5).map(x => x[0]).sort((a, b) => a - b); let key = 0, kv = 0; for (const [p, w] of keys) if (w > kv) { kv = w; key = p; } if (!sg.length && key) sg.push(key); const avg = (f) => s.l.reduce((a, h) => a + f(h), 0) / s.l.length;
    return { k, n: s.n, share: s.n / N, ps, sing: sg, key, dur: med(s.l.map(h => h.e.end - h.e.t)), str: avg(h => h.e.str), slur: avg(h => h.e.slur ?? 0), mute: avg(h => h.e.mute ?? 0), conf: avg(h => h.e.conf), off: 0, w: avg(h => h.w) * Math.min(1, .3 + s.n / N), roll: s.l.some(h => h.roll), t: s.l[0].t, e: s.l[0].e, d: {} };
  }).filter(s => s.share >= .34 || N < 3).sort((a, b) => a.k - b.k);
}
/** Marks which slots of a pattern each difficulty keeps: greedy by musical weight under a gap and a density ceiling, each level a subset of the one above. */
function choose(G, bars, beat, free, kind) {
  const S = G.slots, bar = bars[G.m[0]], len = bar.t1 - bar.t0, ticks = bar.n * TPB; let prev = null; for (const s of S) {
    s.dt = s.k / ticks * len; const u = new Set(s.sing.map(p => p % 12)).size, wide = s.sing.length > 1; s.chord = u > 1 || wide ? 2 : 1; s.size = s.chord > 1 && u >= 3 && s.sing.length >= 3 ? 3 : s.chord; const fresh = !prev || prev.key !== s.key ? 1 : 0;
    s.v = Math.sqrt(Math.max(.05, s.conf)) * (.5 * Math.min(1.25, s.str) + .3 * Math.min(1, s.dur / beat) + .2 * fresh + (s.chord > 1 ? .16 : 0) - .16 * s.mute - .08 * s.slur + (s.roll ? .5 : 0)) * (.55 + .45 * s.share); prev = s; }
  const top = percentile(Float32Array.from(S, s => s.v), .9) || 1; for (const s of S) s.v /= top; let pool = S;
  for (const d of ['expert', 'hard', 'medium', 'easy', 'beginner']) {
    const X = D[d], [lo, hi] = CAP[d], solo = kind === 'solo' && d === 'hard' ? 1.35 : 1, cap = Math.max(1, Math.round((lo + (hi - lo) * G.en) * solo * len)), gap = Math.max(GAP[d], (d === 'expert' ? 0 : X.gapB) * beat) - .004, mw = { expert: 0, hard: .3, medium: .65, easy: 1.5, beginner: 2.6 }[d];
    const list = pool.map(s => [s.v + (free ? 0 : mw * metrical(s.k)) - (X.grid > 1 && s.k % X.grid && !free ? (s.k % 8 === 0 && d !== 'beginner' ? .1 : OFF[d]) : 0), s]).sort((a, b) => b[0] - a[0] || a[1].k - b[1].k), got = []; for (const [v, s] of list) { if (got.length >= cap) break; if (d !== 'expert' && v < .12) continue; if (got.every(o => Math.abs(o.dt - s.dt) >= gap && Math.abs(o.dt - s.dt) <= len - gap + .02)) got.push(s); } pool = got.sort((a, b) => a.k - b.k); for (const s of pool) s.d[d] = true;
  }
  // three-finger chords only where there is time for them; on medium the chords that matter most
  const E = S.filter(s => s.d.expert); E.forEach((s, i) => { const g = Math.min(i ? s.dt - E[i - 1].dt : 1, i + 1 < E.length ? E[i + 1].dt - s.dt : 1); if (s.size === 3 && g < .2) s.size = 2; const stuck = (o, g) => o && g < .1 && !sameChord(o, s) && !(G.pedal && o.key === G.pedal && o.chord < 2); if (s.chord > 1 && (stuck(E[i - 1], i ? s.dt - E[i - 1].dt : 1) || stuck(E[i + 1], i + 1 < E.length ? E[i + 1].dt - s.dt : 1))) s.size = 1; });
  const M = S.filter(s => s.d.medium && s.chord > 1).sort((a, b) => b.v + .4 * metrical(b.k) - a.v - .4 * metrical(a.k)), total = S.filter(s => s.d.medium).length; M.slice(0, Math.max(M.length ? 1 : 0, Math.ceil(total * D.medium.chord))).forEach(s => { s.pair = true; });
}
const sameChord = (a, b) => a.chord > 1 && b.chord > 1 && a.sing.join() === b.sing.join();
