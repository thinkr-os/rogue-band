import { h, fill } from '../core/dom.js';
import { NAME_MAX } from '../../modes/people/roster.js';
/** Writing a name with a guitar: strum turns the wheel, green writes the letter. A keyboard just types. The band page has the same wheel on its cards. */
export const WHEEL = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ' ', '.', '!', '?', "'", ...'0123456789'];
const STEP = { up: -1, down: 1, alt1: -5, alt2: 5 };
export class Pen {
  /** @param {{box:Element, sfx:Function, done:(name:string|null)=>void}} o   done(null): never mind */
  constructor({ box, sfx, done, name = '' }) { this.box = box; this.sfx = sfx; this.done = done; this.t = name; this.k = 0; this.draw(); }
  get #letter() { const c = WHEEL[this.k]; return this.t && this.t.at(-1) !== ' ' ? c.toLowerCase() : c; }
  draw() { fill(this.box, this.t, h('i.pp-pen', null, this.t.length < NAME_MAX ? WHEEL[this.k] === ' ' ? '␣' : this.#letter : '')); }
  end(keep) { this.sfx(keep ? 'stamp' : 'back'); this.done(keep ? this.t.trim() : null); }
  nav(d) {
    if (d in STEP) { this.k = (this.k + STEP[d] + WHEEL.length) % WHEEL.length; this.sfx('move'); } else if (d === 'confirm') { if (this.t.length >= NAME_MAX) this.sfx('deny'); else { this.t += this.#letter; this.sfx('confirm'); } }
    else if (d === 'back') { if (!this.t) return this.end(false); this.t = this.t.slice(0, -1); this.sfx('back'); } else if (d === 'alt3' || d === 'right') return this.end(true); this.draw();
  }
  key(e) {
    if (e.key === 'Enter' || e.key === 'Escape') { this.end(e.key === 'Enter'); return true; } if (e.key === 'Backspace') { this.t = this.t.slice(0, -1); this.draw(); return true; }
    if (e.key?.length === 1 && !e.ctrlKey && !e.metaKey) { if (this.t.length < NAME_MAX) { this.t += e.key; this.sfx('move'); this.draw(); } return true; } return false;
  }
  legend = { confirm: 'Write it', back: 'Rub out', alt1: 'Back 5', alt2: 'On 5', alt3: 'Done', move: 'Letters' };
}
