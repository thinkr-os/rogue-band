import { h, text, css, toggle, replay } from '../core/dom.js';
import { num } from '../core/fmt.js';
import { Mult, Score, Stars, Rock, Tube, Slots } from './gauges.js';
import { Guard, Status } from './status.js';
import { Deck } from './deck.js';
/** Streak counter: quiet under 10, then it earns its size. */
export class Streak {
  constructor() { this.n = h('b.sten'); this.w = h('span', null, 'in a row'); this.el = h('div.hk', null, this.n, this.w); this.v = -1; }
  set(v) { if (v === this.v) return; this.v = v; toggle(this.el, 'on', v >= 10); toggle(this.el, 'hot', v >= 50); if (v >= 10) text(this.n, num(v)); }
}
/**
 * One player's instruments. `kind` decides the parts and where they go:
 *   'solo'    two clusters either side of the board: score | meters
 *   'battle'  score cluster beside the board. The crowd is the rope at the top
 *             (in both, powers and Villainy lie on the deck: the end of the neck, right under the frets)
 *   'stack'   everything in one column beside the board (two players on one screen)
 */
export class PlayerHud {
  constructor(session, { kind, name, powers, hint, fire = () => 'Power button', coop = false, noLoot = false, noFail = false }) {
    this.s = session; this.kind = kind; this.coop = coop; this.noFail = noFail; this.mult = new Mult(); this.score = new Score(); this.streak = new Streak(); this.stars = coop ? null : new Stars(); this.tube = coop ? null : new Tube(hint); this.slots = noLoot ? null : new Slots(powers); this.rock = kind === 'solo' ? new Rock() : null; this.nameEl = name ? h('div.hn.tape', null, name) : null;
    this.bad = new Status(powers, { rows: kind === 'stack' ? 2 : 4, filter: kind === 'solo' ? fx => fx.bad : null }); this.good = kind === 'solo' ? new Status(powers, { rows: 4, filter: fx => !fx.bad }) : null;
    const top = h('div.hl-top', null, h('div.hl-side', null, this.streak.el), this.mult.el), tape = h('div.hl-score', null, this.score.el), E = (x) => x?.el || null;
    if (kind === 'stack') { this.main = h('div.hb.hstack', null, this.nameEl, top, tape, E(this.stars), E(this.tube), E(this.slots), this.bad.el); this.boxes = [this.main]; }
    else if (kind === 'battle') { this.main = h('div.hb.hleft', null, top, tape); this.boxes = [this.main, this.bad.el]; }
    else { this.main = h('div.hb.hleft', null, top, tape, E(this.stars)); this.kit = h('div.hb.hright', null, E(this.rock)); this.boxes = [this.main, this.kit, this.bad.el, this.good.el]; }
    this.deck = kind !== 'stack' && (this.slots || this.tube) ? new Deck({ slots: this.slots, tube: this.tube, powers, fire }) : null; if (this.deck) this.boxes.push(this.deck.el);
    this.guard = kind === 'battle' && session.singer ? new Guard('Shout!') : null; if (this.guard) this.bad.el.prepend(this.guard.el);
    if (kind !== 'stack') this.bad.el.classList.add('hb', 'toboard'); this.good?.el.classList.add('hb');
  }
  update(dt, t, battle) {
    const s = this.s.state; this.mult.set(s, this.s); this.score.set(s.score, dt); this.streak.set(s.streak); this.stars?.set(s.stars, s.starProgress); this.tube?.set(s); this.slots?.set(s.powers); this.rock?.set(s.rock, s.zone, dt, this.noFail ? 'No fail' : '');
    this.bad.set(s.active, battle?.state.incoming, this.s.player, t, s.guard); this.guard?.set(this.s); this.good?.set(s.active, null, 0, t); this.deck?.set(s);
  }
  lost() { replay(this.main, 'jolt'); }
}
