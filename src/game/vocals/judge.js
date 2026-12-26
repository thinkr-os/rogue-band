import { NS } from '../../core/types.js';
import { clamp } from '../../core/math.js';
import { fold } from './lines.js';
import { DRONE, EDGE, READ, SHOUT, SPOKEN, VERDICT, VOICE } from './tuning.js';

const { PENDING, HIT: DONE, MISSED } = NS, RING = 32, ACTS = new Set(['star', 'tilt', 'power', 'shout']);
/** Trailing average of a pitch over one vibrato cycle, and how fast it moves. */
class Smooth {
  constructor() { this.t = new Float64Array(RING); this.m = new Float64Array(RING); this.a = new Float64Array(RING); this.reset(); }
  reset() { this.n = 0; this.i = 0; this.last = -9; this.mean = 0; this.slope = 0; }
  push(t, m) {
    if (t - this.last > VOICE.rest || (this.n > 0 && Math.abs(m - this.m[(this.i + RING - 1) % RING]) > 5)) this.n = 0;   // a breath, or the pitch finder jumped an octave
    const at = this.i; this.t[at] = t; this.m[at] = m; this.i = (at + 1) % RING; if (this.n < RING) this.n++; this.last = t; let s = 0, k = 0, old = -1;
    for (let j = 1; j <= this.n; j++) { const q = (this.i + RING - j) % RING; if (this.t[q] < t - VOICE.smooth) break; s += this.m[q]; k++; if (old < 0 && t - this.t[q] >= .09) old = q; }
    this.a[at] = this.mean = s / k; this.slope = old >= 0 ? (this.mean - this.a[old]) / (t - this.t[old]) : 0; return this.mean;   // of the average: vibrato has no slope
  }
}
/**
 * The ear of the crowd. Voice frames arrive late, so the session's clock runs `grace` behind the music and every frame waits until the clock reaches the
 * moment it was sung: the same frames give the same result in any order and at any frame rate. The singer does not wait: receive() moves the live pointer at once.
 * A line is judged when it is over and its last frames can have arrived. Reports to the session: onLine, onShout.
 */
export class VoiceJudge {
  constructor(session) { this.s = session; this.table = new Float64Array(2048); this.holds = []; this.holdMask = this.mask = 0; this.roll = null; this.pending = false; this.queue = []; this.head = 0; this.spare = []; this.now = new Smooth(); this.seen = new Smooth(); this.reset(); }
  reset() {
    for (let i = this.head; i < this.queue.length; i++) this.free(this.queue[i]); this.queue.length = this.head = 0; this.now.reset(); this.seen.reset(); this.wall = -Infinity; this.lastT = -9; this.liveT = -9; this.near = 0;
    this.onT = this.liveOn = -9; this.attackT = this.liveAttack = -9; this.wasHigh = false; this.alive = 1; this.drone = false; this.prev = null; this.bias = 0; this.ref = .45; this.quietT = this.quietFrom = -9; this.shoutT = -1; this.shoutEnd = -9; this.tilted = false; this.sharp ??= false;
    const R = this.read ??= { n: 0, at: new Float64Array(2 * READ.side + 1) }; R.n = READ.trust; for (let i = 0; i < R.at.length; i++) R.at[i] = READ.trust * (Math.abs(i - READ.side) * READ.step <= READ.near ? .6 : .3); this.fine = 1; this.newT = this.newAt = -9; this.breath = 0; this.stats = { frames: 0, late: 0, lost: 0, worst: 0, voiced: 0, lo: 99, hi: 0, cents: 0, abs: 0, sec: 0 }; this.lostRun = 0;
  }
  free(f) { if (this.spare.length < 64) this.spare.push(f); }

  // ---- arrival ----
  /** t = chart time at which this was sung. */
  receive(f, t) {
    const s = this.s; if (!Number.isFinite(t) || s.done || s.state.failed) return; const q = this.spare.pop() || {}, st = this.stats;
    q.type = 'voice'; q.t = t; q.midi = Number.isFinite(f.midi) ? f.midi : 0; q.level = clamp(+f.level || 0); q.onset = +f.onset || 0; q.back = 0; if (f.onsetAt !== undefined) { this.sharp = true; q.onset = f.onsetAt > 0 ? 1 : 0; if (q.onset) q.back = clamp((f.t - f.onsetAt) / 1000, 0, .1) * s.rate; }   // the real ear knows when a syllable began, and what a shout is
    q.voiced = !!f.voiced && q.midi > 0 && (f.clarity ?? 1) >= VOICE.clarity; q.slot = 0; q.active = false;
    st.frames++; const late = Math.max(0, this.wall - t); if (late > st.worst) st.worst = late; this.preview(q);
    if (t <= s.now) { st.late++; this.lostRun++; if (this.lostRun === 10) { this.lostRun = 0; s.setGrace(s.grace + .06); } this.hear(q, true); this.free(q); return; }   // later than the grace: counts for whatever is still open, and the clock learns to wait longer
    this.lostRun = 0; this.put(q);
  }
  put(q) { const Q = this.queue; let i = Q.length; while (i > this.head && (Q[i - 1].t > q.t || (Q[i - 1].t === q.t && Q[i - 1].midi > q.midi))) i--; if (i === Q.length) Q.push(q); else Q.splice(i, 0, q); }
  act(ev, t) { if (!ACTS.has(ev.type) || !Number.isFinite(t) || this.s.done || this.s.state.failed) return; const q = this.spare.pop() || {}; q.type = ev.type; q.t = t; q.midi = q.level = q.onset = 0; q.voiced = false; q.slot = ev.slot || 0; q.active = !!ev.active; if (t <= this.s.now) { this.play(q); this.free(q); } else this.put(q); }
  /** What the lane shows now: which note is meant, how far off the voice is, how full the line is. Never used for points. */
  preview(f) {
    const s = this.s, v = s.voice, t = f.t, notes = s.notes; v.t = t; v.level = f.level; v.on = f.voiced || f.level >= VOICE.on; v.raw = f.voiced ? f.midi : 0; if (t < this.liveT) return;
    const dt = Math.min(VOICE.frame, Math.max(.001, t - this.liveT)); this.liveT = t; let i = Math.max(s.front, Math.min(this.near, notes.length - 1)); while (i > s.front && notes[i].t - s.rules.lead > t) i--; while (i + 1 < notes.length && notes[i].end + s.rules.tail < t) i++; this.near = i;
    const l = notes[i], mean = f.voiced ? this.now.push(t, f.midi) : 0; v.tone = null; v.good = v.fine = 0; v.spoken = false; if (!l) { v.pitch = f.voiced ? f.midi : 0; return; }
    const way = l.ways[v.way] || l.ways[0], tones = way.tones; let at = null; for (const x of tones) { if (x.end + .02 < t) continue; at = x; break; } at ??= tones[tones.length - 1]; const due = t >= at.t - .03 && t <= at.end + .03; v.spoken = at.spoken;
    if ((this.sharp ? f.voiced || f.onset > 0 : v.on) && this.attack(f, t, true)) v.attack = t - f.back;
    if (f.voiced) { const want = at.spoken ? v.pitch || f.midi : at.pitchAt(t), d = fold(f.midi - want); v.pitch = want + d; v.cents = Math.round(d * 100); if (due && !at.spoken) { v.tone = at; v.good = this.credit(at, t, f.midi, mean, this.now.slope); v.fine = v.good > 0 ? this.fine : 0; } } else v.pitch = 0;
    if (t < l.t - s.rules.lead || t > l.end + s.rules.tail) return; let best = -1;
    for (let k = 0; k < l.ways.length; k++) { const w = l.ways[k]; let sum = 0; for (const x of w.tones) { if (x.spoken) continue; if (f.voiced && t >= x.t - s.rules.lead && t <= x.end + s.rules.tail) { const c = dt * this.credit(x, t, f.midi, mean, this.now.slope); x.live += c; x.liveFine += c * this.fine; } sum += this.shareOf(x, x.live, x.liveFine) * x.weight; } if (sum > best) { best = sum; v.way = k; } }
    let said = 0; for (const w of l.words) { if (v.attack === t - f.back && Math.abs(v.attack - w.t) < Math.abs(w.near) && Math.abs(v.attack - w.t) < s.win) w.near = v.attack - w.t; if (w.near < 1) said += w.weight; } l.fill = clamp((best + said) / l.weight);
  }

  // ---- time ----
  settle(t) { const Q = this.queue, s = this.s; while (this.head < Q.length && Q[this.head].t <= t && !s.over) { const f = Q[this.head]; Q[this.head++] = null; if (f.type === 'voice') this.hear(f, false); else this.play(f); this.free(f); } if (this.head > 256 || this.head === Q.length) { Q.splice(0, this.head); this.head = 0; } }
  /** Down or done: what the voice does meanwhile does not count. */
  skip(t) { const Q = this.queue; while (this.head < Q.length && Q[this.head].t <= t) { this.free(Q[this.head]); Q[this.head++] = null; } if (this.head === Q.length) Q.length = this.head = 0; }
  play(q) { const s = this.s; if (q.type === 'star') s.villainy.deploy(s.now); else if (q.type === 'shout') { if (this.gapAt(q.t - SHOUT.known) && this.gapAt(q.t)) s.onShout(s.now); } else if (q.type === 'tilt') { if (q.active && !this.tilted && s.tiltDeploys) s.villainy.deploy(s.now); this.tilted = q.active; } else s.pressPower(q.slot, s.now); }
  tick(t) {
    const s = this.s, notes = s.notes; if (this.shoutT >= 0 && t - this.lastT > .08) this.shoutT = -1;   // the microphone went quiet on us
    for (let i = s.front; i < notes.length && t >= notes[i].t - s.rules.lead; i++) if (!notes[i].open) { notes[i].open = true; s.onLineStart(notes[i], t); }
    while (s.front < notes.length && !s.over) { const l = notes[s.front]; if (l.state !== PENDING) { s.front++; continue; } if (t < l.end + s.rules.tail) return; s.front++; this.close(l, t); }
  }

  // ---- listening ----
  needOf(x) { const r = this.s.rules, free = Math.min(r.free, x.dur * .3); return r.need * Math.max(.03, x.dur - free - Math.min(x.air, x.dur * .3)); }
  /** 1 for spot on .. EDGE for only just in tune. */
  close01(d) { const s = this.s; return d <= s.spot ? 1 : 1 - (1 - EDGE) * Math.min(1, (d - s.spot) / Math.max(.05, s.tol - s.spot)); }
  /** How much of a note is done: long enough in tune, times how well in tune that was. A slide passes near many pitches, so somebody a semitone beside all the way would look close half of the time: what they lean to on the whole counts too. */
  shareOf(x, got, fine) { return got > 0 ? clamp(got / this.needOf(x)) * Math.min(fine / got, x.held > .05 ? this.close01(Math.abs(x.lean / x.held)) : 1) : 0; }
  /** 0..1: is this pitch right for that note? Nearest octave, the note or its slide, now or on average over one vibrato cycle. Leaves in `fine` how close it was: 1 spot on .. EDGE only just. */
  credit(x, t, midi, mean, slope) {
    const s = this.s; if (midi > VOICE.top && midi - x.midi > VOICE.above) return 0; const want = x.pitchAt(t < x.t ? x.t : t > x.end ? x.end : t);
    let d = Math.min(Math.abs(fold(midi - want)), Math.abs(fold(mean - want))); if (x.curve !== null) d = Math.min(d, Math.abs(fold(midi - x.midi)), Math.abs(fold(mean - x.midi)));
    if (d >= s.tol + s.soft) return 0; this.fine = this.close01(d); if (x.dur >= VOICE.glideMin && t > x.t + .15 && x.curve === null && Math.abs(slope) > VOICE.glide) return 0; return d <= s.tol ? 1 : 1 - (d - s.tol) / s.soft;
  }
  /** A new syllable: the ear says so, or there is sound again after a rest. */
  attack(f, t, live) { const last = live ? this.liveAttack : this.attackT, on = live ? this.liveOn : this.onT, fresh = t - on > VOICE.rest, high = f.onset >= VOICE.onset; const yes = (fresh || (high && !(live ? this.liveHigh : this.wasHigh))) && t - last > VOICE.onsetGap * this.s.rate; if (live) { this.liveOn = t; this.liveHigh = high; if (yes) this.liveAttack = t; } else { this.onT = t; this.wasHigh = high; if (yes) this.attackT = t; } return yes; }
  hear(f, late) {
    const s = this.s, t = f.t, r = s.rules, notes = s.notes, st = this.stats, on = f.voiced || f.level >= VOICE.on, dt = late ? .01 : Math.min(VOICE.frame, Math.max(.001, t - this.lastT)); if (!late) this.lastT = t;
    const mean = f.voiced ? late ? f.midi : this.seen.push(t, f.midi) : 0, slope = late ? 0 : this.seen.slope; if (f.voiced) { st.voiced += dt; if (f.midi <= VOICE.top) { if (f.midi < st.lo) st.lo = f.midi; if (f.midi > st.hi) st.hi = f.midi; } }
    const hit = !late && (this.sharp ? f.voiced || f.onset > 0 : on) && this.attack(f, t, false); let inLine = false, word = -9; if (hit) { this.newT = t; this.newAt = t - f.back; this.breath = 0; } if (on) this.breath += dt; if (t - this.newT <= SPOKEN.vowel && (f.voiced || this.breath >= SPOKEN.whisper)) { word = this.newAt; this.newT = -9; }
    for (let i = s.front; i < notes.length; i++) {
      const l = notes[i]; if (l.t - Math.max(r.lead, s.win) > t) break; if (l.state !== PENDING || t > l.end + r.tail) continue;
      if (t >= l.t && t <= l.end) { inLine = true; if (on) l.first = l.first < 0 ? t : l.first; } if (word > -9 && l.words.length) l.attacks.push(word); if (!on) continue;
      for (const w of l.words) if (t >= w.t - .04 && t <= w.end + .08) w.on += dt;
      if (t < l.t - r.lead) continue; for (const w of l.ways) this.follow(w, f, t, dt, mean, slope);
    }
    if (inLine && f.voiced) this.ref += (f.level - this.ref) * Math.min(1, dt * .6); if (!late && !this.sharp) this.shout(f, t); s.open(f, t, dt, on, hit, mean);
  }
  follow(way, f, t, dt, mean, slope) {
    const X = way.tones, r = this.s.rules, s2 = this.s.tol + this.s.soft; while (way.i < X.length && X[way.i].end + r.tail < t) way.i++;
    for (let i = way.i; i < X.length; i++) {
      const x = X[i]; if (x.t - r.lead > t) break; if (x.spoken || x.skip) continue; const inside = t >= x.t && t <= x.end; if (!f.voiced) { if (inside) x.air += dt; continue; }
      const k = this.credit(x, t, f.midi, mean, slope); if (k > 0) { x.got += dt * k; x.fine += dt * k * this.fine; if (x.from < 0) x.from = t; if (inside) { const d = fold(f.midi - x.pitchAt(t)); if (Math.abs(d) < s2) { x.lean += dt * d; x.held += dt; } } } if (inside && t > x.t + Math.min(.08, x.dur * .3)) { if (x.sung === 0) x.base = f.midi; x.sung += dt; x.high += dt * fold(f.midi - x.base); x.cents += dt * fold(mean - x.pitchAt(t)); }
    }
  }

  // ---- the verdict ----
  close(l, t) {
    const s = this.s; if (l.tones.every(x => x.skip)) { s.onSkipped(l, t); return; } const said = this.words(l); let best = -1; l.way = 0; l.fills.length = l.ways.length;
    for (let k = 0; k < l.ways.length; k++) { let sum = 0, all = 0; for (const x of l.ways[k].tones) { if (x.spoken || x.skip) continue; x.share = this.shareOf(x, x.got, x.fine); sum += x.share * x.weight; all += x.weight; } const luck = s.rules.luck, v = (clamp((sum / Math.max(1e-6, all) - luck) / (1 - luck)) * all + said.sum) / Math.max(1e-6, all + said.all); l.fills[k] = v; if (v > best + 1e-9) { best = v; l.way = k; } }
    const X = l.ways[l.way].tones, pay = this.follows(X); l.pct = clamp(best) * pay; if (pay < 1) for (let k = 0; k < l.fills.length; k++) l.fills[k] *= pay; this.count(X);
    const drone = pay <= 0; if (drone !== this.drone) { this.drone = drone; s.emit('drone', { on: drone }, t); }
    s.onLine(l, l.pct, t);
  }
  /** Does the voice move when the tune moves? A few steps without an answer and it is humming, not singing. Octaves do not count, neither the singer's nor the pitch finder's. */
  follows(X) {
    for (const x of X) {
      if (x.spoken || x.sung < Math.min(.05, x.dur * .25)) continue; const at = x.base + x.high / x.sung, p = this.prev;
      if (p === null || x.t - p.t > 6) { this.prev = { t: x.t, midi: x.midi, at }; continue; }
      const step = fold(x.midi - p.midi), far = Math.abs(step), off = fold(at - p.at - step), got = Math.sign(step) * (step + off); if (far < DRONE.step) { if (far < .5) p.t = x.t; continue; }
      if (far <= DRONE.top) { const went = got >= Math.max(DRONE.moved, far * DRONE.share) && Math.abs(off) <= DRONE.miss; this.alive = this.alive * DRONE.keep + (went ? 1 - DRONE.keep : 0); } p.t = x.t; p.midi = x.midi; p.at = at;
    }
    return clamp((this.alive - DRONE.none) / (DRONE.full - DRONE.none));
  }
  /** Best way to give every spoken word an attack of its own, in order (words and attacks are few: a small table does it). Writes word.off. */
  match(W, A, win) {
    const n = W.length, m = A.length, C = m + 1, T = this.table.length >= (n + 1) * C ? this.table : this.table = new Float64Array((n + 1) * C * 2); for (let j = 0; j <= m; j++) T[j] = 0;
    const worth = (i, j) => { const d = Math.abs(A[j] - this.bias - W[i].t) / win; return d >= 1 ? -1 : 1 + (1 - d) * .8; };
    for (let i = 1; i <= n; i++) { T[i * C] = 0; for (let j = 1; j <= m; j++) { const v = worth(i - 1, j - 1); T[i * C + j] = Math.max(T[(i - 1) * C + j], T[i * C + j - 1], v < 0 ? 0 : T[(i - 1) * C + j - 1] + v); } }
    let used = 0; for (let i = n, j = m; i > 0 && j > 0;) { const x = T[i * C + j]; if (x === T[(i - 1) * C + j]) i--; else if (x === T[i * C + j - 1]) j--; else { W[i - 1].off = A[j - 1] - W[i - 1].t; used++; i--; j--; } } return used;
  }
  /** Spoken words: started in time, and there while they last. */
  words(l) {
    const W = l.words, A = l.attacks, out = { sum: 0, all: 0 }, win = this.s.win; if (!W.length) return out; for (const w of W) w.off = NaN; const used = this.match(W, A, win), pay = this.reads(l);
    let syll = 0, loud = 0; for (const w of W) syll += w.tones.length; for (const a of A) { if (a < l.t - .1 || a > l.end) continue; let rest = true; for (const w of W) if (a > w.t - .2 && a < w.end + .2) { rest = false; break; } loud += rest ? 2 : 1; }
    const speech = clamp((SPOKEN.nonsense - loud / Math.max(2, syll)) / (SPOKEN.nonsense - SPOKEN.babble)), voice = clamp((used / W.length - SPOKEN.some) / (SPOKEN.most - SPOKEN.some));   // a machine gun of syllables is no text, and one long noise has no words at all
    let sum = 0, n = 0; for (let i = 0; i < W.length; i++) {
      const w = W[i], room = Math.min(i ? w.t - W[i - 1].t : 9, i + 1 < W.length ? W[i + 1].t - w.t : 9), luck = SPOKEN.luck + this.s.rules.wary * clamp(1 - room / (2.4 * win)) * (1 - SPOKEN.luck);
      const on = clamp(w.on / Math.max(.04, (w.end - w.t) * .5)); if (w.off === w.off) { const d = Math.abs(w.off - this.bias) / win; w.share = d < .5 ? 1 : 1 - (1 - SPOKEN.edge) * (d - .5) * 2; if (on < .2) w.share *= .5; sum += w.off; n++; } else w.share = on * (w.dense ? SPOKEN.denseOn : SPOKEN.on) * voice;
      w.share = clamp((w.share * speech - luck) / (1 - luck)) * pay; out.sum += w.share * w.weight; out.all += w.weight; for (const x of w.tones) x.share = w.share;
    }
    if (n >= 3) { const max = Math.min(SPOKEN.biasMax, win * .4); this.bias = clamp(this.bias + (sum / n - this.bias) * SPOKEN.biasRate, -max, max); } return out;
  }
  /**
   * Is it this text at all? Within the tolerance of one word almost any talk fits, so this looks closer, but over many words: how sharply do the syllables of the last lines gather
   * where the words begin, compared with everywhere around? Talk gathers nowhere, somebody half a beat behind gathers elsewhere, and a shaky rapper still gathers here. 0..1.
   */
  reads(l) {
    const A = l.attacks, W = l.words, R = this.read, n = W.length, keep = Math.exp(-n / READ.memory), fit = (d) => { let s = 0, j = 0; for (const w of W) { const t = w.t + d; while (j + 1 < A.length && Math.abs(A[j + 1] - t) <= Math.abs(A[j] - t)) j++; if (A.length) s += Math.max(0, 1 - Math.abs(A[j] - t) / READ.width); } return s; };
    R.n = R.n * keep + n; for (let i = 0; i < R.at.length; i++) R.at[i] = R.at[i] * keep + fit((i - READ.side) * READ.step); let here = 0, there = 0, mean = 0, m = 0; for (let i = 0; i < R.at.length; i++) { const d = Math.abs(i - READ.side) * READ.step, v = R.at[i] / R.n; if (d <= READ.near + 1e-9) here = Math.max(here, v); else if (d > READ.far) { there = Math.max(there, v); mean += v; m++; } }
    mean /= m; return clamp((here - mean - READ.none) / (this.s.rules.reads - READ.none)) * clamp(1 - (there - here - READ.beside) / READ.away);
  }
  count(X) { const st = this.stats; for (const x of X) if (x.sung > .04 && x.share >= .5 && !x.spoken) { const c = x.cents / x.sung; st.sec += x.sung; st.cents += c * x.sung; st.abs += Math.abs(c) * x.sung; } }
  /** Used by powers and doubles: this line counts as sung. */
  hit(l, t, off, how) { if (l.state !== PENDING || this.s.over) return; l.pct = 1; this.s.onLine(l, 1, t, how); }
  book(l, ok, t) { l.state = ok ? DONE : MISSED; l.hitT = ok ? t : -1; l.heldTo = l.holdEnd; }

  // ---- shouting ----
  /** Is this a gap somebody may shout into? Not while a note rings out, not right before the next line. */
  gapAt(t) { const notes = this.s.notes; let i = this.s.front; while (i < notes.length && notes[i].end + SHOUT.after < t) i++; const a = i > 0 ? notes[i - 1].end : -9, b = notes[i]; return t >= a + SHOUT.after && (!b || t <= b.t - SHOUT.before); }
  get loud() { return clamp(this.ref + SHOUT.over, SHOUT.min, SHOUT.max); }
  shout(f, t) {
    const quiet = Math.max(VOICE.on, this.ref * .55); if (f.level < quiet) { if (this.quietFrom < 0) this.quietFrom = t; if (t - this.quietFrom >= SHOUT.quiet) this.quietT = t; } else this.quietFrom = -1;
    const free = this.s.free !== null, loud = free ? Math.min(SHOUT.max + .04, this.loud + .06) : this.loud; if (f.level < loud) { if (f.level < loud * .75) this.shoutT = -1; return; }   // in a freestyle people sing loudly, so it takes a real shout
    if (this.shoutT < 0) { if (t - this.quietT > SHOUT.within || t - this.shoutEnd < SHOUT.again || !this.gapAt(t)) return; this.shoutT = t; }
    if (t - this.shoutT >= SHOUT.hold * (free ? 2 : 1)) { this.shoutT = -1; this.shoutEnd = t; this.quietT = -9; this.s.onShout(t); }
  }
}
export { VERDICT };
