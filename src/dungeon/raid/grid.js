import { TempoMap } from '../../game/tempo.js';
import { bisect } from '../../core/math.js';
/**
 * The dungeon's own ruler. Foes take turns in `unit`s: a bar, or two bars of a fast song, or half a bar of a very slow one, so that a
 * turn is always between 1.65 and 3.6 seconds long and every song gives the same time to read an attack. Rooms begin on `step`s: bar lines
 * that are also turn lines.
 */
export class Grid {
  constructor(tempo) {
    this.map = new TempoMap(tempo); this.perBar = this.map.perBar; this.first = this.map.first;
    const b = tempo?.beats, gaps = b?.length > 2 ? b.slice(1).map((x, i) => x - b[i]).filter(x => x > .1).sort((p, q) => p - q) : [];
    this.beatSec = gaps.length ? gaps[gaps.length >> 1] : 60 / (tempo?.bpm > 0 ? tempo.bpm : 120);
    let u = this.perBar; while (u * this.beatSec < 1.65) u *= 2; while (u * this.beatSec > 3.6 && u % 2 === 0) u /= 2;
    this.unit = u; this.unitSec = u * this.beatSec; this.step = Math.max(u, this.perBar);
  }
  beatAt(t) { return this.map.beatAt(t); }
  timeAt(b) { return this.map.timeAt(b); }
  /** The turn line at or after a beat. */
  nextUnit(beat) { return this.first + Math.ceil((beat - this.first) / this.unit - 1e-6) * this.unit; }
  isUnit(beat) { const x = (beat - this.first) / this.unit; return Math.abs(x - Math.round(x)) < 1e-6; }
  inBar(beat) { const p = this.perBar; return (((beat - this.first) % p) + p) % p; }
  /** 1 on the downbeat, falling with metrical depth. */
  weight(beat) {
    const x = this.inBar(beat), near = Math.round(x), d = Math.abs(x - near);
    if (d < .07) { const k = near % this.perBar; return k === 0 ? 1 : k * 2 === this.perBar ? .84 : .7; }
    if (Math.abs(x * 2 - Math.round(x * 2)) < .14) return .45; if (Math.abs(x * 3 - Math.round(x * 3)) < .15) return .3; return .16;
  }
}
export const between = (list, a, b) => { const lo = bisect(list, a - 1e-9, n => n.t) + 1, hi = bisect(list, b - 1e-9, n => n.t) + 1; return list.slice(lo, hi); };
