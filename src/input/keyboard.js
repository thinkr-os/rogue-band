import { Emitter } from '../core/events.js';
/**
 * Keyboard play. Two boards: 'keyboard' (player 1; left half of the keys when two people share it) and 'keyboard2' (player 2, right half).
 * Maps use the same shape as controllers: controls[name] = [{t:'b', i: KeyboardEvent.code}].
 */
const k = (...c) => c.map(i => ({ t: 'b', i }));
const digits = (n) => `Digit${n}`, key = (c) => `Key${c}`;
const map = (name, frets, rest, nav = {}) => ({ v: 1, name, profile: 'keyboard', kind: 'guitar', controls: { green: k(...frets[0]), red: k(...frets[1]), yellow: k(...frets[2]), blue: k(...frets[3]), orange: k(...frets[4]), ...rest }, nav });
const LEFT = [1, 2, 3, 4, 5].map((n, i) => [digits(n), key('ASDFG'[i])]);
const MENU = { up: k('ArrowUp'), down: k('ArrowDown'), left: k('ArrowLeft'), right: k('ArrowRight'), confirm: k('Enter', 'NumpadEnter'), back: k('Escape', 'Backspace') };
export const KEYBOARD_PRESETS = {
  /** One player: frets on 1-5 or A-G, strum on Enter / right Shift or the arrows. */
  solo: map('Keyboard', LEFT, { strumUp: k('ArrowUp', 'ShiftRight'), strumDown: k('ArrowDown', 'Enter'), whammy: k('Quote', 'PageUp'), star: k('Space'), power: k('Backslash', 'PageDown'), pause: k('Escape', 'KeyP') }, MENU),
  /** Two players on one keyboard, left half. */
  duo1: map('Keyboard (left half)', LEFT, { strumUp: k('KeyV'), strumDown: k('KeyB', 'Space'), whammy: k('KeyT'), star: k('Tab'), power: k('KeyR'), pause: k('Escape') }, { back: k('Escape') }),
  /** Two players on one keyboard, right half. */
  duo2: map('Keyboard (right half)', [['Digit7', 'KeyJ'], ['Digit8', 'KeyK'], ['Digit9', 'KeyL'], ['Digit0', 'Semicolon'], ['Minus', 'Quote']], { strumUp: k('ArrowUp', 'ShiftRight'), strumDown: k('ArrowDown', 'Enter'), whammy: k('PageUp'), star: k('Backslash'), power: k('PageDown'), pause: k('F10') }, MENU),
  /** Fret keys play the note by themselves. */
  tap: { ...map('Keyboard (no strumming)', LEFT, { whammy: k('Quote', 'ShiftRight'), star: k('Space'), power: k('Enter'), pause: k('Escape', 'KeyP') }, MENU), autoStrum: true },
};
const SCROLL = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Quote', 'Slash']);
const TEXT = new Set(['text', 'search', 'email', 'number', 'password', 'url', 'tel', 'date', 'time', 'month', 'week', 'datetime-local']);
export const isTyping = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && TEXT.has(el.type || 'text')));
export const keyLabel = (c) => c.replace(/^(Key|Digit)/, '').replace(/^Arrow(\w+)$/, '$1 arrow').replace(/^(Shift|Control|Alt)(Left|Right)$/, '$2 $1').replace(/([a-z])([A-Z])/g, '$1 $2');

/** Keys as buttons, so the mapping wizard works on a keyboard too. */
export class KeyLayout {
  constructor() { this.codes = []; this.index = new Map(); this.frame = { b: new Float32Array(16), a: new Float32Array(0) }; this.na = 0; this.keys = true; }
  get nb() { return this.codes.length; }
  buttonIndex(c) { let i = this.index.get(c); if (i === undefined) { this.index.set(c, i = this.codes.push(c) - 1); if (i >= this.frame.b.length) { const b = new Float32Array(i * 2); b.set(this.frame.b); this.frame.b = b; } } return i; }
  axisIndex() { return -1; } buttonId(i) { return this.codes[i]; } axisId() { return -1; }
  buttonLabel(i) { return keyLabel(this.codes[i]); } axisLabel() { return ''; }
  isRaw() { return false; } isHat() { return false; } bitsOf() { return null; }
}

/** Events: 'key' {code, down, time} for every key we own. Handles repeat, focus loss, text fields, stuck Shift and page scrolling. */
export class KeyboardHub extends Emitter {
  /** @param owns (code) => is this key mapped right now */
  constructor(win, owns, clock = () => performance.now()) { super(); this.now = clock; this.win = win; this.owns = owns; this.down = new Set(); this.grab = false; this.offs = []; this.most = 0; }
  start() {
    const w = this.win; if (!w?.addEventListener || this.offs.length) return; const on = (t, type, fn, o) => { t?.addEventListener?.(type, fn, o); this.offs.push(() => t?.removeEventListener?.(type, fn, o)); };
    on(w, 'keydown', e => this.#down(e), { capture: true }); on(w, 'keyup', e => this.#up(e), { capture: true });
    on(w, 'blur', () => this.releaseAll()); on(w.document, 'visibilitychange', () => { if (w.document.hidden) this.releaseAll(); });
  }
  stop() { for (const f of this.offs.splice(0)) f(); this.releaseAll(); }
  #time(e) { const n = this.now(); return e.timeStamp > 0 && e.timeStamp <= n + 1 && n - e.timeStamp < 1000 ? e.timeStamp : n; }
  #down(e) {
    if (isTyping(e.composedPath?.()[0] || e.target) || e.isComposing) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;                                   // browser shortcuts stay browser shortcuts
    const c = e.code; if (!c) return; const mine = this.grab || this.owns(c);
    if (mine || SCROLL.has(c)) e.preventDefault?.();
    if (e.repeat || this.down.has(c)) return;
    this.down.add(c); this.most = Math.max(this.most, this.down.size); this.emit('key', { code: c, down: true, time: this.#time(e) });
  }
  #up(e) {
    const c = e.code; if (this.down.has(c)) e.preventDefault?.();
    // Windows reports only one release when both Shift keys were held.
    if (c === 'ShiftLeft' || c === 'ShiftRight') { for (const s of ['ShiftLeft', 'ShiftRight']) if (s === c || !e.shiftKey) this.#release(s, this.#time(e)); return; }
    // macOS never reports the release of a key that was let go while Command was down.
    if (c === 'MetaLeft' || c === 'MetaRight') this.releaseAll();
    this.#release(c, this.#time(e));
  }
  #release(c, time) { if (this.down.delete(c)) this.emit('key', { code: c, down: false, time }); }
  releaseAll() { const t = this.now(); for (const c of [...this.down]) this.#release(c, t); }
}

/** A held whammy key wobbles like a hand on the bar, and eases in so it does not count as a slam. */
export class KeyWhammy {
  constructor() { this.on = false; this.t0 = 0; this.v = 0; this.last = 0; }
  set(on, t) { if (on !== this.on) { this.on = on; this.t0 = this.last = t; } }
  /** Returns the value for time t, or null when nothing changed. */
  step(t) {
    if (!this.on && !this.v) return null; if (t - this.last < 12) return null; const dt = t - this.last; this.last = t;
    if (this.on) { const s = (t - this.t0) / 1000; this.v = Math.min(1, s / .16) * (.66 + .34 * Math.cos(Math.max(0, s - .16) * 2 * Math.PI * 5.2)); } else this.v = Math.max(0, this.v - dt / 60);
    return this.v;
  }
}

/** Can this keyboard hold a chord and still register the strum key? Many cannot. Feed it keys; `result` tells which combination was swallowed. */
export class RolloverTest {
  constructor(map) { const c = (n) => map.controls[n]?.[0]?.i; this.combos = [[c('green'), c('red'), c('strumDown')], [c('red'), c('yellow'), c('strumDown')], [c('green'), c('yellow'), c('blue'), c('strumDown')], [c('yellow'), c('blue'), c('orange'), c('strumDown')]].filter(x => x.every(Boolean)); this.i = 0; this.held = new Set(); this.failed = []; this.t = null; }
  get keys() { return this.combos[this.i] || null; }
  get done() { return this.i >= this.combos.length; }
  get prompt() { return this.done ? '' : `Hold ${this.keys.map(keyLabel).join(' + ')} together`; }
  key({ code, down, time }) { if (down) this.held.add(code); else this.held.delete(code); this.t = time; if (this.keys?.every(k => this.held.has(k))) { this.i++; this.held.clear(); } }
  /** The player says "I am holding them all": whatever is missing was swallowed by the keyboard. */
  giveUp() { if (this.done) return; this.failed.push({ keys: this.keys, missing: this.keys.filter(k => !this.held.has(k)) }); this.i++; this.held.clear(); }
  get result() { return { ok: !this.failed.length, failed: this.failed, advice: this.failed.length ? 'This keyboard cannot report those keys together. Try the arrow keys for strumming, or the "no strumming" layout.' : 'Your keyboard keeps up.' }; }
}
