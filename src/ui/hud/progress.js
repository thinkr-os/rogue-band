import { h, text, css, fill } from '../core/dom.js';
import { time } from '../core/fmt.js';
/** The song as a strip: every section is a block as tall as it is loud, red up to where you are. */
export class Progress {
  constructor() { this.dim = h('div.hp-row'); this.lit = h('div.hp-row.lit'); this.inner = h('div.hp-in', null, this.lit); this.clip = h('div.hp-clip', null, this.inner); this.name = h('span.hp-name.sten'); this.left = h('span.hp-left'); this.el = h('div.hb.hp', null, h('div.hp-bar', null, this.dim, this.clip), h('div.hp-txt', null, this.name, this.left)); this.p = -1; }
  song(chart, live) {
    this.dur = live ? 0 : chart?.duration || 0; this.el.hidden = !this.dur; if (!this.dur) return; const S = chart.sections?.length ? chart.sections : [{ t: 0, end: this.dur, energy: .5 }];
    const row = () => S.map(s => h('i', { class: s.kind === 'drop' ? 'drop' : '', style: `flex:${Math.max(.004, (Math.min(this.dur, s.end) - Math.max(0, s.t)) / this.dur).toFixed(4)} 1 0;height:${Math.round(34 + 66 * Math.min(1, s.energy ?? .5))}%` })); fill(this.dim, row()); fill(this.lit, row()); this.p = -1; this.sec = undefined;
  }
  set(show) {
    if (!this.dur) return; const p = Math.round(Math.max(0, Math.min(1, show.songTime / this.dur)) * 1500) / 1500; if (p !== this.p) { this.p = p; const x = (1 - p) * 100; css(this.clip, 'transform', `translateX(${(-x).toFixed(3)}%)`); css(this.inner, 'transform', `translateX(${x.toFixed(3)}%)`); }
    if (show.section !== this.sec) { this.sec = show.section; text(this.name, show.section?.name || ''); } const l = Math.max(0, Math.ceil(this.dur - Math.max(0, show.songTime))); if (l !== this.l) { this.l = l; text(this.left, time(l) + ' left'); }
  }
}
