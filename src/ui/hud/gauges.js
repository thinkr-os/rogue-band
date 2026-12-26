import { h, svg, text, css, toggle, replay } from '../core/dom.js';
import { Digits } from '../core/digits.js';
import { ic, icf } from '../screens/common.js';
import { num } from '../core/fmt.js';
/** HUD instruments. Every `set` may be called each frame: nothing is written unless what is on screen would change. */

/** Multiplier on a torn red label, with the climb to the next step beside it. Goes venom green while Villainy runs. */
export class Mult {
  constructor() {
    this.num = h('b.sten'); this.pips = Array.from({ length: 10 }, () => h('i')); this.plate = h('div.hm-plate', null, h('i.hm-red'), h('i.hm-ven'), this.num); this.el = h('div.hm', null, this.plate, h('div.hm-pips', null, this.pips)); this.lit = 0; this.v = 0;
  }
  set(s, session) {
    const cap = s.combo >= s.multCap, step = Math.max(2, 10 + (session.tuning?.streakStep || 0)), n = cap ? 10 : Math.round(s.streak % step / step * 10);
    if (s.mult !== this.v) { const up = s.mult > this.v; text(this.num, s.mult + 'x'); if (this.v) replay(this.plate, up ? 'up' : 'down'), this.plate.classList.remove(up ? 'down' : 'up'); this.v = s.mult; }
    if (n !== this.lit) { for (let i = 0; i < 10; i++) toggle(this.pips[i], 'on', i < n); this.lit = n; }
    toggle(this.el, 'villainy', s.starActive); toggle(this.el, 'cap', cap); toggle(this.el, 'stuck', s.view?.fright > .5);
  }
}

/** Rolls up to the real score within a few frames, so big payouts can be seen arriving. */
export class Score {
  constructor(max = 11) { this.d = new Digits(max, 'sten'); this.el = this.d.el; this.v = 0; this.d.set('0'); }
  set(score, dt) { if (score === this.v) return; const gap = score - this.v; this.v = Math.abs(gap) < 12 ? score : this.v + gap * Math.min(1, dt * 14); this.d.set(num(Math.round(this.v))); }
}

export class Stars {
  constructor() { this.on = Array.from({ length: 5 }, () => ic('star', 'on')); this.el = h('div.hst', null, this.on.map(o => h('span', null, ic('star'), o))); this.was = -1; this.gold = false; for (const o of this.on) css(o, 'clipPath', 'inset(0 100% 0 0)'); }
  set(stars, progress) {
    const v = stars >= 5 ? 5 : stars + Math.floor(progress * 24) / 24; if (v !== this.was) { for (let i = 0; i < 5; i++) css(this.on[i], 'clipPath', v >= i + 1 ? 'none' : `inset(0 ${Math.round((1 - Math.max(0, v - i)) * 100)}% 0 0)`); if (this.was >= 0 && Math.floor(v) > Math.floor(this.was)) replay(this.on[Math.floor(v) - 1].parentNode, 'pop'); this.was = v; }
    toggle(this.el, 'gold', stars > 5);
  }
}

/** The crowd, as a VU meter torn off somebody's mixing desk. */
export class Rock {
  constructor() {
    const pt = (a, r) => `${(120 + Math.sin(a) * r).toFixed(1)} ${(196 - Math.cos(a) * r).toFixed(1)}`, A = (v) => (v - .5) * 1.33, arc = (a, b, r) => `M${pt(A(a), r)}A${r} ${r} 0 0 1 ${pt(A(b), r)}`;
    let ticks = ''; for (let i = 0; i <= 20; i++) { const a = A(i / 20), big = i % 5 === 0; ticks += `M${pt(a, big ? 152 : 158)}L${pt(a, 166)}`; }
    this.svg = svg(`<svg viewBox="0 0 240 118" aria-hidden="true"><path d="${arc(0, .28, 170)}" fill="none" stroke="#cf1f0d" stroke-width="17"/><path d="${arc(.28, .66, 167)}" fill="none" stroke="#16130f" stroke-width="3"/><path d="${arc(.66, 1, 170)}" fill="none" stroke="#16130f" stroke-width="11"/><path d="${ticks}" stroke="#16130f" stroke-width="2.600" fill="none"/><g class="needle"><path d="M117 196 118.400 24h3.200L123 196Z" fill="#16130f"/><path d="M118.400 24h3.200l.4 40h-4Z" fill="#cf1f0d"/></g></svg>`);
    this.needle = this.svg.querySelector('.needle'); this.label = h('span.hr-label.sten', null, 'The crowd'); this.el = h('div.hr.paper', null, this.svg, this.label); this.x = .5; this.vel = 0; this.z = '';
  }
  set(v, zone, dt, note) {
    const k = Math.min(dt, .04); this.vel += ((v - this.x) * 190 - this.vel * 17) * k; this.x += this.vel * k; css(this.needle, 'transform', `rotate(${(Math.round((this.x - .5) * 76.2 * 5) / 5).toFixed(1)}deg)`);
    if (zone !== this.z || note !== this.note) { this.z = zone; this.note = note; toggle(this.el, 'low', zone === 'red'); text(this.label, note || (zone === 'red' ? 'Losing them' : zone === 'green' ? 'They love it' : 'The crowd')); }
  }
}

/** Villainy: a tube of something that should not be that green. The mark halfway is where it can be used. */
export class Tube {
  constructor(hint) { this.hint = hint; this.fill = h('i.ht-fill'); this.word = h('b.sten', null, 'Villainy'); this.el = h('div.htube', null, h('div.ht-glass', null, this.fill, h('u')), this.word); this.v = -1; }
  set(s) {
    const v = Math.round(s.starMeter * 400) / 400; if (v !== this.v) { if (v > this.v + .1 && this.v >= 0) replay(this.el, 'gulp'); this.v = v; css(this.fill, 'transform', `translateX(${((v - 1) * 100).toFixed(2)}%)`); }
    toggle(this.el, 'ready', s.starReady && !s.starActive); toggle(this.el, 'live', s.starActive); text(this.word, s.starActive ? 'Villainy!' : s.starReady ? this.hint() : 'Villainy');
  }
}

/** Banked powers. The first one is what the power button fires, so it is the big one. */
export class Slots {
  constructor(powers, n = 3) { this.powers = powers; this.cells = Array.from({ length: n }, (_, i) => h('div.hpow', { class: i ? '' : 'first' })); this.ids = new Array(n).fill(null); this.name = h('b.hpow-name.nowrap'); this.el = h('div.hslots', null, this.cells, this.name); }
  set(list) {
    let ch = false; for (let i = 0; i < this.cells.length; i++) { const id = list[i]?.id || null; if (id === this.ids[i]) continue; ch = true; const was = this.ids[i]; this.ids[i] = id; const c = this.cells[i], p = this.powers[id]; c.textContent = ''; toggle(c, 'full', !!id); if (p) { c.style.setProperty('--pc', p.color); toggle(c, 'bad', p.kind === 'battle'); c.append(icf(p.icon, 'bolt')); if (!was) replay(c, 'in'); } }
    if (ch) text(this.name, this.ids[0] ? this.powers[this.ids[0]].name : '');
  }
  deny(i) { replay(this.cells[i] || this.cells[0], 'no'); }
}
