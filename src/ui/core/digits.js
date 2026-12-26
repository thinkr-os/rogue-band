import { h } from './dom.js';
/**
 * Numbers that change while you look at them. Big Shoulders has no tabular figures, so every character sits in a cell of its own and only the
 * cells that changed are written: a running score costs one or two text nodes per frame and never moves its neighbours.
 */
export class Digits {
  constructor(max = 9, cls = '') { this.cells = Array.from({ length: max }, () => h('span')); this.el = h('span.digits', { class: cls }, this.cells); this.was = new Array(max).fill(null); this.max = max; for (const c of this.cells) { c.append(document.createTextNode('')); c.t = c.firstChild; } }
  /** Right-aligned; unused cells collapse. */
  set(s) { s = String(s); if (s === this.s) return; this.s = s; const off = this.max - s.length; for (let i = 0; i < this.max; i++) { const c = i < off ? '' : s[i - off]; if (this.was[i] === c) continue; const old = this.was[i], el = this.cells[i]; this.was[i] = c; el.t.data = c; const k = c === '' ? 'off' : c >= '0' && c <= '9' ? '' : 'thin'; if (old === null || k !== (old === '' ? 'off' : old >= '0' && old <= '9' ? '' : 'thin')) el.className = k; } }
}
