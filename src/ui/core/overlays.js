import { h, svg, replay } from './dom.js';
import { iconMarkup } from '../art/icons.js';
import { Focus } from './focus.js';
const KIND = { info: ['ink', 'note'], good: ['', 'check'], warn: ['brass', 'usb'], error: ['red', 'skull'], cash: ['brass', 'cash'], trophy: ['', 'trophy'] };
export class Toasts {
  constructor() { this.el = h('div.toasts', { role: 'status' }); this.live = new Map(); }
  /** Returns true when the same words are still up: then they jump instead of appearing twice. */
  show(text, kind = 'info', ms) {
    if (!text) return; const old = this.live.get(text); if (old) { clearTimeout(old.t); old.t = setTimeout(() => this.drop(text), 3500); replay(old.el, 'again'); return true; }
    const [cls, ic] = KIND[kind] || KIND.info, el = h('div.toast.paper', { class: cls, style: `--rot:${(Math.random() * 1.6 - .8).toFixed(2)}deg` }, svg(iconMarkup(ic)), h('span', null, text));
    this.el.append(el); while (this.live.size > 3) this.drop(this.live.keys().next().value);
    this.live.set(text, { el, t: setTimeout(() => this.drop(text), ms || Math.min(9000, 2600 + text.length * 45 + (kind === 'error' ? 2500 : 0))) });
  }
  drop(text) { const o = this.live.get(text); if (!o) return; clearTimeout(o.t); this.live.delete(text); o.el.classList.add('bye'); setTimeout(() => o.el.remove(), 170); }
}
/**
 * Modal question. options: [{label, value, note?, kind?}], the last one is the "back" answer unless `cancel` is given. Resolves with the value.
 */
export class Dialogs {
  constructor(sfx) { this.host = h('div', { hidden: true, class: 'modal' }); this.sfx = sfx; this.active = null; }
  ask({ title, text, options, cancel, stock = '', initial = 0, body }) {
    this.close(); return new Promise(res => {
      const done = (v) => { if (this.active !== dlg) return; this.close(); res(v); }, focus = new Focus({ sfx: this.sfx });
      const opts = h('div.opts', { class: options.length > 8 ? 'two' : '', style: `--rows:${Math.ceil(options.length / 2)}` }, options.map(o => h('div.opt.btn', null, o.label, o.note ? h('span.dim', { style: 'font:600 1.5rem var(--f-body);text-transform:none' }, o.note) : null)));
      const paper = h('div.paper', { class: stock }, h('h2.misreg', null, title), text ? (Array.isArray(text) ? text : [text]).map(t => h('p', null, t)) : null, body || null, opts);
      this.host.textContent = ''; this.host.append(paper); this.host.hidden = false; const back = cancel !== undefined ? cancel : options.at(-1).value;
      const dlg = this.active = { focus, back: () => { this.sfx('back'); done(back); }, legend: { confirm: 'Choose', back: 'Never mind', move: 'Move' }, res: () => done(back) };
      focus.set([...opts.children].map((el, i) => ({ el, confirm: () => { this.sfx('confirm'); done(options[i].value); } })), initial); this.onchange?.();
    });
  }
  close() { this.active = null; this.host.hidden = true; this.host.textContent = ''; this.onchange?.(); }
  nav(dir) { const d = this.active; if (dir === 'back') d.back(); else d.focus.nav(dir); }
}
