/** Gamepad API side: snapshots pads into Frames with a trustworthy timestamp for each change. */
import { isGhostPad } from './profiles.js';
const hex4 = (s) => parseInt(s, 16);
/** Chrome: "Name (STANDARD GAMEPAD Vendor: 057e Product: 2009)". Firefox: "057e-2009-Name". XInput pads carry no ids. */
export function parsePadId(id = '') {
  let m = /vendor:\s*([0-9a-f]{4})\s+product:\s*([0-9a-f]{4})/i.exec(id), name = id.replace(/\s*\([^()]*\)\s*$/, '').trim() || id;
  if (!m && (m = /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-(.*)$/i.exec(id))) name = m[3];
  const xinput = /xinput/i.test(id);
  return { name: name || 'Controller', vid: m ? hex4(m[1]) : 0, pid: m ? hex4(m[2]) : 0, xinput };
}
export const padKey = (id) => { const p = parsePadId(id); return p.vid ? `gp:${p.vid.toString(16).padStart(4, '0')}:${p.pid.toString(16).padStart(4, '0')}` : `gp:${p.xinput ? 'xinput' : id.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`; };

/** Index-addressed layout with the same interface as HidLayout. */
export class PadLayout {
  constructor(nb, na, standard) { this.nb = nb; this.na = na; this.standard = standard; this.version = 0; }
  buttonIndex(i) { return i < this.nb ? i : -1; }
  axisIndex(i) { return i < this.na ? i : -1; }
  buttonId(i) { return i; }
  axisId(i) { return i; }
  buttonLabel(i) { return this.standard ? ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide'][i] || `Button ${i}` : `Button ${i}`; }
  axisLabel(i) { return this.standard ? ['Left stick X', 'Left stick Y', 'Right stick X', 'Right stick Y'][i] || `Axis ${i}` : `Axis ${i}`; }
  isRaw() { return false; }
  isHat() { return false; }
  bitsOf() { return null; }
}

export class GamepadHub {
  /** cb: {attach(pad, index) → device, ready(device, time) first frame is in, change(device, time), lost(device, time)} */
  constructor(nav, cb) { this.nav = nav; this.cb = cb; this.slots = []; this.lastPoll = 0; this.blocked = false; this.stats = { changes: 0, stale: 0, lagSum: 0, lagMax: 0 }; }
  get count() { let n = 0; for (const s of this.slots) if (s) n++; return n; }
  poll(now) {
    let pads; try { pads = this.nav?.getGamepads?.() || []; this.blocked = false; } catch { this.blocked = true; pads = []; }   // blocked by a permissions policy
    const n = Math.max(pads.length, this.slots.length);
    for (let i = 0; i < n; i++) {
      const p = pads[i], live = p && p.connected !== false && !isGhostPad(p.id); let d = this.slots[i];
      if (d && (!live || d.padId !== p.id)) { this.slots[i] = null; this.cb.lost(d, now); d = null; }
      if (!live) continue;
      if (!d) { d = this.slots[i] = this.cb.attach(p, i); this.#copy(p, d); d.stamp = p.timestamp || 0; this.cb.ready(d, now); continue; }
      const stamp = p.timestamp || 0;
      if (this.#copy(p, d)) {
        const t = this.#time(d, stamp, now), lag = now - t; this.stats.changes++; this.stats.lagSum += lag; if (lag > this.stats.lagMax) this.stats.lagMax = lag;
        this.cb.change(d, t);
      }
      d.stamp = stamp;
    }
    this.lastPoll = now;
  }
  #copy(p, d) {
    const f = d.frame, b = p.buttons, a = p.axes; let ch = false;
    this.analog = false; const nb = Math.min(b.length, f.b.length), na = Math.min(a.length, f.a.length);
    for (let k = 0; k < nb; k++) { const x = b[k], v = Math.fround(typeof x === 'number' ? x : x.pressed && !x.value ? 1 : x.value); if (f.b[k] !== v) { f.b[k] = v; ch = true; } }
    for (let k = 0; k < na; k++) { const v = Math.fround(a[k]); if (f.a[k] !== v) { f.a[k] = v; ch = this.analog = true; } }
    return ch;
  }
  /** The browser's own sample time if it is plausible, otherwise the middle of the interval in which the change must have happened. */
  #time(d, stamp, now) {
    const prev = d.stamp;
    if (stamp > prev && stamp <= now + .5 && now - stamp < 250) {
      // On a pad whose sensors never rest the stamp belongs to the newest sample. After a slow frame a button may have changed in any sample since the last poll: take the middle.
      const late = this.analog && d.rate > 60 && stamp - prev < 60 ? Math.max(0, stamp - prev - 4) / 2 : 0; return Math.min(stamp - late, now);
    }
    this.stats.stale++; return now - Math.min(4, Math.max(0, now - this.lastPoll)) / 2;
  }
}
