// Simulated guitarists with secrets. Shared by the brain tests: they play charts note by note with planted problems, and the brain has to find them.
import { rng } from '../src/core/rng.js';
import { popcount5 } from '../src/core/math.js';
import { TempoMap } from '../src/game/tempo.js';
import { NoteLog, OUT, FLAG, NO_ALT, gridClass, stepClass } from '../src/training/brain/log.js';
import { chartArrays, maskOf, top } from '../src/training/brain/features.js';
import { SONGS } from '../src/library/demo/songs/index.js';

const cache = new Map();
/** The five demo songs as real charts. */
export function demoCharts() { if (!cache.size) for (const s of SONGS) cache.set(s.meta.id, s.build().toChart(s.meta.id)); return [...cache.values()]; }
export const arraysOf = (chart, difficulty, rate = 1, track = 'guitar') => chartArrays(chart.tracks[track][difficulty], new TempoMap(chart.tempo), rate, { gridClass, stepClass });

/** An invented song: a handful of bar patterns that repeat, like songs do. lanes, density and tempo vary with the seed. `plant` patterns ("G B Oh") are woven in. */
export function makeSong(seed, { bpm, bars = 40, nL = 5, hopo = .25, chords = .15, dense = .5, plant = [], plantRate = .3, triplets = .15, songId } = {}) {
  const r = rng(seed * 7919 + 13); bpm ??= r.int(72, 124); const beat = 60 / bpm, pats = [];
  for (let p = 0; p < 7; p++) {
    const trip = r() < triplets, n = trip ? 12 : 16, cells = [], fill = r.range(.35, .75) * (.6 + dense * .8); let lane = r.int(0, nL - 1);
    for (let i = 0; i < n; i++) { const strong = trip ? i % 3 === 0 : i % 4 === 0, half = trip ? true : i % 2 === 0; if (r() < (strong ? .9 : half ? fill : fill * .45)) { const x = r(); lane = Math.max(0, Math.min(nL - 1, lane + (x < .2 ? 0 : (r() < .5 ? -1 : 1) * (x < .7 ? 1 : x < .9 ? 2 : 3)))); let m = 1 << lane; if (r() < chords && strong) m |= 1 << (lane < nL - 1 ? lane + 1 : lane - 1); const prev = cells.at(-1); cells.push({ at: i / n * 4, lanes: m, kind: prev && prev.lanes !== m && i / n * 4 - prev.at < .4 && popcount5(m) === 1 && r() < hopo ? 1 : 0 }); } }
    if (plant.length && r() < plantRate) { const pl = r.pick(plant), notes = parseGram(pl), st = r.pick([.25, .25, .5]), len = notes.length * st, at = Math.floor(r.range(0, 4 - len) * 2) / 2; const keep = cells.filter(c => c.at < at - .2 || c.at >= at + len - .01); keep.push(...notes.map((x, i) => ({ at: at + i * st, lanes: x.lanes, kind: x.kind }))); keep.sort((a, b) => a.at - b.at); cells.length = 0; cells.push(...keep); }
    pats.push(cells);
  }
  const form = []; for (let b = 0; b < bars; b += 4) { const a = r.int(0, 6), c = r.int(0, 6); form.push(a, c, a, r() < .5 ? c : r.int(0, 6)); }
  const notes = []; form.slice(0, bars).forEach((p, b) => pats[p].forEach(c => { const t = (b * 4 + c.at) * beat + .05; notes.push({ t, dur: 0, lanes: c.lanes, kind: c.kind }); }));
  for (let i = 0; i < notes.length; i++) { const nx = notes[i + 1]; if (nx && notes[i].kind === 0 && nx.t - notes[i].t > beat * .95) notes[i].dur = (nx.t - notes[i].t) * .7; if (notes[i].kind === 1 && i && notes[i].lanes === notes[i - 1].lanes) notes[i].kind = 0; }
  const beats = []; for (let i = 0; i <= bars * 4 + 8; i++) beats.push(i * beat + .05); const g = { expert: notes, hard: notes, medium: notes, easy: notes, beginner: notes };
  return { version: 1, songId: songId || 'inv-' + seed, source: 'auto', duration: bars * 4 * beat + 2, tempo: { bpm, beats, beatsPerBar: 4, firstDownbeat: 0 }, sections: [{ t: 0, end: bars * 4 * beat + 2, name: 'All', kind: 'verse', energy: .6 }], cues: [], energy: { hop: .1, values: [] }, phrases: [], tracks: { guitar: g }, rating: {} };
}
/** "G B Oh" → notes. h hammer-on or pull-off, t tap. */
export const parseGram = (s) => s.trim().split(/\s+/).map(x => { const m = /^([GRYBO]+|open)([ht]?)$/.exec(x); return { lanes: maskOf(m[1]), kind: m[2] === 'h' ? 1 : m[2] === 't' ? 2 : 0 }; });

/**
 * problem: {gram:'G B Oh', at:index that fails (default last), v90, hi=.7, steep=.1, how:OUT.x, instead:mask, late:ms} or {when:(A,i)=>bool, ...}
 * v90 = pace at which nine out of ten still work. 0 = fails at any speed.
 */
export function plantProblem(p) {
  const q = { hi: .7, steep: .1, how: OUT.LATE, v90: 0, late: 0, ...p }; if (q.gram) { q.notes = parseGram(q.gram); q.at ??= q.notes.length - 1; q.when = (A, i) => { const s = i - q.at, k = q.notes; if (s < 0 || s + k.length > A.n) return false; for (let j = 0; j < k.length; j++) { if (A.lanes[s + j] !== k[j].lanes || (j && (A.kind[s + j] !== k[j].kind || !A.gap[s + j] || A.gap[s + j] > 1200))) return false; } return true; }; }
  q.prob = (pace) => !q.v90 ? q.hi : q.hi / (1 + Math.exp((Math.log2(q.v90) + q.steep * Math.log(q.hi / .1 - 1) - Math.log2(Math.max(.3, pace))) / q.steep)); return q;
}
export class SimPlayer {
  constructor({ seed = 1, cap = 13, floor = .015, sd = 17, bias = 5, problems = [], chord = .015, jump = .01, drift = .55, quirks = 0 } = {}) { this.quirks = quirks; this.q = new Map(); this.qr = rng(seed * 131 + 7); this.r = rng(seed); Object.assign(this, { cap, floor, sd, bias, chord, jump, drift }); this.problems = problems.map(plantProblem); this.ar = 0; this.form = 0; this.after = 0; }
  gauss() { const r = this.r; return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
  /** Nobody is even: every lane, move and three-note figure is a little better or worse than the average (quirks = spread in log-odds). */
  quirk(A, i) { if (!this.quirks) return 0; const m = A.lanes[i], g = A.gap[i], p = g ? A.lanes[i - 1] : 99, o = g && A.gap[i - 1] ? A.lanes[i - 2] : 99, get = (k) => { let x = this.q.get(k); if (x === undefined) { const r = this.qr; x = Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()) * this.quirks; this.q.set(k, x); } return x; }; return .6 * get(m) + .6 * get(m + 32 * p + 1000 + A.kind[i] * 5000) + (o < 99 ? .6 * get(m + 32 * p + 1024 * o + 1e5) : 0) + .4 * get('g' + A.grid[i]) + .3 * get('k' + A.kind[i]); }
  basic(A, i) { const g = A.gap[i], pace = g ? 1000 / g : .7, m = A.lanes[i], p = g ? A.lanes[i - 1] : m; const b = Math.min(.9, this.floor + 1 / (1 + Math.exp((Math.log2(this.cap) - Math.log2(pace)) / .33)) + (m ? popcount5(m) - 1 : 0) * this.chord + (m && p ? Math.max(0, Math.abs(top(m) - top(p)) - 1) * this.jump : 0)); if (!this.quirks) return b; const x = Math.log(b / (1 - b)) + this.quirk(A, i); return 1 / (1 + Math.exp(-x)); }
  /** Chance that note i goes wrong, and why. */
  risk(A, i) { const pace = A.gap[i] ? 1000 / A.gap[i] : .7; let ok = 1 - this.basic(A, i); for (const q of this.problems) if (q.when(A, i)) ok *= 1 - q.prob(q.pace ? q.pace(A, i) : pace); return 1 - ok; }
  /** What happens on note i. {out, alt, off, cause} */
  note(A, i) {
    const r = this.r, pace = A.gap[i] ? 1000 / A.gap[i] : .7; let out = OUT.HIT, alt = NO_ALT, cause = null, late = 0; const k = r();
    for (const q of this.problems) if (q.when(A, i)) { late += q.late * (q.v90 ? Math.min(1.3, q.prob(pace) / q.hi + .15) : 1); if (!cause && r() < q.prob(pace)) { cause = q; out = q.how; alt = q.instead ?? (q.how === OUT.WRONG ? A.lanes[i] >> 1 || 2 : NO_ALT); } }
    if (!cause && k < this.basic(A, i) * Math.exp(this.form) + this.after) { const x = r(); out = x < .3 ? OUT.WRONG : x < .55 ? OUT.LATE : x < .7 ? OUT.EARLY : x < .85 ? OUT.NOSTRUM : x < .92 ? OUT.FUMBLE : OUT.SKIP; if (out === OUT.WRONG || out === OUT.FUMBLE) alt = 1 << r.int(0, 4); }
    this.after = out !== OUT.HIT && out !== OUT.FUMBLE ? .12 : 0; this.ar = this.ar * this.drift + this.gauss() * this.sd * Math.sqrt(1 - this.drift ** 2); let off = this.bias + this.ar + late; if (out === OUT.LATE) off = 70 + Math.abs(this.gauss()) * 20; else if (out === OUT.EARLY) off = -75 - Math.abs(this.gauss()) * 20; else if (out !== OUT.HIT && out !== OUT.FUMBLE) off = 0;
    return { out, alt, off, cause };
  }
}
/** The quick road: plays a chart straight into a log, without a game session. Returns counts. */
export function perform(player, A, { log, features, onNote, songId = 'song', mode = 'quickplay', day = 0, rate = 1, flags = 0 }) {
  log.open({ songId, mode, day, rate }); player.after = 0; let fails = 0, planted = 0;
  for (let i = 0; i < A.n; i++) {
    const x = player.note(A, i), li = log.push(A.lanes[i], A.kind[i], x.out, { alt: x.alt, off: Math.round(x.off), gapMs: A.gap[i], hold: A.hold[i], grid: A.grid[i], step: A.step[i], durMs: A.dur[i] * 20, flags: flags | (A.kind[i] === 1 || A.kind[i] === 2 ? FLAG.TAPPED : 0) });
    features.add(li); onNote?.(li, x); if (x.out) { fails++; if (x.cause) planted++; }
  }
  return { notes: A.n, fails, planted, percent: 100 * (1 - fails / A.n) };
}

/** The honest road: turns planned outcomes into frets and strums and sends them through a real GameSession. plan(i, n, prevOut) → {out, alt, off}. Returns the events sent. */
export function handsFor(notes, plan, { win = .07, rate = 1 } = {}) {
  const ev = [], lead = []; const seq = []; for (const n of notes) { const p = seq.at(-1); if (p && n.t - p.t < .002) p.lanes |= n.lanes; else seq.push({ ...n }); }
  let prevOut = 0, prev = null; const outs = [];
  seq.forEach((n, i) => {
    const x = plan(i, n, prevOut), nx = seq[i + 1], gap = prev ? n.t - prev.t : 1, room = nx ? nx.t - n.t : 1, t = n.t + x.off / 1000 * rate, pre = Math.min(.045, gap * .4), tap = (n.kind === 1 || n.kind === 2) && !prevOut, F = (t, m) => ev.push({ t, k: 0, m }), S = (t) => ev.push({ t, k: 1 }); let out = x.out;
    if (out === OUT.UNCAUGHT && !tap) out = OUT.WRONG; if (out === OUT.STUCK && (!prev || !prev.lanes || top(prev.lanes) <= top(n.lanes))) out = OUT.WRONG; if (out === OUT.NOSTRUM && tap) out = OUT.UNCAUGHT; const alt = x.alt !== NO_ALT && x.alt !== n.lanes && !((x.alt & n.lanes) === n.lanes && x.alt < n.lanes << 1) ? x.alt : n.lanes === 1 ? 4 : n.lanes >> 1 || 2;
    if (out === OUT.HIT) { if (tap) F(t, n.lanes); else { F(t - pre, n.lanes); S(t); } }
    else if (out === OUT.WRONG) { F(t - pre, alt); S(t); } else if (out === OUT.EARLY) { const q = n.t - Math.min(win * rate + .03, gap * .45); F(q - .02, n.lanes); S(q); if (tap) ev.pop(); } else if (out === OUT.LATE) { const q = n.t + Math.min(win * rate + .03, room * .45); F(q - .005, n.lanes); if (!tap) S(q); }
    else if (out === OUT.NOSTRUM) F(t - pre, n.lanes); else if (out === OUT.UNCAUGHT) { if (prev && top(prev.lanes) > top(n.lanes)) F(t, 0); } else if (out === OUT.STUCK) { F(t - pre, prev.lanes | n.lanes); S(t); } else if (out === OUT.FUMBLE) { const q = n.t - Math.min(.055, gap * .3); F(q - .03, alt); S(q); F(q + .053, n.lanes); S(Math.max(q + .058, n.t)); }
    outs.push({ out, alt, t: n.t }); prevOut = out !== OUT.HIT && out !== OUT.FUMBLE ? 1 : 0; prev = n; if (n.dur > .1) F(n.t + n.dur + .01, 0);
  });
  ev.sort((a, b) => a.t - b.t); return { ev, outs };
}
export function drive(session, { ev }, { to, hz = 60, from = -1 } = {}) {
  let held = 0, k = 0; const end = to ?? session.chart.duration + 1;
  for (let f = Math.floor(from * hz); f / hz < end; f++) { const T = f / hz; for (; k < ev.length && ev[k].t <= T; k++) { const e = ev[k]; if (e.k) session.input({ type: 'strum', dir: 1, player: 0, time: e.t * 1000 }, e.t); else for (let pass = 0; pass < 2; pass++) for (let l = 0; l < 5; l++) { const w = e.m >> l & 1; if (w === (held >> l & 1) || (pass === 0) !== (w === 1)) continue; held ^= 1 << l; session.input({ type: 'fret', lane: l, down: w === 1, mask: held, player: 0, time: e.t * 1000 }, e.t); } } session.update(T); }
}
