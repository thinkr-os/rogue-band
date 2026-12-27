import { h, svg, fill, text, css, toggle, replay } from '../core/dom.js';
import { TapTest, offsetsFrom } from '../../input/calibration.js';
import { OutputClock } from '../../audio/clock.js';
import { iconMarkup } from '../art/icons.js';
import { withGesture } from '../core/gesture.js';
import { signedMs } from '../core/fmt.js';
/**
 * Two tap tests. The ear test finds how late the sound (and the player) is, the eye test how late the screen is; settings follow from both.
 * Clicks are scheduled on the audio clock and compared in the same "leaving the speakers" time the game judges with.
 */
const GAP = 600, COUNT = 20, WARM = 4;
export function calibrate(ctx, params = {}) {
  const { app, S } = ctx; let phase = 'intro', test = null, out = null, frame = null, results = { audio: null, visual: null }, clock = null, stop = () => { }, lastBeat = -1;
  const box = h('div.cb'), el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Timing'), h('div.sub', null, 'Speakers are late. Screens are later. This finds out by how much.')), box), focus = ctx.focus();
  const ac = () => app.audio?.ctx || app.audio?.context || null;
  const say = (big, small, rows = []) => { const list = h('div.cb-opts', null, rows.map(r => r.el)); fill(box, h('div.cb-say', null, h('div.disp.misreg.cb-big', null, big), small ? (Array.isArray(small) ? small : [small]).map(t => t instanceof Node ? t : h('p', null, t)) : null, list)); focus.set(rows, 0); ctx.relegend(); };
  const row = (label, confirm, note) => ({ el: h('div.opt.btn', null, label, note ? h('span.dim', { style: 'font:600 1.6rem var(--f-body);text-transform:none' }, note) : null), confirm: () => { ctx.sfx('confirm'); confirm(); } });
  function intro() { phase = 'intro'; box.dataset.p = phase; say('Play along with a click', ['First with your ears, then with your eyes. Strum once on every beat, the way you would strum a note. The first four do not count.', `Right now: sound ${signedMs(S.get('audioOffsetMs'))}, picture ${signedMs(S.get('videoOffsetMs'))}.`], [row('Start listening', () => ear()), row('Set it by hand', () => manual()), row('Not now', () => leave())]); }
  // ---- running a test
  const dots = h('div.cb-dots'), spread = h('div.cb-spread'), stage = h('div.cb-stage'), msg = h('div.cb-msg.sten');
  function begin(kind, startAt) {
    test = new TapTest({ kind, startAt, intervalMs: GAP, count: COUNT, warmup: WARM }); lastBeat = -1; test.attach(app.input); fill(dots, Array.from({ length: COUNT }, (_, i) => h('i', { class: i < WARM ? 'warm' : '' }))); fill(spread, h('u'));
    test.on('tap', ({ index, offsetMs, counted }) => { dots.children[index]?.classList.add('hit'); if (counted) { const m = h('b', { style: { left: (50 + Math.max(-49, Math.min(49, offsetMs / 3))).toFixed(1) + '%' } }); spread.append(m); } replay(stage, 'tapped'); });
  }
  async function ear() {
    if (app.audioLocked || !ac() || ac().state !== 'running') { const ok = await withGesture(ctx, 'The sound is still switched off.', async () => { await app.audio.init(); return true; }); if (!ok || !el.isConnected) return; }
    const c = ac(); if (!c) { ctx.toast('No sound device, so there is nothing to listen to. Set it by hand instead.', 'warn'); return manual(); }
    app.audio.menuMusic?.(false); phase = 'ear'; box.dataset.p = phase; clock = new OutputClock(c); for (let i = 0; i < 3; i++) clock.poll(); const now = performance.now(), start = now + 1400; begin('audio', start);
    const bus = new GainNode(c, { gain: .55 * (S.get('volMaster') ?? 1) + .2 }); bus.connect(c.destination); out = bus; const base = clock.at(now);
    test.beats.forEach((ms, i) => { const t = base + (ms - now) / 1000; for (const [f, g, d] of [[i % 4 ? 1500 : 2100, 1, .03], [180, .8, .05]]) { const o = new OscillatorNode(c, { frequency: f, type: f > 500 ? 'square' : 'sine' }), e = new GainNode(c, { gain: 0 }); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g * .5, t + .001); e.gain.exponentialRampToValueAtTime(.0008, t + d); o.connect(e).connect(bus); o.start(t); o.stop(t + d + .02); } });
    fill(stage, svg(iconMarkup('sound'))); fill(box, h('div.cb-run', null, msg, stage, h('p', null, 'Close your eyes if it helps. Strum with the click.'), dots, spread)); text(msg, 'Listen'); focus.set([], 0); ctx.relegend(); stop = () => { try { bus.gain.value = 0; bus.disconnect(); } catch { } };
  }
  function eye() {
    phase = 'eye'; box.dataset.p = phase; begin('visual', performance.now() + 1800); const rail = h('div.cb-rail', null, h('div.cb-strike'), Array.from({ length: 6 }, () => h('div.cb-note'))); frame = [...rail.querySelectorAll('.cb-note')]; fill(stage, svg(iconMarkup('eye')));
    fill(box, h('div.cb-run', null, msg, rail, h('p', null, 'No sound this time. Strum when a bar reaches the frame.'), dots, spread)); text(msg, 'Watch'); focus.set([], 0); ctx.relegend(); stop = () => { };
  }
  function finish() {
    const r = test.finish(); stop(); const audio = r.kind === 'audio'; results[audio ? 'audio' : 'visual'] = r.ok ? r : null; phase = 'judge'; box.dataset.p = phase; test = null; frame = null;
    if (!r.ok) { ctx.sfx('deny'); return say('That will not do', [r.advice], [row('Again', audio ? ear : eye), row(audio ? 'Skip to the picture' : 'Skip this one', audio ? eye : sum), row('Set it by hand', manual)]); }
    ctx.sfx('stamp'); say(audio ? 'Sound, sorted' : 'Picture, sorted', [r.quality === 'great' ? 'Steady hands. Suspiciously steady.' : 'Good enough to charge money for.', `${signedMs(r.offsetMs)} on average, give or take ${r.spreadMs} ms.`], audio ? [row('Now the picture', eye), row('Listen again', ear), row('That is enough', sum)] : [row('Save it', sum), row('Watch again', eye)]);
  }
  function sum() { const o = offsetsFrom({ audio: results.audio, visual: results.visual, currentAudio: S.get('audioOffsetMs') || 0 }); for (const k in o) S.set(k, o[k]); if (results.audio || results.visual) S.set('calibrated', Date.now()); app.audio?.menuMusic?.(true); if (Object.keys(o).length) ctx.toast(`Timing set. Sound ${signedMs(S.get('audioOffsetMs'))}, picture ${signedMs(S.get('videoOffsetMs'))}.`, 'good'); leave(); }
  function manual() {
    phase = 'manual'; box.dataset.p = phase; const adj = (k, label, tip) => { const v = h('b.cb-v', null, signedMs(S.get(k))), e = h('div.opt.btn.cb-man', null, h('span.grow', null, label), v), mv = (d) => { S.set(k, Math.max(-250, Math.min(400, (S.get(k) || 0) + d))); S.set('calibrated', Date.now()); text(v, signedMs(S.get(k))); ctx.sfx('slider'); }; return { el: e, alt1: () => mv(-1), alt2: () => mv(1), confirm: () => mv(5), alt3: () => { S.set(k, 0); text(v, signedMs(0)); ctx.sfx('toggle'); }, legend: { confirm: '+5 ms', alt1: '-1 ms', alt2: '+1 ms', alt3: 'Zero' }, focus: () => text(tipEl, tip) }; };
    const tipEl = h('p'); say('By hand, then', [tipEl], [adj('audioOffsetMs', 'Sound', 'If the game calls you late when you are on the beat, raise this. If it calls you early, lower it.'), adj('videoOffsetMs', 'Picture', 'If the notes reach the frets after the beat you hear, raise this.'), row('Done', leave)]);
  }
  function leave() { stop(); ctx.router.back(); }
  intro();
  return {
    el, get focus() { return focus; }, backdrop: 'wall', repeat: new Set(['alt1', 'alt2']), leave: () => { stop(); test?.off?.(); test = null; app.audio?.menuMusic?.(true); },
    legend: () => test ? { back: 'Stop', move: 'Strum on every beat' } : { confirm: 'Choose', back: phase === 'intro' ? 'Back' : 'Start over', move: 'Move', ...focus.current?.legend }, nav: (d) => { if (test) return d !== 'back'; return false; },
    back: () => { if (phase === 'intro') return false; stop(); test?.off?.(); test = null; ctx.sfx('back'); intro(); return true; },
    tick: () => {
      if (!test) return; const now = performance.now(); clock?.poll(now); const k = Math.floor((now - test.beats[0]) / GAP); if (k !== lastBeat && k >= 0 && k < COUNT) { lastBeat = k; dots.children[k]?.classList.add('gone'); if (phase === 'ear') replay(stage, 'beat'); text(msg, k < WARM ? 'Warming up' : k < COUNT - 1 ? `${COUNT - k - 1} to go` : 'Last one'); }
      if (frame) { const span = 2000; frame.forEach((e, i) => { let b = Math.ceil((now - 260 - test.beats[0]) / GAP); b += i; const at = test.beats[0] + b * GAP, x = (at - now) / span; css(e, 'opacity', b < 0 || b >= COUNT || x > 1.05 ? '0' : '1'); css(e, 'transform', `translateX(${(x * 62).toFixed(2)}rem)`); }); }
      if (now > test.endsAt + 250) finish();
    },
  };
}
