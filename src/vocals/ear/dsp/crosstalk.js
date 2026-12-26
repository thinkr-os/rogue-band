import { dB } from './constants.js';
const START = -10, ROOM = 9, HOLD = 6;
/**
 * Several singers in one room: every microphone also hears the neighbours. For each pair it learns how loud a neighbour arrives (what arrives in the
 * quietest tenth of their singing); a microphone that brings the neighbour's note at no more than about that loudness only hears the neighbour, and its singer does not score with it.
 * Two people who really sing the same line together are each louder than that in their own microphone.
 */
export class Crosstalk {
  constructor() { this.x = new Map(); this.c = new Map(); }
  drop(id) { this.x.delete(id); for (const k of [...this.c.keys()]) if (k.split('>').includes(String(id))) this.c.delete(k); }
  /** held: a note rings on in the room, so in the neighbour's microphone it ends later than in its own. e: one hop without the music, frame: what the listener made of it */
  push(id, e, frame) { let q = this.x.get(id); if (!q) this.x.set(id, q = { p: 1e-9, db: -90, top: -60, was: -90, held: -90, own: NaN, copy: 0, f: frame }); let s = 0; for (let i = 0; i < e.length; i++) s += e[i] * e[i]; q.p += (s / e.length - q.p) * .12; q.db = dB(q.p); q.was += (q.db - q.was) * .1; q.held = Math.max(q.db, q.held - .4); q.top = Math.max(q.db, q.top - .01); q.f = frame; }
  /** Once per hop, after every push. */
  judge() {
    if (this.x.size < 2) return; const ids = [...this.x.keys()], far = (a, b) => this.c.get(a + '>' + b) ?? START;
    // how loud a arrives at b: judged while a holds a steady note, and never so loud that both ways together would mean one and the same microphone
    for (const a of ids) for (const b of ids) { if (a === b) continue; const p = this.x.get(a), q = this.x.get(b); if (!p.f.voiced || p.db < p.top - 14 || p.copy || Math.abs(p.db - p.was) > 2) continue; const r = q.db - p.db, c = far(a, b); this.c.set(a + '>' + b, r < c ? c - .1 : c + .01); const over = far(a, b) + far(b, a) + 20; if (over > 0) { this.c.set(a + '>' + b, far(a, b) - over / 2); this.c.set(b + '>' + a, far(b, a) - over / 2); } }
    for (const b of ids) { const q = this.x.get(b); let quiet = false, same = 0, mine = true; for (const a of ids) { if (a === b) continue; const p = this.x.get(a), r = q.db - p.held, c = far(a, b), mid = (c - far(b, a)) / 2; if (p.held < p.top - 25) continue; if (r < mid - 1) mine = false; if (r >= Math.min(c + ROOM, mid - 5) || q.db > q.own - 6) continue; quiet = true; if (q.f.voiced && p.f.voiced) same = Math.max(same, near(p.f.midi, q.f.midi) ? 2 : 1); } if (mine && q.f.voiced) q.own = q.own === q.own ? q.own + (q.db - q.own) * (q.db > q.own ? .05 : .02) : q.db; q.quiet = quiet; q.copy = !quiet ? 0 : same > 1 ? Math.min(HOLD, q.copy + 2) : Math.max(0, q.copy - 1); }
  }
  copies(id) { return this.x.size > 1 && this.x.get(id)?.copy > 2; }
  /** Nothing louder than a neighbour is there: syllables do not count either. */
  hushed(id) { return this.x.size > 1 && !!this.x.get(id)?.quiet; }
}
const near = (a, b) => { const d = (a - b) / 12; return Math.abs(d - Math.round(d)) * 12 < .6; };
