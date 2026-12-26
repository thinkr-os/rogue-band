import { hash, rng } from '../core/rng.js';
import { clampInt, lowerBound, percentile } from './dsp.js';
import { TPB } from './groove.js';
import { assignLanes, chordMask, laneOf, pitchMap, popc } from './lanes.js';
import { BASS, DRUM, RIFF, VOX, holdEnd } from './voices.js';

const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
export const DIFFS = ['beginner', 'easy', 'medium', 'hard', 'expert'];
/** lanes, minimum gap (s and beats), notes/s ceiling at energy 0 and 1, allowed ticks (multiple of), chord share, longest silence tolerated (s) */
export const D = {
  expert: { n: 5, gap: .072, gapB: 0, lo: 4.6, hi: 8.6, grid: 1, chord: 1, hole: 1.6, sus: .3 },
  hard: { n: 5, gap: .148, gapB: .2, lo: 2.9, hi: 5.2, grid: 3, chord: .8, hole: 2, sus: .4 },
  medium: { n: 4, gap: .25, gapB: .32, lo: 1.8, hi: 2.9, grid: 4, chord: .45, hole: 2.5, sus: .45 },
  easy: { n: 3, gap: .42, gapB: .48, lo: 1.05, hi: 1.55, grid: 12, chord: 0, hole: 3.2, sus: .55 },
  beginner: { n: 3, gap: .72, gapB: .95, lo: .62, hi: .9, grid: 12, chord: 0, hole: 4.2, sus: .7 },
};
export const PRIOR = { intro: [1.3, .9, .85, .7], verse: [1.2, .92, .92, .78], chorus: [1.3, 1.12, .8, .75], build: [1.1, .85, .75, 1.1], drop: [1.35, .8, .95, .88], breakdown: [1.25, 1.1, .8, .65], solo: [1.6, .7, .65, .65], outro: [1.2, .95, .85, .75] };
/** Chord share of expert notes by section kind. */
const CHORDS = { intro: .1, verse: .12, chorus: .24, build: .14, drop: .28, breakdown: .1, solo: .06, outro: .14 };

/** 1 on the downbeat, falling with metrical depth; what makes reductions keep the strong beats. */
export function metrical(tick) { const b = tick % TPB, q = Math.floor(tick / TPB) % 4; if (b === 0) return q === 0 ? 1 : q === 2 ? .82 : .72; if (b === 12) return .48; if (b === 6 || b === 18) return .24; if (b === 8 || b === 16) return .34; return .08; }

/** Which voice leads in each 4-bar block of each section, from what is actually salient there. */
export function planVoices(events, bars, sections, st, { avoid = null, favour = null } = {}) {
  const plan = new Uint8Array(bars.length), second = new Uint8Array(bars.length);
  for (const s of sections) {
    const pr = PRIOR[s.kind] || PRIOR.verse, blocks = []; for (let a = s.i0; a < s.i1; a += 4) { const z = s.i1 - a < 6 ? s.i1 : a + 4; blocks.push([a, z]); if (z === s.i1) break; }
    const score = blocks.map(([a, z]) => { const e0 = st[a].e0, e1 = st[z - 1].e1, len = Math.max(1, bars[z - 1].t1 - bars[a].t0), out = [0, 0, 0, 0], half = new Set(); for (let v = 0; v < 4; v++) { half.clear(); let c = 0, w = 0, on = 0; for (let i = e0; i < e1; i++) { const e = events[i], x = e.w[v]; if (x < .33) continue; c++; w += Math.min(1, x); on += (e.on ?? .5) * Math.min(1, x); half.add(Math.floor((e.t - bars[a].t0) / (len / (z - a) / 2))); } const r = c / len, fit = r < 1.4 ? .35 + .65 * r / 1.4 : r > 7.5 ? .85 : 1; out[v] = c ? (w / c) * (.3 + .7 * Math.min(1, half.size / ((z - a) * 2))) * fit * (.6 + .4 * on / w) * pr[v] : 0; } return out; });
    const tot = [0, 1, 2, 3].map(v => score.reduce((a, b, i) => a + b[v] * (blocks[i][1] - blocks[i][0]), 0) * (favour ? favour[v] : 1)), rank = [0, 1, 2, 3].sort((a, b) => tot[b] - tot[a]);
    let streak = 0, was = -1; blocks.forEach(([a, z], i) => { const sc = score[i].map((x, v) => x * (favour ? favour[v] : 1)); let p = rank[0]; const o = [0, 1, 2, 3].sort((x, y) => sc[y] - sc[x]); if (sc[o[0]] > sc[p] * 1.45 + .05) p = o[0]; 
      // eight bars of the same part is a phrase; if another part is nearly as strong, hand over for the next eight
      if (!avoid && p === was && streak >= 8 && sc[o[0]] > 0) { const alt = o.find(v => v !== p); if (sc[alt] > .7 * sc[p]) p = alt; } if (p === was) streak += z - a; else { was = p; streak = z - a; }
      if (avoid && avoid[a] === p) p = o.find(v => v !== avoid[a] && sc[v] > .12) ?? (p === BASS ? DRUM : BASS); for (let b = a; b < z; b++) { plan[b] = p; second[b] = o.find(v => v !== p); } });
  }
  return { plan, second };
}

/**
 * Builds one playable track (all five difficulties). Works on groups of matching bars so that a repeated bar gets the same pattern,
 * then renders every bar with the onsets that are really there.
 */
export function buildTrack({ fx, events, grid, groove, bars, sections, st, rolls, plan, second, seed, free, energyAt, sim, solo = true }) {
  const nB = bars.length, secOf = new Int16Array(nB); sections.forEach((s, i) => { for (let b = s.i0; b < s.i1; b++) secOf[b] = i; });
  // 1. weight of every event for the part being played
  const hits = Array.from({ length: nB }, () => []);
  for (const e of events) {
    const b = e.bar, p = plan[b], q = second[b], w = e.w; let o = 0, sum = 0; for (let v = 0; v < 4; v++) if (v !== p) { o = Math.max(o, w[v] * (v === q ? .68 : .56)); sum += Math.min(1, w[v]); }
    const W = (Math.max(w[p], o) + .13 * sum) * (free ? 1 : .72 + .28 * e.on) * (e.soft && p !== VOX ? .6 : 1), tick = clampInt(e.k - bars[b].b0 * TPB, 0, bars[b].n * TPB - 1), l = hits[b], prev = l[l.length - 1];
    const v = w[p] >= o * .8 ? p : w.indexOf(Math.max(...w)); const hv = v === DRUM ? (w[RIFF] > .4 ? RIFF : w[BASS] > .6 ? BASS : -1) : v, h = { e, tick, W, v, t: e.gt, hold: W > .3 && hv >= 0 ? holdEnd(fx, e, hv, e.t + 4) - e.t : 0 }; if (prev && prev.tick === tick) { if (prev.W < W) l[l.length - 1] = h; } else l.push(h);
  }
  // rolls swallow the hits they are made of
  const rollAt = rolls.filter(r => plan.length).map(r => ({ ...r })); for (const r of rollAt) for (let b = 0; b < nB; b++) if (bars[b].t1 > r.t && bars[b].t0 < r.end) hits[b] = hits[b].filter(h => h.t < r.t - .02 || h.t > r.end + .02 || (h.e.snare < .3 && h.e.hat < .2 && h.W > .95 && false));
  // 2. group matching bars
  const vec = hits.map((l) => { const v = new Float32Array(50); for (const h of l) { const k = h.tick >> 1; if (k < 48) { v[k] += h.W; if (k) v[k - 1] += h.W * .4; v[k + 1] += h.W * .4; } } let n = 1e-6; for (const x of v) n += x * x; n = 1 / Math.sqrt(n); for (let i = 0; i < 50; i++) v[i] *= n; return v; });
  const groups = [], groupOf = new Int32Array(nB);
  for (let b = 0; b < nB; b++) {
    let best = -1, bv = free ? 2 : .76; const kind = sections[secOf[b]].kind; for (let g = groups.length - 1; g >= 0; g--) { const G = groups[g]; if (G.p !== plan[b] || G.kind !== kind || G.n !== bars[b].n) continue; let s = 0; for (let i = 0; i < 48; i++) s += G.c[i] * vec[b][i]; s /= G.norm; if (s < .7) continue; s *= .74 + .26 * pitchMatch(hits[G.m[0]], hits[b]); if (sim) { let q = 0; for (const m of G.m.slice(-6)) q = Math.max(q, sim(m, b)); s += .3 * Math.max(0, q - .55); } if (s > bv) { bv = s; best = g; } }
    if (best < 0) { groups.push({ m: [b], p: plan[b], kind, n: bars[b].n, c: Float32Array.from(vec[b]), norm: 1 }); groupOf[b] = groups.length - 1; } else { const G = groups[best]; G.m.push(b); groupOf[b] = best; for (let i = 0; i < 48; i++) G.c[i] += vec[b][i]; let n = 1e-6; for (let i = 0; i < 48; i++) n += G.c[i] * G.c[i]; G.norm = Math.sqrt(n); }
  }
  // 3. canonical pattern per group: ticks most members share, chosen as a nested family of difficulties
  for (const G of groups) canonical(G, hits, bars, energyAt, free);
  // 4. one pitch-to-neck map per kind of section and voice, so a riff keeps its frets when it returns
  const maps = new Map(); for (const G of groups) { const k = G.kind + G.p; if (!maps.has(k)) maps.set(k, [[], []]); const [ps, ws] = maps.get(k); for (const c of G.notes) if (c.p) { ps.push(c.p + (c.pv === BASS ? 0 : 1000)); ws.push(c.W * G.m.length); } }
  for (const [k, [ps, ws]] of maps) { const lo = ps.map((p, i) => p < 1000 ? i : -1).filter(i => i >= 0), hi = ps.map((p, i) => p >= 1000 ? i : -1).filter(i => i >= 0), sub = (ix) => pitchMap(ix.map(i => ps[i] % 1000), ix.map(i => ws[i])); maps.set(k, { [BASS]: sub(lo), [RIFF]: sub(hi), [VOX]: sub(hi) }); }
  // 5. lanes and chords per group, in order of appearance so that joins are smooth
  let ctx = null; for (const G of groups) { voiceLanes(G, maps.get(G.kind + G.p), bars[G.m[0]], ctx, seed); const l = G.notes.filter(c => c.d.expert).at(-1); if (l) ctx = { lane: l.lane, t: bars[G.m[0]].t0 + l.dt, p: l.p }; }
  // 6. render bars
  const out = {}; for (const d of DIFFS) out[d] = render(d, { fx, hits, bars, groups, groupOf, sections, secOf, rollAt, grid, free, energyAt, seed, solo, events });
  return { notes: out, groups, groupOf, hits };
}
function pitchMatch(a, b) { let m = 0, c = 0, j = 0; for (const h of a) { if (!h.e.pitch || h.v === DRUM) continue; while (j < b.length && b[j].tick < h.tick - 2) j++; for (let k = j; k < b.length && b[k].tick <= h.tick + 2; k++) if (b[k].e.pitch && b[k].v !== DRUM) { const d = Math.abs(b[k].e.pitch - h.e.pitch), w = Math.min(h.W, b[k].W); c += w; m += w * (d <= 1 || d === 12 ? 1 : d <= 2 ? .5 : 0); break; } } return c > .6 ? m / c : 1; }

function canonical(G, hits, bars, energyAt, free) {
  const M = G.m, acc = new Map(), b0 = bars[M[0]], len = b0.t1 - b0.t0, tks = b0.n * TPB; let en = 0;
  for (const b of M) { en += energyAt(b) / M.length; for (const h of hits[b]) { const k = h.tick; let c = acc.get(k); if (!c) for (const d of [-1, 1, -2, 2]) if (acc.has(k + d)) { c = acc.get(k + d); break; } if (!c) acc.set(k, c = { k, hold: [], n: 0, W: 0, ps: new Map(), vs: [0, 0, 0, 0], kick: 0, snare: 0, bass: 0, str: 0 }); if (c.last === b) { continue; } c.last = b; c.n++; c.W += h.W; c.vs[h.v] += h.W; const low = h.v === BASS || (h.v === DRUM && (h.e.tonal < .3 || !h.e.pitch) && h.e.ring > .5 && h.e.bass > .5), p = low ? Math.round(h.e.bpitch) : h.v === DRUM && h.e.tonal < .3 ? 0 : h.e.pitch; if (p) { const q = low ? -p : p; c.ps.set(q, (c.ps.get(q) || 0) + h.W); } c.hold.push(h.hold); c.kick += h.e.kick; c.snare += h.e.snare; c.bass += h.e.bass; c.str += h.e.str; } }
  G.en = en; const all = [...acc.values()].sort((a, b) => a.k - b.k), N = M.length;
  G.notes = all.map(c => { let p = 0, pw = 0; for (const [q, w] of c.ps) if (w > pw) { pw = w; p = q; } const share = c.n / N, v = c.vs.indexOf(Math.max(...c.vs)); c.hold.sort((a, b) => a - b); return { k: c.k, dt: c.k / tks * len, share, W: c.W / N * (.6 + .4 * share), own: c.W / c.n, p: Math.abs(p), pv: p < 0 ? BASS : RIFF, hold: c.hold[c.hold.length >> 1], v, kick: c.kick / c.n, snare: c.snare / c.n, bass: c.bass / c.n, str: c.str / c.n, d: {} }; });
  // a note that rings is worth more than the ticks underneath it
  const ring = Math.max(.34, len / b0.n * .55); for (const c of G.notes) { c.sus = c.v !== DRUM && c.hold > ring && c.W > .5 ? c.hold : 0; c.under = 0; } for (const c of G.notes) if (c.sus) for (const o of G.notes) if (o.dt > c.dt + .05 && o.dt < c.dt + Math.min(c.sus, len / b0.n * 2) - .06 && (o.v !== c.v || o.W < .6 * c.W) && o.W < 1.15 * c.W) o.under = Math.max(o.under, Math.min(1, c.W));
  G.sel = {}; let pool = G.notes; const peak = percentile(Float32Array.from(pool, c => c.W), .9) || 1;
  for (const d of ['expert', 'hard', 'medium', 'easy', 'beginner']) { const X = D[d], solo = G.kind === 'solo' && (d === 'expert' || d === 'hard') ? 1.35 : 1, cap = Math.max(1, Math.round((X.lo + (X.hi - X.lo) * en) * solo * len)); pool = pick(pool, X, cap, len, tks, d, peak, free); for (const c of pool) c.d[d] = true; G.sel[d] = pool; }
}
/** Greedy choice by importance under a minimum gap and a density ceiling. */
function pick(pool, X, cap, len, tks, d, peak, free) {
  const beat = len / (tks / TPB), gap = Math.max(X.gap, X.gapB * beat) - .004, mw = { expert: .1, hard: .38, medium: .8, easy: 1.6, beginner: 2.6 }[d], floor = d === 'expert' ? Math.min(.36, .42 * peak) : .2;
  const score = (c) => (c.W - .6 * c.under) / peak + (c.sus ? .16 : 0) + (free ? 0 : mw * metrical(c.k)) + (X.grid > 1 && c.k % X.grid && !free ? (c.k % 8 === 0 && d !== 'beginner' ? -.12 : -1.2) : 0); const s = pool.filter(c => c.W - (d === 'expert' ? .42 : .15) * c.under >= floor).map(c => [score(c), c]).sort((a, b) => b[0] - a[0] || a[1].k - b[1].k), out = [];
  for (const [v, c] of s) { if (out.length >= cap) break; if (d !== 'expert' && v < .18) continue; let ok = true; for (const o of out) if (Math.abs(o.dt - c.dt) < gap) { ok = false; break; } if (ok) out.push(c); } return out.sort((a, b) => a.k - b.k);
}

/** Chooses frets, chords and accents for the notes of one pattern. */
function voiceLanes(G, map, bar, ctx, seed) {
  const ns = G.notes, r = rng(hash(seed + G.kind + G.p + ns.map(c => c.k).join('.'))), top = percentile(Float32Array.from(ns, c => c.W), .9) || 1, ws = [...ns].sort((a, b) => a.W - b.W), rank = new Map(ws.map((c, i) => [c, ns.length > 1 ? i / (ns.length - 1) : .5])), base = r.int(0, 1), flip = r() < .5; let zig = 0;
  for (const c of ns) {
    const f = c.p ? map?.[c.pv] : null; c.flat = !f;
    if (f) { c.x = f(c.p); c.wx = c.v === DRUM ? 1.3 : 2.2; } else if (c.v === DRUM || c.kick > .75 || c.snare > .6) { const sn = c.snare >= c.kick * .8; c.x = sn ? .62 + .12 * Math.min(1, c.snare) : c.kick > .3 ? .1 + base * .12 : .8; c.wx = 1; } else { zig = (zig + 1) % 4; c.x = clamp01(.15 + .6 * rank.get(c) + [0, .12, .24, .12][zig] * (flip ? -1 : 1)); c.wx = .8; }
  }
  const lane = (list, nL, prev) => { const l = assignLanes(list.map(c => ({ x: prev ? prev(c) : c.x * (nL - 1), wx: prev ? 1.1 : c.wx * 16 / ((nL - 1) * (nL - 1)) * .55, p: c.flat ? 0 : c.p, t: bar.t0 + c.dt })), nL, ctx && nL === 5 ? ctx : null); list.forEach((c, i) => { c.l ??= {}; c.l[nL + (prev ? 'h' : '')] = l[i]; }); };
  const E = G.sel.expert; lane(E, 5); for (const c of E) c.lane = c.l[5]; const rest = ns.filter(c => !c.d.expert); if (rest.length) { lane(ns, 5); for (const c of rest) c.lane = c.l[5]; for (const c of E) c.l[5] = c.lane; }
  lane(G.sel.hard, 5, c => c.lane); for (const [d, nL] of [['medium', 4], ['easy', 3]]) { const s = G.sel[d]; spread(s); lane(s, nL, c => c.lo * (nL - 1)); }
  // accents become chords: loud, drum-backed, harmonically solid, and with room around them
  const quota = Math.round(E.length * (CHORDS[G.kind] ?? .12) * (.75 + .5 * G.en)), sc = E.map((c, i) => { const g0 = i ? c.dt - E[i - 1].dt : 1, g1 = i + 1 < E.length ? E[i + 1].dt - c.dt : 1; return [Math.min(g0, g1) < .15 ? -1 : c.str * .7 + .5 * Math.max(c.kick, c.snare) + (c.v !== DRUM ? .25 : 0) + .35 * metrical(c.k) + .2 * Math.min(1, g1), c]; }).filter(x => x[0] > .95).sort((a, b) => b[0] - a[0]).slice(0, quota);
  sc.forEach(([v, c], i) => { c.ch = v > 1.75 && i === 0 && (G.kind === 'chorus' || G.kind === 'drop' || G.kind === 'outro') && G.en > .5 ? 3 : 2; c.fl = c.p ? c.p % 12 : hash(G.kind) % 5; });
  // a lone deep hit with room around it can be an open strum
  c0: if (G.p !== VOX && G.kind !== 'solo') for (let i = 0; i < E.length; i++) { const c = E[i], g0 = i ? c.dt - E[i - 1].dt : .3, g1 = i + 1 < E.length ? E[i + 1].dt - c.dt : .5; if (!c.ch && c.kick > .8 && c.bass > .7 && c.snare < .45 && g0 > .24 && g1 > .24 && c.k % 12 === 0) { c.open = true; break c0; } }
}

/** With fewer notes and frets left the contour is stretched again, so that easy charts also travel. Flat parts walk with the bar. */
function spread(s) {
  const l = s.map(c => c.lane), a = Math.min(...l), z = Math.max(...l); s.forEach((c, i) => { const b = Math.floor(c.k / TPB) % 4, walk = [.15, .6, .3, .9][b]; if (z - a >= 2) c.lo = .75 * (c.lane - a) / (z - a) + .25 * walk; else c.lo = .35 * c.lane / 4 + .65 * walk; });
}
function render(d, { fx, hits, bars, groups, groupOf, sections, secOf, rollAt, grid, free, energyAt, seed, solo, events }) {
  const X = D[d], nL = X.n, key = d === 'hard' ? '5h' : d === 'expert' ? '5' : d === 'medium' ? '4h' : '3h', notes = [], beat = 60 / grid.bpm, gap = Math.max(X.gap, X.gapB * beat) - .012;
  const laneFor = (c) => c.l?.[key] ?? Math.round(c.lane * (nL - 1) / 4);
  for (let b = 0; b < bars.length; b++) {
    const G = groups[groupOf[b]], l = hits[b], used = new Set(), sel = G.sel[d];
    for (const c of sel) {
      let best = null; for (const h of l) { const q = Math.abs(h.tick - c.k); if (q <= 2 && h.W > .3 * c.own && !used.has(h) && (!best || q < Math.abs(best.tick - c.k))) best = h; } if (!best) continue; used.add(best);
      const lane = laneFor(c); let mask = 1 << lane; if (c.ch && X.chord > 0 && (d === 'expert' || d === 'hard' || (d === 'medium' && c.ch3 !== 0 && metrical(c.k) > .7))) mask = chordMask(lane, d === 'expert' ? c.ch : 2, c.fl, nL); if (c.open && (d === 'expert' || d === 'hard') && (b - sections[secOf[b]].i0) % (G.kind === 'drop' ? 2 : 4) === 0) mask = 0;
      notes.push({ t: best.t, dur: 0, lanes: mask, kind: 0, h: best, c, b });
    }
    if (d === 'expert' && G.m.length > 1) for (const h of l) { if (used.has(h) || h.W < Math.max(.8, G.notes.length ? .95 * (G.notes.reduce((a, c) => a + c.own, 0) / G.notes.length) : 0)) continue; notes.push({ t: h.t, dur: 0, lanes: -1, kind: 0, h, c: null, b }); }
  }
  // rolls
  if (d !== 'beginner') for (const r of rollAt) { const minL = d === 'easy' ? .6 : .26; if (r.end - r.t < minL) continue; notes.push({ t: r.t, dur: r.end - r.t, lanes: -2, kind: 3, h: null, c: null, b: 0, r }); }
  notes.sort((a, b) => a.t - b.t);
  fillHoles(notes, d, X, hits, bars, fx, energyAt);
  // spacing across bar lines and around rolls
  let out = []; for (const n of notes) { const p = out[out.length - 1]; if (p) { if (p.kind === 3 && n.t < p.t + p.dur + .03) { if (n.kind === 3) continue; if (n.t - p.t < .3 || n.t < p.t + p.dur - .05) continue; } if (n.t - p.t < gap) { const wn = n.kind === 3 ? 9 : n.h.W + metrical(n.h.tick) * .4, wp = p.kind === 3 ? 9 : p.h.W + metrical(p.h.tick) * .4; if (wn > wp) out[out.length - 1] = n; continue; } } out.push(n); }
  // frets for notes outside the pattern
  for (let i = 0; i < out.length; i++) { const n = out[i]; if (n.lanes >= 0) continue; const p = out[i - 1], q = out[i + 1], a = p ? Math.max(0, laneOf(p.lanes)) : 1, z = q && q.lanes > 0 ? laneOf(q.lanes) : a; if (n.kind === 3) { n.lanes = 1 << clampInt(p && n.t - p.t < .4 ? a : 1 + (hash(seed + Math.round(n.b)) % Math.max(1, nL - 2)), 0, nL - 1); continue; } let x = Math.round((a + z) / 2); if (x === a) x = a + (n.h.e.snare > .5 || a === 0 ? 1 : -1); n.lanes = 1 << clampInt(x, 0, nL - 1); }
  ease(out, nL); breakStreams(out, nL); ease(out, nL); sustains(out, d, X, fx, beat, grid); kinds(out, d, beat, sections, secOf, solo);
  return out.map(n => ({ t: Math.round(n.t * 1e4) / 1e4, dur: Math.round(n.dur * 1e4) / 1e4, lanes: n.lanes, kind: n.kind }));
}

/** Where music plays the player plays: long gaps are filled with the best sounds in them. */
function fillHoles(notes, d, X, hits, bars, fx, energyAt) {
  const flat = hits.flat(), add = []; const lim = X.hole, sp = { expert: .28, hard: .4, medium: .55, easy: .95, beginner: 1.4 }[d], from = bars[0].t0, to = bars[bars.length - 1].t1;
  const hole = (a, z) => { const i0 = lowerBound(flat, a + sp * .9, h => h.t), c = []; for (let i = i0; i < flat.length && flat[i].t < z - sp * .9; i++) if (flat[i].e.str > .16) c.push(flat[i]); c.sort((x, y) => (y.W + .35 * metrical(y.tick)) - (x.W + .35 * metrical(x.tick))); const got = [], n = Math.ceil((z - a) / (lim * .62)); for (const h of c) { if (got.length >= n) break; if (h.W < .14) break; if (got.every(g => Math.abs(g.t - h.t) > sp)) got.push(h); } for (const h of got) add.push({ t: h.t, dur: 0, lanes: -1, kind: 0, h, c: null, b: 0 }); };
  let p = from; for (const n of notes) { if (n.t - p > lim) hole(p, n.t); p = n.t + n.dur; } if (to - p > lim) hole(p, to); if (add.length) { notes.push(...add); notes.sort((a, b) => a.t - b.t); }
}

/** No robotic streams: after a few identical quick strums the hand moves to a neighbour and back. Real repeated pitches get more patience. */
function breakStreams(out, nL) {
  let run = 0; for (let i = 1; i < out.length; i++) { const p = out[i - 1], n = out[i]; if (n.lanes === p.lanes && n.lanes > 0 && n.t - p.t < .45 && n.kind !== 3) { run++; const same = n.h?.e.pitch && n.h.e.pitch === p.h?.e.pitch; if (run >= (same ? 5 : 3)) { const l = laneOf(n.lanes), nx = out[i + 1]; let s = l + (l < nL - 1 && (l === 0 || (i >> 1) & 1) ? 1 : -1); if (nx && nx.lanes === 1 << s && l > 0 && l < nL - 1) s = 2 * l - s; const m = s > l ? n.lanes << (s - l) : n.lanes >> (l - s); if (popc(m & ((1 << nL) - 1)) === popc(n.lanes)) n.lanes = m; else n.lanes = 1 << s; run = 0; } } else run = 0; }
}
function sustains(out, d, X, fx, beat, grid) {
  const lift = Math.max(.085, Math.min(.16, beat * .22)), u = beat / 4;
  for (let i = 0; i < out.length; i++) {
    const n = out[i]; if (n.kind === 3 || !n.h) continue; const nx = out[i + 1], room = (nx ? nx.t : n.t + 4) - n.t - lift; if (room < X.sus) continue; const e = n.h.e;
    // the pattern's typical length keeps repeats alike; the sound itself has the last word
    let dur = n.c && n.c.hold ? Math.min(n.h.hold * 1.35 + .05, Math.max(n.c.hold, n.h.hold * .8)) : n.h.hold; dur = Math.min(room, dur); if (dur < X.sus * (n.h.v === DRUM ? 1.35 : 1)) continue;
    const q = Math.round(dur / u) * u; if (q <= room && Math.abs(q - dur) < .08) dur = q; n.dur = Math.min(dur, room); if (n.lanes === 0 && n.dur < .6) n.dur = 0;
  }
}
/** Nothing unplayable: quick leaps shrink, and quick chord changes keep one shape. */
function ease(out, nL) {
  for (let i = 1; i < out.length; i++) { const p = out[i - 1], n = out[i], g = n.t - p.t; if (n.kind === 3 || n.lanes <= 0 || p.lanes <= 0) continue; if (g < .17 && popc(n.lanes) > 1 && popc(p.lanes) > 1 && n.lanes !== p.lanes) n.lanes = n.lanes & -n.lanes; const a = laneOf(p.lanes), b = laneOf(n.lanes); if (g < .165 && Math.abs(a - b) > 2) { const q = out[i + 1], t = a + (b > a ? 2 : -2); n.lanes = 1 << clampInt(q && q.lanes === 1 << t && q.t - n.t < .165 ? a + (b > a ? 1 : -1) : t, 0, nL - 1); } }
}
/** HOPOs for quick legato motion, taps for the fastest solo runs, strums on accents. */
function kinds(out, d, beat, sections, secOf, solo) {
  if (d === 'beginner' || d === 'easy') return; const lim = Math.min(.205, Math.max(.125, beat * .36));
  for (let i = 1; i < out.length; i++) { const p = out[i - 1], n = out[i]; if (n.kind === 3 || p.kind === 3 || n.lanes <= 0 || p.lanes < 0) continue; const g = n.t - p.t; if (g > lim || popc(n.lanes) !== 1 || n.lanes === p.lanes || (p.lanes & n.lanes)) continue; const e = n.h.e, hard = Math.max(e.kick, e.snare) > .8 && g > .11; if (hard && n.h.v === DRUM) continue; if (d === 'medium' && g < .2 && popc(p.lanes) > 1) continue; n.kind = 1; }
  if (d !== 'expert' || !solo) return;
  // sustained fast single-note passages in solos (or anywhere above ~9/s) become taps
  for (let i = 0; i < out.length;) { let j = i; while (j + 1 < out.length && out[j + 1].t - out[j].t < .135 && popc(out[j + 1].lanes) === 1 && out[j + 1].kind !== 3) j++; const n = j - i + 1, nps = n > 1 ? (n - 1) / (out[j].t - out[i].t) : 0, s = sections[secOf[Math.min(secOf.length - 1, out[i].b)]]; if (n >= 7 && ((s?.kind === 'solo' && nps > 7.2) || nps > 9.2)) for (let k = i + 1; k <= j; k++) if (out[k].lanes !== out[k - 1].lanes) out[k].kind = 2; i = j + 1; }
}
