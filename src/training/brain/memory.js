import { NoteLog, FAIL, KEEP, OUT, FLAG } from './log.js';
import { Features } from './features.js';
import { Investigation } from './causes.js';
import { Observer } from './observe.js';

const dayOf = (ms) => Math.floor((ms - new Date(ms).getTimezoneOffset() * 6e4) / 864e5);
/** What the whole training mode remembers: the note log, what each note could be blamed on, and the last full look at it. */
export class Memory {
  constructor({ now = Date.now } = {}) { this.now = now; this.log = new NoteLog(); this.features = new Features(this.log); this.result = null; this.beta = null; this.seenAt = 0; this.job = null; this.onNote = []; this.onOpen = []; this.known = null; this.live = new Set(); this.rolls = []; this.sus = [0, 0, 0, 0]; this.lastDay = 0; this.lazy = false; }
  get today() { return dayOf(this.now()); }
  /** Watch a session. Everything played in it is remembered. Returns the observer; detach() ends it. */
  attach(session, { songId = session.chart?.songId || '', mode = '', flags = null } = {}) {
    if (!this.live.size && this.log.n > KEEP + 4000) this.log.shift();   // making room takes some 50 ms: before the song, never in the middle of it
    const me = this, ob = new Observer(session, this.log, { songId, mode, day: this.today, flags }, {
      note(i) { me.features.add(i); for (const f of me.onNote) f(i, ob); },
      roll(rate) { me.rolls.push(Math.round(rate * 10) / 10); if (me.rolls.length > 40) me.rolls.shift(); },
      sustain(i, n, ok) { const s = me.sus; s[0]++; if (ok) s[1]++; if (n.dur > .7) { s[2]++; if (me.log.flags[i] & FLAG.WHAMMY) s[3]++; } if (s[0] > 400) for (let k = 0; k < 4; k++) s[k] *= .5; },
    }); ob.from = this.log.total; this.live.add(ob); const off = ob.detach.bind(ob); ob.detach = () => { off(); ob.to = this.log.total; this.live.delete(ob); }; return ob;
  }
  /** For tests, imports and practice material that has no session: one note straight in. */
  record(lanes, kind, out, rec) { const i = this.log.push(lanes, kind, out, rec); this.features.add(i); for (const f of this.onNote) f(i, null); return i; }
  get fresh() { return this.log.total - this.seenAt; }
  /** Starts (or carries on with) a full look at the evidence, for at most `ms`. True when the result is up to date. */
  think(ms = Infinity, min = 1) {
    if (this.lazy && ms === Infinity && this.result) return true;   // somebody is playing: yesterday's answer now beats today's answer late
    if (!this.job) { if (this.result && this.fresh < min) return true; this.features.tidy(); const inv = new Investigation(this.features, { today: this.today, known: this.known, beta: this.beta }); this.job = { inv, it: inv.run(), at: this.log.total, dropped: this.log.dropped }; }
    const j = this.job, t0 = performance.now(); if (j.dropped !== this.log.dropped) { this.job = null; return this.think(ms, min); }
    for (;;) { const d = j.it.next(); if (d.done) break; if (performance.now() - t0 > ms) return false; }
    this.result = j.inv.result; this.beta = this.result.beta; this.seenAt = j.at; this.job = null; this.onResult?.(this.result); return true;
  }
  toJSON() { return { log: this.log.toJSON(), beta: this.beta?.map(x => +x.toFixed(4)) || null, rolls: this.rolls, sus: this.sus.map(x => +x.toFixed(1)) }; }
  load(j) { if (!j) return this; this.result = null; this.job = null; this.seenAt = 0; this.log = NoteLog.from(j.log); this.features = new Features(this.log); this.features.rebuild(); this.beta = Array.isArray(j.beta) && j.beta.every(Number.isFinite) ? j.beta : null; if (Array.isArray(j.rolls)) this.rolls = j.rolls.filter(Number.isFinite).slice(-40); if (Array.isArray(j.sus) && j.sus.length === 4) this.sus = j.sus.map(x => +x || 0); return this; }
}
export { FAIL, OUT, FLAG, dayOf };
