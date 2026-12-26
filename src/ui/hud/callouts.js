import { h, text, fill } from '../core/dom.js';
import { icf } from '../screens/common.js';
/** In a raid a callout is one band, 33 rem wide and two small lines high: long ones are set smaller instead of cut off. Widths are estimated from the letters, so nothing is measured during a song. */
/** Letters in the longer of two lines, broken at the best place. */
const half = (t) => { let best = t.length; for (let i = t.indexOf(' '); i > 0; i = t.indexOf(' ', i + 1)) best = Math.min(best, Math.max(i, t.length - i - 1)); return best; };
export const fit = (big, small, icon) => {
  const room = 32.5 - (icon ? 3.3 : 0), B = 1.175 * String(big || '').length, s = small ? String(small).split(/(?<=[.!?])\s+/) : []; let n = 0, k = 1;
  for (; ;) { n = s.join(' ').length; if (B + .68 * n <= room) return { small: s.join(' '), style: '' }; k = Math.min(1, room / (B + .62 * half(s.join(' ')))); if (k >= .74 || s.length < 2) break; s.pop(); } // the first sentence is the advice, the rest is colour
  k = Math.max(.6, k); return { small: s.join(' '), style: `--k:${k.toFixed(2)};--ks:${(n ? k * .86 : 1).toFixed(2)}` };
};
/** One shout at a time over the far end of the board. Higher `rank` interrupts, equal rank waits its turn, stale news is dropped. */
export class Callouts {
  constructor() { this.el = h('div.hcall'); this.q = []; this.cur = null; this.t = 0; }
  /** {big, small, icon, cls: ''|'venom'|'red'|'brass'|'quiet', rank, dur, hold, key} */
  say(m) { m = { rank: 1, dur: 1.25, cls: '', at: performance.now(), ...m }; if (m.key) { if (this.cur?.key === m.key) return this.#show(m); this.q = this.q.filter(x => x.key !== m.key); } if (!this.cur || m.rank > this.cur.rank || (m.rank === this.cur.rank && this.t > .55)) return this.#show(m); if (this.q.length < 3) this.q.push(m); }
  #show(m) { this.cur = m; const f = this.raid ? fit(m.big, m.small, m.icon) : { small: m.small, style: '' }; this.t = 0; fill(this.el, h('div.hc-m', { class: m.cls, style: f.style }, m.icon ? h('span.hc-i', null, icf(m.icon, 'bolt')) : null, h('div.hc-b', { class: m.face || 'sten' }, m.big), f.small ? h('div.hc-s', null, f.small) : null)); }
  drop(key) { if (this.cur?.key === key) this.#next(); this.q = this.q.filter(x => x.key !== key); }
  #next() { const now = performance.now(); this.q = this.q.filter(x => now - x.at < 2200); const m = this.q.sort((a, b) => b.rank - a.rank).shift(); if (m) this.#show(m); else { this.cur = null; this.el.textContent = ''; } }
  tick(dt) { if (!this.cur) return; const was = this.t; this.t += dt; const d = this.cur.dur; if (this.cur.hold) return; if (was < d && this.t >= d) this.el.firstChild?.classList.add('bye'); if (this.t >= d + .14) this.#next(); }
  clear() { this.q.length = 0; this.cur = null; this.el.textContent = ''; }
}
/** The last three seconds before the first beat, and after a pause. */
export class CountIn {
  constructor() { this.el = h('div.hcount.disp'); this.n = 0; }
  set(left) { const n = left > 0 && left <= 3 ? Math.ceil(left) : 0; if (n === this.n) return; this.n = n; text(this.el, n || ''); if (n) { this.el.classList.remove('a', 'b'); this.el.classList.add(n % 2 ? 'a' : 'b'); } }
}
