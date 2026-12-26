import { HAND_LANES } from '../../drums/lanes.js';
import { Effects } from '../effects.js';
import { Villainy } from '../villainy.js';
import { Loot } from '../loot.js';
import { NS } from '../../core/types.js';
import { HP, SLACK } from './tuning.js';
import { besidePad, buildDrumNotes, doubled, repad, shufflePads } from './notes.js';

const SWAP_LEAD = 1, UP_LEAD = 1.5, RUST_LEAD = 1, PILE_LEAD = 1.5, FIX_LEAD = 1.25, NEXT = { beginner: 'easy', easy: 'medium', medium: 'hard', hard: 'expert' };
const slack = (total, per) => Math.floor(total / per);
/** What the powers mean behind a drum kit. Everything not listed here works as it does on guitar. */
export class DrumEffects extends Effects {
  /** Sabotages count hits; drums have more of them. */
  start(id, t, o) { const ok = super.start(id, t, o), fx = this.on[id]; if (ok && fx && HP[id]) fx.hp = fx.hpMax = HP[id]; return ok; }
  /** Magnet: any pad counts for the note that is due, wider window, strays are free (see DrumJudge). Notes keep their look. */
  on_magnet(fx, t) { this.s.changed(t, fx.until, t); }
  on_laneSwap(fx, t) {
    const s = this.s; fx.from = t + SWAP_LEAD; fx.until = fx.from + fx.total; const [a, b] = this.span(fx.from, fx.until), part = s.notes.slice(a, b); fx.perm = null; if (!part.length) return;
    fx.perm = shufflePads(part.map(n => ({ t: n.t, lanes: n.mask })), this.r); this.lay(fx.from, fx.until, t);
  }
  /** Swapped pads first, then the torn one: its notes go to the nearest pad the song uses and no other hand needs at that moment. */
  lay(a, b, t) {
    const s = this.s, o = this.on, [i0, i1] = this.span(a, b), due = (fx, n) => fx !== null && n.t >= fx.from && n.t < fx.until, N = s.notes; let used = 0; for (const n of N) used |= n.lanes0;
    for (let i = i0; i < i1; i++) { const n = N[i]; if (n.guard || n.state !== NS.PENDING) continue; n.lanes = n.mask = due(o.laneSwap, n) && o.laneSwap.perm ? repad(n.lanes0, o.laneSwap.perm) : n.lanes0; }
    if (o.brokenString) for (let i = i0; i < i1; i++) {
      const n = N[i], dead = 1 << o.brokenString.lane; if (n.guard || n.state !== NS.PENDING || n.mask !== dead || !due(o.brokenString, n)) continue; let busy = dead; for (const d of [-1, 1]) for (let k = i + d; N[k] && Math.abs(N[k].t - n.t) < .03; k += d) busy |= N[k].mask;
      const to = besidePad(o.brokenString.lane, used, busy); if (to >= 0) n.lanes = n.mask = 1 << to;
    }
    s.changed(a, b, t);
  }
  /** Notes that stand alone bring a second pad along, as far as two hands reach. */
  on_pileOn(fx, t) {
    const s = this.s; if (fx.extra) this.unpile(fx, t, t + PILE_LEAD); fx.from = t + PILE_LEAD; fx.until = fx.from + fx.total; const [a, b] = this.span(fx.from, fx.until), old = s.notes.slice(a, b).filter(n => !n.guard && n.state === NS.PENDING), plain = old.map(n => ({ t: n.t, lanes: n.mask, vel: n.vel })), own = new Set(plain.map(n => n.t.toFixed(4) + ':' + n.lanes));
    const fresh = buildDrumNotes(doubled(plain, { minGap: .2 }).filter(n => !own.has(n.t.toFixed(4) + ':' + n.lanes))), at = new Set(fresh.map(n => n.t)); for (const n of fresh) n.grown = true; for (const n of old) if (at.has(n.t)) n.grown = true; fx.extra = fresh; s.addNotes(fresh, t);
  }
  off_pileOn(fx, t, why) { if (why !== 'time') this.unpile(fx, t, t + FIX_LEAD); }
  unpile(fx, t, from) { this.s.dropNotes((fx.extra || []).filter(n => n.t >= from && n.state === NS.PENDING && n.struck < 0), t); fx.extra = null; }
  /** Broken String = torn skin: one hand pad is dead and its notes go to the pads beside it, until five hits have stretched a new one. The kick cannot tear. */
  on_brokenString(fx, t) {
    const c = new Array(HAND_LANES).fill(0); fx.from = t + SWAP_LEAD; fx.until = fx.from + fx.total; const [a, b] = this.span(fx.from, fx.until); for (let i = a; i < b; i++) for (let l = 0; l < HAND_LANES; l++) if (this.s.notes[i].mask >> l & 1) c[l]++;
    fx.lane = fx.want >= 0 && c[fx.want] ? fx.want : c.indexOf(Math.max(...c)); this.lay(fx.from, fx.until, t);
  }
  /** The bomb hangs on the kick pedal: every kick is a pump. */
  off_whammyBomb(fx, t, why) { super.off_whammyBomb(fx, t, why); if (why === 'time') { this.s.carry = 0; this.s.refreshMult(t); } }
  /** Rusty Strings = rusty hinges: pads shrink. Aim has to be exact, the window is a fifth tighter, and what you hit pays half extra. */
  on_rustyStrings(fx, t) { const s = this.s; fx.from = t + RUST_LEAD; fx.until = fx.from + fx.total; const [a, b] = this.span(fx.from, fx.until); for (let i = a; i < b; i++) s.notes[i].rusted = true; s.changed(fx.from, fx.until, t); }
  on_difficultyUp(fx, t) {
    const s = this.s; fx.from = t + UP_LEAD; fx.until = fx.from + fx.total; fx.hits = fx.seen = 0; const next = NEXT[s.difficulty], cut = (a) => a.filter(n => n.t >= fx.from && n.t < fx.until), old = cut(s.rawNotes(s.difficulty));
    let raw = next && s.chart.tracks.drums[next] ? cut(s.rawNotes(next)) : []; if (raw.length <= old.length) raw = doubled(old, { minGap: .2 }); if (raw.length) { s.replaceNotes(fx.from, fx.until, buildDrumNotes(raw), t); if (this.on.laneSwap || this.on.brokenString) this.lay(fx.from, fx.until, t); }
  }
  /** Double or Nothing survives one slip, and one more for every 25 hits. */
  onMistake(t) { const g = this.on.doubleOrNothing; if (g && ++g.seen > 1 + slack(g.hits, SLACK.bet)) this.stop('doubleOrNothing', t, 'lost'); else if (g) this.s.emit('shield', { left: 1 + slack(g.hits, SLACK.bet) - g.seen, bet: true }, t); }
}

/** A phrase forgives one slip in ten notes. */
export class DrumVillainy extends Villainy {
  onMiss(n, t) {
    if (n.ph < 0) return; const p = this.phrases[n.ph]; if (p.broken || p.done || (p.slips = (p.slips || 0) + 1) > slack(p.total, SLACK.phrase)) return super.onMiss(n, t);
    p.left--; if (p.left <= 0) this.finish(n.ph, t);
  }
}
/** A loot run never cuts a pair of simultaneous hits in half and forgives one slip in seven notes. */
export class DrumLoot extends Loot {
  runAt(t, want) { const r = super.runAt(t, want), notes = this.s.notes; if (!r) return r; for (let i = r[1] + 1; i < notes.length && notes[i].t - notes[r[1]].t < .02; i++) { if (notes[i].ph >= 0 || notes[i].run >= 0) return null; r[1] = i; } return r; }
  onMiss(n, t) {
    if (n.run < 0) return; const r = this.runs[n.run]; if (r.broken || r.done || (r.slips = (r.slips || 0) + 1) > slack(r.total, SLACK.loot)) return this.breakRun(n.run, t);
    r.left--; if (r.left <= 0) { r.done = true; this.s.bank(r.power, t); }
  }
}
