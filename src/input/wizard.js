import { Emitter } from '../core/events.js';
import { FRETS, CONTROLS, CONTROL_LABELS, compile, compileAll, anyPressed, overlaps, describe } from './sources.js';
import { Baseline, PressDetector, SweepDetector, TiltDetector, levels } from './detect.js';
import { DeviceRuntime } from './runtime.js';
import { guessProfiles, deriveNav } from './profiles.js';

const HOLD_MS = 1000, HOLD_DELAY = 280;
const COPY = {
  green: ['Press the GREEN fret', 'The one nearest the headstock. Press it and let go.'],
  red: ['Press RED', 'Next one down.'], yellow: ['Press YELLOW', 'The middle one.'], blue: ['Press BLUE', 'Almost there.'], orange: ['Press ORANGE', 'The one nearest the body.'],
  strumUp: ['Strum UP once', 'Flick the bar towards your chin, one clean stroke.'], strumDown: ['Strum DOWN once', 'One clean stroke towards the floor.'],
  whammy: ['Work the whammy bar', 'Push it all the way in and let it go. Twice.'], tilt: ['Hold the guitar level', 'Your normal playing position. Keep still.'],
  star: ['Press your star power button', 'The one that unleashes Villainy when you do not want to tilt. Often SELECT or minus.'],
  power: ['Press the CTRL / Stage Power button', 'It fires stolen powers. No such button? Skip it.'], pause: ['Press PAUSE', 'Start, plus or the menu button.'],
};
const TILT_COPY = { raise: ['Now raise the neck and HOLD it', 'Headstock at the ceiling, like you mean it.'], lower: ['And back down', 'Return to your playing position.'] };

/**
 * Teaches the game an unknown controller, one control at a time. Drive it with frame()/tick() (InputManager does) and render `view` + `live`.
 * Events: 'change' (view changed) · 'caught' {control, label} · 'reject' {code, message} · 'done' {map} · 'cancel'
 *
 * States: baseline → [offer] → listen (release) … → test → done. `lost` while the device is away; it resumes by itself.
 * On the guitar itself: hold GREEN = skip / yes / save, hold RED = back / no / redo.
 */
export class MappingWizard extends Emitter {
  /** @param device manager device · opts {only: control[], settings, onSave(map), onEnd()} */
  constructor(device, { only = null, onSave, onEnd, tiltThreshold } = {}) {
    super(); this.device = device; this.only = only; this.onSave = onSave; this.onEnd = onEnd; this.tiltThreshold = tiltThreshold || (() => .6);
    this.now = 0; this.keys = device.transport === 'keyboard'; this.steps = (only || CONTROLS).filter(c => !this.keys || c !== 'tilt'); this.ended = false;
    this.live = { mask: 0, strum: 0, strumAt: -1e9, strums: 0, whammy: 0, tilt: 0, tiltActive: false, lit: {}, seen: new Set() };
    this.runtime = new DeviceRuntime({
      fret: (l, on) => { this.live.mask = on ? this.live.mask | 1 << l : this.live.mask & ~(1 << l); if (on) this.#seen(FRETS[l]); },
      strum: (d, on, t) => { if (on) { this.live.strum = d; this.live.strumAt = t; this.live.strums++; this.#seen(d > 0 ? 'strumDown' : 'strumUp'); } },
      button: (c) => this.#seen(c), nav: () => { }, whammy: (v) => { this.live.whammy = v; if (v > .5) this.#seen('whammy'); },
      tilt: (v, a) => { this.live.tilt = v; this.live.tiltActive = a; if (a) this.#seen('tilt'); },
    }, { tiltThreshold: this.tiltThreshold });
    this.hold = { action: null, progress: 0, from: null, ui: null, spent: false };
    device.layout.expandRaw?.();
    this.restart();
  }

  // ---- what the UI renders -------------------------------------------------------------------------------------------------------------
  /** Plain snapshot; a new object whenever 'change' fires. `progress`/`hold` move continuously, read them from the wizard each frame. */
  get view() { return this._view ??= this.#buildView(); }
  /** 0..1 fill for the current step (baseline, tilt hold, whammy travel). */
  progress = 0;
  /** Every raw input, for the "what is the guitar saying" strip. Undescribed HID bytes are limited to those that moved recently. */
  raw(limit = 32) {
    const { layout, frame } = this.device, b = this.base, out = { buttons: [], axes: [] }, used = this.#claimed(null);
    const tag = (src) => [...new Set(used.filter(u => overlaps(u.source, src, layout)).map(u => u.control))].join(' + ') || null;
    for (let i = 0; i < layout.nb && out.buttons.length < limit; i++) { const on = frame.b[i] >= .5; if (layout.isRaw('b', i) && !(b?.b && b.buttonOff(i, frame))) continue; out.buttons.push({ label: layout.buttonLabel(i), value: frame.b[i], on, control: tag({ t: 'b', i: layout.buttonId(i) }) }); }
    for (let i = 0; i < layout.na && out.axes.length < limit; i++) { if (layout.isRaw('a', i) && !(b?.a && b.axisOff(i, frame))) continue; out.axes.push({ label: layout.axisLabel(i), value: frame.a[i], rest: b?.a?.[i] ?? 0, control: tag({ t: 'a', i: layout.axisId(i) }) }); }
    return out;
  }
  #buildView() {
    const c = this.state === 'listen' || this.state === 'release' ? this.step : null, n = this.steps.length, p = this.#copy();
    return {
      state: this.state, deviceKey: this.device.key, deviceName: this.device.name, transport: this.device.transport, step: c, index: this.index, total: n, prompt: p[0], hint: this.message?.hint || p[1],
      error: this.message?.error ? { code: this.message.code, text: this.message.error } : null, caught: this.caughtLabel, again: !!this.detector?.repeat,
      guess: this.offered ? { id: this.offered.id, name: this.offered.name, confidence: this.offered.confidence, needsHid: this.offered.needsHid } : null,
      steps: this.steps.map((s, i) => ({ id: s, label: CONTROL_LABELS[s], status: this.controls[s] ? 'done' : this.skipped.has(s) ? 'skipped' : i === this.index && c ? 'current' : 'todo', source: this.controls[s] ? describe(this.controls[s][0], this.device.layout) : null })),
      canSkip: this.state === 'listen', canBack: this.state !== 'baseline' && (this.index > 0 || this.state === 'test'), suggestHid: this.suggestHid, missing: this.state === 'test' ? this.#missing() : [],
    };
  }
  #copy() {
    if (this.keys && (this.state === 'baseline' || this.state === 'listen' || this.state === 'release')) return this.state === 'baseline' ? ['Hands off the keys', ''] : [`Key for ${CONTROL_LABELS[this.step].toUpperCase()}`, 'Press the key you want.'];
    switch (this.state) {
      case 'baseline': return this.woke ? ['The guitar just woke up', 'Hands off for a second while it settles.'] : ['Hands off the guitar', 'Let it hang and touch nothing. I am learning what silence looks like.'];
      case 'offer': return [`Looks like: ${this.offered.name}`, 'Try the frets, strum, whammy and tilt. All correct? Hold GREEN for yes, RED for no.'];
      case 'test': return ['Play something', this.#missing().length ? `Not mapped: ${this.#missing().map(m => CONTROL_LABELS[m]).join(', ')}.` : 'Every control should light up. Hold GREEN to save, RED to start over.'];
      case 'lost': return ['The guitar went quiet', 'Switch it on or plug the dongle back in. We carry on right here.'];
      case 'done': return ['Mapped. Go be terrible.', '']; case 'cancelled': return ['Cancelled', ''];
    }
    if (this.step === 'tilt' && this.detector?.phase !== 'level') return TILT_COPY[this.detector?.phase] || COPY.tilt;
    return this.detector?.repeat ? ['Same again', 'Once more, so I can be sure.'] : COPY[this.step];
  }
  #missing() { return ['strumUp', 'strumDown', ...FRETS].filter(c => !this.controls[c]); }
  #changed() { this._view = null; this.emit('change', this.view); }

  // ---- commands ------------------------------------------------------------------------------------------------------------------------
  /** Forget everything and start from the baseline. */
  restart() {
    const old = this.device.map;
    this.controls = {}; if (this.only && old) for (const c in old.controls) if (!this.only.includes(c)) this.controls[c] = old.controls[c];
    this.alts = {}; this.skipped = new Set(); this.index = 0; this.offered = null; this.refused = new Set(); this.message = null; this.caughtLabel = null; this.suggestHid = false; this.single = null; this.woke = false; this.profile = null;
    this.live.seen.clear(); this.runtime.setMap(null); this.#baseline();
  }
  /** Skip the current control. */
  skip() { if (this.state !== 'listen') return; this.skipped.add(this.step); delete this.controls[this.step]; this.#next(); }
  /** One step back (from the live test: to the last control). */
  back() {
    if (this.state === 'baseline' || this.ended) return;
    if (this.state === 'test') this.runtime.setMap(null); else this.index = Math.max(0, this.index - 1);
    if (this.state === 'test') this.index = this.steps.length - 1;
    delete this.controls[this.steps[this.index]]; this.skipped.delete(this.steps[this.index]); this.offered = null; this.#listen();
  }
  /** Re-learn one control from the live test. */
  redo(control) { const i = this.steps.indexOf(control); if (i < 0 || this.ended) return; this.runtime.setMap(null); delete this.controls[control]; this.skipped.delete(control); this.single = control; this.index = i; this.#listen(); }
  /** "Looks right?" yes. Anything the guess could not know for certain is still asked. */
  accept() {
    if (this.state === 'test') return this.finish(); if (this.state !== 'offer') return;
    const g = this.offered; this.profile = g; const learned = { ...this.controls };
    for (const c in g.map.controls) if (!learned[c] && g.map.controls[c].length) this.controls[c] = g.map.controls[c].slice();
    // Analog ranges differ from unit to unit and unlisted devices may lack buttons: keep only what was proven or is documented.
    if (!g.exact) for (const c of ['whammy', 'tilt', 'star', 'power', 'pause']) if (!learned[c]) delete this.controls[c];
    this.runtime.setMap(null); this.index = -1; this.#next();
  }
  /** "Looks right?" no: learn by hand from here. */
  reject() { if (this.state === 'test') return this.restart(); if (this.state !== 'offer') return; this.refused.add(this.offered.id); this.offered = null; this.runtime.setMap(null); this.#listen(); }
  /** Save and leave. Works from the live test (or any time at least one fret is known). */
  finish() {
    if (this.ended || !FRETS.some(c => this.controls[c])) return false;
    this.runtime.setMap(null); const map = this.buildMap(); this.ended = true; this.state = 'done'; this.onSave?.(map); this.#changed(); this.emit('done', { map }); this.onEnd?.(); return true;
  }
  cancel() { if (this.ended) return; this.ended = true; this.runtime.setMap(null); this.state = 'cancelled'; this.#changed(); this.emit('cancel', {}); this.onEnd?.(); }
  /** For hold-to-skip buttons in the UI: setHold('skip'|'back'|'accept'|'reject'|'finish'|'restart') on pointer down, setHold(null) on release. */
  setHold(action) { this.hold.ui = action; if (!action) this.hold.spent = false; }

  // ---- device feed ---------------------------------------------------------------------------------------------------------------------
  frame(t) { this.now = Math.max(this.now, t); if (this.state === 'lost') this.#resume(); this.#work(t); }
  tick(now) { this.now = now; this.#work(now); this.#holds(now); if (this.state === 'listen') this.#nag(now); else if (this.state === 'offer' && !this.message && now - this.offerAt > 10000 && !this.live.seen.has('strumDown')) { this.message = { hint: 'Strum bar not lighting up? Hold RED and I will learn the rest by hand.' }; this.#changed(); } }
  lost() { if (this.ended || this.state === 'lost') return; this.resumeState = this.state; this.runtime.release(this.now); this.state = 'lost'; this.#changed(); }
  returned() { if (this.state === 'lost') this.#resume(); }
  #resume() { this.device.layout.expandRaw?.(); this.message = null; this.after = this.resumeState === 'baseline' ? null : this.resumeState; this.#baseline(); }

  #baseline() { this.state = 'baseline'; this.tries = 0; this.message = null; this.base = new Baseline(this.device.layout); this.detector = null; this.progress = 0; this.need = this.keys ? 200 : this.device.layout.raw ? 2600 : 900; this.#changed(); }
  #work(t) {
    const f = this.device.frame;
    if (this.state === 'offer' || this.state === 'test') { this.runtime.frame(f, t); this.runtime.tick(f, t); if (this.state === 'offer') this.#checkOffer(); return; }
    if (this.state === 'baseline') {
      // Some receivers say nothing until something happens; without a first report there is no baseline.
      if (this.device.group && !this.device.group.reports) { if (!this.message) { this.message = { hint: 'Press any fret once so I can hear the guitar.' }; this.#changed(); } return; }
      const el = this.base.add(f, t); this.progress = Math.min(1, el / this.need); if (el < this.need) return;
      if (this.tries < 2 && this.base.disturbed) { this.tries++; const n = this.tries; this.#baseline(); this.tries = n; return this.#say('moved', 'Something moved.', 'Hands completely off, just for a second.'); }
      this.base.finish(); this.guesses = this.only ? [] : guessProfiles(this.device); this.progress = 0; this.woke = false;
      const after = this.after; this.after = null; if (after === 'test') return this.#test(); if (after === 'offer' && this.offered) return this.#offer(this.offered); if (after) return this.#listen();
      const g = this.guesses[0]; if (g && g.exact && !this.refused.has(g.id)) return this.#offer(g);
      this.index = -1; return this.#next();
    }
    if (this.state !== 'listen' && this.state !== 'release') return;
    const r = this.detector.feed(f, t); if (!r) return;
    if (r.value != null) this.progress = r.value;
    switch (r.type) {
      case 'down': this.state = 'release'; this.#caught(r.source); break;
      case 'again': this.state = 'listen'; this.caughtLabel = describe(r.source, this.device.layout); this.message = null; this.#changed(); break;
      case 'differs': this.state = 'listen'; this.#say('differs', 'Those were two different things.', 'Press only that one, twice.'); break;
      case 'used': this.#usedInput(r); break;
      case 'woke': this.woke = true; this.after = 'listen'; this.#baseline(); break;
      case 'level': case 'raised': this.heardAt = t; this.#changed(); break;
      case 'done': this.#learned(r); break;
    }
  }

  #next() {
    if (this.single) { this.single = null; return this.#test(); }
    do this.index++; while (this.index < this.steps.length && (this.controls[this.steps[this.index]] || this.skipped.has(this.steps[this.index])));
    if (this.index >= this.steps.length) return this.#test();
    this.#listen();
  }
  #listen() {
    this.state = 'listen'; this.step = this.steps[this.index]; this.message = null; this.caughtLabel = null; this.progress = 0; this.heardAt = this.now;
    const l = this.device.layout, claimed = () => this.#claimed(this.step), ex = claimed().map(u => u.source);
    this.detector = this.step === 'whammy' && !this.keys ? new SweepDetector(l, this.base, ex) : this.step === 'tilt' ? new TiltDetector(l, this.base, ex) : new PressDetector(l, this.base, { used: claimed, twice: !!l.raw && this.#mostlyRaw() });
    this.#changed();
  }
  /** Descriptor-less devices are learned from raw bits, where a second press weeds out coincidences. */
  #mostlyRaw() { const l = this.device.layout; let n = 0; for (let i = 0; i < l.nb; i++) if (!l.isRaw('b', i)) n++; return n < 5; }
  #claimed(except) { const out = []; for (const c in this.controls) if (c !== except) for (const source of this.controls[c]) out.push({ control: c, source }); return out; }
  #caught(src) { this.caughtLabel = describe(src, this.device.layout); this.message = null; this.#changed(); this.emit('caught', { control: this.step, label: this.caughtLabel }); }
  #say(code, error, hint) { this.message = { code, error, hint }; this.#changed(); this.emit('reject', { code, message: error }); }

  #learned(r) {
    const c = this.step; this.controls[c] = [r.source]; this.alts[c] = r.all || [r.source];
    if (this.state !== 'release') this.#caught(r.source);
    const strums = [...(this.controls.strumUp || []), ...(this.controls.strumDown || [])]; if (strums.length > 1) levels(strums);
    levels(FRETS.flatMap(k => this.controls[k] || []));
    if (!this.single && !this.only && this.#offerFromLearned()) return;
    this.#next();
  }
  /** The input belongs to another control. If that control was learned from an ambiguous press (two frets at once), give it its other candidate. */
  #usedInput(r) {
    const o = r.control, mine = (r.sources || []).find(s => this.controls[o]?.some(x => overlaps(x, s, this.device.layout)));
    const spare = (this.alts[o] || []).find(s => !(r.sources || []).some(x => overlaps(x, s, this.device.layout)) && !this.#claimed(o).some(u => overlaps(u.source, s, this.device.layout)));
    if (mine && spare && FRETS.includes(o) && FRETS.includes(this.step)) { this.controls[o] = [spare]; this.alts[o] = [spare]; return this.#learned({ source: mine, all: [mine] }); }
    const L = CONTROL_LABELS[o]?.toUpperCase();
    this.#say('used', `That is ${L}, already taken.`, o === 'green' ? 'Keep holding GREEN to skip this one.' : o === 'red' ? 'Keep holding RED to go back a step.' : `Show me ${CONTROL_LABELS[this.step].toLowerCase()}.`);
  }

  // ---- guesses -------------------------------------------------------------------------------------------------------------------------
  /** After three frets, a known layout that agrees on all of them can fill in the rest. */
  #offerFromLearned() {
    if (this.profile || !['green', 'red', 'yellow'].every(c => this.controls[c]) || this.controls.blue) return false;
    const l = this.device.layout, agrees = (g) => ['green', 'red', 'yellow'].every(c => g.map.controls[c]?.some(s => overlaps(s, this.controls[c][0], l) && s.t === this.controls[c][0].t));
    const g = this.guesses.find(x => !this.refused.has(x.id) && x.kind === 'guitar' && x.map.controls.strumDown?.length && agrees(x) && x.map.controls.strumDown.every(s => compile(s, l)));
    if (!g) return false; this.index++; this.#offer(g); return true;
  }
  #offer(g) { this.offered = g; this.offerAt = this.now; this.state = 'offer'; this.message = null; this.live.seen.clear(); this.hold.spent = true; this.live.mask = 0; this.runtime.setMap(g.map, this.device.layout, this.now); this.runtime.frame(this.device.frame, this.now); this.#changed(); }
  /** Playing every fret and both strums through the guess proves it; no need to ask. */
  #checkOffer() { const s = this.live.seen; if (this.live.mask === 0 && [...FRETS, 'strumUp', 'strumDown'].every(c => s.has(c))) this.accept(); }

  // ---- live test and result ------------------------------------------------------------------------------------------------------------
  #test() { this.state = 'test'; this.offered = null; this.detector = null; this.message = null; this.caughtLabel = null; this.live.seen.clear(); this.live.strums = 0; this.hold.spent = true; this.runtime.setMap(this.buildMap(), this.device.layout, this.now); this.runtime.frame(this.device.frame, this.now); this.#changed(); }
  buildMap() {
    const d = this.device, g = this.profile, controls = {}; for (const c of CONTROLS) if (this.controls[c]) controls[c] = this.controls[c].map(s => ({ ...s }));
    const old = this.only ? d.map : null, map = { v: 1, name: d.name, profile: g ? g.id : 'custom', kind: 'guitar', savedAt: Date.now(), controls, ...(g?.map.nav || old?.nav ? { nav: structuredClone(g?.map.nav || old.nav) } : {}), ...(g?.map.stick || old?.stick ? { stick: g?.map.stick || old.stick } : {}) };
    // Frets but no strum bar: an ordinary gamepad. Pressing a fret plays the note.
    if (!controls.strumUp && !controls.strumDown) { map.autoStrum = true; map.kind = 'pad'; }
    if (this.runtime.gate?.guard) map.strumGuard = true;
    return d.transport === 'keyboard' ? map : deriveNav(map, d);
  }
  #seen(c) { const n = this.live.seen.size; this.live.seen.add(c); if (this.live.seen.size !== n) this.#changed(); }

  // ---- hold gestures and hints ---------------------------------------------------------------------------------------------------------
  #holds(now) {
    const h = this.hold; let action = h.ui;
    if (!action && this.state !== 'baseline' && this.state !== 'lost' && !this.ended) {
      const f = this.device.frame, l = this.device.layout, testing = this.state === 'offer' || this.state === 'test', src = testing ? this.runtime.map?.controls : this.controls;
      const on = (c) => src?.[c] && (testing || this.step !== c) && anyPressed(compileAll(src[c], l), f, true);
      const g = on('green'), r = on('red'), others = FRETS.slice(2).some(on), playing = testing && (this.live.whammy > .1 || now - this.live.strumAt < 1200);
      if (g !== r && !others && !playing) action = g ? (this.state === 'offer' ? 'accept' : this.state === 'test' ? 'finish' : 'skip') : (this.state === 'offer' ? 'reject' : this.state === 'test' ? 'restart' : 'back');
      if (!g && !r) h.spent = false;
      if (this.state === 'release') action = null;
    }
    if (!action || h.spent) { h.action = null; h.progress = 0; h.from = null; return; }
    if (h.action !== action) { h.action = action; h.from = now; } h.progress = Math.max(0, Math.min(1, (now - h.from - HOLD_DELAY) / HOLD_MS));
    if (h.progress >= 1) { h.spent = true; h.action = null; h.progress = 0; this[action](); }
  }
  /** Nothing heard for a while: say something useful. */
  #nag(now) {
    if (now - this.heardAt < 9000 || this.message) return; const first = !Object.keys(this.controls).length;
    if (first) { this.suggestHid = this.device.transport === 'gamepad'; this.message = { hint: this.suggestHid ? 'Hearing nothing. Is the guitar switched on? If it is, this browser may be hiding its buttons: try Direct USB mode.' : 'Hearing nothing. Is the guitar switched on and paired with its dongle?' }; }
    else this.message = { hint: this.step === 'tilt' ? 'No tilt sensor found yet. Raise the neck higher, or hold GREEN to skip.' : 'Still listening. If your guitar has no such control, hold GREEN to skip.' };
    this.#changed();
  }
}
