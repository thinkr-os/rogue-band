import { KIND, NS } from '../../core/types.js';
import { lowerBound } from '../../game/notes.js';
import { TUNE } from './tuning.js';

const { PENDING, MISSED } = NS;
/**
 * Choosing with your hands. A choice is two or three gems at the same moment, each on its own fret, each a runtime note with `gem: true` and a tag:
 * { door: k }, { ware: k } or { deal: k }. Strumming one takes it and lets the others go; strumming none is an answer too. Neither can ever count as
 * a miss. The judge knows nothing of this, so three of its methods are wrapped here, per session.
 */
export class Choices {
  constructor(raid) {
    this.raid = raid; this.open = []; this.s = raid.session; this.closedT = -9; const j = this.s.judge, { take, lose, hit, overstrum } = j;
    j.take = (n, t, off, how) => { if (n.gem) { if (n.state !== PENDING) return; this.answer(n, t); } take.call(j, n, t, off, how); };
    j.lose = (n, t) => { if (n.gem) this.expire(n, t); else lose.call(j, n, t); };
    j.hit = (n, t, off, how) => { if (n.gem && (how === 'lightning' || how === 'overload' || how === 'clone')) return; hit.call(j, n, t, off, how); };   // no power decides for you
    j.overstrum = (t, at) => {   // a strum at the doors is never a mistake: the nearest gem gets it, an open strum gets nothing
      const c = this.open[0], w = this.s.win + .03; if (Math.abs(at - this.closedT) < .16) return; if (!c || Math.abs(at - c.t) > w) return overstrum.call(j, t, at); if (!j.mask) return;
      const l = 31 - Math.clz32(j.mask), n = c.notes.filter(x => x.state === PENDING).sort((a, b) => Math.abs(31 - Math.clz32(a.mask) - l) - Math.abs(31 - Math.clz32(b.mask) - l) || a.mask - b.mask)[0]; if (n) j.take(n, t, at - n.t, 'strum');
    };
  }
  /** options: [{ …anything, lane }]. done(k | -1, t) is called exactly once. Returns the choice, or null if it had to be dropped. */
  place(kind, beat, options, done) {
    const { raid, s } = this, t = raid.grid.timeAt(beat), air = Math.max(raid.grid.beatSec, TUNE.doors.air), a = t - air + .02, b = t + air - .02; if (t < raid.t + TUNE.near) return null;
    // nothing rings into the air either
    for (let i = lowerBound(s.notes, a) - 1; i >= 0 && s.notes[i].t > a - 8; i--) { const n = s.notes[i]; if (n.holdEnd > a - .02 && n.dur > 0 && n.state !== NS.HIT && n.state !== MISSED) { const d = a - .06 - n.t; n.setDur(d > .15 ? d : n.kind === KIND.ROLL ? .15 : 0); } }
    const clear = raid.surgery.read(a, b); for (const n of clear) if (n.tag) raid.dropTag(n.ref); raid.surgery.reserve(a, b); const c = { kind, t, beat, options, done, over: false, picked: -1, notes: [] };
    const fresh = raid.surgery.commit(a, b, options.map((o, k) => ({ t, dur: 0, lanes: 1 << o.lane, kind: KIND.STRUM, gem: true, tag: { [kind]: k, gem: true, choice: c } })), raid.t); c.notes = fresh.filter(n => n.gem); s.remeasure(Math.max(0, lowerBound(s.notes, a - 8)), lowerBound(s.notes, b)); this.open.push(c); this.open.sort((x, y) => x.t - y.t); return c;
  }
  answer(n, t) { const c = n.tag.choice; if (c.over) return; this.close(c, n); c.picked = n.tag[c.kind]; c.done(c.picked, t); }
  expire(n, t) { const c = n.tag.choice; if (c.over) return; this.close(c, null); c.done(-1, t); }
  close(c, picked) {
    c.over = true; this.closedT = c.t; this.open.splice(this.open.indexOf(c), 1); const lead = picked || c.notes[0];
    for (const n of c.notes) { if (n === picked) continue; if (n.state === PENDING) n.state = MISSED; n.passed = true; if (n !== lead) n.leader = lead; }
    if (!picked) lead.leader = GHOST;   // so that statistics skip it as well
  }
  /** Frets as they are now (a lane swap may have moved them). */
  lane(c, k) { const n = c.notes.find(x => x.tag[c.kind] === k); return n ? 31 - Math.clz32(n.mask) : c.options[k].lane; }
  /** Auto-strum picks the gem whose fret is held. */
  tick(t) { const c = this.open[0]; if (!c || !this.s.autoStrum || t < c.t) return; const j = this.s.judge, n = c.notes.find(x => x.state === PENDING && j.match(x, j.mask)); if (n) j.take(n, t, 0, 'assist'); }
}
const GHOST = Object.freeze({ state: MISSED, ghost: true, t: -1 });
