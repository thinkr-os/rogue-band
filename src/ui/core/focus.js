import { reveal } from './dom.js';
/**
 * Linear focus list. Everything on every screen must be reachable with strum up/down alone; left/right (d-pad, arrows) is a bonus that jumps spatially.
 * Item: { el, confirm?(), focus?(), blur?(), alt1?(), alt2?(), alt3?(), legend?:{}, disabled?:()=>bool|bool }
 */
export class Focus {
  items = []; index = -1;
  constructor({ wrap = true, scroller = null, onChange = () => { }, sfx = () => { } } = {}) { this.wrap = wrap; this.scroller = scroller; this.onChange = onChange; this.sfx = sfx; }
  get current() { return this.items[this.index]; }
  set(items, index = 0, { silent = true } = {}) {
    this.current?.el.classList.remove('is-focus'); this.items = items.filter(Boolean); this.items.forEach((it, i) => { it.el._focus = this; it.el._focusIndex = i; it.el.setAttribute('data-nav', ''); });
    this.index = -1; if (this.items.length) this.to(Math.min(Math.max(0, index), this.items.length - 1), { silent });
  }
  to(i, { silent = false, scroll = true } = {}) {
    if (i === this.index || !this.items[i]) return false; const old = this.current; if (old) { old.el.classList.remove('is-focus'); old.blur?.(); }
    this.index = i; const it = this.items[i]; it.el.classList.add('is-focus'); if (this.scroller && scroll) reveal(this.scroller, it.el, { smooth: !silent && !document.documentElement.classList.contains('calm') });
    it.focus?.(); if (!silent) this.sfx('move'); this.onChange(it, i); return true;
  }
  toItem(it, o) { const i = this.items.indexOf(it); return i >= 0 && this.to(i, o); }
  move(d) {
    const n = this.items.length; if (!n) return false; let i = this.index + d;
    if (this.wrap && Math.abs(d) === 1) i = (i + n) % n; else i = Math.max(0, Math.min(n - 1, i));
    return this.to(i);
  }
  /** Nearest item in a screen direction. */
  spatial(dir) {
    const cur = this.current; if (!cur) return false; const a = cur.el.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, sx = dir === 'right' ? 1 : -1; let best = -1, bs = Infinity;
    this.items.forEach((it, i) => { if (i === this.index) return; const r = it.el.getBoundingClientRect(), dx = (r.left + r.width / 2 - ax) * sx, dy = Math.abs(r.top + r.height / 2 - ay); if (dx < 8 || dy > dx * 1.2 + a.height) return; const s = dx + dy * 2.5; if (s < bs) { bs = s; best = i; } });
    return best >= 0 && this.to(best);
  }
  /** Default nav handling. Returns true when the event was used. */
  nav(dir) {
    const it = this.current;
    switch (dir) {
      case 'up': return this.move(-1) || true; case 'down': return this.move(1) || true;
      case 'left': case 'right': return this.spatial(dir);
      case 'confirm': if (!it) return false; if (off(it)) { this.sfx('deny'); it.denied?.(); return true; } if (!it.confirm) return false; it.confirm(); return true;
      case 'alt1': case 'alt2': case 'alt3': if (it?.[dir]) { it[dir](); return true; } return false;
    }
    return false;
  }
}
const off = (it) => typeof it.disabled === 'function' ? it.disabled() : it.disabled;
