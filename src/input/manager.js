import { MAC } from '../core/machine.js';
import { Emitter } from '../core/events.js';
import { settings as coreSettings } from '../core/settings.js';
import { GamepadHub, PadLayout, parsePadId, padKey } from './gamepad.js';
import { HidHub } from './hid.js';
import { KeyboardHub, KeyLayout, KeyWhammy, KEYBOARD_PRESETS, keyLabel } from './keyboard.js';
import { DeviceRuntime } from './runtime.js';
import { MappingWizard } from './wizard.js';
import { Ticker } from './ticker.js';
import { DoubleWatch, WARNINGS } from './doubles.js';
import { RawLog, diagnostics } from './diagnostics.js';
import { guessProfiles, knownName } from './profiles.js';
import { FRETS, compileAll } from './sources.js';

const DUP_MS = 25, REPEAT_DELAY = 380;
/** Sure enough to play without asking: the exact USB ids, or an Xbox pad whose "right stick" rests hard over because it is really a whammy bar. */
const certain = (g) => !!g && (g.exact || (g.kind === 'guitar' && g.confidence >= .8));
const DIRS = new Set(['up', 'down', 'left', 'right']);

/**
 * Everything the player can hit, as InputEvents (see core/types.js).
 * Extra fields on events: strum.auto (made from a fret press, no strum bar) · whammy.slam (fast full push) · star.via ('tilt'|'button') · nav.repeat (held direction) · every event has `device`.
 * Extra events: 'devices' (views) · 'device' {type:'connected'|'lost'|'returned'|'mapped', device} · 'lost' {device, player, reason:'unplugged'|'asleep', inUse} · 'warning' {id, title, text}
 */
export class InputManager extends Emitter {
  held = [0, 0]; whammy = [0, 0]; tilt = [0, 0]; tiltActive = [false, false];
  /** @type {{key:string,name:string,transport:'gamepad'|'hid'|'keyboard',player:number,mapped:boolean,connected:boolean,kind:string,asleep:boolean,shadowOf:string|null,needsMapping:boolean,guess:object|null}[]} */
  devices = [];
  warnings = []; playerCount = 1; wizard = null;
  #all = []; #last = new Map(); #repeat = [null, null]; #mode = 'menu'; #house = 0; #order = 0; #shift = 0; #keyWhammy = new Map(); #typist = null; #started = false; #idle = 0; #keyAt = -1e9; #offs = [];

  constructor(env = {}) {
    super();
    const g = globalThis; this.env = { navigator: env.navigator ?? g.navigator, window: env.window ?? (typeof window !== 'undefined' ? window : null), settings: env.settings ?? coreSettings, now: env.now ?? (() => performance.now()), ticker: env.ticker !== false };
    this.settings = this.env.settings; this.log = new RawLog(); this.doubles = new DoubleWatch();
    this.pads = new GamepadHub(this.env.navigator, { attach: (p) => this.#attachPad(p), ready: (d, t) => this.#ready(d, t), change: (d, t) => this.#change(d, t), lost: (d, t) => this.#lost(d, t, 'unplugged') });
    this.hid = new HidHub(this.env.navigator?.hid, { attach: (gr) => this.#attachHid(gr), change: (d, t) => this.#change(d, t), lost: (d, t) => this.#lost(d, t, 'unplugged'), busy: () => this.#warn('hid-busy') }, () => this.#idle || this.env.now(), this.env.now);
    this.keys = new KeyboardHub(this.env.window, (c) => !!this.drumKeys?.owns(c) || this.#boards().some(b => b.codes.has(c)), this.env.now); this.keys.on('key', (e) => this.#key(e));
    this.ticker = this.env.ticker ? new Ticker((n) => this.poll(n)) : null;
    this.kb = [this.#makeBoard('keyboard', 'Keyboard'), this.#makeBoard('keyboard2', 'Keyboard (player 2)')]; this.#loadBoards(); this.#refresh();
  }

  // ---- lifecycle -----------------------------------------------------------------------------------------------------------------------
  start() {
    if (this.#started) return this; this.#started = true; this.keys.start(); this.ticker?.start(); const w = this.env.window;
    const on = (t, type, fn) => { t?.addEventListener?.(type, fn); this.#offs.push(() => t?.removeEventListener?.(type, fn)); };
    on(w, 'gamepadconnected', () => this.poll(this.env.now())); on(w?.document, 'visibilitychange', () => { if (w.document.hidden) this.releaseAll(); });
    this.hid.start().catch(e => console.warn('[input] WebHID', e)); return this;
  }
  stop() { this.#started = false; this.ticker?.stop(); this.keys.stop(); this.hid.stop(); this.releaseAll(); for (const f of this.#offs.splice(0)) f(); }
  /** Runs by itself every ~2 ms. Calling it once at the start of a frame as well shaves the last bit of latency. */
  poll(now = this.env.now()) {
    this.pads.poll(now);
    for (const d of this.#all) { if (!d.connected || d.transport === 'keyboard') continue; if (this.wizard?.device === d) this.wizard.tick(now); else if (!d.shadowOf) d.runtime.tick(d.frame, now); }
    if (this.wizard?.keys) this.wizard.tick(now);
    for (const b of this.kb) { b.runtime.tick(null, now); const v = this.#keyWhammy.get(b)?.step(now); if (v != null) b.runtime.setWhammy(v, now); }
    if (this.#mode === 'menu') this.#repeats(now);
    if (now - this.#house > 500) this.#housekeeping(now);
    this.#idle = this.env.now();
  }
  releaseAll() { const t = this.env.now(); for (const d of this.#all) d.runtime.release(t); this.keys.releaseAll(); this.#repeat = [null, null]; }
  /** 'menu': held directions repeat. 'play': they do not, and rapid strumming never turns into menu scrolling. */
  setMode(m) { this.#mode = m; this.#repeat = [null, null]; }

  // ---- players -------------------------------------------------------------------------------------------------------------------------
  /** 1 = every device plays for player 0. 2 = devices are shared out, most recently used guitars first. */
  setPlayerCount(n) { this.playerCount = n === 2 ? 2 : 1; this.releaseAll(); this.#loadBoards(); this.#assign(); this.#refresh(); }
  /** Pin a device to player 0 or 1 (null = automatic again). */
  assign(key, player) { const d = this.#find(key); if (!d) return; d.runtime.release(this.env.now()); d.pinned = player; this.#assign(); this.#refresh(); }
  #assign() {
    const pads = this.#all.filter(d => d.connected && !d.shadowOf && d.transport !== 'keyboard'), was = this.#all.map(d => d.player);
    if (this.playerCount === 1) for (const d of this.#all) d.player = 0;
    else {
      pads.sort((a, b) => (b.pinned != null) - (a.pinned != null) || (b.lastUsed > 0) - (a.lastUsed > 0) || (b.kind === 'guitar') - (a.kind === 'guitar') || a.order - b.order); const free = [0, 1];
      for (const d of pads) { d.player = d.pinned ?? free[0] ?? -1; const i = free.indexOf(d.player); if (i >= 0) free.splice(i, 1); }
      this.kb[0].player = this.kb[0].pinned ?? (pads.length === 1 ? free[0] ?? 1 : 0); this.kb[1].player = this.kb[1].pinned ?? 1;
    }
    if (this.kb && this.#split() !== this.splitWas) this.#loadBoards();
    this.#all.forEach((d, i) => { if (d.player !== was[i]) for (const p of [0, 1]) this.#syncMask(p, this.env.now(), d); });
  }

  // ---- devices -------------------------------------------------------------------------------------------------------------------------
  #find(key) { return this.#all.find(d => d.key === key); }
  allDevices() { return this.#all; }
  #make(o) { const d = { mapped: false, map: null, guess: null, guesses: [], connected: true, player: 0, pinned: null, lastUsed: 0, lastChange: 0, changes: 0, rate: 0, steady: 0, asleep: false, shadowOf: null, kind: 'guitar', order: ++this.#order, mapping: null, ...o }; d.runtime = new DeviceRuntime(this.#sink(d), { tiltThreshold: () => this.settings.get('tiltThreshold') ?? .6 }); this.#all.push(d); return d; }
  #unique(base) { for (let n = 1; ; n++) { const k = n > 1 ? `${base}#${n}` : base, d = this.#find(k); if (!d || !d.connected) return k; } }
  #attachPad(p) {
    const id = parsePadId(p.id), base = padKey(p.id), key = this.#unique(base), old = this.#find(key), nb = p.buttons.length, na = p.axes.length;
    const d = old || this.#make({ key, base, transport: 'gamepad' }); d.returning = !!old;
    Object.assign(d, { name: knownName(id.vid, id.pid) || id.name, vid: id.vid, pid: id.pid, xinput: id.xinput, padId: p.id, mapping: p.mapping || '', layout: new PadLayout(nb, na, p.mapping === 'standard'), frame: { b: new Float32Array(nb), a: new Float32Array(na) }, connected: true, asleep: false }); return d;
  }
  #attachHid(g) {
    const old = this.#find(g.key), d = old || this.#make({ key: g.key, base: g.base, transport: 'hid' }); d.returning = !!old;
    Object.assign(d, { name: g.name, vid: g.vid, pid: g.pid, group: g, layout: g.layout, frame: g.layout.frame, connected: true, asleep: false }); this.#ready(d, this.env.now()); return d;
  }
  #ready(d, t) {
    d.lastChange = t; this.#applyMap(d, t); if (/steam/i.test(d.padId || '') || d.vid === 0x28de) this.#warn('steam-virtual');
    this.#physicalTwins(); this.#assign(); this.ticker?.setFast(true); this.#refresh();
    if (this.wizard?.device === d) this.wizard.returned(); else d.runtime.frame(d.frame, t);
    this.log.frame(d, t); this.log.add(t, `${d.key} ${d.returning ? 'returned' : 'connected'}`); this.emit('device', { type: d.returning ? 'returned' : 'connected', device: this.#view(d) });
  }
  /** The player's own mapping if there is one that still fits, otherwise the best guess so the menus already work. */
  #applyMap(d, t) {
    const maps = this.settings.get('deviceMaps') || {}, saved = maps[d.key] || maps[d.base]; d.guesses = guessProfiles(d); d.guess = d.guesses[0] || null;
    const fits = saved?.controls && FRETS.some(c => compileAll(saved.controls[c], d.layout).length); d.mapped = !!fits; d.map = fits ? saved : d.guess?.map || null; d.kind = d.map?.kind || 'guitar';
    this.#nameIt(d); d.runtime.setMap(d.map, d.layout, t); if (!d.mapped && d.guess?.needsHid && !this.#all.some(o => o.transport === 'hid' && o.connected && o.vid === d.vid)) this.#warn('needs-hid');
  }
  #nameIt(d) { if (d.xinput && d.guess?.kind === 'guitar' && certain(d.guess)) d.name = 'Guitar'; }
  /** A dongle can be plugged in before its guitar is awake and reads all zeros until then. Look again once there is something to see. */
  #lookAgain(d, t) {
    const g = guessProfiles(d), best = g[0]; if (!best || best.confidence <= (d.guess?.confidence ?? 0)) return; const same = best.id === d.guess?.id; d.guesses = g; d.guess = best;
    if (same) this.#nameIt(d); else this.#applyMap(d, t); this.#refresh();
  }
  /** The same USB ids on both APIs are one guitar: keep the one the player mapped, else the direct connection. */
  #physicalTwins() {
    for (const h of this.#all) {
      if (h.transport !== 'hid' || !h.connected) continue;
      for (const p of this.#all) if (p.transport === 'gamepad' && p.connected && p.vid && p.vid === h.vid && p.pid === h.pid) { const [win, lose] = p.mapped && !h.mapped ? [p, h] : h.map ? [h, p] : [p, h]; this.#shadow(lose, win); }
    }
  }
  #shadow(lose, win) { if (lose.shadowOf === win.key) return; win.shadowOf = null; lose.runtime.release(this.env.now()); lose.shadowOf = win.key; this.#assign(); this.#refresh(); }
  #lost(d, t, reason) {
    if (reason === 'asleep') d.asleep = true; else d.connected = false;
    d.runtime.release(t); for (const o of this.#all) if (o.shadowOf === d.key) o.shadowOf = null; this.doubles.forget(d.key);
    if (this.wizard?.device === d) this.wizard.lost(); const inUse = !d.shadowOf && d.lastUsed > 0 && t - d.lastUsed < 20000; if (!d.connected) d.shadowOf = null;
    this.#assign(); this.#refresh(); const device = this.#view(d); this.log.add(t, `${d.key} lost (${reason})`);
    this.emit('device', { type: 'lost', device }); this.emit('lost', { device, player: Math.max(0, d.player), reason, inUse });
  }
  #change(d, t) {
    d.changes++; d.lastChange = t; this.log.frame(d, t);
    if (d.asleep) { d.asleep = false; d.steady = 0; this.#refresh(); this.emit('device', { type: 'returned', device: this.#view(d) }); }
    if (this.wizard?.device === d) this.wizard.frame(t); else if (!d.shadowOf) d.runtime.frame(d.frame, t);
  }
  #housekeeping(now) {
    const dt = (now - this.#house) / 1000; this.#house = now; if (this.keys.down.size) this.#keyAt = now;
    this.ticker?.setFast(!!(this.pads.count || this.hid.count || this.wizard || now - this.#keyAt < 3000)); if (dt > 5) return;                                     // first run, or the tab was asleep
    for (const d of this.#all) {
      if (!d.connected || d.transport === 'keyboard') continue; if (d.transport === 'gamepad' && !d.mapped && !certain(d.guess) && this.wizard?.device !== d) this.#lookAgain(d, now); const n = d.group ? d.group.reports : d.changes, r = (n - (d.seenN ?? n)) / dt; d.seenN = n; d.rate = r;
      const lastSign = d.group ? d.group.lastReport || d.group.openedAt : d.lastChange;
      // A tilt sensor never sits perfectly still, so a guitar that used to chatter and then goes silent has switched itself off.
      if (r > 8) d.steady = Math.min(20, d.steady + 1); else if (d.steady >= 10 && !d.asleep && now - lastSign > 2500) this.#lost(d, now, 'asleep');
      if (d.group) { if (!d.group.reports) { const age = now - d.group.openedAt; if (age > 1500 && !d.group.woken) this.hid.wake(d.group); if (age > 4000) this.#warn('hid-silent'); } else this.dismissWarning('hid-silent'); }
    }
  }
  #view(d) { return { key: d.key, name: d.name, transport: d.transport, player: d.player, mapped: d.mapped, connected: d.connected, kind: d.kind, asleep: d.asleep, shadowOf: d.shadowOf, needsMapping: d.connected && !d.mapped && !d.shadowOf && d.transport !== 'keyboard' && !certain(d.guess), guess: d.guess ? { id: d.guess.id, name: d.guess.name, confidence: d.guess.confidence, needsHid: d.guess.needsHid } : null, choices: d.guesses.map(g => ({ id: g.id, name: g.name, kind: g.kind })) }; }
  #refresh() { this.devices = this.#all.filter(d => d.transport !== 'keyboard' || d !== this.kb?.[1] || this.#split()).map(d => this.#view(d)); this.emit('devices', this.devices); }
  #warn(id) { if (this.warnings.some(w => w.id === id)) return; const w = { id, title: WARNINGS[id][0], text: WARNINGS[id][1] }; this.warnings = [...this.warnings, w]; this.emit('warning', w); }
  dismissWarning(id) { if (this.warnings.some(w => w.id === id)) { this.warnings = this.warnings.filter(w => w.id !== id); this.emit('warnings', this.warnings); } }

  /** One line for the title screen: what is connected and what the player should do. action: null|'press'|'map'|'hid'|'wake' */
  status() {
    const pads = this.devices.filter(d => d.transport !== 'keyboard' && !d.shadowOf), sure = (x) => (x.asleep ? 0 : 8) + (x.mapped ? 4 : x.needsMapping ? 0 : 3) + (x.kind === 'guitar' ? 1 : 0), live = pads.filter(d => d.connected).sort((a, b) => sure(b) - sure(a)), d = live[0];
    if (!d) { const p = this.pendingHid[0]; return p ? { state: 'reconnect', action: 'hid', deviceKey: p.key, text: `${p.name} needs your OK again. Reconnect it.` } : { state: 'none', action: 'press', deviceKey: null, text: 'Switch the guitar on and press any fret.' }; }
    if (d.asleep) return { state: 'asleep', action: 'wake', deviceKey: d.key, text: `${d.name} is asleep. Press any fret.` };
    if (d.needsMapping) return { state: 'unmapped', action: 'map', deviceKey: d.key, text: `${d.name} found. Teach me its buttons.` };
    return { state: 'ready', action: null, deviceKey: d.key, text: `${d.name} ready.` };
  }

  // ---- mapping -------------------------------------------------------------------------------------------------------------------------
  /** Start learning a device. opts.only = ['tilt', ...] relearns just those. While it runs that device sends no InputEvents. */
  beginMapping(deviceKey, { only = null } = {}) {
    const d = this.#find(deviceKey) || this.#all.find(x => x.connected && x.transport !== 'keyboard' && !x.shadowOf); if (!d) return null; this.wizard?.cancel();
    d.runtime.release(this.env.now()); this.ticker?.setFast(true); const keys = d.transport === 'keyboard'; this.keys.grab = keys;
    const w = this.wizard = new MappingWizard(d, {
      only, tiltThreshold: () => this.settings.get('tiltThreshold') ?? .6, onSave: (map) => this.saveMap(d.key, map),
      onEnd: () => { if (this.wizard === w) { this.wizard = null; this.keys.grab = false; if (keys) this.#loadBoards(); else if (d.connected) this.#applyMap(d, this.env.now()); this.#physicalTwins(); this.#refresh(); } },
    });
    w.now = this.env.now(); if (!d.connected) w.lost(); return w;
  }
  saveMap(key, map) {
    const d = this.#find(key), id = d?.transport === 'keyboard' ? this.#boardId(d) : key, maps = { ...(this.settings.get('deviceMaps') || {}), [id]: map }; if (d && d.transport !== 'keyboard' && !maps[d.base]) maps[d.base] = map; this.settings.set('deviceMaps', maps);
    if (d) { if (d.transport === 'keyboard') this.#loadBoards(); else if (d.connected) this.#applyMap(d, this.env.now()); this.#physicalTwins(); this.#refresh(); this.emit('device', { type: 'mapped', device: this.#view(d) }); }
  }
  /** Accept one of `device.choices` without the wizard (e.g. 'xinput-guitar' or 'pad'). */
  setLayout(key, profileId) { const d = this.#find(key), g = d?.guesses.find(x => x.id === profileId); if (!g) return false; this.saveMap(key, { ...g.map, savedAt: Date.now() }); return true; }
  forget(key) { const d = this.#find(key), maps = { ...(this.settings.get('deviceMaps') || {}) }; delete maps[key]; if (d) { delete maps[d.base]; delete maps[this.#boardId(d)]; } this.settings.set('deviceMaps', maps); if (d?.transport === 'keyboard') this.#loadBoards(); else if (d?.connected) this.#applyMap(d, this.env.now()); this.#refresh(); }

  /** Direct USB mode. Needs a user gesture. {all:true} lists every HID device, {key} re-allows a known one. Resolves to a device view or null if the picker was closed. */
  async requestHid({ all = false, key = null } = {}) { const p = key && /^hid:([0-9a-f]{4}):([0-9a-f]{4})/.exec(key), keys = await this.hid.request({ all, ids: p ? [{ vendorId: parseInt(p[1], 16), productId: parseInt(p[2], 16) }] : null }); if (keys.length) this.dismissWarning('needs-hid'); return this.devices.find(d => d.key === keys[0]) || null; }
  /** Guitars mapped over Direct USB that the browser wants permission for again (it forgets devices without a serial number). */
  get pendingHid() { if (!this.hid.supported) return []; const maps = this.settings.get('deviceMaps') || {}; return Object.keys(maps).filter(k => k.startsWith('hid:') && !k.includes('#') && !this.#all.some(d => d.base === k && d.connected)).map(key => ({ key, name: maps[key].name || 'Guitar' })); }

  /** Live raw values for debugging screens. */
  rawState(deviceKey) {
    const d = this.#find(deviceKey); if (!d) return null; const l = d.layout, f = d.frame;
    return { key: d.key, name: d.name, transport: d.transport, buttons: Array.from(f.b.subarray(0, l.nb)), axes: Array.from(f.a.subarray(0, l.na)), buttonLabels: Array.from({ length: l.nb }, (_, i) => l.buttonLabel(i)), axisLabels: Array.from({ length: l.na }, (_, i) => l.axisLabel(i)), reports: l.hex?.() || [], lastChange: d.lastChange, rate: d.rate, controls: { mask: d.runtime.mask, strum: d.runtime.strumLevel.slice(), whammy: d.runtime.whammy, tilt: d.runtime.tilt, tiltActive: d.runtime.tiltActive, ...d.runtime.lit } };
  }
  /** Everything about the connected hardware as text, for the "copy report" button. */
  diagnostics() { return diagnostics(this); }

  // ---- keyboard ------------------------------------------------------------------------------------------------------------------------
  #makeBoard(key, name) { const layout = new KeyLayout(); return this.#make({ key, base: key, name, transport: 'keyboard', layout, frame: layout.frame, vid: 0, pid: 0, mapped: true, player: key === 'keyboard' ? 0 : 1, codes: new Map(), counts: new Map() }); }
  #split() { return this.playerCount === 2 && !this.#all.some(d => d.connected && !d.shadowOf && d.transport !== 'keyboard'); }
  #boards() { return this.#split() ? this.kb : this.kb.slice(0, 1); }
  #boardId(d) { return d === this.kb[1] ? 'keyboard2' : this.#split() ? 'keyboard:duo' : 'keyboard'; }
  #loadBoards() {
    const maps = this.settings.get('deviceMaps') || {}, split = this.#split(); this.splitWas = split;
    this.kb.forEach((b, n) => {
      const m = maps[this.#boardId(b)] || (n ? KEYBOARD_PRESETS.duo2 : split ? KEYBOARD_PRESETS.duo1 : KEYBOARD_PRESETS.solo); b.map = m; b.codes.clear(); b.counts.clear(); b.runtime.setMap({ ...m, controls: {}, nav: {} }, b.layout, this.env.now());
      const add = (name, list) => { for (const s of list || []) { const l = b.codes.get(s.i) || []; l.push(name); b.codes.set(s.i, l); } };
      for (const c in m.controls) add(c, m.controls[c]); for (const d in m.nav || KEYBOARD_PRESETS.solo.nav) add('nav:' + d, (m.nav || KEYBOARD_PRESETS.solo.nav)[d]);
    });
  }
  /** While somebody drums on the keyboard its keys are pads (DrumKeys of src/game/drums/keys.js); null gives them back. */
  drumKeys = null;
  #key({ code, down, time }) {
    this.#keyAt = time; this.ticker?.setFast(true);
    if (this.wizard?.keys) { if (code === 'Escape') { if (down) this.wizard.cancel(); return; } const d = this.wizard.device, i = d.layout.buttonIndex(code); d.frame.b[i] = down ? 1 : 0; this.wizard.frame(time); return; }
    if (down) { this.#shift = code.startsWith('Shift') ? this.#shift + 1 : 0; if (this.#shift === 3 && !MAC) this.#warn('sticky-keys'); }
    if (down && this.#typist && time - this.#typist.lastUsed < 10000) return;                                       // Steam is typing, not the player
    if (this.drumKeys?.owns(code) && this.#mode === 'play' && !this.wizard) { const e = down && this.drumKeys.press(code, time, { shift: ['ShiftLeft', 'ShiftRight'].some(k => this.keys.down.has(k)) }); if (e) this.emit('input', { ...e, device: 'keyboard' }); return; }
    for (const b of this.#boards()) for (const c of b.codes.get(code) || []) {
      const n = (b.counts.get(c) || 0) + (down ? 1 : -1); if (n < 0) continue; b.counts.set(c, n); if (n > 1 || (n === 1 && !down)) continue;
      if (c === 'whammy') { let w = this.#keyWhammy.get(b); if (!w) this.#keyWhammy.set(b, w = new KeyWhammy()); w.set(down, time); } else b.runtime.set(c, down, time);
    }
  }
  /** name: 'solo' | 'tap' (frets play by themselves) for the one-player keyboard. */
  setKeyboardPreset(name) { if (KEYBOARD_PRESETS[name]) this.saveMap('keyboard', structuredClone(KEYBOARD_PRESETS[name])); }
  /** Bind one key. control = 'green'..'pause' or 'nav:confirm'. A key does one job per board, so it is taken from its old control. add = keep the existing keys. */
  rebind(control, code, { board = 'keyboard', add = false } = {}) {
    const b = this.#find(board), m = structuredClone(b.map), nav = control.startsWith('nav:'), group = nav ? (m.nav ??= {}) : m.controls, name = nav ? control.slice(4) : control;
    for (const k in group) group[k] = group[k].filter(s => s.i !== code); group[name] = [...(add ? group[name] || [] : []), { t: 'b', i: code }]; m.profile = 'custom'; this.saveMap(board, m);
  }
  /** {green:['1','A'], ...} for help screens. */
  keyLabels(board = 'keyboard') { const m = this.#find(board).map, out = {}; for (const c in m.controls) out[c] = m.controls[c].map(s => keyLabel(s.i)); return out; }

  // ---- logical events ------------------------------------------------------------------------------------------------------------------
  #sink(d) {
    return {
      fret: (l, on, t) => { if (on) this.#press(d, FRETS[l], t); this.#syncLane(d.player, l, t, d); },
      strum: (dir, on, t, auto) => { if (on) { const dup = this.#dup(d, 'strum' + dir, t); if (!auto) this.#press(d, dir > 0 ? 'strumDown' : 'strumUp', t); if (!dup) this.#send(d, { type: 'strum', dir, ...(auto ? { auto: true } : {}) }, t); } if (!auto && d.transport !== 'keyboard') this.#nav(d, dir > 0 ? 'down' : 'up', on, t); },
      button: (c, t) => { const dup = this.#dup(d, c, t); this.#press(d, c, t); if (!dup) this.#send(d, c === 'star' ? { type: 'star', via: 'button' } : { type: c }, t); },
      nav: (dir, on, t) => this.#nav(d, dir, on, t),
      whammy: (v, t, slam) => { if (d.player < 0) return; this.whammy[d.player] = v; this.#send(d, { type: 'whammy', value: v, ...(slam ? { slam: true } : {}) }, t); },
      tilt: (v, active, t, edge) => { if (d.player < 0) return; this.tilt[d.player] = v; this.tiltActive[d.player] = active; this.#send(d, { type: 'tilt', value: v, active }, t); if (edge && this.settings.get('tiltActivates') !== false) this.#send(d, { type: 'star', via: 'tilt' }, t); },
    };
  }
  #send(d, e, time) { if (d.player < 0) return; e.player = d.player; e.time = time; e.device = d.key; this.emit('input', e); }
  #syncMask(p, t, d) { for (let l = 0; l < 5; l++) this.#syncLane(p, l, t, d); }
  #syncLane(p, l, t, d) {
    if (p < 0) return; let on = false; for (const x of this.#all) if (x.player === p && !x.shadowOf && x.runtime.mask >> l & 1) { on = true; break; }
    if (on === !!(this.held[p] >> l & 1)) return; this.held[p] ^= 1 << l; this.emit('input', { type: 'fret', lane: l, down: on, mask: this.held[p], player: p, time: t, device: d.key });
  }
  /** The same momentary action from another device a few ms ago is an echo of this one. */
  #dup(d, name, t) { const k = d.player + name, l = this.#last.get(k); if (l && l.d !== d && Math.abs(t - l.t) < DUP_MS) return true; if (l) { l.d = d; l.t = t; } else this.#last.set(k, { d, t }); return false; }
  #press(d, control, t) {
    d.lastUsed = t; const f = this.doubles.press(d, control, t); if (!f) return;
    if (f.keys) { this.#typist = f.a.transport === 'keyboard' ? f.b : f.a; this.kb.forEach(b => b.runtime.release(t)); return this.#warn('steam-desktop'); }
    const worth = (x) => (x.mapped ? 4 : 0) + (x.transport === 'hid' ? 2 : 0) + (x.vid ? 1 : 0), [win, lose] = worth(f.a) >= worth(f.b) ? [f.a, f.b] : [f.b, f.a];
    this.#shadow(lose, win); if (win.transport === 'gamepad' && lose.transport === 'gamepad') this.#warn('steam-doubled');
  }
  #nav(d, dir, on, t) {
    const p = d.player; if (p < 0) return; const r = this.#repeat[p];
    if (!on) { if (r?.dir === dir) this.#repeat[p] = null; return; }
    if (this.#dup(d, 'nav' + dir, t)) return; if (DIRS.has(dir)) this.#repeat[p] = { d, dir, next: t + REPEAT_DELAY, from: t }; this.#send(d, { type: 'nav', dir }, t);
  }
  #repeats(now) { for (const r of this.#repeat) if (r && now >= r.next) { r.next = Math.max(now, r.next) + (now - r.from > 1600 ? 45 : 95); this.#send(r.d, { type: 'nav', dir: r.dir, repeat: true }, now); } }
}
export const createInput = (env) => new InputManager(env);
