import { SYSTEM } from '../../core/machine.js';
import { h, fill, text } from '../core/dom.js';
import { guitarArt, guitarFollower } from '../art/guitar.js';
import { withGesture } from '../core/gesture.js';
import { safe, ic } from './common.js';
const LABEL = { green: 'Green', red: 'Red', yellow: 'Yellow', blue: 'Blue', orange: 'Orange', strumUp: 'Strum up', strumDown: 'Strum down', whammy: 'Whammy bar', tilt: 'Tilt', star: 'Star power button', power: 'Stage Power button', pause: 'Pause' };
/** What is plugged in, whether it is understood, and a picture of the guitar that lights up as proof. */
export function connect(ctx, params = {}) {
  const { app, S } = ctx, inp = app.input, art = guitarArt(), follow = guitarFollower(art, -1), list = h('div.cn-list'), said = h('div.cn-said.sten'), hint = h('p.cn-hint'), warn = h('div.cn-warn'), focus = ctx.focus();
  const NOTE = { none: 'Plug the dongle into the PC, switch the guitar on, then press any fret. The browser only sees it after the first press.', unmapped: 'I have never seen this one. Teach me its buttons; it takes a minute.', asleep: 'It went to sleep to save the battery.', reconnect: 'Chrome wants to hear it from you again.', ready: 'Press things. Everything you touch should light up below.' };
  const kbd = () => safe(() => inp.keyLabels(), null);
  const teach = (d, only) => ctx.go('mapping', { deviceKey: d.key, only, from: params.from });
  const device = async (d) => {
    ctx.sfx('open'); const pad = d.transport !== 'keyboard', o = [{ label: d.mapped ? 'Teach all the buttons again' : 'Teach me its buttons', value: 'map' }, d.mapped ? { label: 'Fix one button', value: 'one' } : null, ...(d.choices || []).slice(0, 3).map(c => ({ label: `Use the "${c.name}" layout`, value: 'layout:' + c.id })), d.mapped && pad ? { label: 'Forget this guitar', value: 'forget' } : null, { label: 'Never mind', value: null }].filter(Boolean);
    const a = await ctx.ask({ title: d.name, text: pad ? `${d.transport === 'hid' ? 'Direct USB' : 'Gamepad'} connection.` : 'Frets, strum and the rest can sit on any keys you like.', options: o }); if (a === 'map') teach(d); else if (a === 'one') { const c = await ctx.ask({ title: 'Which one?', options: Object.entries(LABEL).filter(([k]) => pad || k !== 'tilt').map(([value, label]) => ({ label, value })), cancel: null }); if (c) teach(d, [c]); } else if (a === 'forget') { inp.forget(d.key); ctx.toast(`${d.name} is a stranger again.`); } else if (a?.startsWith('layout:')) { inp.setLayout(d.key, a.slice(7)); ctx.toast('Layout set. Press a few things to check it.', 'good'); }
  };
  const usb = () => withGesture(ctx, `Direct USB reads the guitar itself, which brings the whammy bar and tilt with it on guitars ${SYSTEM} does not fully understand.`, async () => { try { const d = await inp.requestHid(); if (d) ctx.toast(`${d.name} connected over Direct USB.`, 'good'); else ctx.toast('Nothing was picked.'); } catch (e) { ctx.toast('Direct USB did not open: ' + e.message, 'error'); } });
  const draw = () => {
    const st = safe(() => inp.status(), null) || { state: 'none', text: 'Press any fret' }, devs = (inp?.devices || []).filter(d => d.connected !== false && !d.shadowOf), pads = devs.filter(d => d.transport !== 'keyboard'), kb = devs.find(d => d.transport === 'keyboard');
    text(said, st.state === 'none' ? 'Press any fret' : st.text); text(hint, NOTE[st.state] || ''); toggleState(st.state);
    const tag = (d) => d.asleep ? 'Asleep' : d.mapped ? 'Learned' : d.guess ? `Guessing: ${d.guess.name}` : 'Unknown buttons';
    const rows = [...pads.map(d => ({ el: h('div.opt.cn-dev', null, ic(d.transport === 'hid' ? 'usb' : 'guitar'), h('div.grow', null, h('div.nm.nowrap', null, d.name), h('div.dim', null, tag(d))), d.mapped ? ic('check') : h('span.tape.red', { style: 'font-size:1.6rem' }, 'Teach')), confirm: () => d.mapped ? device(d) : (ctx.sfx('confirm'), teach(d)), legend: { confirm: d.mapped ? 'Options' : 'Teach its buttons' } })),
    { el: h('div.opt.cn-dev', null, ic('usb'), h('div.grow', null, h('div.nm', null, 'Use Direct USB'), h('div.dim', null, 'If the whammy bar or tilt does nothing'))), confirm: usb, legend: { confirm: 'Connect' }, disabled: () => !(inp?.hid?.supported ?? navigator.hid), denied: () => ctx.toast('This browser has no Direct USB. Chrome and Edge do.', 'warn') },
    kb ? { el: h('div.opt.cn-dev', null, ic('keys'), h('div.grow', null, h('div.nm', null, 'Play on the keyboard'), h('div.dim', null, kbText()))), confirm: () => { S.set('keyboardOnly', true); device(kb); }, legend: { confirm: 'Keys' } } : null,
    { el: h('div.opt.cn-dev', null, ic('chart'), h('div.grow', null, h('div.nm', null, 'Something is wrong'), h('div.dim', null, 'Raw signals, and a report you can copy'))), confirm: () => ctx.go('diagnostics'), legend: { confirm: 'Look inside' } },
    { el: h('div.opt.btn', { style: 'margin-top:.8rem' }, params.from ? 'Carry on' : 'Done'), confirm: () => ctx.back(), legend: { confirm: 'Done' } }].filter(Boolean);
    const at = focus.index; fill(list, rows.map(r => r.el)); focus.set(rows, at >= 0 ? Math.min(at, rows.length - 1) : pads.length ? (st.state === 'ready' ? rows.length - 1 : 0) : 0); drawWarn(); ctx.relegend();
  };
  const kbText = () => { const k = kbd(); return k ? `Frets ${['green', 'red', 'yellow', 'blue', 'orange'].map(c => k[c]?.[0]).join(' ')}, strum ${k.strumDown?.slice(0, 2).join(' or ') || 'arrows'}` : 'Frets 1 to 5, strum with the arrows'; };
  const drawWarn = () => fill(warn, (inp?.warnings || []).slice(0, 2).map(w => h('div.cn-w.paper.brass', null, h('b', null, w.title + '. '), w.text)));
  const toggleState = (s) => { el.dataset.state = s; };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'The Guitar'), h('div.sub', null, 'Switch the instrument on. It wakes on the first press.')), h('div.cn', null, h('div.cn-top', null, h('div.cn-copy', null, said, hint, warn), list), h('div.cn-gtr', null, art.el)));
  const offs = [inp?.on?.('devices', () => draw()), inp?.on?.('warning', drawWarn), inp?.on?.('warnings', drawWarn)]; draw();
  return { el, focus, backdrop: 'wall', raw: follow, leave: () => offs.forEach(f => f?.()), legend: () => ({ back: 'Back', move: 'Choose', ...focus.current?.legend }) };
}
