import { rng } from '../core/rng.js';
import { KIND } from '../core/types.js';
import { drawPower, POOLS, POWERS } from './powers.js';
import { lowerBound } from './notes.js';

const WEIGHT = { intro: .35, verse: .6, chorus: .95, build: .9, drop: 1, breakdown: .55, solo: 1, outro: .4 };
const PACE = { solo: 21, battle: 15 };
/**
 * Loot runs: short runs of notes that carry a power. One per time slot, starting on a downbeat, where the song is
 * exciting, never on top of a Villainy phrase. The same song and seed always hide the same loot.
 */
export class Loot {
  constructor(s, { pool, kind }) { this.s = s; this.kind = kind; this.pool = (pool?.length ? pool.filter(id => POWERS[id]) : POOLS[kind]); this.pace = PACE[kind] / Math.max(.1, s.tuning.lootRate); this.runs = []; this.slot = 0; this.last = null; this.next = this.pace * .7; this.from = -Infinity; }
  /** The notes from t on are about to be replaced: runs that reach that far are lifted off them without a word. place() then hides new ones. */
  lift(t) {
    for (let k = 0; k < this.runs.length; k++) { const r = this.runs[k]; if (r.done || r.broken || r.end < t) continue; r.broken = r.gone = true; for (const n of this.s.notes.slice(lowerBound(this.s.notes, r.t - .01), lowerBound(this.s.notes, r.end + .03))) if (n.run === k) { n.run = -1; n.loot = null; } }
    this.from = t + 1; this.slot = Math.max(0, Math.floor(this.from / this.pace)); const at = this.slot * this.pace; if (this.runs.some(r => !r.gone && r.t >= at)) this.slot++;
  }
  place(songEnd) {
    const s = this.s; if (s.modRules.noLoot || !this.pool.length) return;
    const first = s.notes[0]?.t ?? 0;
    for (; this.slot * this.pace < songEnd; this.slot++) {
      const a = Math.max(this.slot * this.pace, first + 5, s.rangeFrom + 2, this.from), b = Math.min((this.slot + 1) * this.pace, songEnd - 6); if (b <= a) continue;
      const r = rng(`${s.seed}:loot:${this.slot}`); let best = null, bestScore = -1;
      for (let bar = Math.ceil(s.tempo.barAt(a) - 1e-6), t; (t = s.tempo.barTime(bar)) < b; bar++) {
        const run = this.runAt(t, r.int(s.rules.runLen[0], s.rules.runLen[1])), roll = r(); if (!run) continue;
        const sec = s.sections[s.notes[run[0]].section], score = (WEIGHT[sec?.kind] ?? .6) * .6 + (sec?.energy ?? .5) * .3 + roll * .5 + (bar % 4 === 0 ? .15 : 0);
        if (score > bestScore) { bestScore = score; best = run; }
      }
      if (!best) continue;
      this.hide(best, r);
    }
  }
  hide([a, b], r) {
    const s = this.s, power = drawPower(this.pool, r, { avoid: this.last, battle: this.kind === 'battle' }), k = this.runs.length; this.last = power; let left = 0;
    for (let i = a; i <= b; i++) { const n = s.notes[i]; n.run = k; n.loot = power; if (!n.leader) left++; }
    this.runs.push({ power, left, total: left, broken: false, done: false, t: s.notes[a].t, end: s.notes[b].t });
  }
  /** Live charts only show a few seconds: take the first good run on a downbeat that is complete and still far enough away. */
  placeAhead(now) {
    const s = this.s, last = s.notes[s.notes.length - 1]; if (s.modRules.noLoot || !this.pool.length || last.t < this.next) return;
    const r = rng(`${s.seed}:loot:${this.runs.length}`), want = r.int(3, 5);
    for (let bar = Math.ceil(s.tempo.barAt(Math.max(now + .9, this.next))), t; (t = s.tempo.barTime(bar)) < last.t; bar++) {
      const run = this.runAt(t, want); if (!run || run[1] >= s.notes.length - 1) continue;
      this.hide(run, r); this.next = this.runs[this.runs.length - 1].end + this.pace * r.range(.6, 1); s.changed(t, this.next, now); return;
    }
  }
  /** Indices of a clean run of `want` strikes starting on the bar at t, or null. */
  runAt(t, want) {
    const { notes, tempo } = this.s, i0 = lowerBound(notes, t - .03); if (!notes[i0] || notes[i0].t > t + tempo.len * 1.1) return null;
    const limit = notes[i0].t + Math.max(4, tempo.barTime(3) - tempo.barTime(0)); let k = 0, i = i0, last = i0;
    for (; i < notes.length && notes[i].t <= limit; i++) {
      const n = notes[i]; if (n.ph >= 0 || n.run >= 0 || n.guard || n.kind === KIND.ROLL) break;
      if (!n.leader) { if (k === want) break; k++; } last = i;
    }
    return k >= Math.min(3, want) ? [i0, last] : null;
  }
  onHit(n, t) {
    if (n.run < 0) return; const r = this.runs[n.run]; r.left--; if (r.broken || r.done || r.left > 0) return;
    r.done = true; this.s.bank(r.power, t);
  }
  onMiss(n, t) { if (n.run >= 0) this.breakRun(n.run, t); }
  breakRun(k, t) {
    const r = this.runs[k]; r.left--; if (r.broken || r.done) return; r.broken = true;
    for (const n of this.s.notes.slice(lowerBound(this.s.notes, r.t - .01), lowerBound(this.s.notes, r.end + .01))) if (n.run === k) n.loot = null;
    this.s.emit('lootLost', { power: r.power }, t);
  }
}
