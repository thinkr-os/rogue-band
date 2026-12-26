import { h, text, css, toggle, replay } from '../core/dom.js';
import { icf } from '../screens/common.js';
/**
 * What is running on a player right now: their own powers, sabotages on them with the way out spelled large, and sabotages still in the air.
 * Rows are pooled and never reordered while they live, so nothing jumps under the player's eyes.
 */
export const HOW = { brokenString: (fx) => `Hammer ${['green', 'red', 'yellow', 'blue', 'orange'][fx.lane] || 'it'} to fix`, pileOn: () => 'Play the big chords', whammyBomb: () => 'Pump the whammy', ampFire: () => 'Hits beat it down', blackout: () => 'Perfects bring light back', laneSwap: () => '12 in a row fixes it', stageFright: () => '14 in a row calms you', rustyStrings: () => 'Strum everything', venomLeak: () => 'Perfects plug the hole', earthquake: () => 'Hit every downbeat', difficultyUp: () => 'Keep up. It pays', tinnitus: () => 'Play by eye' };
/** A singer's guard in a fight: how many charges, how far the next one is, and what to do when something is coming. Everybody else plays block notes. */
export class Guard {
  constructor(press) { this.press = press; this.ic = h('span.hx-ic', null, icf('shield', 'bolt')); this.name = h('b.nowrap', null, 'Guard'); this.how = h('span.nowrap'); this.bar = h('i'); this.left = h('b.hx-left.sten'); this.el = h('div.hx.hguard', null, this.ic, h('div.hx-t', null, this.name, this.how, h('u', null, this.bar)), this.left); }
  set(s) {
    const g = s.state.guard; this.el.hidden = !g; if (!g) return; const due = (s.link?.threat?.(s) ?? Infinity) < Infinity, now = due && g.n > 0 && !g.up;
    toggle(this.el, 'now', now); toggle(this.el, 'up', g.up); toggle(this.el, 'none', !g.n && !g.up); text(this.name, g.up ? 'Shield up' : now ? 'Block it!' : 'Guard'); text(this.how, now ? this.press : g.up ? 'It holds one attack' : g.n >= g.max ? 'Full' : g.n ? 'Play clean for another' : 'Play clean to earn one'); text(this.left, g.n);
    css(this.bar, 'transform', `scaleX(${(g.n >= g.max ? 1 : Math.round(g.fill * 100) / 100).toFixed(2)})`);
  }
}
export class Status {
  constructor(powers, { rows = 4, filter } = {}) { this.powers = powers; this.filter = filter; this.rows = Array.from({ length: rows }, () => { const r = { ic: h('span.hx-ic'), name: h('b.nowrap'), how: h('span.nowrap'), left: h('b.hx-left.sten'), bar: h('i'), key: null }; r.el = h('div.hx', { hidden: true }, r.ic, h('div.hx-t', null, r.name, r.how, h('u', null, r.bar)), r.left); return r; }); this.el = h('div.hxs', null, this.rows.map(r => r.el)); this.keys = new Set(); }
  take(key, id, bad, air) { let r = this.rows.find(x => x.key === key); if (r) return r; r = this.rows.find(x => !x.key); if (!r) return null; const p = this.powers[id]; r.key = key; r.ic.textContent = ''; r.ic.append(icf(p?.icon || id, 'bolt')); text(r.name, p?.name || id); toggle(r.el, 'bad', bad); toggle(r.el, 'air', air); r.el.style.setProperty('--pc', p?.color || '#efe6d2'); r.el.hidden = false; replay(r.el, 'in'); return r; }
  /** active: session.state.active. incoming: sabotages in the air towards `player` (battle). */
  set(active, incoming, player, t, guard = null) {
    const seen = this.keys; seen.clear();
    if (incoming) for (const x of incoming) { if (x.to !== player) continue; const k = 'air' + x.id + x.eta; seen.add(k); const r = this.take(k, x.id, true, true); if (!r) continue; text(r.how, guard?.up ? 'Shield is up' : x.guard ? 'Hit the shield chord' : guard?.n ? 'Block it!' : 'Incoming'); css(r.bar, 'transform', `scaleX(${Math.max(0, Math.min(1, (x.eta - t) / Math.max(.1, x.eta - x.t))).toFixed(2)})`); text(r.left, ''); }
    for (const fx of active) {
      if (this.filter && !this.filter(fx)) continue; seen.add(fx.id); const r = this.take(fx.id, fx.id, !!fx.bad, false); if (!r) continue;
      css(r.bar, 'transform', `scaleX(${(Math.round(fx.remaining / (fx.total || 1) * 200) / 200).toFixed(3)})`); text(r.how, fx.bad ? HOW[fx.id]?.(fx) || '' : fx.charges ? `${fx.charges} left` : ''); text(r.left, fx.bad && fx.hpMax ? Math.max(0, Math.ceil(fx.hp)) : Math.ceil(fx.remaining));
    }
    for (const r of this.rows) if (r.key && !seen.has(r.key)) { r.key = null; r.el.hidden = true; r.el.classList.remove('in'); }
  }
  clear() { for (const r of this.rows) { r.key = null; r.el.hidden = true; } }
}
