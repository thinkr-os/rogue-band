import { h } from './dom.js';
import { damp } from '../../core/math.js';
/**
 * Virtual list with spring scrolling. Rows are recycled and moved with transforms only, so 5,000 songs cost the same as 20.
 * render(rowEl, item, index) fills a row; it must be cheap and must fully overwrite the previous content.
 */
export class VList {
  /** o: { create():Element, render(el,item,i), onFocus(item,i), anchor 0..1 } row height comes from CSS var --rh (rem). */
  constructor(o) { this.o = o; this.items = []; this.index = 0; this.pos = 0; this.target = 0; this.rows = []; this.el = h('div.vlist'); this.inner = h('div.vl-inner'); this.el.append(this.inner); this.h = 1; this.rh = 1; this.anchor = o.anchor ?? .4; this.moving = true;
    this.el.addEventListener('pointermove', e => { if (Math.abs(e.movementX) + Math.abs(e.movementY) < 1) return; const r = e.target.closest('.vl-row'); if (r && r._i !== this.index) this.to(r._i, { scroll: false }); }); }
  measure() { this.h = this.el.clientHeight || 1; const probe = this.rows[0] || this.#row(0); this.rh = probe.offsetHeight || 40; const need = Math.ceil(this.h / this.rh) + 3; while (this.rows.length < need) this.#row(); this.dirty = true; this.#aim(); }
  #row() { const el = this.o.create(); el.classList.add('vl-row'); el._i = -1; this.inner.append(el); this.rows.push(el); return el; }
  set(items, index = 0) { this.items = items; this.index = Math.max(0, Math.min(items.length - 1, index)); for (const r of this.rows) r._i = -1; this.dirty = true; this.#aim(); this.pos = this.target; this.#cur = null; if (items.length) this.#focus(); this.tick(0); }
  refresh() { for (const r of this.rows) r._i = -1; this.dirty = true; this.tick(0); }
  get current() { return this.items[this.index]; }
  #cur = null;
  #focus() { const it = this.items[this.index]; if (it === this.#cur) return; this.#cur = it; this.o.onFocus?.(it, this.index); }
  #aim() { const max = Math.max(0, this.items.length * this.rh - this.h); this.max = max; this.target = Math.max(0, Math.min(max, this.index * this.rh - this.h * this.anchor + this.rh / 2)); this.moving = true; }
  to(i, { scroll = true } = {}) { i = Math.max(0, Math.min(this.items.length - 1, i)); if (i === this.index) return false; this.index = i; if (scroll) this.#aim(); this.dirty = true; this.#focus(); return true; }
  move(d) { return this.to(this.index + d); }
  /** Continuous scroll (whammy, wheel). v in rows. */
  nudge(v) { this.acc = (this.acc || 0) + v; const n = Math.trunc(this.acc); if (n) { this.acc -= n; return this.move(n); } return false; }
  tick(dt) {
    if (!this.moving && !this.dirty) return; const calm = document.documentElement.classList.contains('calm');
    this.pos = dt && !calm ? damp(this.pos, this.target, 16, dt) : this.target; if (Math.abs(this.pos - this.target) < .3) { this.pos = this.target; this.moving = false; }
    const first = Math.max(0, Math.floor(this.pos / this.rh) - 1), n = this.rows.length;
    for (let k = 0; k < n; k++) {
      const i = first + k, el = this.rows[i % n]; if (i >= this.items.length) { if (el._i !== -2) { el._i = -2; el.style.visibility = 'hidden'; } continue; }
      if (el._i !== i) { el._i = i; el.style.visibility = ''; el.style.transform = `translate3d(0,${(i * this.rh).toFixed(1)}px,0)`; this.o.render(el, this.items[i], i); }
      const f = i === this.index; if (el._f !== f) { el._f = f; el.classList.toggle('is-focus', f); }
    }
    this.inner.style.transform = `translate3d(0,${(-this.pos).toFixed(1)}px,0)`; this.dirty = false;
  }
}
