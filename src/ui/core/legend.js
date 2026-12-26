import { h, fill, text, toggle } from './dom.js';
import { iconMarkup } from '../art/icons.js';
const SLOTS = [['confirm', 'g', 'Enter'], ['back', 'r', 'Esc'], ['alt1', 'y', null], ['alt2', 'b', null], ['alt3', 'o', null]];
const FRET = { alt1: ['yellow', '3'], alt2: ['blue', '4'], alt3: ['orange', '5'] };
/** Five fret caps in neck order. A screen passes { confirm:'Play', back:'Back', alt1:'...', move:'Songs', whammy:'Scroll' }. */
export class Legend {
  /** frets() → {yellow: ['3', 'D'], ...}: what the player's own keyboard layout has on the frets. */
  constructor(input, frets = () => null) {
    this.frets = frets;
    this.keys = {}; this.el = h('div.legend');
    const keys = h('div.keys'); for (const [act, c] of SLOTS) { const lbl = h('span.lbl'), cap = h('span.cap', { style: `--c:var(--${c})` }), el = h('div.key', { 'data-act': act }, cap, lbl); this.keys[act] = { el, lbl, cap }; keys.append(el); }
    this.motion = h('div.motion'); this.el.append(keys, this.motion); this.input = input; this.labels = {};
  }
  set(l) {
    this.labels = l || {}; toggle(this.el, 'off', !l); const kb = document.documentElement.dataset.device === 'keyboard', own = kb && this.frets() || {}, on = (act) => { const [c, usual] = FRET[act], l = own[c]; return l?.length ? l.find(k => k.length < 4) || l[0] : usual; };
    for (const [act, , key] of SLOTS) { const k = this.keys[act], s = this.labels[act]; toggle(k.el, 'none', !s); text(k.lbl, s || ''); text(k.cap, kb && s ? key || on(act) : ''); toggle(k.cap, 'wide', false); }
    const m = [], mv = this.labels.move, wh = this.labels.whammy, sig = [mv, wh, kb].join('|'); if (sig === this.sig) return; this.sig = sig;
    if (mv) m.push(h('span', { html: iconMarkup('strum') }, mv)); if (wh) m.push(h('span', { html: iconMarkup('whammy') }, wh)); fill(this.motion, m);
  }
  press(act) { const k = this.keys[act]; if (!k) return; k.el.classList.add('down'); clearTimeout(k.t); k.t = setTimeout(() => k.el.classList.remove('down'), 90); }
}
