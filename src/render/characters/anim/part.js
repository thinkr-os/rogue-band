// What the hands are playing: follows the player's real notes, or performs the chart itself when nobody is playing.
// Lanes become a place on the neck and a grip, both hands are planned ahead, so the fingers are down and the pick crosses the strings when the note sounds.
import { cl, mix, ss } from './pose.js';
const { abs, max, min, floor, round, exp, sin, PI } = Math;
const bisect = (a, t) => { let l = 0, r = a.length; while (l < r) { const m = (l + r) >> 1; a[m].t <= t ? l = m + 1 : r = m; } return l; };
const DIFF = ['hard', 'expert', 'medium', 'easy', 'beginner'];
/** Four-bar root movements in frets. Lead and bass read the same one, so they change position together. */
const ROOTS = [[0, 5, 3, 7], [0, 3, 5, 3], [2, 0, 5, 7], [0, 7, 5, 3], [3, 5, 0, 2]];
// Grips: [string, fret above the hand's position, pressed] for index, middle, ring, little finger. String 0 is the lowest.
const POWER = [[0, 0, 1], [3, 1, 0], [1, 2, 1], [2, 2, 1]], MAJOR = [[0, 0, 1], [3, 1, 1], [1, 2, 1], [2, 2, 1]], FULL = [[1, 0, 1], [2, 2, 1], [3, 2, 1], [4, 2, 1]], MUTE = [[1, 0, 0], [2, 1, 0], [2, 2, 0], [3, 2, 0]];
const RUN = [[0, 0, 0], [2, 0, 2], [0, 1, 0], [2, 1, 2], [3, 1, 3]], WALK = [[0, 0, 0], [3, 0, 3], [0, 1, 0], [2, 1, 2], [3, 2, 2]]; // one finger: [finger, string, fret]

export class Part {
  constructor(track, player = track === 'bass' ? null : 0) {
    this.track = this.home = track; this.player = player; this.chart = null; this.bass = track === 'bass'; this.lanes = 1; this.press = 0; this.held = 0; this.accent = 0; this.sustain = 0; this.live = false; this.i = 0; this.missed = 0; this.roll = 0; this.flubT = 9; this.beatI = 0; this.nx = { t: 0, dur: 0, lanes: 1, kind: 0 };
    // fretting hand: position (fret under the index finger) and one entry per finger, each travelling from a to b
    this.pos = this.pa = this.pb = 2; this.u = 1; this.t0 = 0; this.t1 = 1; this.aim = null; this.str = new Float32Array([0, 3, 1, 2]); this.sa = this.str.slice(); this.sb = this.str.slice(); this.off = new Float32Array([0, 1, 2, 2]); this.oa = this.off.slice(); this.ob = this.off.slice(); this.on = new Float32Array(4); this.lift = new Float32Array(4); this.span = 0;
    // picking hand: where the pick is across the strings (+ up), how high above them, and the strokes on either side of now
    this.pick = .3; this.hover = 0; this.mid = 0; this.ma = this.mb = 0; this.idle = true; this.A = { t: -9, d: -1, a: .3 }; this.B = { t: 1e9, d: -1, a: 1 }; this.next = 9;
  }
  /** Which player (index in show.sessions, null = nobody, plays the chart) this pair of hands belongs to, and what they are playing. */
  assign(player, track = this.home) { if (player === this.player && track === this.track) return; this.player = player; this.track = track; this.chart = null; this.locked = null; }
  #setChart(c) { this.chart = c; this.live = false; this.i = 0; this.aim = null; this.A.t = -9; const T = c?.tracks?.[this.track] || (this.track === 'bass' ? null : c?.tracks?.guitar); this.tracks = T; this.notes = T ? DIFF.map(d => T[d]).find(a => a?.length) || null : null; }
  #learn(n) { if (this.locked === this.chart || !this.tracks) return; for (const d of DIFF) { const a = this.tracks[d]; if (!a) continue; const m = a[bisect(a, n.t - .002)]; if (m && abs(m.t - n.t) < .004 && (m.lanes === n.lanes || m.lanes === n.mask)) { this.notes = a; this.locked = this.chart; this.aim = null; return; } } }
  hit(lanes, acc = 1, dur = 0) { this.accent = max(this.accent, acc); this.lanes = lanes; this.sustain = dur; }
  #beatAt(t) { const B = this.chart?.tempo?.beats; if (!B || B.length < 2) return t * 2; const i = max(0, min(B.length - 2, bisectN(B, t) - 1)); return i + (t - B[i]) / (B[i + 1] - B[i]); }
  /** Position and grip for a note. gap = seconds to its nearest neighbour. */
  #grip(n, gap) {
    const c = this.chart, S = c?.sections, per = c?.tempo?.beatsPerBar || 4, bar = max(0, floor((this.#beatAt(n.t + .02) - (c?.tempo?.firstDownbeat || 0)) / per)); let sec = 0; if (S) while (sec + 1 < S.length && S[sec + 1].t <= n.t + .02) sec++; const solo = S?.[sec]?.kind === 'solo', root = ROOTS[(sec * 2 + 1) % ROOTS.length][bar & 3], m = n.lanes; let cnt = 0, lo = -1; for (let i = 0; i < 5; i++) if (m >> i & 1) { cnt++; if (lo < 0) lo = i; }
    let base = 1 + root, G = null, lone = null, up = 0; if (!cnt) G = MUTE; else if (this.bass) { lone = WALK[lo]; if (solo) base += 3; } else if (cnt === 1 && (solo || n.kind === 1 || n.kind === 2 || gap < .24)) { lone = RUN[lo]; base += solo ? 7 : 2; up = 1 + (bar + sec) % 3; } else { G = cnt === 1 ? POWER : cnt === 2 ? MAJOR : FULL; base += [0, 3, 0, 3, 5][lo]; up = cnt < 3 && lo > 1 ? 1 : 0; }
    this.pa = this.pos; this.pb = max(1, min(solo ? 13 : 10, base)); let mid = 0, k = 0; for (let f = 0; f < 4; f++) { this.sa[f] = this.str[f]; this.oa[f] = this.off[f]; if (G) { this.sb[f] = min(this.bass ? 3 : 5, G[f][0] + up); this.ob[f] = G[f][1]; this.on[f] = G[f][2]; } else { this.on[f] = f === lone[0] ? 1 : 0; this.sb[f] = min(this.bass ? 3 : 5, lone[1] + up); this.ob[f] = f === lone[0] ? lone[2] : f; } if (this.on[f]) { mid += this.sb[f]; k++; } }
    this.ma = this.mid; this.mb = k && k < 3 ? cl(mid / k / (this.bass ? 1.5 : 2.5) - 1, -1, 1) : 0; this.span = abs(this.pb - this.pa); this.big = cnt > 1 ? 1 : lone ? this.bass ? .5 : .36 : .8;
  }
  #stroke(o, N, i) { // the direction a guitarist would choose: down on the beat, up in between, alternating when it gets fast
    const n = N[i], b = round(this.#beatAt(n.t) * 4) & 3, p = N[i - 1], q = N[i + 1], gap = min(p ? n.t - p.t : 9, q ? q.t - n.t : 9), m = n.lanes, chord = (m & (m - 1)) !== 0; o.t = n.t; o.d = b === 0 ? -1 : b === 2 ? gap < .19 || gap > .34 ? -1 : 1 : 1; o.a = (chord ? 1.15 : gap < .19 ? .30 : gap < .3 ? .55 : .85) * (this.bass ? .7 : 1); return o;
  }
  /** Strokes between now and t seconds ahead: is there time to wave? */
  strokes(t, ahead) { const N = this.notes; if (!N) return this.track === 'bass' ? 9 : 0; let n = 0; for (let i = bisect(N, t); i < N.length && N[i].t < t + ahead; i++) n++; return n; }

  update(show, dt) {
    if (show.chart !== this.chart) this.#setChart(show.chart); const t = show.songTime; let flub = false; this.flubT += dt;
    if (this.player !== null) for (const e of show.events) {
      if ((e.player || 0) !== this.player) continue; if (e.type === 'hit') { this.live = true; if (e.note) this.#learn(e.note); this.hit(e.lanes ?? e.note?.lanes ?? 1, e.acc === 'perfect' ? 1 : .7, e.note?.dur || 0); }
      else if (e.type === 'miss' || e.type === 'overstrum') { this.live = true; flub = true; this.sustain = 0; this.flubT = 0; } else if (e.type === 'rollTick') this.hit(this.lanes, .8); else if (e.type === 'sustainEnd' && !e.complete) this.sustain = 0;
    }
    const N = this.notes, on = show.playing !== false; let cur = null, next = null, i = 0;
    if (N?.length && on) { i = bisect(N, t); if (abs(i - this.i) > 40 || i < this.i) this.i = i; if (!this.live) while (this.i < i) { const n = N[this.i++]; if (t - n.t < .2) this.hit(n.lanes, .8, n.dur); } this.i = i; cur = N[i - 1] || null; next = N[i] || null; }
    else if (!N && this.track === 'bass' && show.chart && on) { const b = show.beat * 2, k = floor(b), s = show.section?.kind, spb = 30 / show.bpm; if (k !== this.beatI) { this.beatI = k; const calm = s === 'breakdown' || s === 'intro'; if (!calm || !(k & 3)) { this.hit(1 << [0, 0, 2, 0, 1, 0, 3, 2][k & 7], .7, calm ? 1 : 0); const n = this.nx; n.t = t + spb; n.lanes = 1 << [0, 0, 2, 0, 1, 0, 3, 2][k + 1 & 7]; this.A.t = t; this.A.d = k & 1 ? 1 : -1; this.A.a = .5; this.B.t = calm ? t + spb * 4 : n.t; this.B.d = calm ? -1 : -this.A.d; this.B.a = .5; this.aim = null; } } next = this.nx; if (next.t < t) next.t = t + .01; }
    // ---- fretting: the hand leaves as soon as the note lets it go and is there before the next one
    const gap = next ? next.t - t : 9, free = cur ? t > cur.t + max(.05, min(cur.dur || 0, this.sustain || 0)) : true, want = next && free && gap < .62 ? next : this.aim || cur || next; this.next = gap;
    if (want && want !== this.aim) { const k = want === next ? i : i - 1, a = N?.[k - 1], b = N?.[k + 1]; this.#grip(want, min(a ? want.t - a.t : 9, b ? b.t - want.t : 9)); this.aim = want; this.u = 0; const T = max(.045, want.t - t - .018), go = min(T, .11 + .022 * this.span); this.t0 = t + max(0, min(T - go, .12)); this.t1 = this.t0 + go; }
    const u = this.u = this.t1 > this.t0 ? cl((t - this.t0) / (this.t1 - this.t0)) : 1, e = u * u * (3 - 2 * u), far = sin(PI * u); this.pos = mix(this.pa, this.pb, e); this.mid = mix(this.ma, this.mb, e);
    const rest = free && gap > .7 ? 1 : 0; this.press += ((rest ? 0 : ss(.55, 1, u)) - this.press) * (1 - exp(-dt * (rest ? 6 : 70)));
    for (let f = 0; f < 4; f++) { this.str[f] = mix(this.sa[f], this.sb[f], e); this.off[f] = mix(this.oa[f], this.ob[f], e); this.lift[f] = far * min(1, .25 + abs(this.sb[f] - this.sa[f]) * .3 + this.span * .15) + (1 - this.press * this.on[f]) * (this.on[f] ? .7 : 1); }
    // ---- picking
    const A = this.A, B = this.B; if (N?.length && on) { if (cur && cur.kind !== 1 && cur.kind !== 2) { if (A.t !== cur.t) this.#stroke(A, N, i - 1); } let k = i; while (k < N.length && k < i + 6 && (N[k].kind === 1 || N[k].kind === 2)) k++; if (N[k] && k < i + 6) { if (B.t !== N[k].t) this.#stroke(B, N, k); } else B.t = 1e9; }
    else if (!(this.track === 'bass' && show.chart && on)) { const b = show.beat, s = show.chart ? 1e9 : (1 - (b - floor(b))) * 60 / show.bpm; A.t = t - (b - floor(b)) * 60 / show.bpm; A.d = -1; A.a = show.chart ? .2 : .6; B.t = t + s; B.d = -1; B.a = .6; if (!show.chart) this.press = 1; }
    const roll = cur && cur.kind === 3 && t < cur.t + cur.dur; if (roll) { const w = t * 41; this.pick = .45 * sin(w); this.hover = 0; this.accent = max(this.accent, .5); this.idle = false; }
    else { // one swing through the strings at each note: same speed on both sides of the crossing, a loop through the air when two strokes go the same way
      const since = max(0, t - A.t), left = max(0, B.t - t), g = since + left, tired = mix(1, .4, ss(.25, .8, since)), a = A.d * A.a * (1 - exp(-since * 30)) * tired, b = -B.d * B.a * (1 - exp(-left * 30)), m = left > 5 ? 0 : ss(min(.05, g * .3), max(.06, g - min(.055, g * .22)), since); this.pick = mix(a, b, m); this.hover = max(A.d === B.d && left < 5 ? sin(PI * m) : 0, ss(.5, 1, since) * ss(.15, .4, left) * .6); this.idle = left > 1.1 && since > .5;
    }
    const hold = cur && this.sustain > .3 && t < cur.t + this.sustain; this.held += ((hold ? 1 : 0) - this.held) * (1 - exp(-dt * 9)); this.accent *= exp(-dt * 7); this.stroke = A.d; this.missed = max(0, this.missed - dt * .6); if (flub) this.missed += 1; this.flub = flub; return this;
  }
}
function bisectN(a, t) { let l = 0, r = a.length; while (l < r) { const m = (l + r) >> 1; a[m] <= t ? l = m + 1 : r = m; } return l; }
