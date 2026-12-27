import { FRETS } from '../../core/frets.js';
import { KIND } from '../../core/types.js';
import { rng } from '../../core/rng.js';
import { clamp, popcount5 } from '../../core/math.js';
import { TempoMap } from '../../game/tempo.js';
import { STEP_BEATS, gridClass } from './log.js';
import { single, top } from './features.js';
import { CONTOUR, FIGURE, RHYTHM, STYLES } from './styles.js';
import { ROOTS, SCALE_NAME, className, climb, stepBy, tonicOf } from './theory.js';
import { buildRiff, facetShare, peakPace } from './notation.js';

/** What a difficulty may ask of the hands. Mirrors the song charts (analysis/arrange.js). */
export const HANDS = { beginner: { get nL() { return FRETS.beginner; }, chord: 1, hopo: false, gap: .5 }, easy: { get nL() { return FRETS.easy; }, chord: 1, hopo: false, gap: .33 }, medium: { get nL() { return FRETS.medium; }, chord: 2, hopo: false, gap: .2 }, hard: { get nL() { return FRETS.hard; }, chord: 2, hopo: true, gap: .12 }, expert: { get nL() { return FRETS.expert; }, chord: 3, hopo: true, gap: .066 } };
export const paceAt = (level) => 1.5 * 2 ** (clamp(level) * Math.log2(11 / 1.5));
const LANES = 'GRYBO', maskOf = (s) => s === 'open' ? 0 : [...s].reduce((m, c) => m | 1 << LANES.indexOf(c), 0), one = (l) => ({ lanes: 1 << l, kind: 0 }), H = (l) => ({ lanes: 1 << l, kind: 1 });
const letter = (c) => LANES.indexOf(c), pick = (r, w) => { const e = Object.entries(w).filter(x => x[1] > 0); let s = 0; for (const x of e) s += x[1]; let k = r() * s; for (const [id, v] of e) if ((k -= v) <= 0) return id; return e[0][0]; };

/**
 * How a facet is asked for: cells (short lane patterns to weave in), or a feel, a role and knobs. want = the share of notes that makes a riff "about" it.
 */
function brief(id, r, nL) {
  const [a, b] = id.split(':'), up = () => { const l = r.int(0, nL - 2); return l; };
  switch (a) {
    case 'lane': { const l = Math.min(nL - 1, letter(b)); return { want: .34, focus: l, cells: [[one(l), one(l ? l - 1 : 1), one(l)], [one(l > 1 ? l - 2 : l + 1), one(l), one(l)]] }; }
    case 'open': return { want: .28, open: .5 };
    case 'move': { const x = letter(b[0]), y = letter(b[1]); return { want: .17, cells: [[one(x), one(y)], [one(x), one(y), one(y > x ? Math.max(0, y - 1) : Math.min(nL - 1, y + 1))]] }; }
    case 'swap': { const x = letter(b[0]), y = letter(b[1]); return { want: .34, cells: [[one(x), one(y), one(x)], [one(y), one(x), one(y)]] }; }
    case 'repeat': return { want: .5, roles: ['pedal'], repeat: 1 };
    case 'jump': { const d = b === '2' ? 2 : 3, l = r.int(0, nL - 1 - Math.min(d, nL - 1)), h = Math.min(nL - 1, l + d); return { want: .28, roles: d === 3 ? ['octave', 'melody'] : ['thirds', 'melody'], cells: [[one(l), one(h)], [one(l), one(h), one(h ? h - 1 : 0)], [one(h), one(l)]] }; }
    case 'shift': return { want: .3, roles: ['octave', 'arp'], cells: [[one(0), one(nL - 1)], [one(nL - 1), one(nL - 2), one(1), one(0)], [one(0), one(1), one(nL - 2), one(nL - 1)]] };
    case 'chord': if (!b) return { want: .5, roles: ['chords'], chord: 1 }; if (b === 'wide') return { want: .3, roles: ['chords'], shapes: [5, 10, ...(nL > 4 ? [20] : [])] }; if (b === 'three') return { want: .3, roles: ['chords'], shapes: [7, 14, ...(nL > 4 ? [28] : [])] };
      if (b === 'change') return { want: .3, roles: ['chords'], chord: 1, change: 1 }; if (b === 'in') return { want: .24, cells: [[one(up()), { lanes: 6, kind: 0 }], [one(0), { lanes: 3, kind: 0 }], [one(2), { lanes: nL > 3 ? 12 : 6, kind: 0 }]] }; if (b === 'out') return { want: .24, cells: [[{ lanes: 3, kind: 0 }, one(2)], [{ lanes: 6, kind: 0 }, one(0)], [{ lanes: 6, kind: 0 }, one(nL - 1)]] };
      return { want: .34, roles: ['chords'], shapes: [maskOf(b)], shapeShare: .55 };
    case 'strum': return { want: .95, roles: ['pedal', 'melody'], legato: 0 };
    case 'hopo': { const l = r.int(0, nL - 3); return b === 'up' ? { want: .32, legato: .7, cells: [[one(l), H(l + 1), H(l + 2)], [one(l), H(l + 1)], [one(l), H(l + 2)]] } : { want: .32, legato: .7, cells: [[one(l + 2), H(l + 1), H(l)], [one(l + 1), H(l)], [one(l + 2), H(l)]] }; }
    case 'trill': { const l = up(), d = r() < .75 ? 1 : Math.min(2, nL - 1 - l); return { want: .3, legato: .7, sub: 4, cells: [[one(l), H(l + d), H(l), H(l + d), H(l), H(l + d), H(l), H(l + d)], [one(l), H(l + d), H(l), H(l + d)]] }; }
    case 'tap': return { want: .4, tap: 1, roles: ['arp', 'melody'], sub: 4 };
    case 'roll': return { want: .06, roll: 1 };
    case 'rhythm': return { 8: { want: .6, sub: 2, feels: ['straight', 'run'] }, 16: { want: .5, sub: 4, feels: ['run', 'gallop', 'bursts'] }, triplet: { want: .6, sub: 3, feels: ['triplet'] }, swing: { want: .5, sub: 3, feels: ['shuffle'] }, offbeat: { want: .3, sub: 2, feels: ['offbeat'] }, sync: { want: .28, sub: 4, feels: ['sync', 'funk', 'trap', 'bounce'] }, rest: { want: .14, feels: ['rests'] } }[b];
    case 'stream': { const n = +b; return { want: n === 12 ? .55 : n === 24 ? .4 : .28, sub: 4, feels: ['run'], solid: 1, stream: n }; }
    case 'hold': return { want: .2, under: 1, feels: ['straight'] };
    case 'sustain': case 'whammy': return { want: .1, long: 1, feels: ['straight'] };
    default: return { want: .2 };
  }
}

/** Five rising pitches for the frets. home = the fret that sounds the tonic. */
function position({ tonic, scale, home, low, spread = 1, nL = 5 }) {
  let root = low - 6; while (((root - tonic) % 12 + 12) % 12) root++; if (root < low - 3) root += 12; const p = [root]; for (let l = home - 1; l >= 0; l--) p.unshift(stepBy(p[0], -spread, tonic, scale)); while (p.length < nL) p.push(stepBy(p[p.length - 1], spread, tonic, scale)); while (p.length < 5) p.push(stepBy(p[p.length - 1], 1, tonic, scale)); return p;
}
/** The same hand over a chord: root, third, fifth and so on, near a given pitch. */
function chordPosition(root, tonic, scale) { return climb(root, 3, tonic, scale === 'pentMinor' || scale === 'blues' ? 'minor' : scale === 'pentMajor' ? 'major' : scale, 2).concat([root + 12, stepBy(root + 12, 2, tonic, scale === 'pentMinor' || scale === 'blues' ? 'minor' : scale === 'pentMajor' ? 'major' : scale)]); }

// ---------- one candidate
/** The plan of a riff: every choice made once, so that its bars belong together. */
function compose(r, o) {
  const { st, nL, hands, bars, briefs, sub, bpm, grid } = o, level = o.level, B = Object.assign({}, ...briefs), cells = o.cells, feels = briefs.flatMap(b => b.feels || []), roles = briefs.flatMap(b => b.roles || []);
  const role = roles.length ? r.pick(roles) : cells.length && r() < .7 ? 'melody' : pick(r, st.role), trip = grid === 12, okFeel = trip ? ['triplet', 'shuffle'] : null;
  // rhythm: bars of one feel, at most as fine as the tempo allows
  const pool = (f, max = sub) => RHYTHM.filter(x => (!f || f.includes(x.feel)) && (trip ? x.s.length === 12 : x.s.length === 16) && x.sub <= max), want = feels.length ? feels.filter(f => pool([f]).length) : []; let feel = want.length ? r.pick(want) : trip ? r.pick(okFeel) : null; if (!feel) { const w = {}; for (const [f, v] of Object.entries(st.feel)) if (pool([f]).length) w[f] = v * (cells.length && f === 'run' ? .4 : 1) * (role === 'chords' && (f === 'run' || f === 'bursts') ? .15 : 1); feel = Object.keys(w).length ? pick(r, w) : 'straight'; }
  let bank = pool([feel]); if (!bank.length) bank = pool(null); const fine = bank.filter(x => x.sub === sub); if (fine.length && (r() < .8 || B.sub)) bank = fine; if (level < .35) bank = bank.filter(x => x.n <= 8).length ? bank.filter(x => x.n <= 8) : bank; if (B.solid) bank = bank.filter(x => x.n >= (sub === 4 ? 13 : 7)).length ? bank.filter(x => x.n >= (sub === 4 ? 13 : 7)) : bank;
  const rA = r.pick(bank).s, rB = r() < .45 ? rA : r.pick(bank).s, roomy = bank.filter(x => /[-.]{3}$/.test(x.s)), rEnd = B.solid ? rA : roomy.length && r() < .7 ? r.pick(roomy).s : trip ? 'X.xx.xX--...' : r.pick(['X.x.x.x.X---....', 'X---x---X---....', 'X.x.X.x.X-------']);
  const c1 = r.pick(Object.keys(CONTOUR)), c2 = r() < .4 ? c1 : r.pick(Object.keys(CONTOUR)), fig = Object.values(FIGURE)[r.int(0, 8)], home = o.home ?? (role === 'pedal' ? 0 : r.pick([0, 0, 1, 1, 2])), base = clampLane(home + r.pick([0, 0, 1, -1]), nL);
  const form = bars === 1 ? ['A'] : bars === 2 ? [['A', 'B'], ['A', 'A2']][r.int(0, 1)] : bars === 3 ? ['A', 'A2', 'B'] : [['A', 'B', 'A', 'C'], ['A', 'A2', 'A', 'C'], ['A', 'A', 'B', 'C'], ['A', 'B', 'A2', 'C']][r.int(0, 3)], made = {}, lift = r.pick([1, 1, -1, 2]);
  const shapes = B.shapes || (nL > 3 ? [3, 6, 12, ...(nL > 4 && level > .3 ? [24] : [])] : [3, 6]); const chordy = (B.chord ? 1 : 0) || (role === 'chords' ? .85 : hands.chord > 1 && level > .25 ? { metal: .12, hardrock: .14, punk: .15, arena: .12, stoner: .15 }[o.style] || .06 : 0);
  const bar = (which, last) => {
    const s = which === 'C' || (last && bars > 1) ? rEnd : which === 'B' ? rB : rA, n = s.length, step = 4 / n, ev = []; for (let i = 0; i < n; i++) if (s[i] === 'x' || s[i] === 'X') { let len = 1; while (s[i + len] === '-') len++; ev.push({ at: i * step, len: len * step, hard: s[i] === 'X', slot: i }); }
    const m = ev.length, shift = which === 'A2' ? lift : 0; let k = 0;
    if (role === 'chords') { const tonicShape = Math.max(0, shapes.findIndex(m => m >> home & 1 && !(m & (1 << home) - 1))), seq = [r() < .6 ? tonicShape : r.int(0, shapes.length - 1)]; while (seq.length < 8) seq.push(clamp(seq[seq.length - 1] + r.pick([1, -1, 1, 2, -1]), 0, shapes.length - 1)); let q = 0; ev.forEach((e, i) => { if (i && (B.change ? e.slot % (n / 4) === 0 || r() < .3 : e.hard || (e.at % 2 === 0 && r() < .7))) q++; const home0 = last && i === m - 1; e.lanes = r() < chordy || B.chord ? shapes[home0 ? tonicShape : seq[q % 8]] : 1 << clampLane(top(shapes[seq[q % 8]]) + r.pick([1, -1]), nL); }); }
    else if (role === 'pedal') { let hi = clampLane(1 + r.int(0, 1) + shift, nL), dir = r.pick([1, 1, -1]); const back = B.repeat ? .85 : .5; ev.forEach((e, i) => { const acc = e.hard || (e.len >= .5 && !B.repeat) || (!e.hard && e.slot % 2 === 0 && r() < (B.repeat ? .1 : .35)); if (i && acc && r() < (B.repeat ? .55 : .8)) { e.lanes = 1 << hi; hi += dir; if (hi >= nL || hi < 1) { dir = -dir; hi = clampLane(hi + 2 * dir, nL); if (hi < 1) hi = 1; } } else e.lanes = r() < back || !i ? 1 : 1 << clampLane(hi - 1, nL); }); }
    else if (role === 'octave') { const lo = r.int(0, Math.max(0, nL - 4)), d = nL > 3 ? r.pick([3, nL - 1 - lo]) : 2; let q = 0; ev.forEach((e, i) => { e.lanes = 1 << clampLane(i % 2 ? lo + d : lo + (e.hard && r() < .4 ? 1 : 0) + (q++ % 4 === 3 ? 1 : 0), nL); }); }
    else if (role === 'arp') { const w = nL === 5 ? r.pick([[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 1], [4, 3, 2, 1, 0, 1, 2, 3], [0, 1, 2, 4, 3, 2, 1, 2]]) : [0, 1, 2, 3, 2, 1].map(x => Math.min(x, nL - 1)); made.arp ??= w; ev.forEach((e) => { e.lanes = 1 << made.arp[(trip ? Math.round(e.at * 3) : Math.round(e.at * sub)) % made.arp.length]; }); }
    else if (role === 'thirds') { let l = base + shift; const w = [0, 2, -1, 2, -1, 2, -3, 2]; ev.forEach((e, i) => { l += i ? w[i % 8] : 0; e.lanes = 1 << fold(l, nL); }); }
    else if (feel === 'run' || (feel === 'triplet' && m > 9)) { const f = trip && fig.length === 4 ? FIGURE.tri : fig, per = f.length; const walk = r.pick([[0, 1, 2, 1], [0, 1, 0, 2], [2, 1, 0, 1], [0, 1, 2, 3]]); ev.forEach((e, i) => { e.lanes = 1 << fold(base + shift + walk[Math.floor(i / per) % 4] + f[i % per] - (which === 'B' ? 1 : 0), nL); }); }
    else { const c = CONTOUR[which === 'B' ? c2 : c1], half = r() < .5; ev.forEach((e, i) => { const q = m <= 5 ? i : half ? i % Math.ceil(m / 2) : Math.floor(i * 8 / Math.max(8, m)); e.lanes = 1 << fold(base - 1 + shift + c[q % 8] + (half && i >= m / 2 && which !== 'B' ? 1 : 0), nL); }); }
    if (chordy && role !== 'chords' && !cells.length) for (const e of ev) if (e.hard && single(e.lanes) && r() < chordy) { const l = top(e.lanes); e.lanes |= 1 << (l < nL - 1 ? l + 1 : l - 1); }
    if (B.open) for (const e of ev) if ((!e.hard || r() < .4) && r() < .62) e.lanes = 0;
    for (const e of ev) { e.kind = 0; e.leg = r(); }
    // the pattern this riff is for, woven in where it falls naturally
    let list = ev; if (cells.length) {
      const times = last && bars > 1 ? 1 : o.weave ?? (r() < .6 ? 2 : 1), spots = trip ? [0, 6] : times > 1 ? r.pick([[0, 8], [4, 12], [0, 8]]) : [r.pick([0, 0, 4, 8])]; let from = 0;
      for (let t = 0; t < times; t++) { const c = cells[(k++ + (o.cellTurn || 0)) % cells.length], cs = c.steps || Array(c.notes.length - 1).fill(c.st), at = Math.ceil(Math.max(from, spots[t] * step) - 1e-6) + (c.phase || 0), total = cs.reduce((a, b) => a + b, 0), end = at + total; if (end > 4 - 1e-6) continue; let q = at; const got = c.notes.map((x, i) => { const e = { at: q, len: Math.min(cs[i] ?? cs[cs.length - 1], 1), lanes: x.lanes, kind: x.kind, hard: i === 0, cell: c.id ?? 1, first: i === 0, crit: i === c.crit }; q += cs[i] ?? 0; return e; }); got[got.length - 1].last = true;
        list = list.filter(e => e.at < at - step * .5 || e.at > end + Math.max(step, c.st ?? .25) * .99); for (const e of list) if (e.at < at && e.at + e.len > at) e.len = at - e.at; list.push(...got); list.sort((a, b) => a.at - b.at); from = end + (c.st ?? .25); }
      join(list, nL, r);
    }
    if (B.roll && (last || bars < 3) && list.length) { const e = { at: 2, len: r.pick([1.5, 2, 1.5]), lanes: 1 << fold(base + 2, nL), kind: KIND.ROLL, hard: true }; list = list.filter(x => x.at < 2 - 1e-6); for (const x of list) x.len = Math.min(x.len, 2 - x.at); list.push(e); }
    if (B.long && list.length) { const keep = []; let q = -1; for (const e of list) { if (e.at < q) continue; if (e.hard && r() < .6) { e.len = r.pick([1.5, 2, 3]); if (e.at + e.len > 4) e.len = 4 - e.at; e.art = 'v'; q = e.at + e.len; } keep.push(e); } list = keep; }
    if (B.under && list.length > 3) { const h = { at: 0, len: 3.5, lanes: 1, kind: 0, hard: true, under: true, art: 'v' }; list = [h, ...list.filter(e => e.at >= .75).map(e => ({ ...e, lanes: single(e.lanes) && e.lanes > 1 ? e.lanes : 1 << (1 + r.int(0, nL - 2)) }))]; }
    return list;
  };
  const ev = []; form.forEach((f, b) => { const last = b === bars - 1, key = f + (last ? '!' : ''); if (!made[key]) made[key] = f === 'A2' && made.A && !cells.length ? made.A.map(e => ({ ...e, lanes: moved(e.lanes, lift, nL) })) : bar(f, last); for (const e of made[key]) ev.push({ ...e, at: e.at + b * 4 }); });
  if (B.tap) for (const e of ev) if (single(e.lanes) && e.len <= .5) e.kind = KIND.TAP; ev.role = role; ev.feel = feel; ev.home = home; ev.form = form; settle(ev, { nL, hands, r, home, legato: B.legato ?? (hands.hopo ? st.legato * (level > .4 ? 1 : .6) : 0), bpm, bars, cells, cadence: !B.shapes && role !== 'octave' }); return ev;
}
const clampLane = (l, nL) => Math.max(0, Math.min(nL - 1, l)), fold = (l, nL) => { const p = 2 * (nL - 1); l = ((l % p) + p) % p; return l < nL ? l : p - l; };
const moved = (m, by, nL) => { if (!m) return 0; if (by > 0) while (by-- > 0 && !(m >> (nL - 1) & 1)) m <<= 1; else while (by++ < 0 && !(m & 1)) m >>= 1; return m; };
/** Notes around a woven-in pattern lean towards it: the one before is a neighbour of its first note, the one after of its last. */
function join(ev, nL, r) { for (let i = 0; i < ev.length; i++) { const e = ev[i], a = ev[i - 1], b = ev[i + 1]; if (e.cell) continue; if (b?.cell && b.first && b.lanes) { const l = top(b.lanes); e.lanes = 1 << clampLane(l + (l === 0 ? 1 : l === nL - 1 ? -1 : r.pick([1, -1])), nL); } else if (a?.cell && a.last && a.lanes) { const l = top(a.lanes); e.lanes = 1 << clampLane(l + (l === 0 ? 1 : l === nL - 1 ? -1 : r.pick([1, -1, 0])), nL); } } }

/** Last touches: hammer-ons and pull-offs where a guitarist would, an ending that sounds like one, nothing the hands cannot do. */
function settle(ev, { nL, hands, r, home, legato, bpm, bars, cadence }) {
  const beat = 60 / bpm; ev.sort((a, b) => a.at - b.at); for (let i = ev.length - 1; i > 0; i--) if (ev[i].at - ev[i - 1].at < .04) ev.splice(ev[i].cell ? i - 1 : i, 1);
  if (cadence && bars > 1) { const z = ev[ev.length - 1]; if (z && !z.cell && z.kind !== KIND.ROLL && z.lanes) z.lanes = single(z.lanes) ? 1 << clampLane(home, nL) : z.lanes; }
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i], p = ev[i - 1]; if (popcount5(e.lanes) > hands.chord) { let m = e.lanes; while (popcount5(m) > hands.chord) m &= m - 1; e.lanes = m; } if (e.kind === KIND.HOPO && !hands.hopo) e.kind = 0; if (e.kind === KIND.TAP && !hands.hopo) e.kind = 0;
    if (e.cell || e.kind) continue; const gap = p ? (e.at - p.at) * beat : 9; if (legato && hands.hopo && gap < .24 && gap > .05 && single(e.lanes) && p.lanes !== e.lanes && (single(p.lanes) || !p.lanes) && !e.hard && (e.leg ?? r()) < legato * (p.kind ? 1.6 : 1) * (gap > .19 ? .5 : 1)) e.kind = KIND.HOPO;
  }
  for (let i = 1; i < ev.length; i++) {   // what no hand does: another chord a sixth of a second later, green to orange in a tenth
    const e = ev[i], p = ev[i - 1], gap = (e.at - p.at) * beat; if (e.cell && p.cell || !e.lanes || !p.lanes || e.lanes === p.lanes) continue; const x = e.cell ? p : e, y = e.cell ? e : p; if (!single(e.lanes) && !single(p.lanes) && gap < .17) x.lanes = y.lanes; else if (single(e.lanes) && single(p.lanes) && Math.abs(top(e.lanes) - top(p.lanes)) > 3 && gap < .115) x.lanes = 1 << (top(y.lanes) > 2 ? 1 : 3);
  }
  for (let i = 1; i < ev.length; i++) if ((ev[i].kind === KIND.HOPO && ev[i].lanes === ev[i - 1].lanes) || (ev[i].kind === KIND.HOPO && ev[i].at - ev[i - 1].at > 1.01)) ev[i].kind = 0; if (ev[0]?.kind === KIND.HOPO) ev[0].kind = 0;
  return ev;
}

/** Gives every note a sound: one hand position for a melody, a new one per chord for arpeggios. */
function voice(ev, { st, tonic, scale, bars, prog, home, style, difficulty }) {
  const nL = 5, chords = ev.role === 'chords', lead = ev.role === 'arp' || (ev.role === 'melody' && st.low >= 45), sc = chords && st.voice === '5' ? ROOTS[scale] || 'pentMinor' : scale, low = st.low + (ev.feel === 'run' && ev.role !== 'pedal' ? 12 : 0), P = position({ tonic, scale: sc, home, low, nL }), roots = [];
  const minorish = scale === 'pentMinor' || scale === 'blues' ? 'minor' : scale === 'pentMajor' ? 'major' : scale; let tonicLow = low - 5; while (((tonicLow - tonic) % 12 + 12) % 12) tonicLow++;
  const hand = Array.from({ length: bars }, (_, b) => { const root = stepBy(tonicLow, prog[b % prog.length], tonic, minorish); roots.push(root); if (ev.role !== 'arp') return P; let q = root; while (q < st.low - 5) q += 12; while (q > st.low + 7) q -= 12; return chordPosition(q, tonic, scale); });
  if (ev.role === 'octave') for (const p of new Set(hand)) { p[3] = Math.max(p[2] + 1, p[0] + 12); p[4] = stepBy(p[3], 1, tonic, minorish); }
  for (const e of ev) {
    const p = hand[Math.min(bars - 1, Math.floor(e.at / 4 + 1e-6))], got = p.filter((_, l) => e.lanes >> l & 1), root = got[0] ?? tonicLow; e.pitch = !e.lanes ? [st.voice === '5' ? tonicLow : Math.min(p[0] - 1, tonicLow)] : got.length === 1 ? got : st.voice === 'keys' || (got.length > 2) ? got : [root, root + 7, root + 12];
    if (e.art == null) e.art = (st.mute && (ev.role === 'pedal' ? e.lanes === 1 && !e.hard : !e.lanes) && e.len <= .5 && !e.kind && !e.cell ? 'm' : '') + (e.hard && e.len < 1 ? '!' : '') + (e.len >= 1.5 ? 'v' : '');
  } return { roots: ev.role === 'arp' ? roots : null, lead, low };
}

// ---------- judging
/** Does it sound like somebody meant it? Higher is better; below 0 it is thrown away. */
function taste(ev, { nL, bars, home, role, wantRepeat }) {
  let s = 1, leaps = 0, same = 0, run = 0, n = ev.length; if (n < bars * 2) s -= .6; const used = new Set(); for (let i = 0; i < n; i++) { if (ev[i].lanes) used.add(top(ev[i].lanes)); if (!i || !ev[i].lanes || !ev[i - 1].lanes) continue; const d = Math.abs(top(ev[i].lanes) - top(ev[i - 1].lanes)), g = ev[i].at - ev[i - 1].at; if (d > 2 && g < .4) leaps++; if (ev[i].lanes === ev[i - 1].lanes) { run++; if (run > 4) same++; } else run = 0; }
  if (role !== 'octave') s -= leaps / n * 1.6; if (role !== 'pedal' && !wantRepeat) s -= same / n * 2; if (used.size < 3 && role !== 'pedal' && n > 5) s -= .35; const z = ev[n - 1]; if (z && (z.at >= bars * 4 - .3 && bars > 1)) s -= .1; if (z?.lanes && top(z.lanes) === home) s += .12; if (ev[0]?.at > 1.6) s -= .15; if (role === 'melody' && ev[0]?.lanes && ev[0].at < .6 && top(ev[0].lanes) === home) s += .14;   // a tune that sets out from home knows where home is
  let big = 0; for (let i = 2; i < n; i++) if (ev[i].lanes && ev[i - 1].lanes && ev[i - 2].lanes) { const a = top(ev[i - 1].lanes) - top(ev[i - 2].lanes), b = top(ev[i].lanes) - top(ev[i - 1].lanes); if (Math.abs(a) > 1 && Math.sign(a) === Math.sign(b) && Math.abs(b) > 1) big++; } return s - big / n;
}
const hist = [], oct = (a, b) => Math.abs(Math.log2(a / b));
/**
 * Notes to a beat and beats to a minute for a wanted speed of the fingers. With a tempo already in the air (near) the band stays there, or goes into half or double
 * time, which a listener hears as the same song. bend: how far the speed of the fingers may give way for that; 1 = not at all. max: never more notes a second than this.
 */
export function pulse(pace, st, { subs = [1, 2, 4], near = null, bend = 1, max = 99 } = {}) {
  let best = null, d = 1e9; for (const s of subs) for (const [m, price] of near ? [[1, 0], [.5, .24], [2, .3]] : [[0, 0]]) {
    const n = near * m, want = pace * 60 / s, b = Math.min(clamp(bend > 1 && n ? clamp(want, n / bend, n * bend) : want, 48, bend > 1 ? Math.min(184, st.bpm[1] * 1.06) : 212), max * 60 / s), c = clamp(b, st.bpm[0] * .92, st.bpm[1] * 1.05), q = oct(b, c) * 4 + (n ? oct(b, n) + price : oct(b, 104)) + oct(b * s / 60, pace) * (subs.length > 1 ? 1.4 : .7) + (s === 1 ? pace < 2.7 ? .1 : near ? .3 : .9 : 0) + Math.max(0, Math.log2(66 / b)) * 4 + Math.max(0, Math.log2(b / 168)) * 3; if (q < d) { d = q; best = { sub: s, bpm: b }; }
  } return best;
}
/**
 * Writes a riff.
 * facets: what it should exercise (facet ids). cells: exact patterns to weave in, [{notes:[{lanes, kind}], steps?:beats[], st?:beats, phase?, id}].
 * level 0..1 is speed on the skill scale (1.5 to 11 notes a second); pace (notes a second of the quickest notes) says the same thing directly.
 * near: the tempo of the band right now, to stay close to (bend = how close). feel: 'straight' or 'shuffle', when the choice is not to be left to chance.
 * home, weave, bars, tries and avoid (names of recent feels) fine-tune. The same seed gives the same riff.
 * @returns {import('./notation.js').Riff}
 */
export function makeRiff({ facets = [], level = null, pace = null, bpm = null, style = 'hardrock', key = null, scale = null, seed = 1, difficulty = 'hard', cells = [], bars = null, home = null, weave = null, tries = 36, name = null, avoid = [], prog = null, near = null, bend = 1.12, feel = null } = {}) {
  const st = STYLES[style] || STYLES.hardrock, hands = HANDS[difficulty] || HANDS.hard, r = rng(((seed * 2654435761 ^ [...style].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) | 0, 7)) >>> 0) || 1), nL = hands.nL; pace ??= level != null ? paceAt(level) : bpm ? bpm / 60 * 2 : 4; pace = Math.min(pace, 1 / hands.gap); level ??= clamp(Math.log2(pace / 1.5) / Math.log2(11 / 1.5));
  const nl = Math.max(nL, ...cells.flatMap(c => c.notes.map(n => n.lanes ? top(n.lanes) + 1 : 1))), briefs = facets.map(f => ({ ...brief(f, r, nl), id: f })), forced = cells.length ? cells.find(c => c.st || c.steps) : null, tripC = forced && (forced.steps || [forced.st]).some(x => Math.abs(x * 4 - Math.round(x * 4)) > .02), subB = briefs.find(b => b.sub)?.sub, trip = tripC || subB === 3;
  let sub = forced ? Math.round(1 / Math.min(...(forced.steps || [forced.st]))) : subB; if (!sub || !bpm) { const chance = r(), opt = sub ? [sub] : trip ? [3] : st.feel.shuffle && !bpm && pace >= 2.9 && (feel ? feel === 'shuffle' : chance < (style === 'blues' ? .5 : .25)) ? [3] : [1, 2, 4]; let best = 1e9; if (near && !bpm) ({ sub, bpm } = pulse(pace, st, { subs: opt, near, bend, max: 1.04 / hands.gap })); else for (const s of opt) { const b = bpm || pace * 60 / s, c = clamp(b, st.bpm[0], st.bpm[1]), d = Math.abs(Math.log2(b / c)) * 3 + Math.abs(Math.log2(c * s / 60 / pace)) + (s === 1 ? .25 : 0) + (s === 3 ? .02 : 0); if (d < best) { best = d; sub = s; } } }
  bpm = bpm || clamp(pace * 60 / sub, Math.min(st.bpm[0], 60), Math.max(st.bpm[1] * 1.06, 60)); if (!near && !forced && !subB && bpm * sub / 60 > pace * 1.25) bpm = Math.max(56, pace * 60 / sub * 1.05); const grid = sub === 3 || sub === 6 ? 12 : 16; bars ??= level < .3 ? 2 : r() < .75 ? 4 : 2; const mk = r.pick(st.keys), tn = key ? tonicOf(key) : tonicOf(mk), sc = scale || (key ? scaleOf(key) : r.pick(st.scales)), pg = prog || r.pick(st.prog);
  let best = null, bs = -1e9; for (let k = 0; k < tries; k++) {
    const rr = rng(r.int(1, 2 ** 30)), bf = facets.map(f => ({ ...brief(f, rr, nl), id: f })), cl = cells.length ? cells : bf.flatMap(b => (b.cells ? [rr.pick(b.cells)] : []).map(notes => ({ notes, st: 1 / Math.min(sub, 4), id: b.id }))), ev = compose(rr, { st, style, nL: nl, hands: cells.length ? { ...hands, nL: nl, hopo: true, chord: 5 } : hands, bars, briefs: bf, cells: cl, sub, bpm, level, grid, home, weave, cellTurn: k }); if (ev.length < 2) continue;
    const R0 = buildRiff({ id: '', name: '', bpm, bars, swing: st.swing && grid === 16 ? st.swing : 0, key: 'E', scale: 'minor', style, events: ev.map(e => ({ ...e, pitch: [0], art: '' })) }); let s = taste(ev, { nL: nl, bars, home: ev.home, role: ev.role, wantRepeat: facets.includes('repeat') }); if (avoid.includes(ev.feel + ' ' + ev.role)) s -= .25;
    if (facets.length) { const sh = facetShare(R0, bpm); let hit = 0; for (const b of bf) { const have = b.id === 'sustain' || b.id === 'whammy' ? R0.notes.filter(n => n.dur > .5).length / R0.notes.length : sh[b.id] || 0; hit += Math.min(1, have / b.want); } s += hit / bf.length * 2.2; } if (cells.length) { const c = ev.filter(e => e.first).length / bars; s += Math.min(1.5, c) * .4; }
    const pk = peakPace(R0); s -= Math.max(0, Math.log2(pk / pace) - .12) * 2.5 + Math.max(0, Math.log2(pace / pk) - .35) * .5; if (s > bs) { bs = s; best = ev; }
  }
  const riffKey = `${className(tn)} ${SCALE_NAME[sc]}`, v = voice(best, { st, tonic: tn, scale: sc, bars, prog: pg, home: best.home, style, difficulty }), out = buildRiff({ id: `gen-${seed.toString(36)}`, name: name || title(rng(seed * 31 + best.length * 7 + tn), best.role), bpm: +bpm.toFixed(2), bars, swing: st.swing && grid === 16 ? st.swing : 0, key: riffKey, scale: sc, style, techniques: facets, level, source: 'generated', events: best, roots: v.roots, lead: v.lead }); out.sub = sub; return finish(out, best, facets);
}
const finish = (riff, ev0, facets = []) => { const ev = [...ev0].sort((a, b) => a.at - b.at); riff.share = facetShare(riff); riff.focus = ev.map((e, i) => e.cell ? i : -1).filter(i => i >= 0); riff.crit = ev.map((e, i) => e.crit ? i : -1).filter(i => i >= 0); if (ev0.feel) riff.feel = ev0.feel + ' ' + ev0.role; if (!facets.length) riff.techniques = Object.entries(riff.share).filter(([k, v]) => v > .3 && !/^(lane|move|swap|strum)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]); return riff; };
export const scaleOf = (key) => { const s = key.replace(/^[A-G][#b]?\s*/, '').toLowerCase(); for (const [id, n] of Object.entries(SCALE_NAME)) if (n.toLowerCase() === s) return id; return s || 'minor'; };
/** Names for riffs nobody has heard before. */
const W1 = { pedal: ['Iron', 'Diesel', 'Gravel', 'Rust', 'Anvil', 'Boiler'], melody: ['Wonky', 'Velvet', 'Midnight', 'Copper', 'Stray', 'Paper'], chords: ['Heavy', 'Loud', 'Blunt', 'Concrete', 'Double', 'Brick'], arp: ['Glass', 'Neon', 'Silver', 'Mirror', 'Static', 'Chrome'], octave: ['Tall', 'Split', 'Two-Storey', 'Long', 'Twin', 'Spring'], thirds: ['Side', 'Zigzag', 'Loose', 'Bent', 'Odd', 'Slant'] }, W2 = ['Residency', 'Lantern', 'Motel', 'Hammer', 'Detour', 'Parade', 'Verdict', 'Staircase', 'Engine', 'Bargain', 'Corner', 'Weather', 'Exit', 'Handshake', 'Junction', 'Receipt', 'Furnace', 'Shortcut', 'Curfew', 'Harbour', 'Tunnel', 'Rooftop', 'Gutter', 'Signal'];
/** Two riffs of one evening never share a name: a new one of the same family when `used` has it already. */
export function otherName(name, used, r) { const at = name.lastIndexOf(' '), a = name.slice(0, at), fam = Object.values(W1).find(f => f.includes(a)); if (!fam || !W2.includes(name.slice(at + 1)) || !used.has(name)) return name; for (let i = 0; i < 40; i++) { const n = `${r.pick(fam)} ${r.pick(W2)}`; if (!used.has(n)) return n; } return name; }
const title = (r, role) => `${r.pick(W1[role] || W1.melody)} ${r.pick(W2)}`;

// ---------- riffs from other riffs
/** The notes of a riff as events again (beats, lanes, pitches), so that it can be changed and built anew. */
export function eventsOf(riff) { const ev = riff.notes.map((n, i) => { const at = riff.at ? riff.at[i] : n.t * riff.bpm / 60, nx = riff.at ? riff.at[i + 1] : riff.notes[i + 1]?.t * riff.bpm / 60, room = (nx ?? riff.bars * riff.beatsPerBar) - at; return { at, len: n.dur ? Math.max(n.dur * riff.bpm / 60 + .1, .25) : Math.min(room, .5), lanes: n.lanes, kind: n.kind, pitch: riff.pitches?.[i] || [], art: riff.art?.[i] || '', cell: riff.focus?.includes(i) ? 1 : 0, crit: riff.crit?.includes(i) }; }); return ev; }
const rebuild = (riff, ev, extra = {}) => { const out = buildRiff({ ...riff, roots: ev.length ? null : riff.chords, ...extra, events: ev }); for (let i = 0; i < out.notes.length; i++) { const e = [...ev].sort((a, b) => a.at - b.at)[i]; if (e.long) out.notes[i].dur = e.long * 60 / out.bpm; } return finish(out, ev, riff.techniques); };
/** Pitch for a lane, read off the riff itself: what that fret sounded like nearest to beat `at`; frets it never used are filled in from the scale. */
export function handOf(riff, at) { const seen = [null, null, null, null, null], d = [99, 99, 99, 99, 99], x = riff.at || riff.notes.map(n => n.t * riff.bpm / 60); riff.notes.forEach((n, i) => { if (!single(n.lanes)) return; const l = top(n.lanes), q = Math.abs(x[i] - at); if (q < d[l] && riff.pitches[i]?.length) { d[l] = q; seen[l] = riff.pitches[i][0]; } }); let k = seen.findIndex(p => p != null); if (k < 0) return null; const tn = riff.tonic ?? 4, sc = riff.scale || 'minor'; for (let l = k - 1; l >= 0; l--) seen[l] = stepBy(seen[l + 1], -1, tn, sc); for (let l = k + 1; l < 5; l++) if (seen[l] == null || seen[l] <= seen[l - 1]) seen[l] = stepBy(seen[l - 1], 1, tn, sc); return seen; }

/**
 * n relatives of a riff: another ending, a note doubled or dropped, a bar answered upside down, the whole thing one fret up. The notes it was written to
 * train (riff.focus) are left alone.
 */
export function variations(riff, n = 3, { seed = 1, difficulty = 'hard' } = {}) {
  const hands = HANDS[difficulty] || HANDS.hard, out = [], per = riff.beatsPerBar, end = riff.bars * per, sign = (ev) => ev.map(e => `${e.at.toFixed(2)}:${e.lanes}:${e.kind}`).join(' '), seen = new Set([sign(eventsOf(riff))]); for (let k = 0; out.length < n && k < n * 4; k++) {
    const r = rng(seed * 977 + k * 131 + riff.notes.length), ev = eventsOf(riff).map(e => ({ ...e })), kind = ['ending', 'trim', 'fill', 'answer', 'move'][(k + (seed % 5)) % 5], nL = Math.max(hands.nL, ...ev.map(e => e.lanes ? top(e.lanes) + 1 : 1)), set = (e, l) => { const h = handOf(riff, e.at); if (!h) return; e.lanes = 1 << l; e.pitch = [h[l]]; }; let done = false;
    const free = ev.filter(e => !e.cell && single(e.lanes) && !e.kind);
    if (kind === 'trim' || kind === 'answer') { const c = free.filter(e => Math.abs(e.at - Math.round(e.at)) > .1); for (let q = 0; q < Math.max(1, c.length * .2) && c.length; q++) { const e = c.splice(r.int(0, c.length - 1), 1)[0], i = ev.indexOf(e); if (ev[i + 1]?.kind === KIND.HOPO) continue; ev.splice(i, 1); done = true; } }
    if (kind === 'answer') { for (const e of free) if (ev.includes(e) && e.at >= end - per && r() < .7) { set(e, clampLane(nL - 1 - top(e.lanes), nL)); done = true; } }
    if (kind === 'fill' || !done && kind === 'trim') { const c = free.filter((e, i) => { const nx = ev[ev.indexOf(e) + 1]; return nx && nx.at - e.at >= .5 - 1e-6 && nx.at - e.at < 1.1 && (nx.at - e.at) / 2 * 60 / riff.bpm > hands.gap; }); for (let q = 0; q < Math.max(1, c.length * .25) && c.length; q++) { const e = c.splice(r.int(0, c.length - 1), 1)[0], nx = ev[ev.indexOf(e) + 1], gap = nx.at - e.at, at = e.at + (riff.at?.some(x => Math.abs(x * 3 - Math.round(x * 3)) < .02 && Math.abs(x * 4 - Math.round(x * 4)) > .02) ? gap * 2 / 3 : gap / 2), a = top(e.lanes), b = nx.lanes ? top(nx.lanes) : a, l = a === b ? clampLane(a + (a ? -1 : 1), nL) : clampLane(a + Math.sign(b - a), nL), x = { at, len: gap / 2, lanes: 1, kind: 0, art: '', pitch: [] }; set(x, l); if (!x.pitch.length) continue; e.len = Math.min(e.len, at - e.at); ev.push(x); ev.sort((p, q) => p.at - q.at); done = true; } }
    if (kind === 'ending' || !done) { const z = free.filter(e => e.at >= end - per && ev.includes(e)); let l = z.length ? top(z[0].lanes) : 0; const d = r.pick([1, -1]); z.forEach((e, i) => { l = fold(l + (i ? d * r.pick([1, 1, 0, 2]) : r.pick([0, 1])), nL); set(e, i === z.length - 1 ? Math.max(0, handOf(riff, e.at)?.findIndex(p => (p - (riff.tonic ?? 0)) % 12 === 0) ?? 0) : l); }); done = z.length > 0; }
    if (kind === 'move' && !ev.some(e => e.cell)) { const by = ev.every(e => !(e.lanes >> (nL - 1) & 1)) ? 1 : ev.every(e => !(e.lanes & 1)) ? -1 : 0; if (by) { for (const e of ev) { e.lanes = by > 0 ? e.lanes << 1 : e.lanes >> 1; e.pitch = e.pitch.map(p => stepBy(p, by, riff.tonic ?? 4, riff.scale || 'minor')); } } }
    for (let i = 1; i < ev.length; i++) if (ev[i].kind === KIND.HOPO && ev[i].lanes === ev[i - 1].lanes) ev[i].kind = 0; if (seen.has(sign(ev)) || ev.length < 2) continue; seen.add(sign(ev)); out.push(rebuild(riff, ev, { id: `${riff.id}~${k + 1}`, name: riff.name, source: riff.source === 'song' ? 'generated' : riff.source, varied: true }));
  } return out;
}
/** Written for five frets and quick hands; made to fit any player: fewer frets (the melody keeps its shape), no slurs, smaller chords, fewer notes. */
export function fit(riff, difficulty = 'hard', { keep = false } = {}) {
  const h = HANDS[difficulty] || HANDS.hard; if (h.nL >= 5 && h.hopo && h.chord > 2) return riff; const ev = eventsOf(riff), per = riff.beatsPerBar, used = [...new Set(ev.flatMap(e => [0, 1, 2, 3, 4].filter(l => e.lanes >> l & 1)))].sort((a, b) => a - b), to = {}; used.forEach((l, i) => { to[l] = used.length <= h.nL ? (used[used.length - 1] < h.nL ? l : i) : Math.round(i * (h.nL - 1) / (used.length - 1)); });
  let out = ev.map(e => { let m = 0; for (let l = 0; l < 5; l++) if (e.lanes >> l & 1) m |= 1 << to[l]; while (popcount5(m) > h.chord) m &= m - 1; if (!m && h.nL < 4) m = 1; return { ...e, lanes: m, kind: (e.kind === KIND.HOPO || e.kind === KIND.TAP) && !h.hopo ? 0 : e.kind }; });
  if (!keep) { const beat = 60 / riff.bpm, w = (e) => { const f = e.at % 1; return (e.at % per < .01 ? 3 : 0) + (f < .02 ? 2 : Math.abs(f - .5) < .02 ? 1 : 0) + e.len * .5 + (e.lanes & (e.lanes - 1) ? .5 : 0); }; for (;;) { let k = -1, worst = 1e9; for (let i = 1; i < out.length; i++) if ((out[i].at - out[i - 1].at) * beat < h.gap - .004) { const a = w(out[i - 1]) <= w(out[i]) ? i - 1 : i; if (w(out[a]) < worst) { worst = w(out[a]); k = a; } } if (k < 0) break; const e = out.splice(k, 1)[0], p = out[k - 1]; if (p && e.len + p.len <= 1 && p.at + p.len >= e.at - .01) p.len += e.len; } }
  return { ...rebuild(riff, out, { id: riff.id, name: riff.name }), fitted: difficulty };
}
/** A riff transposed along the neck by one fret, sounding a scale step higher or lower. */
export function shifted(riff, by) { return rebuild(riff, eventsOf(riff).map(e => ({ ...e, lanes: by > 0 ? e.lanes << by : e.lanes >> -by, pitch: e.pitch.map(p => stepBy(p, by, riff.tonic ?? 4, riff.scale || 'minor')) })), { id: `${riff.id}+${by}` }); }

// ---------- drills for one combination
/** Where in the beat a rhythm has to start for its last note to fall where it hurts. */
const phaseFor = (steps, grid) => { if (grid == null) return 0; const sum = steps.reduce((a, b) => a + b, 0); return [0, .5, .25, .75, 1 / 3, 2 / 3].find(p => gridClass(p + sum) === grid && gridClass(p) < 4) ?? 0; };
/** Beats between the notes of a combo, on a grid a band can play. */
export function cellOf(combo) {
  const n = combo.notes, st = combo.steps?.length ? combo.steps.map(s => STEP_BEATS[s]) : null; if (st) return { id: combo.id, crit: combo.fails?.index, notes: n.map(x => ({ lanes: x.lanes, kind: x.kind })), steps: st, rhythm: true, phase: phaseFor(st, combo.grid) }; if (n.length < 2) return { id: combo.id, notes: n.map(x => ({ lanes: x.lanes, kind: x.kind })), steps: [] };
  const g = n.slice(1).map(x => x.gapMs), ref = combo.fails?.index && n[combo.fails.index]?.gapMs || Math.min(...g), units = g.map(x => Math.max(1, Math.min(4, Math.round(x / ref)))); return { id: combo.id, crit: combo.fails?.index ?? n.length - 1, notes: n.map(x => ({ lanes: x.lanes, kind: x.kind })), units };
}
/** Tempo and step size that put `pace` critical notes a second into a style, near a tempo that is already in the air (bpm). */
export const tempoFor = (pace, style, { subs = [2, 4, 1], bpm = null } = {}) => pulse(pace, STYLES[style] || STYLES.hardrock, { subs, near: bpm });
export { position, voice, STYLES, rng, stepBy, TempoMap, hist };
