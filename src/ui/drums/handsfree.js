import { SNARE, HAT, TOM, CRASH, FLOOR, KICK } from '../../drums/lanes.js';
import { look } from './checks.js';
/**
 * Steering menus with an air kit, without ever doing it by accident. The kit is asleep until both hands are held up. Awake, one clean hit is one step:
 * crash up, floor tom down, kick choose, hi-hat back, snare less, tom more. Two things at once, or many hits in a row, is drumming and never steers.
 * Choosing waits a little longer for that silence than moving does, and leaving longest: a hat pattern must not walk out of the screen.
 * Pure logic: feed frame(), hit() and tick() with a clock; `nav(dir)` is called for every step and `change()` when anything shown has changed.
 */
export const STEER = { [CRASH]: 'up', [FLOOR]: 'down', [KICK]: 'confirm', [HAT]: 'back', [SNARE]: 'alt1', [TOM]: 'alt2' };
export class HandsFree {
  constructor({ nav = () => { }, change = () => { }, hold = 650, alone = 115, choose = 200, leave = 450, sleep = 9000, minVelocity = .22, minConf = .5 } = {}) { this.o = { hold, alone, choose, leave, sleep, minVelocity, minConf }; this.nav = nav; this.change = change; this.on = false; this.awake = false; this.rise = 0; this.upSince = 0; this.quietUntil = 0; this.last = 0; this.hits = []; this.wait = null; this.down = true; this.why = ''; }
  /** Off: nothing listens. On: asleep and waiting for both hands. `keep` stays awake across a change of screen. */
  allow(on, now, { keep = false } = {}) { this.wait = null; this.quietUntil = now + 550; if (this.on === on) { if (!keep) this.#sleep(''); return; } this.on = on; if (!on) this.#sleep(''); this.rise = 0; this.upSince = 0; this.change(); }
  settle(now, ms = 550) { this.wait = null; this.quietUntil = Math.max(this.quietUntil, now + ms); }
  #sleep(why) { if (!this.awake && this.why === why) return; this.awake = false; this.why = why; this.wait = null; this.hits.length = 0; this.change(); }
  frame(f, now) {
    if (!this.on) return; const up = f.ok && look(f).up; if (!up) { if (this.upSince && now - (this.upLast || 0) > 120) { this.upSince = 0; this.down = true; this.settle(now, 450); if (this.rise) { this.rise = 0; this.change(); } } return; }
    this.upLast = now; this.upSince ||= now; if (!this.down) return; const r = Math.min(1, (now - this.upSince) / this.o.hold); if (r !== this.rise) { this.rise = r; this.change(); }
    if (r >= 1) { this.down = false; this.rise = 0; if (this.onUp?.()) { this.settle(now); this.change(); return; } this.awake = !this.awake; this.why = ''; this.last = now; this.settle(now, 450); this.hits.length = 0; this.change(); }
  }
  /** h: {lane, velocity, conf, limb}, now = arrival. */
  hit(h, now) {
    if (!this.on || !this.awake) return; this.hits.push(now); while (this.hits.length && now - this.hits[0] > 1800) this.hits.shift(); if (this.hits.length >= 7) return this.#sleep('drumming');
    if (this.wait && (h.limb !== this.wait.limb || this.wait.ms > this.o.alone)) { this.wait = null; this.blocked = now; return; } if (this.wait || now - (this.blocked || -1e9) < this.o.alone || now < this.quietUntil || this.upSince) return;
    if ((h.velocity ?? 1) < this.o.minVelocity || (h.conf ?? 1) < this.o.minConf || !(h.lane in STEER)) return; if (now - (this.stepped || -1e9) < 190) return; const dir = STEER[h.lane]; this.wait = { limb: h.limb, dir, at: now, ms: dir === 'back' ? this.o.leave : dir === 'confirm' ? this.o.choose : this.o.alone };
  }
  tick(now) { if (!this.on) return; if (this.wait && now - this.wait.at >= this.wait.ms) { const d = this.wait.dir; this.wait = null; this.stepped = this.last = now; if (d === 'confirm' || d === 'back') this.settle(now, 420); this.nav(d); } if (this.awake && now - this.last > this.o.sleep) this.#sleep('idle'); }
}
