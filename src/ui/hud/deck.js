import { h, text, css, toggle, replay } from '../core/dom.js';
import { icf } from '../screens/common.js';
import { HOW } from './status.js';
/**
 * The deck: everything a hand has to act on, on the last bit of neck right under the frets, so nobody has to look away from the notes.
 * Left the pockets (the big one is what the power button fires), right the Villainy tube, and between them one line that says what to do now:
 * the way out of a sabotage first, then the power that is waiting.
 */
export class Deck {
  constructor({ slots, tube, powers, fire }) {
    this.powers = powers; this.fire = fire; this.slots = slots; this.ic = h('span.hd-i'); this.big = h('b.nowrap'); this.small = h('span.nowrap'); this.n = h('b.hd-n.sten'); this.bar = h('i'); this.cue = h('div.hd-cue', { hidden: true }, this.ic, h('div.hd-t', null, this.big, this.small), this.n, h('u', null, this.bar)); this.key = '';
    this.el = h('div.hb.hdeck', null, slots?.el, h('div.hd-mid', null, this.cue), tube?.el);
  }
  set(s) {
    let bad = null; for (const fx of s.active) if (fx.bad && (!bad || fx.remaining < bad.remaining)) bad = fx; const own = bad ? null : s.powers[0]?.id, id = bad?.id || own || '', key = (bad ? '!' : '') + id;
    if (key !== this.key) { this.key = key; this.cue.hidden = !id; toggle(this.cue, 'bad', !!bad); if (id) { const p = this.powers[id]; this.ic.textContent = ''; if (bad) this.ic.append(icf(p?.icon || id, 'bolt')); this.ic.hidden = !bad; text(this.big, bad ? HOW[id]?.(bad) || p?.name || id : p?.name || id); text(this.small, bad ? p?.name || '' : this.fire(p?.kind === 'battle')); this.n.hidden = !bad; replay(this.cue, 'in'); } }
    if (bad) { text(this.big, HOW[id]?.(bad) || id); text(this.n, bad.hpMax ? Math.max(0, Math.ceil(bad.hp)) : Math.ceil(bad.remaining)); css(this.bar, 'transform', `scaleX(${(Math.round(bad.remaining / (bad.total || 1) * 100) / 100).toFixed(2)})`); }
  }
}
