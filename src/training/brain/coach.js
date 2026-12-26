import { rng } from '../../core/rng.js';
import { clamp } from '../../core/math.js';
import { looped, peakPace, riffArrays } from './notation.js';
import { STYLES, STYLE_IDS } from './styles.js';
import { HANDS, cellOf, fit, makeRiff, otherName, paceAt, pulse, tempoFor, variations } from './generator.js';
import { canMove, drill, drillTempo, focusOf } from './drills.js';
import { barsOf, passagesWith, sharpen, songRiffs, steppingStones, widen } from './passages.js';
import { BOOK, bookRiff } from './book.js';
import { STAGES } from './combos.js';
import { SCALE_NAME, tonicOf } from './theory.js';
import { Voice, short } from './lines.js';
import { levelOf } from './skills.js';
import { speedText, trendText } from './words.js';

/** Slowest speed at which a rhythm is still that rhythm: triplets below three notes a second are just notes. */
const LEAST = { 'rhythm:triplet': 3, 'rhythm:swing': 3, 'rhythm:16': 4, 'rhythm:sync': 3.6, 'rhythm:offbeat': 2, trill: 3.4, 'stream:12': 3.5, 'stream:24': 3.5, 'stream:40': 3.5 };
const START = { beginner: 1.2, easy: 1.7, medium: 2.5, hard: 3.4, expert: 4.4 }, AIM = .87, MEDALS = [['gold', 1], ['silver', .85], ['bronze', .7]], DRILL = new Set(['alone', 'faster', 'joined', 'moved', 'prep']);
/** A change of tempo that a player hears as another song: more than 41 %, unless it is about half or double. */
const leaps = (a, b) => { const d = Math.abs(Math.log2(a / b)); return d > .5 && Math.abs(d - 1) > .25; };
/** Two steps are the same to a player when the notes and the tempo are. */
const signature = (r, bpm) => `${Math.round(Math.log2(bpm) * 24)}:${r.notes.map((n, i) => n.lanes + n.kind * 32 + '@' + Math.round((r.at ? r.at[i] : n.t * r.bpm / 60) * 12)).join(' ')}`;
export const medalFor = (bpm, riff) => bpm >= riff.bpm * 1.12 ? 'villain' : MEDALS.find(([, k]) => bpm >= riff.bpm * k - .5)?.[0] || null;
/** How quickly the notes that are about a facet follow the ones before them: what may honestly be said to have been clean. */
const facetPace = (riff, bpm, facet) => { const on = new Set(focusOf(riff, facet)), A = riffArrays(riff, bpm), p = []; for (let i = 1; i < A.n; i++) if (on.has(i) && A.gap[i]) p.push(1000 / A.gap[i]); p.sort((a, b) => a - b); return p.length ? p[Math.floor((p.length - 1) * .75)] : 0; };
/** What quarter notes cost when a tempo is chosen: little for slow hands, for whom eighths would drag. */
const slowly = (pace) => pace < 2.7 ? .05 : .3;
const oct = (a, b) => Math.abs(Math.log2(a / b)), lower = (s) => s ? s[0].toLowerCase() + s.slice(1) : s;

/** How well the last tries went, newest counting most, on one thing that is being trained. Says how much faster or slower to go. */
class Edge {
  constructor() { this.s = AIM * 1.2; this.n = 1.2; this.clean = 0; this.tries = 0; }
  add(ok, n) { if (!n) return; const k = Math.min(1, 14 / n); this.s = this.s * .5 + ok * k; this.n = this.n * .5 + n * k; this.tries++; this.clean = ok >= n - 1e-6 ? this.clean + 1 : 0; }
  get rate() { return this.s / this.n; }
  /** A factor for the tempo: up in small steps, down in smaller ones unless it really falls apart. */
  get step() { const r = this.rate; return r >= .955 ? (this.clean > 1 ? 1.14 : 1.1) : r >= .92 ? 1.07 : r >= .875 ? 1.035 : r >= .81 ? 1 : r >= .72 ? .97 : r >= .58 ? .94 : .88; }
  /** After a change of tempo the old tries count for less. */
  moved(f) { if (f !== 1) { this.s = this.s * .6 + AIM * this.n * .1; this.n *= .7; } }
}

/**
 * @typedef {Object} Step  one stretch of music for the player
 * @property {object} riff @property {number} bpm @property {number} rounds @property {boolean} listenFirst @property {boolean|'dark'} hidden  true: no notes to see, 'dark': not even the ones being demonstrated
 * @property {string} line  what the coach says as it comes up, as far as known now; speak(id) gives the final words once the riff before it is really over @property {'warmup'|'test'|'work'|'breather'|'reach'|'cooldown'|'retest'} phase
 * @property {string|null} combo @property {string|null} stage @property {boolean} drill  trained alone: does not count towards "beaten" @property {number} expect  0..1 share of notes that should work
 * @property {number} pace  notes a second at the critical spot @property {number} needed  what it takes in the songs, 0 if there is no such number
 *
 * result (from the Trainer, or a test): {ok, notes, critOk, critNotes, tried:number[], missed:number[] (per note of the riff), open?}, crit = the notes at riff.crit, the ones that keep going wrong; open = the step is still
 * being played, the rest comes through late()
 */
export class Coach {
  /** combos defaults to skills.combos. saved: this object's own toJSON() from last time. */
  constructor({ skills, combos = skills?.combos, library = null, profile = null, seed = Date.now() % 1e9, saved = null } = {}) {
    Object.assign(this, { skills, combos, library, profile, seed }); this.state = { runs: [], records: {}, scores: [], echo: 0, n: 0, styles: [], passages: {} }; if (saved) this.load(saved); this.plan = null; this.over = true; this.tracks = []; this.steps = []; this.beatenNow = []; this.r = rng(seed); this.voice = new Voice(this.r);
  }
  toJSON() { return this.state; }
  /** Takes over a saved state, whatever shape it is in: only what looks right is kept. */
  load(j) {
    const num = (x, d = 0) => Number.isFinite(x) ? x : d, obj = (x) => x && typeof x === 'object' && !Array.isArray(x) ? x : {}, arr = (x) => Array.isArray(x) ? x : []; j = obj(j);
    Object.assign(this.state, { runs: arr(j.runs).filter(r => r && Number.isFinite(r.day)), records: Object.fromEntries(Object.entries(obj(j.records)).filter(([, r]) => r?.bpm > 0 && r.bpm < 400)), scores: arr(j.scores).filter(s => s && Number.isFinite(s.score)), echo: clamp(num(j.echo), 0, 99), n: Math.max(this.state.n, num(j.n) | 0), styles: arr(j.styles).filter(s => STYLES[s]), passages: Object.fromEntries(Object.entries(obj(j.passages)).filter(([, v]) => Number.isFinite(v))) }); return this;
  }

  // ---------- starting
  /**
   * plan: {kind:'set', minutes:5|10|20} · {kind:'combos', ids, minutes, charts?} · {kind:'song', chart, difficulty, minutes} · {kind:'endless', strikes?, style?}
   *  · {kind:'echo', dark?} · {kind:'book', id | riff (one saved from a song)}. All take difficulty, style, key.
   * charts: [{chart, difficulty}] songs to take real passages from.
   */
  start(plan) {
    for (const k of ['closing', 'cooled', 'reached', 'after', 'lap', 'lapN', 'more', 'extra', 'lastEase', 'mix', 'spot', 'spotOf', 'xn', 'more2', 'say', 'riffs', 'readyBefore', 'recent', 'points', 'newRecord', 'due', 'echo', 'arrays', 'current', 'bump', 'style', 'key', 'home', 'redo', 'told', 'count', 'pulse', 'brisk']) delete this[k]; this.state.n++; this.r = rng(this.seed + this.state.n * 7919); this.voice = new Voice(this.r); this.names = new Map(); this.plan = { difficulty: 'medium', minutes: plan.kind === 'set' ? 10 : 8, ...plan }; this.kind = plan.kind; this.difficulty = this.plan.difficulty; this.elapsed = 0; this.total = { set: 1, combos: 1, song: 1 }[plan.kind] ? this.plan.minutes * 60 : Infinity; this.steps = []; this.k = 0; this.turn = 0; this.beatenNow = []; this.lastTrack = null; this.lastBpm = null; this.over = false; this.heard = new Map();
    this.known = (this.skills?.m.log.total || 0) >= 150; this.free = this.known ? Math.max(START.beginner, this.skills.pace * .92 || START[this.difficulty]) : START[this.difficulty] * .8; this.calib = this.known ? 0 : 4; this.before = null; this.score = 0; this.strikes = 0; this.best = 0; this.tracks = [];
    if (this.kind === 'combos') this.tracks = (plan.ids?.length ? plan.ids : this.combos.nemeses(3).map(c => c.id)).map(id => this.#comboTrack(id)).filter(Boolean); if (this.kind === 'combos' && !plan.ids?.length && this.tracks.length && this.known) for (const w of this.skills.weakest(14)) { if (this.tracks.length >= (this.plan.minutes < 5 ? 2 : 3)) break; if ((!w.hint || this.#may(w.id)) && !this.tracks.some(t => t.facet === w.id || t.c?.facet === w.id)) this.tracks.push(this.#facetTrack(w)); }
    else if (this.kind === 'set') this.#planSet(); else if (this.kind === 'song') this.#planSong(); else if (this.kind === 'book') this.tracks = [this.#bookTrack(plan)].filter(Boolean); else if (this.kind === 'echo') this.echo = { level: Math.max(0, (this.state.echo || 0) - 1), phase: 0, riff: null, good: 0, count: 0 };
    if ((this.kind === 'combos' || this.kind === 'book') && !this.tracks.length) this.kind = 'endless', this.total = this.plan.minutes * 60, this.say = this.plan.kind === 'combos' ? 'Nothing to fix yet that I know of. Play, and I will listen.' : ''; const t = this.tracks[0]; if (t?.type === 'song' || this.kind === 'song') { const x = this.tracks.find(t => t.type === 'song'); if (x) this.home = x.riff.bpm * x.rate; } this.#newMusic(plan.style); if (t?.type === 'book') { if (STYLES[t.riff.style]) this.style = t.riff.style; this.key = t.riff.key || this.key; this.home = t.bpm; } this.home ??= t ? this.#tempoOf(t, this.style, this.pulse) : null; this.blocks = this.#blocks(); return this.next(null);
  }
  /** The tempo in the air: of the last riff, or at the start the one the session is heading for. */
  get #near() { return this.lastBpm || this.home || null; }
  /** The tempo that suits everything being trained at once: going back and forth between two combinations should not mean going back and forth between two tempos. */
  #meeting() {
    const open = this.tracks.filter(t => !t.done && t.type !== 'book').slice(0, 4), far = (a) => this.lastBpm ? Math.min(oct(a, this.lastBpm), .24 + oct(a, this.lastBpm / 2), .24 + oct(a, this.lastBpm * 2)) : 0; if (!open.length) return null; let best = null, d = 1e9;
    const own = (t, a) => { if (t.type === 'song') return oct(t.riff.bpm * t.rate, a); const p = this.#midway(t); return t.c?.steps ? oct(drillTempo(t.c, p, this.style || 'hardrock').bpm, a) : Math.min(...[1, 2, 4].map(s => oct(p * 60 / s, a) + (s === 1 ? slowly(p) : 0))); }, mid = (this.brisk = !this.brisk) ? 122 : 88;
    for (let a = 70; a <= 168; a *= 1.04) { let v = oct(a, mid) * .2 + far(a) * .4; for (const t of open) v += own(t, a) / open.length; if (v < d) { d = v; best = a; } } return best;
  }
  /** The speed a track will have half way through: what its step size is chosen for, so that it need not change on the way. */
  #midway(t) { return t.pace * Math.sqrt(clamp((t.goal || t.pace * 1.15) / t.pace, 1, 1.35)); }
  #subOf(t, style) { if (t.c?.steps || t.broad) return null; const st = STYLES[style], p = this.#midway(t), a = this.pulse || this.#near || 104, off = (b) => oct(b, clamp(b, st.bpm[0] * .9, st.bpm[1] * 1.06)); let best = null, d = 1e9; for (const s of [2, 4, 1]) { const b = p * 60 / s, v = oct(b, a) + off(t.pace * 60 / s) * 3 + off(b) * 3 + (s === 1 ? slowly(p) : 0) + (t.pace * 60 / s < 63 ? 1 : 0); if (v < d) { d = v; best = s; } } return best; }
  #tempoOf(t, style, near) { return t.type === 'song' ? t.riff.bpm * t.rate : t.type === 'book' ? t.bpm : t.type === 'combo' ? drillTempo(t.c, t.pace, style, { bpm: near, sub: this.#subOf(t, style) }).bpm : pulse(t.pace, STYLES[style], { near, bend: near ? 1.12 : 1 }).bpm; }
  /** How badly a style fits: tempos it was not made for (now, and once things have got faster), and how far it is from the tempo in the air. */
  #suits(id, near) {
    const st = STYLES[id], off = (b) => oct(b, clamp(b, st.bpm[0] * .95, st.bpm[1] * 1.03)), far = (b) => near ? Math.min(oct(b, near), .24 + oct(b, near / 2), .24 + oct(b, near * 2)) : 0, open = this.tracks.filter(t => !t.done && t.type !== 'book').slice(0, 3);
    if (!open.length) { const p = pulse(this.free, st, { near, bend: near ? 1.2 : 1 }); return off(p.bpm) * 4 + far(p.bpm) * .8 + oct(p.bpm * p.sub / 60, this.free) * .8 + (p.sub === 1 ? .3 : 0); }
    let v = 0; for (const t of open) { const b = this.#tempoOf(t, id, near); v += off(b) * 4 + (t.type === 'song' ? 0 : off(b * clamp((t.goal || t.pace * 1.15) / t.pace, 1, 1.35)) * 2 + far(b) * 1.4); } return v / open.length;
  }
  /** Another band: a style that holds the speeds of what is being trained, near the tempo in the air, in a key that is not far away. */
  #newMusic(style = null) {
    const near = (this.pulse = this.#meeting()) || this.#near, used = this.state.styles.slice(-4); if (style && STYLES[style]) this.style = style; else { const rows = STYLE_IDS.filter(s => s !== this.style).map(id => ({ id, v: this.#suits(id, near) })).sort((a, b) => a.v - b.v), ok = rows.filter(x => x.v < rows[0].v + .16), fresh = ok.filter(x => !used.includes(x.id)); this.style = this.r.pick(fresh.length ? fresh : ok).id; }
    const st = STYLES[this.style], tn = this.key ? tonicOf(this.key) * 7 : null, far = (k) => { const d = ((tonicOf(k) * 7 - tn) % 12 + 12) % 12; return Math.min(d, 12 - d); }, keys = tn == null ? st.keys : [...st.keys].sort((a, b) => far(a) - far(b)).slice(0, 2); this.scale = this.r.pick(st.scales); this.key = this.plan?.key || `${this.r.pick(keys)} ${SCALE_NAME[this.scale]}`;
    this.feel = st.feel.shuffle && !this.tracks.length && this.r() < (this.style === 'blues' ? .6 : .25) ? 'shuffle' : 'straight'; this.state.styles.push(this.style); if (this.state.styles.length > 12) this.state.styles.shift(); this.riffsHere = 0;
  }
  #blocks() { const b = []; const name = (t) => t.title; if (this.kind === 'set') b.push({ id: 'warmup', title: 'Warm-up' }, ...this.tracks.map(t => ({ id: t.id, title: name(t) })), { id: 'reach', title: 'One out of reach' }, { id: 'cooldown', title: 'Cool-down' }); else b.push(...this.tracks.map(t => ({ id: t.id, title: name(t) }))); return b; }

  // ---------- what to work on
  #comboTrack(id, ask = 0) { const c = this.combos.get(id); if (!c) return null; this.combos.trained(id); const rec = this.combos.find(id), b = c.breaksAt || this.combos.speed(id), asked = Math.max(ask || c.needed || 0, 1), need = c.anySpeed || !b ? asked : Math.max(asked, b * 1.22), start = clamp(c.anySpeed || !b ? Math.max((b || 0) * .93, need * .42) : b * .93, .8, need), cap = c.anySpeed ? need : Math.max(b * 1.32, start * 1.25), seen = rec.stage || 0; return { type: 'combo', id, c, title: short(c), pace: start, start, need, asked, goal: Math.min(need, cap), top: 0, stage: seen >= 4 ? 'joined' : 'alone', edge: new Edge(), tries: 0, flat: 0, visits: 0, inStage: 0, ramp: true, before: { speed: b, rate: c.actual }, prep: !!c.fails.how && c.fails.how !== 'late' && seen < 3, done: false, broad: c.scope === 'lane' || c.scope === 'technique' || c.scope === 'shape' }; }
  #facetTrack(w) { return { type: 'facet', id: 'facet:' + w.id, facet: w.id, title: w.name, text: this.known ? w.text : `${w.name}. Let us hear you.`, pace: clamp((w.speed || this.free) * .92, .8, 11), edge: new Edge(), tries: 0, visits: 0, ramp: true, done: false }; }
  #planSet() {
    const n = this.plan.minutes <= 5 ? 2 : this.plan.minutes <= 10 ? 3 : 4, today = this.skills.m.today, all = this.known ? this.combos.nemeses(8) : [], rec = (c) => this.combos.find(c.id), rested = (c) => (rec(c).trainedDay === today ? 0 : 1), order = [...all].sort((a, b) => rested(b) - rested(a) || b.cost - a.cost), got = [];
    for (const c of order) { if (got.length >= n) break; if (got.some(g => g.facet && g.facet === c.facet)) continue; got.push(c); } this.tracks = got.map(c => this.#comboTrack(c.id)); this.due = this.known ? this.combos.records.filter(r => r.state !== 'beaten' && r.stage >= 4 && r.trainedDay < today && !got.some(g => g.id === r.id)).map(r => r.id) : [];
    if (this.tracks.length < n) for (const w of this.skills.weakest(14)) { if (this.tracks.length >= n) break; if (!w.hint || this.#may(w.id)) if (!this.tracks.some(t => t.facet === w.id || t.c?.facet === w.id)) this.tracks.push(this.#facetTrack(w)); }
  }
  #may(f) { const d = this.difficulty; if ((LEAST[f] || 0) > this.free * 1.05) return false; return f.startsWith('hopo') || f === 'trill' || f === 'tap' ? d === 'hard' || d === 'expert' : f.startsWith('chord') ? d !== 'beginner' && d !== 'easy' : true; }
  #planSong() {
    const { chart, difficulty } = this.plan, A = this.combos.arrays(chart, difficulty); this.arrays = A; this.readyBefore = this.skills.estimate(chart, difficulty, { arrays: A }); this.spot = new Map(); this.spotOf = new Array(A.n); const bars = barsOf(chart, A), firsts = new Map(); for (const x of bars.list) { const f = firsts.get(x.group) || (firsts.set(x.group, x), x); x.notes.forEach(({ i }, k) => { const j = f.notes[k]?.i; this.spotOf[i] = j !== undefined && A.lanes[j] === A.lanes[i] && A.kind[j] === A.kind[i] ? j : i; }); } const max = this.plan.minutes <= 5 ? 2 : this.plan.minutes <= 10 ? 3 : 5; this.riffs = songRiffs(chart, difficulty, this.skills, { max, arrays: A, key: this.plan.songKey || null });
    const hits = this.known ? this.combos.inChart(chart, difficulty).filter(h => h.risk > Math.max(1, (this.readyBefore.expectedMisses || 0) * .08)).slice(0, max > 3 ? 3 : 2) : []; this.plan.charts = [{ chart, difficulty }];
    const pass = this.riffs.map((r, i) => { const rate = this.#tune(r, .85, .5, 1, true) / r.bpm; const known = this.state.passages[r.id]; return { type: 'song', ramp: true, id: r.id, title: r.name, riff: r, rate: clamp(known ? Math.max(rate, known * .92) : rate, .6, 1), top: 0, rung: rate >= .86 || known ? 'real' : 'stones', stones: null, at: 0, edge: new Edge(), tries: 0, visits: 0, flat: 0, done: false, order: i, wide: null }; }), drills = hits.map(h => this.#comboTrack(h.id, h.pace)).filter(Boolean); this.tracks = []; while (pass.length || drills.length) { this.tracks.push(...pass.splice(0, 1)); if (drills.length) this.tracks.push(drills.shift()); } this.tracks.forEach((t, i) => { t.order = i; });
  }
  /** Chance of losing every note of the song: what the profile says, corrected by what happened on these very notes tonight (a bar that comes back shares its lessons). */
  #songRisk() { const p = this.skills.risk(this.arrays); for (let i = 0; i < p.length; i++) { const q = this.spot.get(this.spotOf[i]); if (q) p[i] = (p[i] * 5 + q.f) / (5 + q.n); } return p; }
  #listen(s, res) { if (!this.spot || s.riff.source !== 'song' || !s.riff.index || !res.tried) return; const w = (s.rate ?? 1) >= .95 ? 1 : .5; for (let k = 0; k < s.riff.index.length; k++) { const n = res.tried[k], f = res.missed[k]; if (!n) continue; const i = this.spotOf[s.riff.index[k]], q = this.spot.get(i) || { n: 0, f: 0 }; q.n = q.n * .92 + (n - f) * w + f; q.f = q.f * .92 + f; this.spot.set(i, q); } }
  #stones(r, seed = this.#seed()) { const p = this.#songRisk(); return steppingStones(r, this.skills, { style: this.style, key: this.key, seed, difficulty: this.difficulty, risk: Float32Array.from(r.index, i => p[i]) }); }
  #bookTrack({ id, riff }) { const src = riff || bookRiff(id); if (!src) return null; const r = riff ? riff : fit(src, this.difficulty), rec = this.state.records[r.id], b0 = rec ? rec.bpm * .92 : Math.min(this.#tune(r, .9, .45, 1), r.bpm), item = BOOK.find(b => b.id === id); return { type: 'book', id: r.id, title: r.name, riff: r, bpm: clamp(b0, r.bpm * .4, r.bpm * 1.3), edge: new Edge(), tries: 0, visits: 0, same: 0, flat: 0, record: rec?.bpm || 0, was: rec?.bpm || 0, told: rec?.bpm || 0, mode: 'push', backs: 0, blurb: item?.blurb || '', done: false }; }

  // ---------- forecasts
  /** Share of a riff's notes that should work at a tempo, 0..1. */
  predict(riff, bpm = riff.bpm, crit = false) { if (!this.known || !this.skills) { const A = riffArrays(riff, bpm); let s = 0; for (let i = 0; i < A.n; i++) s += clamp(.005 + .125 * ((A.gap[i] ? 1000 / A.gap[i] : 1) / this.free) ** 2, 0, .9); return 1 - s / Math.max(1, A.n); } const A = riffArrays(looped(riff), bpm), p = this.skills.risk(A); const n = riff.notes.length, c = crit && riff.crit?.length > 1 ? new Set(riff.crit) : null; let s = 0, k = 0; for (let i = 0; i < A.n; i++) if (!c || c.has(i % n)) { s += p[i]; k++; } return 1 - s / Math.max(1, k); }
  /** The tempo at which `aim` of the notes should work, nudged by how today has gone so far. */
  #tune(riff, aim, lo, hi, crit = false) { let a = lo, b = hi; if (this.predict(riff, riff.bpm * hi, crit) >= aim) return riff.bpm * hi * 1; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (this.predict(riff, riff.bpm * m, crit) >= aim) a = m; else b = m; } return riff.bpm * clamp(a * 2 ** (this.k || 0), lo, hi); }

  // ---------- the next step
  /** Say how the last one went (null at the start) and get the next one; null when the session is over. */
  next(result) {
    if (!this.plan) return null; if (result) this.report(result); if (this.over) return null; const left = this.total - this.elapsed; let s = this.redo || null; this.redo = null; for (let guard = 0; guard < 6 && !s; guard++) s = this.#choose(left); if (!s) { this.over = true; return null; }
    s = { rounds: 1, listenFirst: false, hidden: false, combo: null, stage: null, drill: false, needed: 0, pace: 0, track: null, ...s }; s.bpm = +clamp(s.bpm, 40, 220).toFixed(2); s.expect ??= this.predict(s.riff, s.bpm); s.n = this.steps.length; s.id = `${this.state.n}.${this.count = (this.count ?? -1) + 1}`;
    const last = this.steps.at(-1), sig = signature(s.riff, s.bpm), twice = last?.sig === sig, one = s.riff.bars * s.riff.beatsPerBar * 60 / s.bpm; if (s.phase === 'work' && this.kind !== 'echo' && this.kind !== 'book') { const least = s.riff.notes.length < 10 ? 6.6 : 4.4; while (s.rounds < 3 && one * s.rounds < least && !twice) s.rounds++; if (twice) s.rounds = 1; } s.seconds = one * (s.rounds + (s.listenFirst ? 1 : 0));
    s.repeat = twice ? last.repeat + s.rounds : s.rounds; s.sig = sig; s.tell = s.line; s.news = ''; if (last && (Math.abs(s.bpm / last.bpm - 1) > .145 || s.riff.style !== last.riff.style || s.riff.key !== last.riff.key)) s.seconds += s.riff.beatsPerBar * 60 / s.bpm; this.elapsed += s.seconds; this.steps.push(s); s.line = this.#words(s); this.lastBpm = s.bpm; this.lastTrack = s.track; this.riffsHere++; if (s.riff.source === 'generated' && !this.names.get(s.riff)) { const n = otherName(s.riff.name, new Set(this.names.values()), this.r); if (n !== s.riff.name) s.riff.name = n; this.names.set(s.riff, n); } const { track, sig: _, tell, news, ...pub } = s; pub.block = track?.id || s.phase; this.current = s; return pub;
  }
  /** The words for a step, now that it starts to sound and the riff before it is over: about what really happened, not about its first half. */
  speak(id) { const s = this.steps.find(x => x.id === id); if (!s) return ''; if (!s.spoken) { s.spoken = true; s.line = this.#words(s); } return s.line; }
  /** What is still to be said when nothing more follows (the third strike). */
  parting() { return this.say ? this.#took() : ''; }
  /**
   * tell: a sentence that is true whatever happened, or {text, min, alt} (alt when less than min of the last riff worked), or what kind of line fits: {back: name} for a return to
   * something, {next: true} for riffs that follow each other freely, {fall} when nothing better can be said. News (beaten, strikes, medals) goes first.
   */
  #words(s) {
    const x = typeof s.tell === 'string' ? { text: s.tell } : s.tell || {}, V = this.voice, p = this.steps[this.steps.indexOf(s) - 1] || null, R = p?.result, all = R ? R.ok / R.notes : 1, c = R?.critNotes ? (R.critOk + all * 3) / (R.critNotes + 3) : all, same = !!s.track && p?.track === s.track && p.phase === 'work'; let line = ''; V.just = p?.line || ''; if (this.say) s.news = this.#took(); if (typeof x.text === 'function') x.text = s.told ??= x.text(s);
    if (x.text) line = x.min != null && R && Math.min(all + .04, c) < x.min ? x.alt || '' : x.text; if (!line && x.denser && same) { const d = (q) => (q.riff.crit?.length || 1) / q.riff.bars * q.bpm; line = d(s) > d(p) * 1.08 ? V.stage(s.track.c, 'faster') : ''; }
    if (!line && s.hidden !== undefined && this.kind === 'echo') line = p?.hidden && R ? all >= .75 && p.second ? 'There it is. A new one.' : V.say(all >= .97 ? 'heardAll' : all >= .75 ? 'heard' : 'lost') : V.say(s.hidden === 'dark' ? 'dark' : s.hidden ? 'blind' : 'echo');
    if (!line && same && p.stage === 'prep' && s.stage !== 'prep') line = Math.min(c, all) >= .85 ? 'Good. Now the real thing.' : 'Now the way it really goes.';
    if (!line && same && R) { const kind = s.track.type, k = kind === 'song' ? s.rate && p.rate ? s.rate / p.rate : s.bpm / p.bpm : kind === 'book' || !s.pace || !p.pace ? s.bpm / p.bpm : s.pace / p.pace, band = kind === 'song' ? k : s.bpm / p.bpm; line = V.moved(k, c, { band, all, fresh: p.riff.notes.length !== s.riff.notes.length || p.riff.notes.some((n, i) => n.lanes !== s.riff.notes[i].lanes) }) || ''; }
    if (!line && x.back && !same) line = V.say('back', s.track.type === 'song' ? x.back : lower(x.back)); if (!line && x.next && p) line = p.riff.style && s.riff.style && p.riff.style !== s.riff.style && STYLES[s.riff.style] ? `${STYLES[s.riff.style].name} now.` : R ? V.next(all) : ''; line ||= x.fall || V.say(this.kind === 'book' ? 'book' : 'mixed'); if (line === V.just) line = V.say('mixed');
    if (s.news) line = x.text && x.min == null && s.news.length + x.text.length < (s.phase === 'breather' ? 60 : 88) && !s.news.includes(x.text) ? `${s.news} ${line}` : s.news; return line;
  }
  #choose(left) {
    if (this.kind === 'endless') { if (left <= 0) return null; return this.#endless(); } if (this.kind === 'echo') return this.#echo(); if (this.kind === 'book') { const t = this.tracks[0]; return t.done ? null : this.#bookStep(t); }
    const n = this.steps.length, last = this.steps[n - 1], cool = Math.min(45, this.total * .12), W = this.kind === 'set';
    if (W && !this.closing) { if (n < (this.plan.minutes > 5 ? 2 : 1)) return this.#warm(n); if (!this.before && this.tracks.length) return this.#test(false); }
    if (left <= cool || this.closing) { this.closing = true; if (this.before && !this.after && this.before.result) return this.#test(true); if (W && this.before && !this.cooled && left > 4) { this.cooled = true; const b = this.before.step.riff; if (STYLES[b.style]) { this.style = b.style; this.key = b.key; } return this.#ease('cooldown', this.voice.say('cool')); } if (this.kind === 'song' && !this.cooled) { this.cooled = true; const t = this.tracks.filter(t => t.type === 'song' && t.real && t.top).sort((a, b) => b.top - a.top)[0]; if (t) { const w = t.wide || t.riff; return { riff: w, bpm: w.bpm * Math.min(1, Math.max(t.top, t.rate)), rate: Math.min(1, Math.max(t.top, t.rate)), rounds: 1, phase: 'cooldown', track: t, line: 'Once more, and then you are done.' }; } } return null; }
    if (W && !this.reached && this.elapsed > this.total * .68) { this.reached = true; return this.#reach(); }
    if (W && this.due?.length && n > 3 && n % 4 === 1) { const s = this.#surprise(this.due.shift()); if (s) return s; }
    const bad = this.steps.slice(-3).filter(s => s.result && s.result.rate < .74).length, open = this.tracks.filter(t => !t.done).length; let run = 0; while (run < n && last.track && this.steps[n - 1 - run].track === last.track) run++; if (n > 3 && last?.phase !== 'breather' && (bad >= 3 || (run >= 5 && open < 2 && this.kind !== 'song') || (n - (this.lastEase || 0) >= 10 && open < 3))) { this.lastEase = n; return this.#ease('breather', this.voice.say(bad >= 3 ? 'breather' : 'other'), bad < 3); }
    if (this.lastTrack && last?.repeat >= 3 && last.track === this.lastTrack) this.turn = 9; const t = this.#pick(); if (t && this.kind === 'song' && t === last?.track && last.repeat >= 3) { this.lastMore = t.id; const s = this.#songMore(left); if (s) return s; } if (!t) { if (this.kind === 'song') return this.#songExtra() || this.#songMore(left); return left > this.total * .22 && this.#more() ? this.#choose(left) : this.#mixed(); } return t.type === 'combo' ? this.#comboStep(t) : t.type === 'song' ? this.#songStep(t) : this.#facetStep(t);
  }
  /** Interleaving: two or three goes at one thing, then another, then back. Mixed practice feels harder and sticks better. */
  #pick() { const open = this.tracks.filter(t => !t.done), l = this.lastTrack; if (!open.length) return null; if (l && !l.done && open.includes(l) && this.turn < (this.kind === 'song' || l.stage === 'alone' ? 3 : 2)) { this.turn++; return l; } const rest = open.filter(t => t !== l); const t = (rest.length ? rest : open).sort((a, b) => a.visits - b.visits || (a.order || 0) - (b.order || 0))[0]; t.visits++; this.turn = 1; if (this.riffsHere > 5 && !this.plan.style) this.#newMusic(); return t; }

  /** What to say as a track goes on: whatever its last result left to be said, else a word about how it went. */
  #tell(t, extra = {}) { const say = t.say; t.say = null; return say ? typeof say === 'string' ? { text: say } : { back: t.title, ...extra, ...say } : { back: t.title, ...extra }; }

  // ---- combinations
  #comboStep(t) {
    const { c } = t, goal = t.goal, first = !t.tries; let rounds = 2, prep = false; if (t.prep && first) { prep = true; t.prep = false; t.prepped = true; } if (t.stage === 'real') { const s = this.#realStep(t); if (s) return s; t.stage = 'riff'; t.noReal = true; } if (t.subStyle !== this.style) { t.sub = this.#subOf(t, this.style); t.subStyle = this.style; }
    const pace = prep ? t.pace * .85 : t.pace, make = () => drill(c, { stage: t.broad ? 'riff' : t.stage, pace, style: this.style, key: this.key, seed: this.#seed(), bpm: this.pulse || this.#near, sub: t.sub, difficulty: this.difficulty, prep }), last = this.lastBpm; if (last && !t.broad && !c.steps) { const of = (sub) => drillTempo(c, pace, this.style, { bpm: this.pulse || this.#near, sub }), now = of(t.sub); if (leaps(now.bpm, last)) { const x = [2, 4, 1].map(of).filter(x => !leaps(x.bpm, last)).sort((a, b) => oct(a.bpm, last) - oct(b.bpm, last))[0]; if (x) t.sub = x.sub; } } let r = make(); const old = () => t.heard?.includes(signature(r, r.bpm)); for (let i = 0; i < 4 && old(); i++) r = make(); if (t.stage === 'faster' && old()) { this.#advance(t, 'joined'); t.say = this.voice.stage(c, 'joined'); r = make(); }   // long patterns fill the bar already, there is no packing them closer
    (t.heard ??= []).push(signature(r, r.bpm)); if (t.heard.length > 3) t.heard.shift(); if (!t.broad) t.sub = r.sub ?? null; t.tries++; if (r.bars * 240 / r.bpm > 7.2 || r.bars > 2) rounds = 1; const line = first ? prep && r.say ? `${short(c)}. ${r.say}` : t.broad ? c.text : this.voice.open(c, pace) : this.#tell(t);
    return { riff: r, bpm: r.bpm, rounds, phase: 'work', track: t, first, combo: c.id, stage: prep ? 'prep' : t.broad ? 'riff' : t.stage, drill: prep || (!t.broad && DRILL.has(t.stage)), pace, needed: t.need, line, goal, expect: this.#expectCombo(t, r, pace) };
  }
  #expectCombo(t, r, pace) { return clamp(this.known ? (this.predict(r, r.bpm)) : AIM, .05, .99); }
  #realStep(t) {
    if (t.noReal) return null; if (!t.real) { t.real = []; for (const { chart, difficulty } of this.plan.charts || []) { const A = this.combos.arrays(chart, difficulty), h = this.combos.inChart(chart, difficulty).find(x => x.id === t.id); if (h) t.real.push(...passagesWith(chart, h.at, { arrays: A, n: 1, difficulty }).map(r => ({ r, pace: h.pace }))); if (t.real.length > 2) break; } } if (!t.real.length) { t.noReal = true; return null; }
    t.realAt = (t.realAt ?? -1) + 1; if (t.real.length === 1 && t.realAt > 1) return null; const at = (x) => clamp(Math.min(1, t.pace * 1.02 / Math.max(.5, x.pace)), .5, 1), near = this.#near, was = t.realWas, x = [...t.real].sort((a, b) => (a.n || 0) - (b.n || 0) || (near ? oct(a.r.bpm * at(a), near) - oct(b.r.bpm * at(b), near) : 0))[0], r = x.r, rate = at(x), title = this.library?.get?.(r.song.songId)?.title; x.n = (x.n || 0) + 1; t.realWas = r; t.tries++;
    t.say = !was ? this.voice.real(t.c, title) : was.song.songId !== r.song.songId ? `${title || 'Another of your songs'} wants it too.` : was.id !== r.id ? 'Another spot in the same song.' : null; return { riff: r, bpm: r.bpm * (rate > .95 ? 1 : rate), rounds: 1, phase: 'work', track: t, combo: t.id, stage: 'real', pace: x.pace * rate, needed: t.need, line: this.#tell(t) };
  }
  #advance(t, stage) { t.stage = stage; t.inStage = 0; t.flat = 0; this.combos.trained(t.id, STAGES.indexOf(stage)); }
  #afterCombo(t, s, res) {
    const n = res.critNotes || res.notes, ok = res.critNotes ? res.critOk : res.ok, all = res.ok / res.notes; t.edge.add(Math.min(ok, all < .75 ? all * n : ok), n); t.inStage++; if (ok / n < .9 && n > 3) t.ramp = false; const e = t.edge.rate, good = e >= .86, f = t.edge.step; if (s.stage === 'prep') { t.say = { text: 'Good. Now the real thing.', min: .88, alt: 'Now the way it really goes.' }; return; }
    if (good && s.pace > t.top) { t.top = s.pace; t.flat = 0; } else t.flat++; const V = this.voice, up = () => { const g = t.ramp && f > 1.05 ? 1.2 : f, p = clamp(t.pace * g, t.start * .5, Math.max(t.goal, t.stage === 'riff' || t.stage === 'real' ? Math.min(t.need * 1.03, t.goal * 1.08) : t.goal)), k = p / t.pace; t.pace = p; t.edge.moved(k); };
    const go = (stage, k) => { t.pace *= k; t.edge.moved(k); this.#advance(t, stage); t.say = stage === 'faster' ? { denser: true } : V.stage(t.c, stage); };   // more notes now, so not faster as well
    if (t.broad) { up(); if (t.inStage >= 3 && !this.combos.find(t.id)?.stage) this.combos.trained(t.id, 4); if (t.inStage >= 8 || (t.top >= t.goal * .98 && t.inStage >= 4)) this.#rest(t); return; }
    const quick = this.total / Math.max(1, this.tracks.length) < 220;   // little time: all the way into real riffs rather than another round alone
    switch (t.stage) {
      case 'alone': if (good) go('faster', 1); else up(); break;
      case 'faster': if ((t.top >= t.goal * .96 && good) || t.flat >= (quick ? 2 : 3) || t.inStage >= (quick ? 4 : 7)) go('joined', t.top ? Math.min(1, t.top / t.pace) * .93 : .9); else up(); break;
      case 'joined': if ((good && t.inStage >= (quick ? 1 : 2)) || t.inStage >= 4) go(canMove(t.c, this.difficulty) && !t.moved && !quick ? 'moved' : 'riff', .97); else up(); break;
      case 'moved': t.moved = true; if (good || t.inStage >= 2) go('riff', .97); else up(); break;
      case 'riff': if (t.inStage >= 3 && !t.noReal && this.plan.charts?.length) { go('real', 1); break; } up(); if (t.inStage >= (this.tracks.length > 1 ? 4 : 6) && (t.top >= t.goal * .95 || t.flat >= 3)) this.#rest(t); break;
      case 'real': up(); if (t.inStage >= 3) { if (t.top >= t.goal * .95 || t.inStage >= 4) this.#rest(t); else go('riff', 1), t.noReal = true; }
    }
  }
  /** Enough of one thing for today; more would only tire it. With nothing else left it comes back for another lap, as new riffs. */
  #rest(t) { t.laps = (t.laps || 0) + 1; const others = this.tracks.some(x => x !== t && !x.done); if (others || this.kind !== 'combos' || t.laps > 2) { t.done = true; this.say = this.voice.rest(t.c, others); } else { t.stage = 'riff'; t.inStage = 0; t.flat = 0; t.goal = Math.min(t.need, t.goal * 1.08); } }
  /** There is time for one more thing than was planned. */
  #more() {
    if ((this.extra = (this.extra || 0) + 1) > 3) return false; const have = new Set(this.tracks.map(t => t.id)), c = this.known && this.kind === 'set' ? this.combos.nemeses(8).find(c => !have.has(c.id)) : null; let t = c ? this.#comboTrack(c.id) : null; if (!t && this.kind === 'set') { const w = this.skills.weakest(14).find(w => !have.has('facet:' + w.id) && !this.tracks.some(t => t.c?.facet === w.id) && this.#may(w.id)); if (w) t = this.#facetTrack(w); }
    if (!t) { const back = this.tracks.filter(t => t.type === 'combo' && (t.laps || 0) < 3); if (!back.length) return false; for (const x of back) { x.done = false; x.stage = 'riff'; x.inStage = 0; x.flat = 0; x.goal = Math.min(x.need * 1.05, Math.max(x.goal, x.top) * 1.1); x.edge = new Edge(); } this.say = ''; return true; } this.say = ''; this.tracks.push(t); this.blocks.splice(Math.max(1, this.blocks.length - 2), 0, { id: t.id, title: t.title }); return true;
  }
  /** Everything planned is done and there is time: riffs that weave the day's patterns in, one after the other. */
  #mixed() { const c = this.tracks.filter(t => t.type === 'combo'); if (this.mix % 3 === 2) this.#newMusic(); if (!c.length) return this.#riffAt({ phase: 'work', line: { next: true } }); const t = c[(this.mix = (this.mix ?? -1) + 1) % c.length], r = drill(t.c, { stage: 'riff', pace: t.pace, style: this.style, key: this.key, seed: this.#seed(), bpm: this.#near, difficulty: this.difficulty }); return { riff: r, bpm: r.bpm, phase: 'work', track: t, combo: t.id, stage: 'riff', pace: t.pace, needed: t.need, line: { next: true } }; }
  #took() { const s = this.say; this.say = ''; return s; }
  /** Unannounced: a pattern from another day, at full speed, inside an ordinary riff. */
  #surprise(id) { const c = this.combos.get(id); if (!c) return null; if (this.combos.chance(id, c.needed) < .62) return null; const r = drill(c, { stage: 'riff', pace: c.needed * .97, style: this.style, key: this.key, seed: this.#seed(), bpm: this.#near, difficulty: this.difficulty }); r.id = `gen-${r.id.split('-').pop()}`; return { riff: r, bpm: r.bpm, rounds: r.bars > 2 ? 1 : 2, phase: 'work', track: null, combo: id, stage: 'surprise', pace: c.needed * .97, needed: c.needed, line: { next: true } }; }

  // ---- general riffs
  #seed() { return 1 + ((this.state.n * 9973 + this.steps.length * 131 + this.seed % 9973 + (this.bump = (this.bump || 0) + 1) * 17) % 1e6 | 0); }
  /** A riff at the edge: written for today's pace, then the tempo set so that about `aim` of it should work. */
  #riffAt({ facets = [], aim = AIM, pace = this.free, phase = 'work', line = '', bars = null, track = null, cells = [], drift = 1.12 } = {}) {
    const near = this.#near, most = Math.max(.9, pace) * 1.25; let best = null; pace = clamp(pace, .9, 12); for (let i = 0; i < (phase === 'reach' ? 4 : 3); i++) {
      const r = makeRiff({ facets, cells, pace, style: this.style, key: this.key, seed: this.#seed(), difficulty: this.difficulty, bars, avoid: this.recent || [], near, bend: drift, feel: this.feel }); let lo = .84, hi = 1.14; if (near) { const m = [1, .5, 2].map(k => near * k).sort((a, b) => oct(r.bpm, a) - oct(r.bpm, b))[0]; lo = Math.max(lo, Math.min(1, m / (drift * 1.04) / r.bpm)); hi = Math.min(hi, Math.max(1, m * drift * 1.04 / r.bpm)); } { const g = Math.min(9, ...r.at.slice(1).map((x, i) => x - r.at[i])) * 60 / r.bpm, h = (HANDS[this.difficulty] || HANDS.hard).gap * .94; hi = Math.max(Math.min(lo, 1), Math.min(hi, Math.max(.8, g / h), Math.max(1, 180 / r.bpm))); lo = Math.max(lo, Math.min(1, 64 / r.bpm)); }
      const bpm = this.#tune(r, aim, lo, hi), p = this.predict(r, bpm), d = p < aim ? (aim - p) * 1.2 : p - aim; if (!best || d < best.d - .01) best = { r, bpm, d }; if (d < .05) break; pace = clamp(pace * (p < aim - .12 ? .72 : p < aim ? .85 : 1.2), .9, most);   // the band keeps its tempo: easier means fewer notes, harder means more
    }
    const { r } = best; let { bpm } = best; if (near && Math.abs(bpm / near - 1) < .03) bpm = near; (this.recent ??= []).push(r.feel); if (this.recent.length > 3) this.recent.shift(); return { riff: r, bpm, rounds: 1, phase, line, track, pace: peakPace(r, bpm) };
  }
  #warm(n) { const s = this.skills.strengths(4).map(x => x.id).filter(f => this.#may(f)); return this.#riffAt({ facets: s.length ? [s[n % s.length]] : [], aim: .96, pace: this.free * .72, phase: 'warmup', bars: this.#near && this.#near < 80 ? 2 : 4, drift: 1.08, line: n ? this.voice.say('warm') : this.voice.say('hello') }); }
  /** Something that should feel good: a riff from the book when one fits the tempo in the air, else one made of what goes well. other: no rest, only something different. */
  #ease(phase, line, other = false) {
    const s = this.skills.strengths(5).map(x => x.id).filter(f => this.#may(f)), near = this.#near; if (phase === 'breather' && this.r() < .5) { const ok = BOOK.filter(b => near && b.id !== this.told && b.bpm * 1.02 >= near * .9 && b.bpm * .55 <= near * 1.1); for (let i = 0; i < 3 && ok.length; i++) { const b = ok.splice(this.r.int(0, ok.length - 1), 1)[0], r = fit(bookRiff(b.id), this.difficulty), bpm = clamp(this.#tune(r, .94, .5, 1), near * .88, Math.min(b.bpm * 1.02, near * 1.12)); if (this.predict(r, bpm) < .89) continue; this.told = b.id; return { riff: r, bpm, rounds: 1, phase, line: `${line} ${r.name}.` }; } }
    return this.#riffAt({ facets: s.length ? [this.r.pick(s)] : [], aim: other ? .95 : .97, pace: this.free * (other ? .74 : .64), phase, line, drift: 1.08 });
  }
  #reach() { const t = this.tracks.find(t => t.type === 'combo'); const f = ['rhythm:16', 'stream:12', 'chord:change'].filter(f => this.#may(f)); return this.#riffAt({ facets: t?.broad ? [t.c.facet] : f.length ? [this.r.pick(f)] : [], aim: .72, pace: this.free * 1.22, phase: 'reach', line: { text: (s) => this.voice.say(s.expect > .88 ? 'dense' : 'reach') }, drift: 1.2 }); }
  /** The same riff at the start and at the end of a set: above what holds, but never closer together than the difficulty allows, and within reach of the warm-up's tempo. */
  #test(again) {
    if (again) { this.after = { ...this.before, result: null }; return { ...this.before.step, phase: 'retest', line: this.voice.say('retest'), track: null, isAfter: true }; }
    const cs = this.tracks.filter(t => t.type === 'combo' && !t.broad).slice(0, 2), f = this.tracks.filter(t => t.broad || t.type === 'facet').map(t => t.facet || t.c.facet).filter(Boolean).slice(0, 1), t0 = cs[0]; let s; if (t0) { const b = t0.before.speed || t0.pace, p = Math.min(t0.need, Math.max(b * 1.12, Math.sqrt(b * t0.need) * 1.05)), r = drill(t0.c, { stage: 'riff', pace: p, style: this.style, key: this.key, seed: this.#seed(), bpm: this.pulse || this.#near, sub: this.#subOf(t0, this.style), difficulty: this.difficulty }); const near = this.#near, on = r.notes.map(n => n.t), gap = Math.min(9, ...on.slice(1).map((x, i) => x - on[i]).filter(x => x > .005)), least = (HANDS[this.difficulty] || HANDS.hard).gap * .94; let k = Math.min(1, gap / least); const up = near ? Math.log2(r.bpm * k / near) : 0; if (up > .38 && up < .75) k = Math.max(Math.min(k, b * 1.04 / p), near * 1.3 / r.bpm); s = { riff: r, bpm: r.bpm * k, rounds: 1, pace: p * k }; } else s = this.#riffAt({ facets: f, aim: .8, bars: 4 }); s = { ...s, phase: 'test', track: null, combo: null, line: this.voice.say('test') }; this.before = { step: s, result: null }; return s;
  }
  #facetStep(t) {
    t.tries++; if (t.tries === 1 && !this.known) t.pace = Math.max(t.pace, this.free * .85); const near = t.at?.style === this.style ? t.at.bpm : this.pulse || this.#near, r = makeRiff({ facets: [t.facet], pace: t.pace, style: this.style, key: this.key, seed: this.#seed(), difficulty: this.difficulty, bars: near && near < 86 ? 2 : null, avoid: this.recent || [], near, bend: 1.13, feel: this.feel }); (this.recent ??= []).push(r.feel); if (this.recent.length > 3) this.recent.shift(); const bpm = near && Math.abs(r.bpm / near - 1) < .045 ? near : r.bpm; t.at = { style: this.style, bpm };   // the tempo may climb with the track, riff by riff
    return { riff: r, bpm, rounds: 1, phase: 'work', track: t, first: t.tries === 1, facet: t.facet, pace: peakPace(r, bpm), own: facetPace(r, bpm, t.facet), line: t.tries === 1 ? t.text : this.#tell(t) };
  }
  #afterFacet(t, s, res) {
    t.edge.add(res.ok, res.notes); const rate = res.ok / res.notes; if (rate < .93) t.ramp = false; const f = t.ramp && t.edge.step > 1.05 ? this.known ? 1.18 : 1.3 : t.edge.step, floor = s.pace > t.pace * 1.12; if (rate >= .85) t.top = Math.max(t.top || 0, s.own || s.pace); t.pace = clamp(f > 1 ? Math.min(t.pace * f, Math.max(t.pace, s.pace * 1.35)) : t.pace * f, .8, 11); t.edge.moved(f); t.low = rate < .75 ? (t.low || 0) + 1 : 0;
    if (t.tries >= 9 || t.low >= (floor ? 2 : 3)) t.done = true;   // it cannot be made any easier than this: another day
  }

  // ---- a song
  #songStep(t) {
    const r = t.riff; t.tries++; if (t.rung === 'stones') { t.stones ??= this.#stones(r).filter(x => this.total > 330 || x.stone !== 'twin'); const x = t.stones[t.at]; if (x) return { riff: x, bpm: r.bpm * t.rate * (x.stone === 'knot' ? .95 : 1), rounds: x.bars > 2 ? 1 : 2, phase: 'work', track: t, stage: x.stone, first: t.tries === 1, line: t.tries === 1 ? this.#why(t) : typeof t.say === 'string' && t.say ? this.#tell(t) : this.#tell({ say: t.again ? null : { bones: 'The bones of it first.', knot: 'Only the hard part, with air after it.', twin: 'All its notes now, another tune.' }[x.stone], title: r.name }) }; t.rung = 'real'; }
    const w = t.rung === 'wide' ? (t.wide ??= widen(r, this.plan.chart, { arrays: this.arrays })) : r, rate = t.rate > .965 ? 1 : t.rate, how = rate >= 1 ? 'full speed' : `${Math.round(rate * 100)}%`, line = t.tries === 1 ? this.#why(t) : this.#tell(t, { back: `${r.name}, at ${how}`, fall: rate >= 1 ? 'Full speed. The real thing.' : `The real recording, at ${how}.` }); return { riff: sharpen(w, this.#songRisk()), bpm: w.bpm * rate, rounds: w.bars <= 2 && t.rung !== 'wide' && !(this.steps.at(-1)?.track === t && this.steps.at(-1).rate === rate) ? 2 : 1, phase: 'work', track: t, stage: t.rung, rate, first: t.tries === 1, needed: 1, line };
  }
  #why(t) { const r = t.riff, c = r.count > 1 ? `It comes back ${r.count} times. ` : ''; return `${r.name}. ${c}${r.weight > .25 ? 'This is where the song is decided.' : 'Worth a look.'}`; }
  #afterSong(t, s, res) {
    if (s.stage === 'bones' || s.stage === 'knot' || s.stage === 'twin') { const q = res.ok / Math.max(1, res.notes); if (q >= .78 || t.again) { t.at++; t.again = false; } else { t.again = true; t.rate = Math.max(.45, t.rate * .92); } if (q > .96) t.rate = Math.min(1, t.rate * 1.08); t.say = null; if (t.at >= (t.stones?.length || 0)) { t.rung = 'real'; t.say = 'Now the real one.'; } return; }
    t.real = true; { const all = res.ok / res.notes, n = (res.critNotes || 0) + 6, ok = (res.critOk || 0) + all * 6; t.edge.add(all < .75 ? Math.min(ok, all * n) : ok, n); }   // the hard notes weigh most, but one of three missed is no reason to slow down somebody who hit all the rest
    const e = t.edge.rate, f = t.edge.step, rate = s.rate; if (e >= .86 && rate >= t.top) { t.top = rate; t.flat = 0; } else t.flat++; this.state.passages[t.id] = Math.max(t.top, (this.state.passages[t.id] || 0) * .97);
    if (rate >= .999 && e >= .86 && t.tries > 1) { if (t.rung === 'wide') { t.done = true; this.say = ''; return; } t.rung = 'wide'; t.rate = 1; t.edge = new Edge(); t.say = { text: 'That one is yours. Now with its neighbours.', min: .84, alt: 'Now with its neighbours.' }; return; }
    if (t.flat >= 4 && !t.reknot) { t.reknot = true; t.flat = 0; t.rung = 'stones'; t.stones = this.#stones(t.riff).filter(x => x.stone !== 'bones'); t.at = 0; t.rate *= .93; t.say = 'Take it apart once more.'; return; } if (t.flat >= 5 || t.tries > 14) { t.done = true; return; }
    if (res.ok / res.notes < .9) t.ramp = false; const eff = (x) => x > .965 ? 1 : x, was = t.rate; t.rate = clamp(t.rate * (t.ramp && f > 1.05 ? 1.16 : f), .45, 1); const k = eff(t.rate) / eff(was); t.edge.moved(k); t.say = t.rate > .965 && was <= .965 ? 'Full speed now.' : null;
  }
  /**
   * The plan is done and there is time: whatever still costs most in this song, from another side every time. The real passage, the passage with its neighbours, the same
   * fingers in another tune, and what already holds a little faster than the record, so that the real tempo feels slow. Combinations that turn up on the way get their drill.
   */
  #songMore(left) {
    const { chart, difficulty } = this.plan, k = this.xn = (this.xn || 0) + 1, have = new Set(this.tracks.map(t => t.id)), hits = this.combos.inChart(chart, difficulty), seen = this.more2 ??= new Map(); const h = this.tracks.length < 12 && hits.find(h => !have.has(h.id) && h.risk > .5); if (h) { const t = this.#comboTrack(h.id, h.pace); if (t) { t.order = this.tracks.length; this.tracks.push(t); this.blocks.push({ id: t.id, title: t.title }); return this.#choose(left); } }
    const p = this.#songRisk(); let miss = 0; for (const x of p) miss += x; if (k > 6 && miss / p.length < .02) return null;   // nothing left to teach in this one
    if (k % 6 === 0 && !this.plan.style) this.#newMusic(); const cs = this.tracks.filter(t => t.type === 'combo' && hits.some(h => h.id === t.id && h.risk > .4)); if (k % 3 === 0 && cs.length) { const t = cs[(k / 3) % cs.length], v = clamp(Math.max(t.pace, this.combos.speed(t.id)) * 1.03, t.start * .7, t.need * 1.06), r = drill(t.c, { stage: 'riff', pace: v, style: this.style, key: this.key, seed: this.#seed(), bpm: this.#near, difficulty: this.difficulty }); return { riff: r, bpm: r.bpm, phase: 'work', track: t, combo: t.id, stage: 'riff', pace: v, needed: t.need, line: this.voice.stage(t.c, 'riff') }; }
    const best = songRiffs(chart, difficulty, this.skills, { max: 7, arrays: this.arrays, risk: p, key: this.plan.songKey || null }).map(r => ({ r, e: seen.get(r.id) || (seen.set(r.id, { n: 0, rate: Math.min(1, Math.max(.8, this.tracks.find(t => t.id === r.id)?.top || .9)) }), seen.get(r.id)) })).filter(x => x.r.id !== this.lastMore).sort((a, b) => b.r.misses / (1 + b.e.n * .6) - a.r.misses / (1 + a.e.n * .6))[0]; if (!best) return null;
    const { r, e } = best, way = e.n++ % 3, t = this.tracks.find(t => t.id === r.id) || { type: 'song', id: r.id, title: r.name, riff: r, top: 0, tries: 1, done: true }, twin = way === 2 ? this.#stones(r).find(x => x.stone === 'twin') : null, w = twin || (way === 1 ? widen(r, chart, { arrays: this.arrays }) : r), rate = Math.abs(e.rate - 1) < .03 ? 1 : e.rate; this.lastMore = r.id;
    return { riff: twin || sharpen(w, p), bpm: twin ? r.bpm * rate : w.bpm * rate, rounds: 1, phase: 'work', track: t, stage: 'more', rate, more: e, needed: 1, line: twin ? 'Same fingers, another tune.' : rate > 1.02 ? `${r.name}, a little faster than the record.` : rate < .97 ? `${r.name}, at ${Math.round(rate * 100)}%.` : way === 1 ? `${r.name}, with its neighbours.` : `${r.name}. It still costs you most.` };
  }
  #afterMore(s, res) { const q = res.ok / Math.max(1, res.notes), c = res.critNotes > 1 ? res.critOk / res.critNotes : q, e = s.more; e.rate = clamp(e.rate * (q >= .93 && c >= .85 ? 1.04 : q < .75 || c < .55 ? .92 : 1), .7, 1.12); if (s.rate >= 1 && q >= .86 && s.riff.source === 'song') { s.track.top = Math.max(s.track.top, 1); this.state.passages[s.track.id] = 1; } }
  /** All passages hold: play them once more in song order, wider, at full speed. */
  #songExtra() {
    if (!this.lap) { this.lap = this.tracks.filter(t => t.type === 'song').sort((a, b) => a.riff.song.start - b.riff.song.start); this.lapN = 0; } const t = this.lap.shift(); if (!t) {
      const p = songRiffs(this.plan.chart, this.plan.difficulty, this.skills, { max: this.riffs.length + 3, arrays: this.arrays, key: this.plan.songKey || null }).filter(r => !this.riffs.some(q => q.song.start < r.song.end - .1 && r.song.start < q.song.end - .1) && r.misses > .4); if (!p.length || this.more) return null; this.more = true; this.riffs.push(...p); const tr = p.map((r, i) => ({ type: 'song', id: r.id, title: r.name, riff: r, rate: clamp(this.#tune(r, .85, .5, 1, true) / r.bpm, .5, 1), top: 0, rung: 'real', stones: null, at: 0, edge: new Edge(), tries: 0, visits: 0, flat: 0, done: false, order: 50 + i, wide: null })); this.tracks.push(...tr); this.lap = null; return this.#songStep(this.#pick());
    } const w = t.wide ??= widen(t.riff, this.plan.chart, { arrays: this.arrays }), rate = t.top >= .965 ? 1 : Math.max(.5, t.top || t.rate); return { riff: sharpen(w, this.#songRisk()), bpm: w.bpm * rate, rounds: 1, phase: 'work', track: t, stage: 'lap', rate, needed: 1, line: this.lapN++ ? { next: true } : rate >= 1 ? 'Now in the order of the song, full speed.' : 'Now in the order of the song.' }; }

  // ---- endless, echo, book
  #endless() {
    if (this.strikes >= 3) return null; const n = this.steps.length, S = !!this.plan.strikes; if (n && n % 6 === 0 && !this.plan.style) this.#newMusic(); const pick = this.r(), near = this.#near; let s = null, line = n ? { next: true } : this.voice.say('hello');
    if (this.known && pick < .42 && n > 1) {
      const due = !S && this.combos.records.find(r => r.state !== 'beaten' && r.stage >= 4 && r.trainedDay < this.skills.m.today && !this.heard.get(r.id)); if (due) { this.heard.set(due.id, 1); s = this.#surprise(due.id); }
      const last = this.steps.slice(-2).map(x => x.combo), c = s ? [] : this.combos.nemeses(6).filter(c => (c.scope === 'combo' || c.scope === 'rhythm') && !last.includes(c.id)).map(x => { const p = clamp(this.combos.speed(x.id) * (S ? 1 : .96), 1, x.needed); return { x, p, t: drillTempo(x, p, this.style, { bpm: near }) }; }).filter(e => !near || oct(e.t.bpm, near) < .3).slice(0, 3);
      if (c.length) { const { x, p, t } = this.r.pick(c), r = drill(x, { stage: 'riff', pace: p, style: this.style, key: this.key, seed: this.#seed(), bpm: near, sub: t.sub, difficulty: this.difficulty }), k = this.heard.get('n' + x.id) || 0; this.heard.set('n' + x.id, k + 1); s = { riff: r, bpm: r.bpm, rounds: 1, phase: 'work', combo: x.id, stage: 'riff', pace: p, needed: x.needed }; if (k % 3 === 0) line = `${short(x)} is in this one.`; }
    }
    const w = !s && this.known && pick > .42 && pick < .62 ? this.skills.weakest(4).filter(x => this.#may(x.id)) : []; s ??= this.#riffAt({ facets: w.length ? [this.r.pick(w).id] : [], pace: this.free * (n < 2 ? .85 : S ? 1 + Math.min(.6, n * .02) : 1), aim: S ? Math.max(.6, .92 - n * .012) : AIM }); s.line = line; return s;
  }
  /** Hear it, play it, play it blind, next. Riffs are short, so the answer to one is only known when the next is already on its way: a riff that failed comes back one later. */
  #echo() {
    const E = this.echo, lv = E.level; let line = ''; if (!E.riff || E.phase > 1) {
      E.phase = 0; if (E.back) { E.riff = E.back; E.back = null; E.phase = 1; E.second = true; line = 'That one again. Listen for the ending.'; } else { if (this.steps.length && E.count % 5 === 4 && !this.plan.style) this.#newMusic(); E.count = (E.count || 0) + 1; E.second = false; const s = this.#riffAt({ pace: Math.max(this.free * (.55 + Math.min(.45, lv * .035)), Math.min(this.free * .9, 2)), aim: Math.max(.86, .94 - lv * .006), bars: lv < 3 ? 1 : lv > 12 && this.r() < .3 ? 4 : 2, drift: 1.04 }); E.riff = s.riff; E.riff.play = s.bpm; if (lv >= 5 || this.plan.dark) E.phase = 1; if (!this.plan.dark && lv >= 5 !== !!E.dark) { E.dark = lv >= 5; line = E.dark ? 'Good ears. From now on nothing is shown.' : 'The notes are back for a while.'; } }
    }
    const hidden = E.phase === 0 ? false : this.plan.dark || lv >= 5 ? 'dark' : true; E.phase++; return { riff: E.riff, bpm: E.riff.play, rounds: 1, listenFirst: true, hidden, phase: 'work', stage: hidden ? 'hidden' : 'shown', second: E.second, pace: peakPace(E.riff, E.riff.play), line };
  }
  #afterEcho(s, res) { const E = this.echo, q = res.ok / Math.max(1, res.notes), top = this.state.echo || 0; if (!s.hidden) { if (q < .5) E.level = Math.max(0, E.level - 1); return; } this.points = (this.points || 0) + Math.round(q * res.notes * 10 * (1 + E.level * .25) * (s.hidden === 'dark' ? 1.5 : 1)); if (q >= .75) { E.level++; E.good++; E.bad = 0; } else { if (!s.second && !E.back) E.back = s.riff; if ((E.bad = (E.bad || 0) + 1) >= 2) { E.level = Math.max(0, E.level - 1); E.bad = 0; } } this.state.echo = Math.max(top, E.level); }
  #bookStep(t) {
    t.tries++; let r = t.riff, line = this.#tell(t, { back: '' }); if (t.same >= 3 && t.mode === 'push') { t.same = 0; t.varied = (t.varied || 0) + 1; r = variations(t.riff, 1, { seed: t.varied, difficulty: this.difficulty })[0] || r; if (r !== t.riff) line = this.voice.say('cousin'); } else t.same++; if (t.tries === 1) line = t.blurb || (t.riff.source === 'song' ? 'One you kept.' : r.name); const one = r.bars * r.beatsPerBar * 60 / t.bpm; return { riff: r, bpm: t.bpm, rounds: one < 4.6 ? 2 : 1, phase: 'work', track: t, stage: r === t.riff ? 'book' : 'cousin', line, needed: t.riff.bpm };
  }
  #afterBook(t, s, res) {
    const rate = res.ok / res.notes, was = t.bpm, V = this.voice; if (s.stage === 'book') this.#record(t, s, res); if (s.stage === 'cousin') { t.say = 'And now the real one again.'; return; }
    if (t.mode === 'back') { t.left--; if (rate < .85 && t.left > 0) t.bpm *= .95; if (t.left <= 0) { t.mode = 'push'; t.bpm = t.push; t.edge = new Edge(); t.flat = 0; t.same = 0; t.say = { text: V.say('pushAgain'), min: .92, alt: 'Back up. See how it feels now.' }; } if (Math.abs(t.bpm / was - 1) > .012) t.same = 0; return; }
    t.edge.add(res.ok, res.notes); const f = t.edge.step; t.bpm = clamp(t.bpm * f, t.riff.bpm * .4, t.riff.bpm * 1.6); t.edge.moved(f); if (Math.abs(t.bpm / was - 1) > .012) t.same = 0; if (s.bpm > (t.high || 0) * 1.01 && rate >= .9) { t.high = s.bpm; t.flat = 0; } else t.flat++;
    if (t.flat >= 4) { t.push = Math.max(t.bpm, (t.high || t.bpm) * 1.02); t.bpm = Math.min(t.bpm, t.push) * .88; t.mode = 'back'; t.left = 2; t.same = 0; t.flat = 0; t.backs++; const around = Math.round(t.high || t.bpm), alt = V.say('stepBack'); t.say = t.backs % 3 === 2 ? { text: (s) => s.news ? alt : `Around ${around} is where it sits today. It moves overnight. Now slower.` } : alt; }   // hammering at a wall teaches the wall
  }

  /** A record needs the whole riff, nine notes out of ten. */
  #record(t, s, res) { const q = res.ok / Math.max(1, res.notes); if (q < .9 || s.bpm <= t.record + .5 || res.notes < t.riff.notes.length * .95) return; const m = medalFor(s.bpm, t.riff), old = medalFor(t.record, t.riff); t.record = s.bpm; this.newRecord = this.state.records[t.id] = { bpm: +s.bpm.toFixed(1), percent: Math.round(q * 100), day: this.skills.m.today, medal: m }; if (m && m !== old) this.say = m === 'villain' ? `Faster than it was written. ${Math.round(s.bpm)} is the new record.` : `${m[0].toUpperCase() + m.slice(1)}. ${Math.round(s.bpm)} beats a minute.`; else if (t.told && s.bpm > t.told * 1.04) this.say = `${Math.round(s.bpm)}. A new record.`; if (this.say) t.told = s.bpm; }

  // ---------- listening
  report(res) {
    const s = res.step ? this.steps.find(x => x.id === res.step) || this.current : this.current; if (!s || s.result || !(res.notes > 0)) return; const rate = res.ok / res.notes; s.result = { ...res, rate }; this.#listen(s, res); const n = res.notes; this.best = Math.max(this.best, rate); 
    if (s.phase === 'test' && this.before) this.before.result = s.result; if (s.isAfter && this.after) this.after.result = s.result;
    if (!res.open || n >= 6) this.#learn(s);
    const t = s.track; if (this.kind === 'echo') this.#afterEcho(s, res); else if (t?.type === 'combo' && s.phase === 'work' && s.stage !== 'surprise') { if (!t.done) this.#afterCombo(t, s, res); else { t.edge.add(res.critNotes ? res.critOk : res.ok, res.critNotes || res.notes); t.pace = clamp(t.pace * t.edge.step, t.start * .6, t.need * 1.05); t.edge.moved(t.edge.step); } } else if (s.stage === 'more') this.#afterMore(s, res); else if (t?.type === 'song' && s.phase === 'work' && s.stage !== 'lap') this.#afterSong(t, s, res); else if (t?.type === 'facet' && s.phase === 'work') this.#afterFacet(t, s, res); else if (t?.type === 'book') this.#afterBook(t, s, res);
    if (this.kind === 'endless') { this.score += Math.round(res.ok * 10 * (1 + levelOf(s.pace || this.free) * 4)); if (!res.open) this.#judge(s); }
  }
  /** What a result says about today's hands in general. Once for every step, as soon as there is enough of it. */
  #learn(s) {
    const { notes: n, rate } = s.result; if (s.learned || n < 4 || s.phase === 'reach' || this.kind === 'echo') return; s.learned = true; const e = rate - s.expect, g = (this.known && !this.calib ? .16 : .4) * Math.min(1, n / 7); if (this.calib > 0) this.calib--; this.k = clamp(this.k + e * g, -.7, .7);
    if (!s.combo && s.track?.type !== 'song' && s.track?.type !== 'book') { const f = this.free * 2 ** (clamp(rate - AIM, -.4, .13) * (this.known ? .35 : 2) * Math.min(1, n / 7)), seen = s.pace || peakPace(s.riff, s.bpm); this.free = clamp(f > this.free ? Math.min(f, Math.max(this.free, seen * (this.known ? 1.2 : 1.35))) : f, .8, 12); }   // clean at four a second says nothing about eight
  }
  /** Three strikes: a riff counts when all of it has been heard. */
  #judge(s) { if (this.kind === 'endless' && this.plan.strikes && !s.judged && s.result.rate < .7) { s.judged = true; this.strikes++; this.say = this.voice.strike(this.strikes); } }
  /** The run is lost: nothing more should be played. */
  get struck() { return !!this.plan?.strikes && this.strikes >= 3; }
  /** The rest of a step that had to be answered before it was over. whole: nothing had been said about it yet. */
  late(id, r, whole = false) {
    if (!this.plan) return; const s = this.steps.find(x => x.id === id); if (!s || !(r.notes > 0)) return; if (whole || !s.result) { this.report({ ...r, step: id }); if (s.track && this.steps.indexOf(s) < this.steps.length - 1) s.track.say = null; return; } this.#listen(s, r); { const q = s.result; for (const k of ['notes', 'ok', 'critNotes', 'critOk']) q[k] = (q[k] || 0) + (r[k] || 0); q.rate = q.ok / q.notes; if (this.kind === 'endless') this.score += Math.round(r.ok * 10 * (1 + levelOf(s.pace || this.free) * 4)); }
    this.#learn(s); this.#judge(s); if (s.phase === 'test' && this.before) this.before.result = s.result; if (s.isAfter && this.after) this.after.result = s.result; if (s.track?.edge) s.track.edge.add(r.critNotes ? r.critOk : r.ok, r.critNotes || r.notes);
    if (s.track?.type === 'book' && s.stage === 'book') this.#record(s.track, s, s.result);
  }
  /**
   * What the player asks for: 'easier' | 'harder' | 'skip' | 'again'. last: the id of the last step that is on the highway already; what was chosen after it will never be played,
   * so it is taken back first. meant: the id of the step that was sounding when the wish was made.
   */
  wish(what, last = null, meant = last) {
    if (!this.plan || this.over) return; if (last) this.#takeBack(last); const s = this.steps.find(x => x.id === meant) || this.steps.at(-1), t = s?.track || (meant === last ? this.lastTrack : null), k = what === 'easier' ? .87 : what === 'harder' ? 1.12 : 1;
    if (what === 'again') { if (s) this.redo = { riff: s.riff, bpm: s.bpm, rounds: 1, listenFirst: s.listenFirst, hidden: s.hidden, combo: s.combo, stage: s.stage, drill: s.drill, needed: s.needed, pace: s.pace, rate: s.rate, more: s.more, second: s.second, facet: s.facet, track: s.track, phase: s.phase === 'work' ? 'work' : 'breather', line: s === this.steps.at(-1) ? 'The same one again.' : 'And the one from before again.' }; return; }
    this.k = clamp(this.k + Math.log2(k), -.8, .8); this.free = clamp(this.free * k, .8, 12); if (this.echo) { if (k !== 1) this.echo.level = Math.max(0, this.echo.level + (k < 1 ? -2 : 2)); this.echo.riff = null; }
    if (t) { if (t.pace) t.pace = k < 1 ? Math.min(t.pace, s?.pace || t.pace) * k : t.pace * k; if (t.rate) t.rate = clamp(t.rate * k, .45, 1); if (t.bpm) t.bpm *= k; if (k < 1) t.ramp = false; t.say = null; if (what === 'skip') { if (this.tracks.some(x => x !== t && !x.done) || this.kind !== 'book') t.done = true; this.turn = 9; } else { this.turn = 0; if (!t.done) this.lastTrack = t; } } this.say = what === 'easier' ? 'Easier. Good call.' : what === 'harder' ? 'Harder, as you wish.' : 'Something else, then.';
  }
  #takeBack(id) {
    const i = this.steps.findIndex(s => s.id === id); if (i < 0) return; for (const s of this.steps.splice(i + 1)) { this.elapsed -= s.seconds; if (s.first && s.track) s.track.tries = 0; if (s.news) this.say = s.news; if (s.phase === 'test') this.before = null; if (s.phase === 'reach') this.reached = false; if (s.phase === 'cooldown') this.cooled = false; if (s.isAfter) this.after = null; }
    const s = this.steps.at(-1); this.current = s; this.lastTrack = s.track; this.lastBpm = s.bpm;
  }
  /** Called by the trainer when a combination is beaten mid-session: worth saying out loud. */
  beaten(c) { if (this.over || !this.plan) return; this.beatenNow.push(c); this.say = this.voice.beaten(c); for (const t of this.tracks) if (t.id === c.id && t.type === 'combo') t.done = true; }
  /** For the screen: how far along, which block, what tempo against what is needed. */
  get progress() { const s = this.current; return { elapsed: this.elapsed, total: this.total, part: Number.isFinite(this.total) ? clamp(this.elapsed / this.total) : 0, block: s?.track?.id || s?.phase || '', blocks: this.blocks.map(b => ({ ...b, done: this.tracks.find(t => t.id === b.id)?.done || (b.id === 'warmup' && this.steps.length > 2) || false })), score: this.score, strikes: this.strikes, echo: this.echo?.level ?? 0, points: this.points || 0, style: this.style, key: this.key }; }

  // ---------- the end
  /** What came of it. Safe to call at any time. */
  finish() {
    this.over = true; if (!this.plan) return null; const d = this.steps.filter(s => s.result), notes = d.reduce((a, s) => a + s.result.notes, 0), ok = d.reduce((a, s) => a + s.result.ok, 0), items = [], want = this.kind === 'song' ? 'This song wants' : t0(this.tracks) ? 'You asked for' : 'Your songs want';
    for (const t of this.tracks) { if (!t.tries) continue; if (t.type === 'combo') { const c = this.combos.get(t.id), sp = Math.max(t.top || 0, 0), v = { id: t.id, kind: 'combo', name: c?.name || t.title, notes: c?.notes, before: { speed: t.before.speed, rate: t.before.rate }, after: { speed: sp || t.pace }, needed: t.asked, state: c?.state || 'working', stage: t.stage, text: '' }; v.text = c?.state === 'beaten' ? this.voice.beaten(c) : t.c.anySpeed ? `Held at ${speedText(v.after.speed)} notes a second. ${want} ${speedText(t.asked)}.` : sp > t.before.speed * 1.03 ? `From ${speedText(t.before.speed)} to ${speedText(sp)} notes a second.${t.asked > t.before.speed * 1.02 ? ` ${want} ${speedText(t.asked)}.` : ''}` : `Holding at ${speedText(Math.max(sp, t.before.speed))}. It needs another day.`; items.push(v); }
      else if (t.type === 'song') items.push({ id: t.id, kind: 'passage', name: t.title, song: t.riff.song, before: { percent: t.riff.percent }, after: { rate: t.top }, state: t.done && t.top >= .97 ? 'solid' : 'working', text: t.top >= .97 ? 'Holds at full speed.' : t.top ? `Holds at ${Math.round(t.top * 100)}% speed.` : t.rung === 'stones' || !t.real ? 'Its shape is in your hands. The real one comes next.' : 'Not yet. Start here next time.' }); else if (t.type === 'facet') items.push({ id: t.id, kind: 'facet', name: t.title, after: { speed: t.top || t.pace }, state: 'working', text: t.top ? `Clean at ${speedText(t.top)} ${speedText(t.top) === '1' ? 'note' : 'notes'} a second.` : 'Not today. It will come.' }); else items.push({ id: t.id, kind: 'book', name: t.title, before: { bpm: t.was }, after: { bpm: t.record }, medal: medalFor(t.record, t.riff), state: 'working', text: t.record > t.was ? `New record: ${Math.round(t.record)} beats a minute.` : t.record ? `Record stands at ${Math.round(t.record)}.` : 'No clean pass yet.' }); }
    const out = { kind: this.kind, minutes: this.elapsed / 60, riffs: d.length, notes, ok, percent: notes ? ok / notes * 100 : 0, items, beaten: this.beatenNow, before: null, after: null, readiness: null, score: this.score, strikes: this.strikes, echo: this.echo ? { level: this.echo.level, points: this.points || 0 } : null, record: this.newRecord || null, text: '' };
    if (this.before?.result && this.after?.result) { out.before = Math.round(this.before.result.rate * 100); out.after = Math.round(this.after.result.rate * 100); } if (this.kind === 'song') { const b = this.readyBefore, a = this.skills.estimate(this.plan.chart, this.plan.difficulty, { arrays: this.arrays }); out.readiness = { before: this.known ? b.ready : null, after: a.ready, percentBefore: b.percent, percentAfter: a.percent, holdingBack: a.holdingBack, text: a.text }; const left = items.find(i => i.kind === 'passage' && i.state !== 'solid'); if (left && a.ready >= .8) out.readiness.text = `${left.name} still wants work.`; }
    if (this.kind === 'endless' && d.length) { const e = { score: this.score, riffs: d.length, strikes: !!this.plan.strikes, day: this.skills.m.today, style: this.plan.style || null, difficulty: this.difficulty }; this.state.scores.push(e); this.state.scores.sort((a, b) => b.score - a.score); this.state.scores.splice(20); out.rank = this.state.scores.indexOf(e) + 1; }
    this.state.runs.push({ day: this.skills?.m.today || 0, kind: this.kind, minutes: +(this.elapsed / 60).toFixed(1), percent: +out.percent.toFixed(1), notes, items: items.map(i => i.id).slice(0, 5) }); if (this.state.runs.length > 120) this.state.runs.shift(); out.text = this.#sum(out); return out;
  }
  #sum(o) {
    if (!o.notes) return 'Nothing played, nothing lost.'; if (o.beaten.length) return this.voice.beaten(o.beaten[0]); if (o.before != null && o.after > o.before + 2) return `The same riff: ${o.before}% at the start, ${o.after}% now.`; const left = o.items.find(i => i.kind === 'passage' && i.state !== 'solid'); if (o.readiness && left && o.readiness.after >= .8 && Math.round(o.readiness.after * 100) <= Math.round((o.readiness.before || 0) * 100)) return `You would get through it. ${left.name} is what is left to do.`; if (o.readiness) { const a = Math.round((o.readiness.before || 0) * 100), b = Math.round(o.readiness.after * 100); return o.readiness.before == null ? `Ready for it: ${b}%, from the little I have heard.` : b > a ? `Ready for it: ${a}% before, ${b}% now.` : o.readiness.text; } if (this.kind === 'endless') return `${o.riffs} riffs, ${o.score} points.`;
    if (this.kind === 'echo') return `${o.echo.points} points by ear.`; const g = o.items.filter(i => i.kind === 'combo' && i.after.speed > i.before.speed * 1.03)[0]; if (g) return `${g.name}: ${lower(g.text)}`; const i = o.items[0]; return i ? i.kind === 'facet' || i.kind === 'combo' && i.state !== 'beaten' ? `${i.name}: ${lower(i.text)}` : i.text : `${Math.round(o.percent)}% of ${o.notes} notes.`;
  }
}
const t0 = (tracks) => tracks.length > 0 && tracks.every(t => t.type !== 'combo' || t.c.asked && !t.c.songs.length);
export { STAGES, trendText, paceAt, tempoFor, cellOf, focusOf };
