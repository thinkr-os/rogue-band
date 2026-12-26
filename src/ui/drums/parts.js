import { h, fill, text, toggle } from '../core/dom.js';
import { withGesture } from '../core/gesture.js';
import { rigOf } from './rig.js';
import { CamView } from './view.js';
import { mark, standHere } from './art.js';
import { FIX, SWAY, keyName, camName, isCamo } from './words.js';
/** Pieces the drum screens share. */
export const say = (cls, t) => h('p', { class: cls }, t);
/** A large option. */
export const big = (label, confirm, { note, legend, cls = '', ...rest } = {}) => ({ el: h('div.opt.btn.dk-row', { class: cls }, h('span', null, label), note ? h('span.dim.dk-note.nowrap', null, note) : null), confirm, legend: legend || { confirm: 'Choose' }, ...rest });
/** A setting on a drum screen: same behaviour as in Settings (yellow less, blue more, green next). r = a row from options.js. `val` replaces what is shown. */
export function dial(ctx, r, { val, after, alt3, label } = {}) {
  const { S } = ctx, opts = () => typeof r.options === 'function' ? r.options(ctx) : r.options, b = h('b.dk-val.nowrap'), el = h('div.opt.dk-row.dk-dial', null, h('span.grow.nowrap', null, label || r.name), b);
  const draw = () => { const v = S.get(r.key); text(b, val ? val(v) : r.type === 'toggle' ? (v ? 'Yes' : 'No') : r.type === 'choice' ? opts().find(o => o[0] === v)?.[1] ?? String(v) : r.fmt(v)); };
  const step = (d, wrap) => { const v = S.get(r.key); let n; if (r.type === 'toggle') n = !v; else if (r.type === 'choice') { const o = opts(), i = o.findIndex(x => x[0] === v), j = i + d; n = o[wrap ? (j + o.length) % o.length : Math.max(0, Math.min(o.length - 1, j))][0]; } else { n = +Math.max(r.min, Math.min(r.max, v + d * r.step)).toFixed(3); if (wrap && n === v) n = r.min; } if (n === v) return ctx.sfx('deny'); S.set(r.key, n); draw(); ctx.sfx(r.type === 'slider' ? 'slider' : 'toggle'); after?.(n); };
  draw(); const c = r.type === 'choice'; return { el, r, draw, confirm: () => step(1, true), alt1: () => step(-1), alt2: () => step(1), ...(alt3 ? { alt3: alt3.run } : {}), legend: { confirm: r.type === 'toggle' ? 'Switch' : c ? 'Next' : 'More', ...(r.type === 'toggle' ? {} : { alt1: c ? 'Previous' : 'Less', alt2: c ? 'Next' : 'More' }), ...(alt3 ? { alt3: alt3.label } : {}) } };
}
/** The picture in a torn paper frame. `cover` lies over it: a plan of where to sit, a stamp, a line of advice. */
export function photo(ctx, { cls = '', follow = false } = {}) {
  const rig = rigOf(ctx), view = new CamView(rig, { follow }), advice = h('div.dk-advice.sten'), cover = h('div.dk-cover'), stamp = h('div.stamp.dk-ok', { hidden: true, style: '--rot:-9deg' }), el = h('div.dk-photo.paper', { class: cls, style: '--rot:-.5deg' }, h('div.dk-window', null, view.el, cover, advice, stamp), h('i.scrap', { style: 'top:-2.1rem;left:12%;transform:rotate(-4deg)' }), h('i.scrap', { style: 'top:-2.1rem;right:12%;transform:rotate(3deg)' }));
  return { el, view, cover, advice(t, good) { text(advice, t || ''); toggle(advice, 'on', !!t); toggle(advice, 'good', !!good); }, stamp(t) { stamp.hidden = !t; if (t && stamp._t !== t) { text(stamp, t); stamp.classList.remove('hit'); void stamp.offsetWidth; stamp.classList.add('hit'); } if (!t) stamp._t = ''; }, plan(on) { if (on === !!cover.firstChild) return; fill(cover, on ? standHere() : null); toggle(el, 'planned', on); } };
}
/** Something is wrong with the camera: what, why, and buttons for it, the other camera by name if there is one. */
export function trouble(ctx, leave) {
  const rig = rigOf(ctx), p = rig.problem, o = rig.other, act = { again: () => { ctx.sfx('confirm'); rig.open({}); }, other: () => { ctx.sfx('confirm'); rig.open({ deviceId: o.deviceId }); }, pick: () => pickCamera(ctx), leave }, fix = p.fix.flatMap(id => id === 'pick' && o ? ['other', 'pick'] : id);
  return { copy: [h('div.dk-title.disp.misreg', null, p.title), ...p.text.map(t => say('dk-p', t))], rows: fix.map(id => big(id === 'other' ? `Use ${camName(o.label)} instead` : FIX[id], act[id], { cls: id === 'leave' ? 'dk-quiet' : '' })) };
}
/** Everything that decides what trouble() shows, to know when it has to be drawn again. */
export const troubleKey = (rig) => rig.problem ? rig.problem.id + (rig.other?.deviceId || '') : '';
/** The line next to the headline: `usual`, unless the camera moves by itself. */
export const headline = (el, rig, usual) => { const s = SWAY[rig.sway]; text(el, s ? s.say : usual); toggle(el, 'dk-sway', !!s); };

export async function pickCamera(ctx) {
  const rig = rigOf(ctx); await rig.refresh(); const l = rig.cams; if (!l.length) { ctx.toast('No camera to pick from yet. Turn one on first.', 'warn'); return false; }
  const id = await ctx.ask({ title: 'Which eye?', options: [...l.map(c => ({ label: camName(c.label), value: c.deviceId, note: isCamo(c.label) ? 'your phone' : c.label === rig.label ? 'now' : '' })), { label: 'Leave it', value: null }], initial: Math.max(0, l.findIndex(c => c.label === rig.label)), cancel: null }); if (!id) return false; ctx.sfx('confirm'); await rig.open({ deviceId: id }); return true;
}
/**
 * Bind the kick: the next key, mouse button, controller button or USB pedal. The text field keeps the menus from reading that key as a command;
 * Escape and Enter stay what they are.
 */
export function bindKick(ctx) {
  const { S } = ctx, box = h('input.dk-grab', { type: 'text', 'aria-label': 'Press the new kick key' }), was = new Set(), pads = () => [...(navigator.getGamepads?.() || [])].filter(Boolean), t0 = performance.now(); pads().forEach((p, i) => p.buttons.forEach((b, k) => b.pressed && was.add(i + ':' + k)));
  let done = false, timer = 0, frame = null; const pressed = () => { for (const [i, p] of pads().entries()) for (let k = 0; k < p.buttons.length; k++) { const id = i + ':' + k; if (!p.buttons[k].pressed) was.delete(id); else if (!was.has(id)) return 'Pad' + k; } return null; };
  const key = (e) => { if (['Escape', 'Enter', 'NumpadEnter'].includes(e.code) || e.ctrlKey || e.altKey || e.metaKey || /^F\d/.test(e.code)) return; e.preventDefault(); e.stopImmediatePropagation(); take(e.code); }, mouse = (e) => { if (performance.now() - t0 < 250 || e.target.closest?.('.opt')) return; e.preventDefault(); e.stopPropagation(); take('Mouse' + e.button); };
  const stop = () => { clearInterval(timer); removeEventListener('keydown', key, true); removeEventListener('pointerdown', mouse, true); }, take = (c) => { if (done || !c) return; done = true; stop(); S.set('drumKickKey', c); S.set('drumKick', 'key'); ctx.closeDialog(); ctx.sfx('stamp'); ctx.toast(`${keyName(c)} is your kick now.`, 'good'); frame?.(true); };
  return new Promise(res => {
    frame = res; const p = ctx.ask({ title: 'Press your kick', stock: 'brass', text: ['Any key, a mouse button, a button on a controller or a USB foot pedal. Tap the one you want under your foot.', `It is ${keyName(S.get('drumKickKey'))} now.`], body: box, options: [{ label: 'Keep that', value: null }] });
    setTimeout(() => box.focus(), 30); box.addEventListener('blur', () => setTimeout(() => { if (!done && box.isConnected) box.focus(); }, 0)); addEventListener('keydown', key, true); addEventListener('pointerdown', mouse, true); timer = setInterval(() => take(pressed()), 6);
    // A controller button may also be "choose": then the dialog closes on the same press, and that press is the answer.
    p.then(() => { if (done) return; const c = pressed(); if (c) return take(c); done = true; stop(); res(false); });
  });
}
/** Chrome needs one real click for the sound; drums need sound. */
export const needSound = (ctx, why = 'The sound is still switched off.') => { const a = ctx.app.audio, c = a?.ctx || a?.context; return !ctx.app.audioLocked && c?.state === 'running' ? Promise.resolve(true) : withGesture(ctx, why, async () => { try { await a.init(); return true; } catch { return false; } }).then(v => !!v); };
/** Where a drum flow goes when it is finished. params.done() wins; otherwise back to where it was opened from. */
export function finish(ctx, params = {}) { if (params.done) return params.done(); if (ctx.router.stack.length > 1) ctx.router.back(); else ctx.reset('menu'); }
/** Every drum screen keeps the camera while it is up. Returns the common parts of the screen object. */
export function onAir(ctx, o) {
  const rig = rigOf(ctx), { photo: pic, enter, leave, tick } = o; o.backdrop ??= 'wall'; o.repeat ??= new Set(['alt1', 'alt2']); o.resize = () => pic?.view.resize();   // `o` itself is returned: it has getters
  o.enter = (...a) => { rig.hold('screen'); rig.warm(); pic?.view.mount(); enter?.(...a); }; o.leave = () => { leave?.(); pic?.view.dispose(); rig.drop('screen'); }; o.tick = (dt) => { rig.pedal(); tick?.(dt); pic?.view.draw(); }; return o;
}
export { mark };
