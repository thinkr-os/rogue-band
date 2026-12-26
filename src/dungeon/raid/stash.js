import { NS } from '../../core/types.js';
import { lowerBound } from '../../game/notes.js';
import { clamp } from '../../core/math.js';
import { TUNE } from './tuning.js';
import { providers, swagDrop } from './loot.js';

const RUN = { beginner: 2, easy: 3, medium: 4, hard: 5, expert: 6 };
/**
 * Things on the floor. A drop hangs on the next few free notes ({ drop: id }); hit them and it is yours, miss one and it is gone (runs of five or
 * more forgive one). What is still lying there when the song ends comes along.
 */
export class Stash {
  constructor(raid) { this.raid = raid; this.live = []; this.wait = []; this.taken = []; this.seq = 0; }
  roll(tier, source) { const { raid } = this, d = providers.drop({ tier: clamp(tier, 0, 3), source, raid, r: raid.lootRng, run: raid.run, difficulty: raid.difficulty }); return d || swagDrop(8 + tier * 6); }
  /** Throw something on the floor. */
  add(drop, source = '') { const d = { id: ++this.seq, item: drop, source, notes: [], left: 0, slip: 0, over: false }; if (!this.hang(d)) this.wait.push(d); return d; }
  hang(d) {
    const { raid } = this, s = raid.session, want = RUN[raid.difficulty] || 4, from = raid.t + 1.45, to = Math.min(raid.horizon, raid.t + 9), out = []; let last = 0;
    for (let i = Math.max(s.front, lowerBound(s.notes, from)); i < s.notes.length && s.notes[i].t < to && out.length < want; i++) { const n = s.notes[i]; if (n.leader || n.state !== NS.PENDING) continue; if (n.gem) { if (out.length < Math.min(2, want)) { out.length = 0; continue; } break; } if (n.tag) continue; if (out.length && n.t - last > 3) out.length = 0; out.push(n); last = n.t; }
    if (out.length < Math.min(want, 2)) return false; for (const n of out) { n.tag = { drop: d.id, run: d }; if (n.mates) for (const m of n.mates) m.tag = n.tag; } d.notes = out; d.left = out.length; d.slip = out.length >= 5 ? 1 : 0; d.total = out.length; this.live.push(d); this.view();
    raid.surgery.retag(out[0].t, last, raid.t); raid.emit('dropFalls', { id: d.id, drop: d.item, source: d.source, count: out.length, at: out[0].t }); return true;
  }
  beat() { for (let i = 0; i < this.wait.length; i++) if (this.hang(this.wait[i])) this.wait.splice(i--, 1); }
  hit(tag) { const d = tag.run; if (d.over) return; if (--d.left <= 0) this.grab(d); }
  miss(tag) { const d = tag.run; if (d.over) return; d.left--; if (d.slip-- > 0) { if (d.left <= 0) this.grab(d); return; } this.close(d); this.raid.say(`${d.item.name} slips away`); this.raid.emit('drop', { id: d.id, drop: d.item, grabbed: false }); this.raid.hooks.run('drop', { drop: d.item, grabbed: false }); }
  /** A note of the run was taken away by the dungeon itself. */
  forget(tag) { const d = tag.run; if (d.over) return; d.left--; d.total--; if (d.left <= 0) this.grab(d); }
  close(d) { d.over = true; this.live.splice(this.live.indexOf(d), 1); for (const n of d.notes) if (n.tag?.run === d && n.state === NS.PENDING) { n.tag = null; if (n.mates) for (const m of n.mates) m.tag = null; } this.view(); this.raid.surgery.retag(this.raid.t, this.raid.t + 9, this.raid.t); }
  grab(d) { if (this.live.includes(d)) this.close(d); d.over = true; this.give(d.item, d.source); }
  /** Straight into your hands. */
  give(item, source = '') {
    const { raid } = this, k = item.kind, s = raid.session; let kept = false;
    if (k === 'power') { if (s.done) { kept = true; } else s.bank(item.id, raid.t); } else if (k === 'swag') raid.gain(item.n, source || 'drop'); else if (k === 'cover') raid.heal(item.n, 'drop'); else if (k === 'cool') raid.addAlarm(-item.n, 'drop'); else if (k === 'guard') raid.addGuard(item.n); else if (k === 'charge') raid.charge(item.n); else if (k === 'star') s.villainy.gain(item.n, raid.t); else kept = true;
    if (kept) this.taken.push(item); raid.say(`Got ${item.name}`); raid.emit('drop', { drop: item, grabbed: true, source }); raid.hooks.run('drop', { drop: item, grabbed: true });
  }
  view() { this.raid.state.drops = this.live.map(d => ({ id: d.id, name: d.item.name, icon: d.item.icon, rarity: d.item.rarity, kind: d.item.kind, left: d.left, total: d.total })); }
  end() { for (const d of [...this.live, ...this.wait]) { d.over = true; this.give(d.item, d.source); } this.live.length = this.wait.length = 0; this.view(); }
}
