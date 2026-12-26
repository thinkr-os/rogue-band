/**
 * Turns InputEvents (guitar, pad, keyboard via InputManager) plus raw keyboard and mouse into one stream of nav intents for the active screen.
 *   strum up/down, d-pad, arrows     up/down (fast strumming accelerates in long lists)
 *   green / Enter                    confirm        red / Esc / Backspace   back
 *   yellow, blue, orange             alt1..alt3; holding yellow or blue repeats when the screen asks for it
 *   whammy                           analog scroll, in the direction of the last strum
 */
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'confirm', NumpadEnter: 'confirm', Escape: 'back', Backspace: 'back', PageUp: 'pageup', PageDown: 'pagedown', Home: 'home', End: 'end' };
const ALT_LANE = { alt1: 2, alt2: 3, alt3: 4 };
export class UIInput {
  /** sink: { nav(dir, {step, repeat, source}), whammy(v), tick(dt), key(ev)→bool consumed, any(ev), raw(ev), wants:()=>({repeat:Set, playing:bool}) } */
  constructor(app, root, sink) {
    this.sink = sink; this.app = app; this.last = {}; this.fast = 0; this.lastMove = 0; this.moveDir = 1; this.whammy = 0; this.hold = null; this.device = 'guitar';
    this.offs = [app.on('input', e => this.event(e))];
    const on = (t, f, o) => { window.addEventListener(t, f, o); this.offs.push(() => window.removeEventListener(t, f, o)); };
    on('keydown', e => this.keydown(e), true);
    on('pointermove', e => this.pointer(e), { passive: true }); on('pointerdown', () => this.setDevice('mouse'), true);
    root.addEventListener('click', e => this.click(e)); root.addEventListener('wheel', e => { if (!this.sink.wheel?.(e)) return; e.preventDefault(); }, { passive: false }); root.addEventListener('contextmenu', e => { e.preventDefault(); this.send('back', { source: 'mouse' }); });
  }
  dispose() { for (const f of this.offs) f(); clearTimeout(this.hold?.id); }
  setDevice(d) { if (this.device === d) return; this.device = d; document.documentElement.dataset.device = d; }
  send(dir, o = {}) {
    const now = performance.now(), l = this.last[dir];
    // The same physical key can arrive twice: once as an InputManager nav event and once as our keydown.
    if (l && l.source !== o.source && now - l.at < 45 && !o.repeat) return;
    this.last[dir] = { at: now, source: o.source }; let step = 1;
    if (dir === 'up' || dir === 'down') {
      const s = dir === 'up' ? -1 : 1, gap = now - this.lastMove; this.fast = s === this.moveDir && gap < 170 ? this.fast + 1 : 0; this.lastMove = now; this.moveDir = s;
      step = this.fast < 5 ? 1 : this.fast < 12 ? 2 : this.fast < 24 ? 5 : 10;
    }
    this.sink.nav(dir, { step, ...o });
  }
  event(ev) {
    this.sink.raw?.(ev);
    if (ev.type === 'nav') { if (!(performance.now() - (this.kbAt || -1e9) < 60)) this.setDevice(ev.device === 'keyboard' ? 'keyboard' : 'guitar'); this.send(ev.dir, { source: 'input', player: ev.player }); this.startHold(ev.dir); }
    else if (ev.type === 'fret' && !ev.down) { if (this.hold && ALT_LANE[this.hold.dir] === ev.lane) this.stopHold(); }
    else if (ev.type === 'whammy') this.whammy = ev.value > .12 ? ev.value : 0;
    if (ev.type !== 'whammy' && ev.type !== 'tilt' && !(ev.type === 'fret' && !ev.down)) this.sink.any?.(ev);
  }
  startHold(dir) { this.stopHold(); if (!ALT_LANE[dir] || !this.sink.wants().repeat?.has(dir)) return; const h = this.hold = { dir, n: 0 }; const go = () => { if (this.hold !== h) return; h.n++; this.sink.nav(dir, { step: 1, repeat: true }); h.id = setTimeout(go, h.n > 14 ? 32 : 70); }; h.id = setTimeout(go, 380); }
  stopHold() { clearTimeout(this.hold?.id); this.hold = null; }
  keydown(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.key === 'F11' || e.key === 'F12' || e.key === 'F5') return;
    this.kbAt = performance.now(); this.setDevice('keyboard');
    if (e.target?.tagName === 'INPUT' && e.key !== 'Enter' && e.key !== 'Escape') return;
    if (this.sink.key?.(e)) { e.stopImmediatePropagation(); return; }
    const d = KEYS[e.key]; if (!d || this.sink.wants().playing) return;
    if (e.key.startsWith('Arrow') || e.key.startsWith('Page') || e.key === 'Backspace') e.preventDefault();
    if (e.repeat && !['up', 'down', 'left', 'right', 'pageup', 'pagedown'].includes(d)) return;
    this.send(d, { source: 'keyboard', repeat: e.repeat });
  }
  pointer(e) {
    if (Math.abs(e.movementX) + Math.abs(e.movementY) < 1) return; this.setDevice('mouse'); if (this.sink.wants().playing) return;
    const el = e.target.closest?.('[data-nav]'); if (el?._focus && el._focus.index !== el._focusIndex) el._focus.to(el._focusIndex, { scroll: false });
  }
  click(e) {
    const leg = e.target.closest?.('[data-act]'); if (leg) { this.send(leg.dataset.act, { source: 'mouse' }); return; }
    const el = e.target.closest?.('[data-nav]'); if (el?._focus) { el._focus.to(el._focusIndex, { scroll: false }); this.send('confirm', { source: 'mouse' }); }
  }
  tick(dt) { if (this.whammy) this.sink.whammy?.(this.whammy * this.moveDir, dt); }
}
