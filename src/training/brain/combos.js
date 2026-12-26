import { clamp } from '../../core/math.js';
import { KIND } from '../../core/types.js';
import { TempoMap } from '../../game/tempo.js';
import { FAIL, FLAG, HOW, NO_ALT, OUT, STEP_BEATS, gridClass, stepClass } from './log.js';
import { FACETS, F_SLOTS, L, SLOTS, T, chartArrays, facetIndex, facetsOf, gramKey, gramsOf, maskOf, single, unpackKey } from './features.js';
import { cleanKey, keyOfId } from './causes.js';
import { BINS, binOf, fitCurve } from './curve.js';
import { Capture, condense, steady } from './capture.js';
import { cap, comboName, comboText, facetName, rhythmTitle, shapeName, speedText } from './words.js';

/** When a suspicion becomes something the player is told. */
export const REPORT = { sure: .78, excess: .1, shift: 9, notes: 350 }, BEATEN = { pace: .93, tries: 5, rate: .9, days: 2 }, MAX_RECORDS = 60, STAGES = ['alone', 'faster', 'joined', 'moved', 'riff', 'real', 'surprise'];
const N = (s) => s.split(' ').map(x => ({ lanes: maskOf(x.replace(/[ht]$/, '')), kind: x.endsWith('h') ? 1 : x.endsWith('t') ? 2 : 0 }));
/** How a broad skill is drawn. */
const EXAMPLE = { open: 'open open', repeat: 'R R R R', 'jump:2': 'G Y', 'jump:3': 'G B', shift: 'G R Y B O', chord: 'GR YB', 'chord:wide': 'GY RB', 'chord:three': 'GRY', 'chord:change': 'GR RY', 'chord:in': 'G RY', 'chord:out': 'RY B', strum: 'G R Y R', 'hopo:up': 'G Rh Yh', 'hopo:down': 'Y Rh Gh', trill: 'R Yh Rh Yh', tap: 'Yt Bt Ot', roll: 'R', 'rhythm:8': 'G R', 'rhythm:16': 'G R G R', 'rhythm:triplet': 'G R Y', 'rhythm:swing': 'G R', 'rhythm:offbeat': 'G R', 'rhythm:sync': 'G R', 'rhythm:rest': 'R', 'stream:12': 'G R Y B Y', 'stream:24': 'G R Y B Y', 'stream:40': 'G R Y B Y', 'hold:under': 'G Y' };

/** Notes up to the one that fails, newest first: what two patterns must share to be the same trouble. */
function tail(key) {
  if (key < 0) { const [a, b] = FACETS[-1 - key].id.split(':'); return a === 'move' ? { n: [maskOf(b[1]), maskOf(b[0])], k: [-1, -1] } : null; }
  const u = unpackKey(key); if (u.type !== T.LAST && u.type !== T.AHEAD) return null; const c = u.type === T.AHEAD ? u.codes.slice(0, -1) : u.codes, n = c.map(x => x & 31).reverse(), k = c.map((x, i) => i ? x >> 5 : -1).reverse(); return { n, k };
}
export function kin(a, b) { if (a === b) return true; const x = tail(a), y = tail(b); if (!x || !y) return false; const m = Math.min(x.n.length, y.n.length); if (m < 2) return false; for (let i = 0; i < m; i++) if (x.n[i] !== y.n[i] || (x.k[i] >= 0 && y.k[i] >= 0 && x.k[i] !== y.k[i])) return false; return true; }

/** Turns a cause key into notes to draw and play. */
export function anatomy(key, { gaps = [1, 1, 1, 1], foot = 0, steps = [] } = {}) {
  if (key < 0) {
    const id = FACETS[-1 - key].id, [a, b] = id.split(':'); if (a === 'lane') return { scope: 'lane', facet: id, notes: [{ lanes: maskOf(b), kind: 0 }], index: 0, name: `${cap(shapeName(maskOf(b)))} notes` };
    if (a === 'move') return { scope: 'combo', facet: id, notes: N(`${b[0]} ${b[1]}`), index: 1, name: facetName(id).toLowerCase() }; if (a === 'swap') return { scope: 'combo', facet: id, notes: N(`${b[0]} ${b[1]} ${b[0]}`), index: 1, both: true, name: facetName(id).toLowerCase() };
    if (a === 'chord' && maskOf(b || 'open')) return { scope: 'shape', facet: id, notes: N(b), index: 0, name: `${cap(shapeName(maskOf(b)))}` }; return { scope: 'technique', facet: id, notes: N(EXAMPLE[id] || 'G R'), index: 1, name: facetName(id) };
  }
  const u = unpackKey(key);
  if (u.type === T.RHYTHM) { const st = u.codes.slice(1); return { scope: 'rhythm', steps: st, grid: u.codes[0], notes: [{ lanes: 2, kind: 0 }, ...st.map(s => ({ lanes: 2, kind: 0, beats: STEP_BEATS[s] }))], index: st.length, name: rhythmTitle(st) }; }
  if (u.type === T.HELD) return { scope: 'combo', held: u.codes[2] & 31, notes: u.codes.slice(0, 2).map((c, i) => ({ lanes: c & 31, kind: i ? c >> 5 : 0 })), index: 1, name: '' };
  const notes = u.codes.map((c, i) => ({ lanes: (c & 31) << (u.type === T.SHAPE ? foot : 0) & 31, kind: i ? c >> 5 : 0 })); return { scope: 'combo', movable: u.type === T.SHAPE, notes, index: u.type === T.AHEAD ? u.k - 2 : u.k - 1, name: '' };
}

/**
 * The combinations this player loses notes to. Reads the shared Memory, keeps a record per problem from the day it is found until it is beaten,
 * and answers the four questions the training mode asks: which are worst, what is this one, where does it occur, what beat me just now.
 *
 * @typedef {Object} Combo
 * @property {string} id  @property {{lanes:number, kind:number, gapMs:number, dur:number}[]} notes  as they would sound at the speed the songs need
 * @property {'combo'|'lane'|'shape'|'rhythm'|'technique'} scope  what kind of trouble it is
 * @property {number} problem  0..1 @property {number} sure 0..1 @property {number} expected @property {number} actual  chance of the note going wrong
 * @property {number} breaksAt  notes a second that still hold nine times out of ten @property {boolean} anySpeed  it breaks at every speed tried so far, breaksAt is a guess
 * @property {number} needed  notes a second the player's songs ask for @property {{index:number, how:string, instead:?number, share:number}} fails
 * @property {number} cost  notes lost per thousand @property {number} trend  -1..1 @property {{songId:string, count:number, missed:number}[]} songs
 * @property {string} name @property {string} text @property {'new'|'working'|'beaten'} state
 */
export class Combos {
  constructor(memory, { onBeaten = null, onFound = null } = {}) { this.m = memory; this.records = []; this.watch = new Map(); this.onBeaten = onBeaten; this.onFound = onFound; memory.onNote.push(i => this.note(i)); memory.onResult = (r) => this.apply(r); this.charts = new Map(); }

  // ---------- learning
  /** Bring everything up to date. Cheap when nothing new was played. */
  refresh(ms) { return this.m.think(ms, this.m.result ? 40 : 1); }
  apply(res) {
    const now = this.m.now(), day = this.m.today, total = this.m.log.total, used = new Set(), songNotes = Math.max(200, this.songNotes()); this.songTotal = songNotes;
    for (const c of res.causes) {
      const timing = c.timing && c.excess < REPORT.excess; if (timing && c.key > 0 && unpackKey(c.key).type === T.RHYTHM && res.causes.some(o => o.key < 0 && o.timing && FACETS[-1 - o.key].group === 'rhythm')) continue; if (c.sure < REPORT.sure || (timing ? Math.abs(c.shift) < REPORT.shift : c.excess < REPORT.excess)) continue;
      let r = this.records.find(x => x.key === c.key) || this.records.find(x => !used.has(x) && x.state !== 'beaten' && !x.asked && kin(x.key, c.key) && !res.causes.some(o => o.key === x.key)); const isNew = !r;
      if (r?.state === 'beaten') { const p = r.post; if (c.actual < .3 || !(p?.f >= 2.6 && p.f / p.n >= .3)) continue; r.state = 'new'; r.back = true; r.days = []; r.post = null; }   // old misses do not bring it back, and one unlucky evening does not either
      if (!r && total < REPORT.notes) continue;   // the first songs are for listening: nobody is accused of anything yet
      if (!r) { r = { key: c.key, id: this.freeId(cleanKey(c.key)), state: 'new', found: day, at: now, days: [], history: [], reps: 0, before: null }; this.records.push(r); } else if (r.key !== c.key) { r.key = c.key; r.days = []; }
      used.add(r); const drills = c.inSongs ? 1 : .5;
      Object.assign(r, { sure: c.sure, expected: c.expected, actual: c.actual, excess: Math.max(c.excess, timing ? .05 : 0), breaks: c.breaks, sd: c.breaksSd, low: c.low, slow: c.slow, needed: c.needed ? Math.max(c.needed, r.wanted || 0) : r.needed || c.fast || c.breaks * 1.25, how: c.how[0]?.out || OUT.LATE, share: c.how[0]?.share || 0, instead: c.instead, timing, shift: c.shift, songs: c.songs.slice(0, 8), n: c.n, fails: c.fails, gaps: c.gaps, steps: c.steps, foot: c.foot, seen: total });
      r.cost = timing ? c.n / songNotes * 1000 * Math.min(1, Math.abs(c.shift) / 60) * .12 : c.excess * Math.max(c.inSongs, 1) / songNotes * 1000 * Math.min(1, c.tries / Math.max(1, c.n) * 1.4) * drills;
      this.mark(r, day, total); r.before ??= { speed: r.breaks, rate: r.actual, day }; if (isNew) this.fill(r);
    }
    for (const r of [...this.records]) if (!used.has(r) && r.state !== 'beaten' && !r.asked) {   // nothing speaks for it any more
      const own = this.own(r); r.actual = own.rate; r.excess = Math.max(0, own.rate - (r.expected || .05)); r.sure *= .6; r.cost *= .6; if (own.n) { r.breaks = own.breaks; r.low = own.low; } this.mark(r, day, total); if (r.sure < .35 && r.back && r.state === 'new') { r.state = 'beaten'; r.back = false; } else if (r.sure < .35 && r.state === 'new') this.records.splice(this.records.indexOf(r), 1);
    }
    if (this.records.length > MAX_RECORDS) { const old = this.records.filter(r => r.state === 'beaten').sort((a, b) => (a.beatenAt || 0) - (b.beatenAt || 0)); while (this.records.length > MAX_RECORDS && old.length) this.records.splice(this.records.indexOf(old.shift()), 1); this.records.sort((a, b) => (b.cost || 0) - (a.cost || 0)).splice(MAX_RECORDS); }
    this.rewatch(); for (const r of used) if (r.fresh !== false && !r.told) { r.told = true; this.onFound?.(this.view(r)); }
  }
  freeId(id) { let k = id, n = 2; while (this.records.some(r => r.id === k)) k = `${id}.${n++}`; return k; }
  songNotes() { const { log } = this.m; let n = 0; const c = log.segs.map(s => s.mode !== 'training'); for (let i = 0; i < log.n; i++) if (c[log.seg[i]]) n++; return n; }
  mark(r, day, total) { const h = r.history, l = h[h.length - 1], p = { day, at: total, speed: +(+r.breaks).toFixed(2), rate: +(+r.actual).toFixed(3) }; if (l && (l.day === day && total - l.at < 900)) Object.assign(l, p, { at: l.at }); else h.push(p); if (h.length > 14) h.splice(1, 1); }
  rewatch() { this.watch.clear(); const f = this.m.features; for (const r of this.records) this.watch.set(r.key < 0 ? -1 - r.key : f.id(r.key), r); this.m.known = new Set(this.records.filter(r => r.state !== 'beaten' && !r.asked).map(r => r.key)); }

  /** One judged note: does it close a pattern somebody is working on? */
  note(i) { const ids = this.m.features.ids, w = this.watch; if (!w.size) return; const o = i * SLOTS; for (let q = o; q < o + SLOTS; q++) { const id = ids[q]; if (id < 0) continue; const r = w.get(id); if (r && !(q >= o + F_SLOTS + 4 && q < o + F_SLOTS + 7)) this.tried(r, i); } if (i) for (let q = o - SLOTS + F_SLOTS + 4; q < o - SLOTS + F_SLOTS + 7; q++) { const r = ids[q] >= 0 && w.get(ids[q]); if (r) this.tried(r, i - 1); } }
  tried(r, i) {
    const { log } = this.m, fl = log.flags[i]; if (fl & FLAG.MUTE || (i && log.gap[i] && FAIL[log.out[i - 1]] === 1 && FAIL[log.out[i]])) return; const pace = log.gap[i] ? 1000 / log.gap[i] : 1, ok = !FAIL[log.out[i]]; r.reps++;
    (r.rec ??= []).push(binOf(pace) | (ok ? 0 : 64) | (fl & FLAG.DRILL ? 128 : 0)); if (r.rec.length > 48) r.rec.shift(); r.lastDay = this.m.today;
    if (r.state === 'beaten' && !(fl & FLAG.DRILL) && pace >= .8 * (r.needed || 1)) { const p = r.post ||= { n: 0, f: 0 }; p.n = p.n * .92 + 1; p.f = p.f * .92 + (ok ? 0 : 1); }
    if (fl & FLAG.DRILL || pace < BEATEN.pace * (r.needed || 1)) return; let d = r.days[r.days.length - 1]; if (d?.day !== this.m.today) { r.days.push(d = { day: this.m.today, n: 0, ok: 0 }); if (r.days.length > 6) r.days.shift(); } d.n++; if (ok) d.ok++; if (d.n > 24) { d.n *= .5; d.ok *= .5; }
    if (r.state !== 'beaten' && ok && r.days.filter(d => holds(d, passMark(r))).length >= BEATEN.days) { r.state = 'beaten'; r.back = false; r.post = null; r.beatenAt = log.total; r.beatenDay = this.m.today; r.after = { speed: Math.max(r.needed, this.speed(r.id)), rate: Math.max(0, 1 - d.ok / d.n), day: this.m.today }; r.sure *= .5; this.onBeaten?.(this.view(r)); }
  }
  fill(r) { const { log, features } = this.m, id = r.key < 0 ? -1 - r.key : features.id(r.key); r.rec = []; for (let i = 0; i < log.n; i++) for (let q = i * SLOTS; q < (i + 1) * SLOTS; q++) if (features.ids[q] === id) { if (!(log.flags[i] & FLAG.MUTE)) r.rec.push(binOf(log.gap[i] ? 1000 / log.gap[i] : 1) | (FAIL[log.out[i]] ? 64 : 0)); break; } r.rec.splice(0, Math.max(0, r.rec.length - 48)); }
  /** What the last tries of one pattern say, newest counting most. */
  own(r) { const n = new Float64Array(BINS), f = new Float64Array(BINS), z = new Float64Array(BINS).fill(.03), a = r.rec || []; let w = 1, F = 0, W = 0; for (let i = a.length - 1; i >= 0; i--, w *= .93) { const b = a[i] & 63; n[b] += w; if (a[i] & 64) f[b] += w; if (b >= binOf((r.needed || 1) * .8)) { W += w; if (a[i] & 64) F += w; } } if (!a.length) return { n: 0, rate: r.actual ?? 0, breaks: r.breaks || 0, sd: 1, low: true }; const c = fitCurve(n, f, z); return { n: a.length, rate: (F + .15) / (W + 1.5), breaks: c.breaks, sd: c.sd, low: c.low, curve: c }; }
  /** Notes a second at which this combination currently holds nine times out of ten. */
  speed(id) { const r = this.find(id); if (!r) return 0; const o = this.own(r); return o.n ? o.breaks : r.breaks || 0; }
  /** Chance of the critical note working at a given pace, from the latest tries. */
  chance(id, pace) { const r = this.find(id); if (!r) return .9; const o = this.own(r); return o.curve ? (1 - o.curve.q[binOf(pace)]) * .97 : .85; }

  // ---------- answers
  find(id) { return this.records.find(r => r.id === id) || null; }
  get(id) { const r = this.find(id); return r ? this.view(r) : null; }
  /** Worst first, by what they really cost: how badly they fail times how often the songs ask for them. scope: 'combo' leaves out lanes and techniques. */
  nemeses(n = 5, { songId = null, scope = null, asked = false } = {}) {
    this.refresh(); return this.records.filter(r => r.state !== 'beaten' && (asked || !r.asked) && (r.asked || r.sure >= .5) && (!scope || anatomy(r.key).scope === scope) && (!songId || r.songs?.some(s => s.songId === songId))).sort((a, b) => (songId ? inSong(b, songId) - inSong(a, songId) : 0) || (b.cost || 0) - (a.cost || 0)).slice(0, n).map(r => this.view(r));
  }
  beaten() { return this.records.filter(r => r.state === 'beaten').sort((a, b) => b.beatenAt - a.beatenAt).map(r => this.view(r)); }
  /** Enough played to say anything at all? For the screen that must not pretend. */
  get evidence() { const n = this.m.log.total; return { notes: n, enough: n >= REPORT.notes, text: n < REPORT.notes ? `${n ? 'Still listening' : 'Nothing heard yet'}. Play ${n < 120 ? 'a song or two' : 'one more song'} and this list fills itself.` : this.records.some(r => r.state !== 'beaten') ? '' : 'No combination stands out. That is a good sign.' }; }

  view(r) {
    const a = anatomy(r.key, r), need = r.needed || r.breaks || 3, g = r.gaps || [1, 1, 1, 1], notes = a.notes.map((n, i) => ({ lanes: n.lanes, kind: n.kind, gapMs: i ? Math.round(1000 / need * (n.beats ? n.beats / (a.notes[a.index].beats || .25) : r.asked ? r.rel[i] : i === a.index ? 1 : clamp(g[i - 1] || 1, .3, 4))) : 0, dur: r.durs?.[i] || 0 }));
    const speed = r.state === 'beaten' ? r.after?.speed || r.needed : r.breaks, v = { notes, index: a.index, scope: a.scope, facet: a.facet || null, how: HOW[r.how] || 'late', instead: r.instead ?? null, breaksAt: speed, low: r.low, needed: need, actual: r.actual, steps: a.steps || null, timing: r.timing, shift: r.shift };
    const h = r.history, f = h[0], l = h[h.length - 1], trend = h.length > 1 ? clamp(Math.log2(Math.max(.5, l.speed) / Math.max(.5, f.speed)) * 1.6 + (f.rate - l.rate) * 1.5, -1, 1) : 0, name = a.name || (a.movable ? `${comboName(notes)}, anywhere on the neck` : comboName(notes)) + (a.held ? ` while holding ${shapeName(a.held)}` : '');
    let text = r.asked && !(r.sure > .5) ? 'You asked for this one.' : r.state === 'beaten' ? `Beaten. ${r.before ? `It broke at ${speedText(r.before.speed)} notes a second, now it holds at ${speedText(speed)}.` : ''}`.trim() : comboText({ ...v, both: a.both }); if (a.both && r.state !== 'beaten') text = `Going between ${shapeName(notes[0].lanes)} and ${shapeName(notes[1].lanes)} costs you, both ways${r.low ? '' : `, above ${speedText(speed)} notes a second`}.`;
    if (r.back && r.state !== 'beaten') text = `It is back. ${text}`;
    return { id: r.id, scope: a.scope, facet: a.facet || null, name: cap(name), notes, held: a.held || 0, movable: !!a.movable, steps: a.steps || null, grid: a.grid ?? null, problem: clamp((r.excess || 0) / Math.max(.2, 1 - (r.expected || 0))), sure: r.sure || 0, expected: r.expected || 0, actual: r.actual || 0, breaksAt: speed || 0, anySpeed: !!r.low, needed: need, speedText: `${r.low ? 'no safe speed yet' : speedText(speed || 0)} / ${speedText(need)}`, fails: { index: a.index, how: v.how, instead: v.instead, share: r.share || 0 }, timingMs: r.timing ? r.shift : 0, cost: r.cost || 0, costText: r.cost >= .5 ? `About ${Math.max(1, Math.round(r.cost))} notes in a thousand` : '', trend, songs: r.songs || [], tries: r.n || 0, reps: r.reps || 0, asked: !!r.asked, text, state: r.state, stage: r.stage || 0, before: r.before || null, after: r.after || null, history: h };
  }

  // ---------- choosing
  /** 3. Play it in. Feed InputEvents to the returned capture until it is done; `done` gives the Combo. */
  capture(opts = {}) { return new Capture(raw => this.adopt(raw), opts); }
  /** Makes a Combo of played (or drawn) notes [{lanes, kind, gapMs, dur?}] and puts it on the list as something the player asked for. */
  adopt(raw, { needed } = {}) {
    if (raw.length < 2) return null; const { notes: got, cut } = condense(raw), notes = steady(got).slice(0, 5), codes = notes.map((n, i) => n.lanes | (i ? n.kind : 0) << 5), key = gramKey(T.LAST, codes), pace = 1000 / Math.max(45, Math.min(...notes.slice(1).map(n => n.gapMs)));
    let r = this.records.find(x => x.key === key); if (!r) { r = { key, id: this.freeId(cleanKey(key)), state: 'new', found: this.m.today, days: [], history: [], reps: 0, before: null, asked: true, sure: 0, expected: .05, actual: 0, excess: 0, how: OUT.LATE, cost: 0, songs: [], low: false }; this.records.push(r); this.fill(r); const o = this.own(r); r.breaks = o.n ? o.breaks : pace * .85; r.n = o.n; r.actual = o.n ? o.rate : 0; }
    r.asked = true; if (r.state === 'beaten') { r.state = 'working'; r.days = []; } r.wanted = needed || pace; r.needed = Math.max(r.needed || 0, r.wanted); const lo = 1000 / pace; r.rel = notes.map(n => n.gapMs / lo); r.gaps = r.rel.slice(1); r.durs = notes.map(n => n.dur || 0); r.cutDown = cut; if (this.records.length > MAX_RECORDS) this.records.splice(this.records.findIndex(x => x.asked && x !== r), 1);
    this.rewatch(); return this.view(r);
  }
  forget(id) { const i = this.records.findIndex(r => r.id === id); if (i >= 0) this.records.splice(i, 1); this.rewatch(); }
  trained(id, stage) { const r = this.find(id); if (!r) return; if (r.state === 'new') r.state = 'working'; r.trainedDay = this.m.today; if (stage != null) r.stage = Math.max(r.stage || 0, stage); }
  /** Plan for the Coach. */
  drill(ids, { minutes = 8 } = {}) { const c = (Array.isArray(ids) ? ids : [ids]).map(id => this.get(id)).filter(Boolean); return { kind: 'combos', ids: c.map(x => x.id), combos: c, minutes, stages: STAGES, title: c.length === 1 ? c[0].name : `${c.length} combinations` }; }

  arrays(chart, difficulty, track = 'guitar') { const notes = chart.tracks?.[track]?.[difficulty] || chart.tracks?.guitar?.[difficulty] || []; return chartArrays(notes, new TempoMap(chart.tempo), 1, { gridClass, stepClass }); }
  /**
   * 4. "The combos this song will beat you with": where each problem combo occurs in a chart, most expected misses first.
   * @returns {{id, combo:Combo, count:number, pace:number, risk:number, at:{t:number, end:number, index:number, crit:number, risk:number}[]}[]}
   */
  inChart(chart, difficulty = 'medium', { all = false } = {}) {
    this.refresh(); const live = this.records.filter(r => all || r.state !== 'beaten'), A = this.arrays(chart, difficulty), hits = new Map(), by = new Map(live.map(r => [r.key, r])); if (!live.length || !A.n) return [];
    scan(A, by, (r, i, from, to) => { let h = hits.get(r); if (!h) hits.set(r, h = { at: [], pace: 0, risk: 0 }); const pace = A.gap[i] ? 1000 / A.gap[i] : 1, o = r.curveQ ??= this.own(r).curve?.q || null, q = o ? o[binOf(pace)] : r.excess || 0; h.risk += q; h.pace = Math.max(h.pace, pace); const last = h.at[h.at.length - 1]; if (!last || A.notes[from].t > last.t + .01) h.at.push({ t: A.notes[from].t, end: A.notes[to].t + (A.notes[to].dur || 0), index: from, crit: i, risk: q }); });
    for (const r of live) delete r.curveQ; return [...hits].map(([r, h]) => ({ id: r.id, combo: this.view(r), count: h.at.length, ...h })).filter(h => h.risk > .15 || h.combo.asked).sort((a, b) => b.risk - a.risk);
  }
  /** Adds a song to what a combo is known to cost, so that "needed" and "cost" follow the songs the player means to play. */
  study(chart, difficulty) { for (const h of this.inChart(chart, difficulty)) { const r = this.find(h.id); if (!r) continue; const paces = h.at.length; r.needed = Math.max(r.needed || 0, Math.min(h.pace, (r.needed || h.pace) * 1.6)); if (!r.songs.some(s => s.songId === chart.songId)) r.songs.push({ songId: chart.songId, count: paces, missed: 0 }); } }

  /**
   * After a failed song or a lost Heist: the combination that did it. Looks at the misses of that session, the last stretch counting most.
   * Something already known gets the blame if it explains them; otherwise the pattern that failed most there, honestly marked as a first impression.
   */
  blame(session) {
    const ob = session?.combosObserver || session, from = Math.max(0, (ob?.from ?? this.m.log.total) - this.m.log.dropped), to = Math.min(this.m.log.n, (ob?.to ?? this.m.log.total) - this.m.log.dropped); if (!(to - from > 5)) return null; this.refresh();
    const { log, features } = this.m, ids = features.ids, known = new Map(), other = new Map(), seen = new Map(); let bad = 0;
    for (let i = from; i < to; i++) {
      const y = log.flags[i] & FLAG.MUTE ? 0 : FAIL[log.out[i]] * (i && FAIL[log.out[i - 1]] === 1 && log.gap[i] ? .3 : 1), w = 1 + 2 * (i - from) / (to - from) * (to - i < 40 ? 1.6 : 1); bad += y;
      for (let q = i * SLOTS; q < (i + 1) * SLOTS; q++) { const id = ids[q]; if (id < 0) continue; if (q >= i * SLOTS + F_SLOTS && q < i * SLOTS + F_SLOTS + 3) { seen.set(id, (seen.get(id) || 0) + 1); if (y) other.set(id, (other.get(id) || 0) + w * y); } if (!y) continue; const r = this.watch.get(id); if (r && r.state !== 'beaten' && !(r.asked && !(r.sure > .5))) known.set(r, (known.get(r) || 0) + w * y); }
    }
    if (bad < 2) return null; const [k] = [...known].sort((a, b) => b[1] - a[1]), [o] = [...other].filter(([id]) => { const u = unpackKey(features.keys[id]); return !u.codes.every(c => (c & 31) === (u.codes[0] & 31)); }).map(([id, w]) => [id, w, w * (w / (seen.get(id) + 1.5))]).sort((a, b) => b[2] - a[2]);
    if (k && (!o || k[1] >= o[1] * .5)) return { ...this.view(k[0]), blamed: Math.round(k[1]), first: false }; if (!o) return null;
    const key = features.keys[o[0]], a = anatomy(key); let how = new Uint8Array(9), alt = NO_ALT, best = 0, gap = 0, c = 0, f = 0; for (let i = from; i < to; i++) for (let q = i * SLOTS + F_SLOTS; q < i * SLOTS + F_SLOTS + 3; q++) if (ids[q] === o[0]) { c++; gap += log.gap[i]; if (FAIL[log.out[i]]) { f++; how[log.out[i]]++; if (log.alt[i] !== NO_ALT) alt = log.alt[i]; } } for (let h = 1; h < 9; h++) if (how[h] > best) { best = how[h]; how.top = h; }
    const pace = 1000 * c / Math.max(1, gap), ex = this.records.find(r => r.key === key), tmp = ex || { key, id: this.freeId(cleanKey(key)), state: 'new', found: this.m.today, days: [], history: [{ day: this.m.today, at: log.total, speed: pace * .8, rate: f / c }], reps: 0, before: null, asked: true, songs: [{ songId: log.segOf(from)?.songId || '', count: c, missed: f }], gaps: [1, 1, 1, 1] };
    if (!ex) Object.assign(tmp, { sure: .3, expected: .1, actual: f / c, excess: f / c - .1, breaks: pace * .8, needed: pace, low: true, how: how.top || OUT.LATE, instead: alt === NO_ALT ? null : alt, cost: 0, rel: [1, 1, 1, 1, 1], n: c });
    if (!ex) { this.records.push(tmp); this.fill(tmp); this.rewatch(); } const v = this.view(tmp); return { ...v, blamed: f, first: true, text: `${cap(v.name)} went wrong ${f} times out of ${c}. A first impression, but it is where this one was lost.` };
  }
  toJSON() { return this.records.map(({ curveQ, ...r }) => ({ ...r, id: r.id, key: r.key, sure: +(+r.sure || 0).toFixed(3) })); }
  load(j) { if (Array.isArray(j)) this.records = j.filter(r => r && Number.isFinite(r.key) && typeof r.id === 'string' && valid(r.key)).map(r => ({ days: [], history: [], songs: [], reps: 0, state: 'new', ...r })); this.rewatch(); return this; }
}
const valid = (key) => key < 0 ? !!FACETS[-1 - key] : unpackKey(key).k >= 2 && unpackKey(key).k <= 5;
/** Nine out of ten, or as good as the rest of this player's notes at that speed: nobody has to beat one combination better than they play. */
const passMark = (r) => clamp(.98 - 1.25 * (r.expected || 0), .8, BEATEN.rate);
const holds = (d, rate) => d.n >= BEATEN.tries && d.n - d.ok <= Math.max(d.n >= 8 ? 1 : 0, d.n * (1 - rate) + (d.n >= 8 ? .16 * Math.sqrt(d.n) : 0)) + 1e-6;   // a little luck either way is allowed for
const inSong = (r, id) => { const s = r.songs?.find(x => x.songId === id); return s ? s.missed + s.count * .05 : 0; };

/** Every place in a (played or unplayed) note list where one of the wanted patterns ends. fn(value, failing note, first note, last note) */
export function scan(A, wanted, fn) {
  const la = new Float64Array(4), ah = new Float64Array(3), sh = new Float64Array(3), rh = new Float64Array(2), fs = new Int32Array(F_SLOTS + 4);
  for (let i = 0; i < A.n; i++) {
    const n = facetsOf(A, i, fs, 0); for (let q = 0; q < n; q++) { const v = wanted.get(-1 - fs[q]); if (v) fn(v, i, A.gap[i] && FACETS[fs[q]].group === 'move' ? i - 1 : i, i); }
    gramsOf(A, i, la, ah, sh, rh); for (let k = 0; k < 4; k++) if (la[k]) { const v = wanted.get(la[k]); if (v) { const len = unpackKey(la[k]).type === T.HELD ? 1 : k + 1; fn(v, i, i - len, i); } }
    for (let k = 0; k < 3; k++) if (ah[k]) { const v = wanted.get(ah[k]); if (v) fn(v, i - 1, i - k - 2, i); } for (let k = 0; k < 3; k++) if (sh[k]) { const v = wanted.get(sh[k]); if (v) fn(v, i, i - k - 1, i); } for (let k = 0; k < 2; k++) if (rh[k]) { const v = wanted.get(rh[k]); if (v) fn(v, i, i - k - 2, i); }
  }
}
export { keyOfId, facetIndex, KIND, L, single };
