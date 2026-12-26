import { FRETS, NAV_DIRS, NAV_OF_LANE, compile, compileAll, anyPressed, isAnalog } from './sources.js';
import { WhammyAxis, TiltTracker } from './axes.js';
import { StrumGate, EdgeLock } from './debounce.js';

const BUTTONS = ['star', 'power', 'pause'];
const CHORD_MS = 22;

/**
 * Turns one device's raw frames (or keyboard edges) into clean logical actions. All times are performance.now() ms of the physical action.
 * The sink gets: fret(lane, down, t) · strum(dir, down, t, auto) · button('star'|'power'|'pause', t) · nav(dir, down, t) · whammy(value, t, slam) · tilt(value, active, t, edge)
 */
export class DeviceRuntime {
  constructor(sink, { tiltThreshold = () => .6 } = {}) {
    this.sink = sink; this.tiltThreshold = tiltThreshold; this.mask = 0; this.map = null; this.lit = { star: false, power: false, pause: false };
    this.#reset();
  }
  #reset() {
    this.lock = new EdgeLock(5); this.gate = new StrumGate(); this.strumLevel = [false, false]; this.want = [false, false, false, false, false]; this.btn = [false, false, false]; this.navLevel = {};
    this.chordT = 0; this.chordLast = 0; this.whammy = 0; this.tilt = 0; this.tiltActive = false; this.lowAt = 0; this.axisW = null; this.axisT = null; this.axisT0 = null; this.stickPos = [0, 0]; this.stickRest = null; this.primed = false; this.stale = new Set();
  }
  /**
   * Inputs already down when we start listening (the fret that woke the pad, GREEN held to save a mapping, a key held across a window switch) stay silent until released.
   */
  #fresh(key, on) {
    if (this.primed && !this.stale.size) return on;
    if (!this.primed) { if (on) this.stale.add(key); return false; }
    if (!this.stale.has(key)) return on;
    if (!on) this.stale.delete(key); return false;
  }

  /** Install a mapping. `layout` resolves source addresses to indices of the current frame. */
  setMap(map, layout, t = 0) {
    this.release(t); this.#reset(); this.map = map; if (!map) return;
    const c = map.controls;
    this.frets = FRETS.map(k => compileAll(c[k], layout)); this.strums = [compileAll(c.strumUp, layout), compileAll(c.strumDown, layout)]; this.buttons = BUTTONS.map(k => compileAll(c[k], layout));
    this.navs = NAV_DIRS.map(d => [d, compileAll(map.nav?.[d], layout)]).filter(x => x[1].length);
    this.ownNav = !!map.ownNav;                                           // ordinary pads: A is "confirm" whatever fret it plays
    const w = compileAll(c.whammy, layout)[0], tl = compileAll(c.tilt, layout)[0];
    this.srcW = w; this.axisW = w && isAnalog(w) ? new WhammyAxis(w) : null; this.srcT = tl; this.axisT = tl && isAnalog(tl) ? new TiltTracker(tl) : null;
    this.stick = map.stick ? map.stick.map(s => compile(s, layout)) : null; if (this.stick?.some(s => !s)) this.stick = null;
    this.gate.guard = !!map.strumGuard;
  }

  frame(f, t) {
    if (!this.map) return;
    for (let l = 0; l < 5; l++) this.#fret(l, this.#fresh(l, anyPressed(this.frets[l], f, this.want[l])), t);
    for (let d = 0; d < 2; d++) if (this.strums[d].length) this.#strum(d, this.#fresh(5 + d, anyPressed(this.strums[d], f, this.strumLevel[d])), t);
    for (let k = 0; k < 3; k++) { const on = this.#fresh(7 + k, anyPressed(this.buttons[k], f, this.btn[k])); if (on !== this.btn[k]) { this.btn[k] = on; this.lit[BUTTONS[k]] = on; if (on) this.sink.button(BUTTONS[k], t); } }
    for (const [d, list] of this.navs) this.#nav(d, this.#fresh(d, anyPressed(list, f, this.navLevel[d])), t);
    this.primed = true;
    if (this.stick) this.#stick(f, t);
    if (this.axisW) this.#setWhammy(this.axisW.update(value(this.srcW, f), t), t);
    else if (this.srcW) this.#setWhammy(anyPressed([this.srcW], f, this.whammy > .5) ? 1 : 0, t);
    if (this.axisT) { const edge = this.axisT.push(value(this.srcT, f), t, this.tiltThreshold()); this.#setTilt(this.axisT.value, this.axisT.active, t, edge); }
    else if (this.srcT) { this.axisT0 ??= new TiltTracker({ rest: 0, max: 1 }); const edge = this.axisT0.push(anyPressed([this.srcT], f, this.tiltActive) ? 1 : 0, t, .6); this.#setTilt(this.axisT0.value, this.axisT0.active, t, edge); }
  }

  /** Time-based work: chatter re-sync, chord window, tilt filter. Call every poll. */
  tick(f, now) {
    if (!this.primed && f) this.frame(f, now);
    for (let l = 0; l < 5; l++) if (this.want[l] !== !!((this.mask >> l) & 1)) this.#fret(l, this.want[l], now);
    const due = this.gate.due(now); if (due) this.sink.strum(due.dir, true, due.t, false);
    if (this.chordT && now - this.chordT >= CHORD_MS) this.#chord();
    const tt = this.axisT || this.axisT0; if (tt && tt.raw !== null && now - tt.t > 6) { const edge = tt.step(now, this.axisT ? this.tiltThreshold() : .6); this.#setTilt(tt.value, tt.active, now, edge); }
    if (this.axisW && f && this.whammy > 0) this.#setWhammy(this.axisW.update(value(this.srcW, f), now), now);
  }

  /** Keyboard path: a control changed. */
  set(control, down, t) {
    const l = FRETS.indexOf(control);
    if (l >= 0) return this.#fret(l, down, t);
    if (control === 'strumUp' || control === 'strumDown') return this.#strum(control === 'strumDown' ? 1 : 0, down, t);
    const k = BUTTONS.indexOf(control);
    if (k >= 0) { if (down !== this.btn[k]) { this.btn[k] = down; this.lit[control] = down; if (down) this.sink.button(control, t); } return; }
    if (control.startsWith('nav:')) this.#nav(control.slice(4), down, t);
  }
  setWhammy(v, t) { this.#setWhammy(v, t); }

  /** Let go of everything (device lost, window blurred, mapping changed). */
  release(t) {
    this.primed = false; this.stale.clear();
    for (let l = 0; l < 5; l++) { this.want[l] = false; if (this.mask >> l & 1) { this.mask &= ~(1 << l); this.sink.fret(l, false, t); if (!this.ownNav) this.sink.nav(NAV_OF_LANE[l], false, t); } }
    for (let d = 0; d < 2; d++) if (this.strumLevel[d]) { this.strumLevel[d] = false; this.sink.strum(d ? 1 : -1, false, t, false); }
    for (const d in this.navLevel) if (this.navLevel[d]) { this.navLevel[d] = false; this.sink.nav(d, false, t); }
    for (let k = 0; k < 2; k++) if (this.stickPos[k]) { this.sink.nav((k ? ['up', 'down'] : ['left', 'right'])[this.stickPos[k] > 0 ? 1 : 0], false, t); this.stickPos[k] = 0; }
    for (let k = 0; k < 3; k++) { this.btn[k] = false; this.lit[BUTTONS[k]] = false; }
    this.chordT = 0; this.gate.recoil = null; this.gate.level = [false, false]; if (this.whammy) this.#setWhammy(0, t); if (this.tilt || this.tiltActive) this.#setTilt(0, false, t, false);
  }

  /** Strumless play: one strum per chord, dated to its last fret. */
  #chord() { this.chordT = 0; this.sink.strum(1, true, this.chordLast, true); }
  #fret(l, on, t) {
    this.want[l] = on; if (on === !!((this.mask >> l) & 1) || !this.lock.accept(l, t)) return;
    if (!on && this.chordT) this.#chord();
    this.mask ^= 1 << l; this.sink.fret(l, on, t); if (!this.ownNav) this.sink.nav(NAV_OF_LANE[l], on, t);
    if (on && this.map?.autoStrum) { this.chordT ||= t; this.chordLast = t; }
  }
  #strum(d, on, t) {
    if (on === this.strumLevel[d]) return; this.strumLevel[d] = on; const dir = d ? 1 : -1;
    if (on) { if (this.gate.press(dir, t)) this.sink.strum(dir, true, t, false); } else { this.gate.release(dir, t); this.sink.strum(dir, false, t, false); }
  }
  #nav(d, on, t) { if (on === !!this.navLevel[d]) return; this.navLevel[d] = on; this.sink.nav(d, on, t); }
  #stick(f, t) {
    this.stickRest ??= this.stick.map(s => { const v = f.a[s.idx]; return Math.abs(v) < .3 ? v : 0; });
    for (let k = 0; k < 2; k++) {
      const v = f.a[this.stick[k].idx] - this.stickRest[k], was = this.stickPos[k], p = Math.abs(v) >= (was ? .35 : .6) && Math.abs(v) <= 1.05 ? Math.sign(v) : 0; if (p === was) continue;
      const names = k ? ['up', 'down'] : ['left', 'right']; this.stickPos[k] = p;
      if (was) this.sink.nav(names[was > 0 ? 1 : 0], false, t); if (p) this.sink.nav(names[p > 0 ? 1 : 0], true, t);
    }
  }
  #setWhammy(v, t) {
    if (v < .15) { this.lowAt = t; this.slammed = false; }
    if (v === this.whammy || (Math.abs(v - this.whammy) < .01 && v > 0 && v < 1)) return;
    this.whammy = v; const slam = !this.slammed && v >= .85 && t - this.lowAt <= 130; if (slam) this.slammed = true;
    this.sink.whammy(v, t, slam);
  }
  #setTilt(v, active, t, edge) {
    if (!edge && active === this.tiltActive && Math.abs(v - this.tilt) < .02 && !(v === 0 && this.tilt)) return;
    this.tilt = v; this.tiltActive = active; this.sink.tilt(v, active, t, edge);
  }
}
const value = (s, f) => s.t === 'ba' ? f.b[s.idx] : f.a[s.idx];
