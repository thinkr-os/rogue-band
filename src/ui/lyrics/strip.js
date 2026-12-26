import { h, text, toggle } from '../core/dom.js';
import { engrave } from '../../lyrics/sheet.js';
const NOW = .3, HIGH = 5, LEAD = .06; // where the sung word stands (share of the width), height in rem, words light up a touch early: that is how it reads as "on time"
/**
 * The strip of words along the top. Lines come in on the right as one element each and are only moved from then on; a word costs one class change.
 *   set(sheet | null, note?) · place(rect, rem) · update(songTime) · show(on)
 */
export class Strip {
  constructor() { this.note = h('div.ly-note', { hidden: true }); this.mark = h('i.ly-now'); this.el = h('div.ly', { hidden: true }, this.mark, this.note); this.E = null; this.sheet = null; this.live = new Map(); this.pen = document.createElement('canvas').getContext('2d'); this.w = this.rem = 0; this.last = 0; this.k = 0; }
  get height() { return HIGH; }
  /** note: a sentence instead of words, for a song that has none (yet). */
  set(sheet, note = '') { this.sheet = sheet?.lines?.length ? sheet : null; this.say = this.sheet ? '' : note; text(this.note, this.say); this.note.hidden = !this.say; this.mark.hidden = !this.sheet; this.#engrave(); }
  place({ x, y, w }, rem) { Object.assign(this.el.style, { left: x.toFixed(1) + 'px', top: y.toFixed(1) + 'px', width: w.toFixed(1) + 'px', height: (HIGH * rem).toFixed(1) + 'px' }); if (w === this.w && rem === this.rem) return; this.w = w; this.rem = rem; this.#engrave(); }
  #engrave() {
    this.#clear(); this.E = null; if (!this.sheet || !this.w) return; const c = getComputedStyle(this.el); this.pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; this.pen.letterSpacing = '0px';
    this.E = engrave(this.sheet, { em: parseFloat(c.fontSize), measure: (s) => this.pen.measureText(s).width });
  }
  #clear() { for (const l of this.live.values()) l.remove(); this.live.clear(); this.a = this.b = this.k = 0; this.last = -1e9; }
  #mount(i) { const L = this.E.lines[i], el = h('div.ly-l'); L.words.forEach((w, n) => { if (n) el.append(' '); el.append(w.el = h(w.pip ? 'span.pip' : 'span', null, w.text)); }); this.live.set(i, el); this.el.insertBefore(el, this.mark); return el; }
  show(on) { this.el.hidden = !on; toggle(this.el, 'on', on); if (!on) this.#clear(); }
  update(t) {
    if (this.say) { toggle(this.el, 'quiet', t > 3.5); return; } const E = this.E; if (!E) return; const now = t + LEAD; if (now < this.last - .02) this.#clear(); this.last = now;
    toggle(this.el, 'quiet', E.quiet(now)); const dx = this.w * NOW - E.at(now), L = E.lines, room = this.w * .1;
    while (this.b < L.length && L[this.b].x + dx < this.w + room) { if (L[this.b].x + L[this.b].w + dx > -room) this.#mount(this.b); else if (this.a === this.b) this.a++; this.b++; }
    while (this.a < this.b && L[this.a].x + L[this.a].w + dx < -room) { this.live.get(this.a)?.remove(); this.live.delete(this.a); for (const w of L[this.a].words) w.el = null; this.a++; }
    for (const [i, el] of this.live) el.style.transform = `translate3d(${(L[i].x + dx).toFixed(2)}px,0,0)`;
    const W = E.words; while (this.k < W.length && W[this.k].t <= now) { const p = W[this.k - 1]; if (p?.el) p.el.className = p.pip ? 'pip done' : 'done'; const w = W[this.k++]; if (w.el) w.el.className = w.pip ? 'pip now' : 'now'; }
    const c = W[this.k - 1]; if (c?.el && now > c.end + .35 && !c.el.classList.contains('done')) c.el.className = c.pip ? 'pip done' : 'done';
  }
}
