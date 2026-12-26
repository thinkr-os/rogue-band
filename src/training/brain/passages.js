import { clamp } from '../../core/math.js';
import { KIND } from '../../core/types.js';
import { rng } from '../../core/rng.js';
import { TempoMap } from '../../game/tempo.js';
import { gridClass, stepClass } from './log.js';
import { L, chartArrays, letters, single, top } from './features.js';
import { STYLES, HANDS } from './generator.js';
import { buildRiff, facetShare } from './notation.js';
import { voice } from './generator.js';
import { ROOTS, tonicOf, SCALE_NAME } from './theory.js';
import { scaleOf } from './generator.js';

/** Which notes of a passage the player is likely to lose: the ones to look at. p = chance of a miss per chart note. */
export function sharpen(r, p) { const own = r.index.reduce((s, i) => s + p[i], 0) / r.index.length, crit = r.index.map((i, k) => p[i] > Math.max(.09, own * 1.3) ? k : -1).filter(k => k >= 0); return { ...r, crit, focus: crit, percent: 100 * (1 - own) }; }
/** A song cut into bars: what is in each, how likely each is to go wrong, and which bars are the same bar again. */
export function barsOf(chart, arrays, risk = null) {
  const A = arrays, tm = new TempoMap(chart.tempo), per = tm.perBar, first = tm.first % per, bars = new Map(), get = (b) => { let x = bars.get(b); if (!x) bars.set(b, x = { b, notes: [], miss: 0, sig: '', set: null, group: -1 }); return x; };
  for (let i = 0; i < A.n; i++) { let pos = (tm.beatAt(A.notes[i].t) - first) / per, b = Math.floor(pos + 1e-3), at = (pos - b) * per; if (at > per - .06) { b++; at = 0; } const x = get(b); x.notes.push({ i, at: Math.max(0, at) }); x.miss += risk ? risk[i] : .05; }
  const list = [...bars.values()].sort((a, b) => a.b - b.b), groups = []; for (const x of list) { x.set = new Set(x.notes.map(n => `${Math.round(n.at * 4)}:${A.lanes[n.i]}`)); x.sig = [...x.set].join(' '); const g = groups.findIndex(g => g.sig === x.sig || alike(g.set, x.set)); if (g >= 0) { x.group = g; groups[g].n++; } else { x.group = groups.length; groups.push({ sig: x.sig, set: x.set, n: 1 }); } }
  return { tm, per, first, list, by: bars, groups, A };
}
const alike = (a, b) => { if (Math.abs(a.size - b.size) > 2 || a.size < 4) return false; let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.max(a.size, b.size) >= .8; };

/** Bars from..from+w-1 of a song as a Riff that plays the real recording. */
export function passage(chart, S, from, w, { id, name, difficulty = '', key = null } = {}) {
  const { tm, per, first, A } = S, b0 = first + from * per, t0 = Math.max(0, tm.timeAt(b0)), t1 = Math.min(chart.duration || 1e9, tm.timeAt(b0 + w * per)), beats = w * per, bpm = 60 * beats / Math.max(.2, t1 - t0), idx = []; for (let b = from; b < from + w; b++) for (const n of S.by.get(b)?.notes || []) idx.push([n.i, (b - from) * per + n.at]);
  const notes = idx.map(([i]) => { const n = A.notes[i]; return { t: Math.max(0, +(n.t - t0).toFixed(5)), dur: +Math.min(n.dur, Math.max(0, t1 - n.t - .05)).toFixed(4), lanes: n.lanes, kind: n.kind }; }); if (notes[0]?.kind === KIND.HOPO) notes[0].kind = KIND.STRUM; for (const n of notes) if (n.dur < .1) n.dur = 0;
  const hand = guitarHand(key), sec = [...(chart.sections || [])].reverse().find(s => s.t <= t0 + .1), riff = { id: id || `song-${chart.songId}-${from}-${w}`, name: name || (sec ? `${sec.name}${w ? `, bar ${barIn(S, sec, from)}` : ''}` : `Bar ${from + 1}`), bpm: +bpm.toFixed(3), bars: w, beatsPerBar: per, swing: 0, key: key || 'E minor', scale: key ? scaleOf(key) : 'minor', tonic: tonicOf(key || 'E'), style: '', techniques: [], level: 0, source: 'song', song: { songId: chart.songId, start: +t0.toFixed(4), end: +t1.toFixed(4) }, notes, pitches: notes.map(n => pitchesFor(n.lanes, hand)), at: idx.map(x => +x[1].toFixed(4)), art: notes.map(() => ''), chords: Array(w).fill(hand[0]), lead: false, index: idx.map(x => x[0]), from, section: sec?.name || '', difficulty };
  riff.share = facetShare(riff); riff.techniques = Object.entries(riff.share).filter(([k, v]) => v > .3 && !/^(lane|move|swap|strum)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]); return riff;
}
const barIn = (S, sec, from) => Math.max(1, from - Math.round((S.tm.beatAt(sec.t + .02) - S.first) / S.per) + 1);
const guitarHand = (key) => { const t = key ? tonicOf(key) : 4; let r = 40; while (((r - t) % 12 + 12) % 12) r++; return [r, r + 3, r + 5, r + 7, r + 10]; };
const pitchesFor = (m, h) => { if (!m) return [h[0] - 12 > 27 ? h[0] - 12 : h[0]]; const l = Math.log2(m & -m); return single(m) ? [h[l] + (l > 2 ? 0 : 0)] : [h[l], h[l] + 7, h[l] + 12]; };

/**
 * The few passages that decide this song for this player, the most expensive first. Material that comes back counts once, with everything it costs.
 * Extras on each riff: count (times it comes back), misses (notes it costs in the whole song), share (of all expected misses → `weight`), percent (expected now, 0..100).
 */
export function songRiffs(chart, difficulty = 'medium', skills = null, { max = 5, arrays = null, track = 'guitar', key = null, risk = null } = {}) {
  const A = arrays || skills?.combos?.arrays(chart, difficulty, track) || chartArrays(chart.tracks[track]?.[difficulty] || chart.tracks.guitar[difficulty] || [], new TempoMap(chart.tempo), 1, { gridClass, stepClass }); if (A.n < 6) return [];
  const p = risk || (skills ? skills.risk(A) : Float32Array.from(A.gap, g => g ? Math.min(.6, .02 + (1000 / g / 12) ** 2) : .02)), S = barsOf(chart, A, p), total = p.reduce((a, b) => a + b, 0), left = S.groups.map(() => 1), cost = S.groups.map(() => 0), heads = new Set((chart.sections || []).map(s => Math.round((S.tm.beatAt(s.t + .02) - S.first) / S.per))), byB = S.by, out = []; for (const x of S.list) cost[x.group] += x.miss; const secs = [...heads].sort((a, b) => a - b), inSec = (b) => { let h = 0; for (const s of secs) if (s <= b) h = s; return b - h; };
  const wins = new Map(); for (const w of [1, 2, 4]) for (const x of S.list) { const g = []; let n = 0, m = 0; for (let b = x.b; b < x.b + w; b++) { const y = byB.get(b); if (!y) break; g.push(y.group); n += y.notes.length; m += y.miss; } if (g.length < w || n < 4 || x.b < 0) continue; const k = g.join('-'), e = wins.get(k), q = inSec(x.b), head = q === 0 ? 2 : q % 4 === 0 ? 1.5 : q % w === 0 ? 1 : -1.5; if (!e) wins.set(k, { w, b: x.b, g, n, m, head, count: 1, ends: x.b + w }); else { if (x.b >= e.ends) { e.count++; e.ends = x.b + w; } if (head > e.head) { e.head = head; e.b = x.b; e.m = m; e.n = n; } } }
  while (out.length < max) {
    let best = null, bs = 0; for (const e of wins.values()) { const u = [...new Set(e.g)], fresh = u.reduce((s, g) => s + cost[g] * left[g], 0); if (fresh <= 0) continue; const perNote = fresh / u.reduce((s, g) => s + S.groups[g].n * Math.max(1, S.groups[g].set.size), 0), v = fresh * Math.sqrt(perNote + .01) * [0, .8, 1, 0, .8][e.w] * (1 + .1 * e.head); if (v > bs) { bs = v; best = { e, u, fresh }; } }
    if (!best || best.fresh < Math.max(.25, total * .02) && out.length) break; const { e, u, fresh } = best, r = passage(chart, S, e.b, e.w, { key, difficulty }); let own = 0; for (const i of r.index) own += p[i]; r.count = Math.max(...u.map(g => S.groups[g].n)); r.misses = fresh; r.weight = fresh / total; r.percent = 100 * (1 - own / r.index.length); r.level = clamp(own / r.index.length * 3); r.focus = r.index.map((i, k) => [p[i], k]).filter(x => x[0] > Math.max(.09, own / r.index.length * 1.3)).map(x => x[1]); r.crit = r.focus;
    out.push(r); for (const g of u) left[g] = 0;
  } return out;
}
/** The same passage with a bar of what comes before and after: hitting it out of nowhere is half the skill. */
export function widen(riff, chart, { arrays, key = null } = {}) { const S = barsOf(chart, arrays), a = S.by.has(riff.from - 1) ? 1 : 0, z = S.by.has(riff.from + riff.bars) ? 1 : 0; if (!a && !z) return riff; const w = Math.min(riff.bars + a + z, 6), r = passage(chart, S, riff.from - a, w, { id: `${riff.id}-wide`, name: `${riff.name}, in context`, key }); r.focus = r.index.map((i, k) => riff.index.includes(i) ? k : -1).filter(k => k >= 0); const cr = new Set((riff.crit || []).map(k => riff.index[k])); r.crit = r.index.map((i, k) => cr.has(i) ? k : -1).filter(k => k >= 0); r.wide = true; return r; }

/** Real passages that contain a combination: short, with as much of it as possible. hits = combos.inChart(...).at */
export function passagesWith(chart, hits, { arrays, n = 2, key = null, difficulty = '' } = {}) {
  const S = barsOf(chart, arrays), per = new Map(), barOf = new Map(); for (const x of S.list) for (const n of x.notes) barOf.set(n.i, x.b); const whole = (b, w) => hits.filter(h => barOf.get(h.index) >= b && barOf.get(h.crit ?? h.index) < b + w && barOf.get(h.crit ?? h.index) >= b); for (const h of hits) { const b = barOf.get(h.index), z = barOf.get(h.crit ?? h.index); if (b != null) per.set(b, 1); if (z != null) per.set(z, 1); } const used = new Set(), out = [];
  const c = [...per.keys()].flatMap(b => [[b, 1], [b, 2], [b - 1, 2]]).filter(([b, w]) => b >= 0 && S.by.has(b) && S.by.has(b + w - 1)).map(([b, w]) => { let k = 0, m = 0; for (const h of whole(b, w)) k += .08 + (h.risk ?? 1); const ts = []; for (let q = b; q < b + w; q++) { m += S.by.get(q).notes.length; for (const n of S.by.get(q).notes) ts.push(S.A.notes[n.i].t); } const len = S.tm.timeAt(S.first + (b + w) * S.per) - S.tm.timeAt(S.first + b * S.per); let hole = ts.length ? ts[0] + len - ts[ts.length - 1] : 9; for (let i = 1; i < ts.length; i++) hole = Math.max(hole, ts[i] - ts[i - 1]); return { b, w, v: k / (m + 6) * (hole > 2.6 || m < 5 ? .2 : 1) + (b % 2 === 0 ? .01 : 0) + (w === 2 ? .02 : 0), sig: Array.from({ length: w }, (_, q) => S.by.get(b + q).group).join('-') }; }).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  for (const x of c) { if (out.length >= n) break; if (x.sig.split('-').some(g => used.has(g))) continue; x.sig.split('-').forEach(g => used.add(g)); const r = passage(chart, S, x.b, x.w, { key, difficulty }); r.focus = r.index.map((i, k) => hits.some(h => i >= h.index && A_t(S, i) <= h.end + .01) ? k : -1).filter(k => k >= 0); r.crit = r.index.map((i, k) => hits.some(h => h.crit === i) ? k : -1).filter(k => k >= 0); out.push(r); } return out;
}
const A_t = (S, i) => S.A.notes[i].t;

const snapBeat = (x) => { let best = x, d = 1e9; for (const [g, price] of [[4, 0], [3, .03], [6, .04], [8, .045]]) { const q = Math.round(x * g) / g, e = Math.abs(x - q) + price; if (e < d) { d = e; best = q; } } return best; };
/**
 * Generated riffs that lead up to a passage of a song, same fingers, same rhythm, new tune, so that the hand knows it before the song asks:
 *  1. bones: the notes that carry it, around the spot that goes wrong   2. knot: the hardest stretch on its own, with air after it   3. twin: every note of it
 * They get their tempo from the coach.
 */
export function steppingStones(riff, skills = null, { style = 'hardrock', key = null, seed = 1, difficulty = 'hard', risk = null } = {}) {
  const st = STYLES[style] || STYLES.hardrock, r = rng(seed * 991 + riff.notes.length), per = riff.beatsPerBar, bars = riff.bars, at = riff.at.map(snapBeat), A = chartArrays(riff.notes, new TempoMap({ bpm: riff.bpm, beats: Array.from({ length: bars * per + 2 }, (_, i) => i * 60 / riff.bpm), beatsPerBar: per, firstDownbeat: 0 }), 1, { gridClass, stepClass }), p = risk || (skills ? skills.risk(A) : Float32Array.from(A.gap, g => g ? Math.min(.6, (100 / g) ** 1.5 * .1 + .02) : .02));
  const tonic = tonicOf(key || st.keys[0]), scale = key ? scaleOf(key) : st.scales[0], bpm = clamp(riff.bpm, 50, 210), hands = HANDS[difficulty] || HANDS.hard, low = Math.min(...riff.notes.map(n => n.lanes ? Math.log2(n.lanes & -n.lanes) : 5)), home = low > 4 ? 0 : low, make = (ev, nb, kind, name) => { ev = ev.filter(e => e.at < nb * per - 1e-3).sort((a, b) => a.at - b.at).reduce((a, e) => { const q = a[a.length - 1]; if (!q || (e.at - q.at) * 60 / bpm > .062 && e.at - q.at > .12) a.push(e); else if (e.hot && !q.hot) a[a.length - 1] = e; return a; }, []); ev.forEach((e, i) => { const nx = ev[i + 1]?.at ?? nb * per; e.len = Math.min(e.hold || 1, nx - e.at); if (e.kind === KIND.HOPO && (!i || ev[i - 1].lanes === e.lanes || e.at - ev[i - 1].at > 1.01)) e.kind = 0; e.hard = Math.abs(e.at - Math.round(e.at)) < .02; }); if (ev.length < 2) return null; ev.role = 'melody'; ev.feel = 'song'; const v = voice(ev, { st: { ...st, mute: st.mute * .5 }, tonic, scale, bars: nb, prog: r.pick(st.prog), home, style }); const x = buildRiff({ id: `stone-${kind}-${riff.id}`, name, bpm, bars: nb, beatsPerBar: per, key: key || `${st.keys[0]} ${SCALE_NAME[scale]}`, scale, style, techniques: riff.techniques, level: 0, source: 'generated', events: ev, roots: v.roots, lead: v.lead }); x.share = facetShare(x); x.stone = kind; x.focus = ev.map((e, i) => e.hot ? i : -1).filter(i => i >= 0); x.crit = x.focus; return x; };
  const all = riff.notes.map((n, i) => ({ at: at[i], lanes: n.lanes, kind: n.kind, hold: n.dur ? n.dur * riff.bpm / 60 + .1 : 0, hot: p[i] > .1, p: p[i] })), order = all.map((e, i) => i).sort((a, b) => p[b] - p[a]), hot = order[0]; const near = (i) => Math.abs(i - hot) <= 2, w = (e) => (Math.abs(e.at - Math.round(e.at)) < .02 ? 2 : Math.abs(e.at * 2 - Math.round(e.at * 2)) < .02 ? 1 : 0);
  const out = []; if (all.length > 8) { const keep = all.filter((e, i) => near(i) || w(e) === 2 || (w(e) === 1 && i % 2 === 0)).map(e => ({ ...e })); if (keep.length < all.length * .85) out.push(make(keep, bars, 'bones', 'The bones of it')); }
  if (all.length > 5) { const c = all[hot], from = Math.max(0, hot - 3), piece = all.slice(from, hot + 2), a0 = Math.floor(piece[0].at + 1e-3), len = piece[piece.length - 1].at - a0, slot = len <= per / 2 - .2 ? per / 2 : per, ev = []; for (let b = 0; b < 2 * per; b += slot) for (const e of piece) if (e.at - a0 < slot - .01) ev.push({ ...e, at: b + e.at - a0 }); if (c) out.push(make(ev, 2, 'knot', 'The knot in it')); }
  out.push(make(all.map(e => ({ ...e })), bars, 'twin', 'Same fingers, other song')); return out.filter(Boolean);
}
export { letters, L, top, ROOTS };
