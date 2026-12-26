import { here, SYSTEM } from '../../core/machine.js';
import { h, svg, fill, text } from '../core/dom.js';
import { MODE_ART } from '../art/illustrations.js';
import { withGesture } from '../core/gesture.js';
import { listInputs } from '../../live/capture.js';
import { DIFFICULTIES, DIFF_NAME, DIFF_NOTE, ic } from './common.js';
const MEM = { help: null, device: null };
/** The last thing that went wrong (or worked) in live mode survives the trip through the loading screen. Called once from createUI. */
export function watchLive(ctx) { let seen = null; ctx.app.on('state', () => { const l = ctx.app.live; if (!l || l === seen) return; seen = l; l.on?.('error', e => { MEM.help = e; }); l.on?.('state', s => { if (s.state === 'playing') MEM.help = null; }); }); }
const WAYS = [
  { id: 'tab', name: 'A browser tab', note: 'YouTube, SoundCloud, a radio station. Works best', icon: 'play', steps: ['Open the music in another Chrome tab and get it ready to play.', 'Press green here, then tap Enter: Chrome opens its sharing window.', 'Pick that tab. Leave "Also share tab audio" switched on.', 'Press play over there and come straight back to this tab. You hear everything a few seconds later, in time with the notes.'] },
  { id: 'system', name: here('Everything this Mac plays', 'Everything this PC plays'), note: 'Spotify, a game, a DJ program', icon: 'sound', steps: ['Start your music app.', 'Press green here, then tap Enter: Chrome opens its sharing window.', 'Pick "Entire screen" and switch on "Also share system audio".', here('Turn the music app itself down to about 3 of 100, or you will hear every song twice. The game turns its copy back up.', 'Turn that app down to about 3 in the Windows volume mixer, or you will hear every song twice. The game turns its copy back up.')] },
  { id: 'device', name: 'A cable or a microphone', note: 'line-in, turntable, stereo mix', icon: 'mic', steps: [`Plug it in and make sure ${SYSTEM} hears it.`, 'Press green here, then tap Enter. Chrome asks once if it may listen.', 'Pick the device from the list.', 'Nothing is recorded or sent anywhere.'] },
];
export function live(ctx) {
  const { app, S } = ctx, steps = h('ol.lv-steps'), help = h('div.lv-help.paper.red', { hidden: true }), focus = ctx.focus(); let way = 0;
  const showHelp = (e) => { help.hidden = !e; if (e) fill(help, h('div.sten', { style: 'font-size:2.5rem' }, e.title), h('p', null, e.message), h('ul', null, (e.steps || []).map(s => h('li', null, s)))); };
  const start = (w) => {
    MEM.help = null; showHelp(null); if (w.id !== 'tab' && w.id !== 'system') return pickDevice(); if (!navigator.mediaDevices?.getDisplayMedia) return ctx.toast('This browser cannot share sound. Chrome or Edge can.', 'error');
    withGesture(ctx, 'Chrome is about to ask what to listen to.', () => { ctx.sfx('start'); app.playLive({ difficulty: S.get('lastDifficulty'), source: w.id }); });
  };
  const pickDevice = () => withGesture(ctx, 'Chrome asks once whether it may listen to your inputs.', async () => {
    let l = []; try { l = await (app.live?.listInputs ? app.live.listInputs({ ask: true }) : listInputs({ ask: true })); } catch (e) { return showHelp(e.help || { title: 'Chrome said no', message: e.message, steps: ['Click the icon left of the address bar, allow the microphone, and try again.'] }); }
    if (!l.length) return ctx.toast(here('No inputs found. Plug something in, then try again.', 'No inputs found. Plug something in, or switch on Stereo Mix in the Windows sound settings.'), 'warn'); const id = await ctx.ask({ title: 'Listen to what?', options: [...l.slice(0, 7).map(d => ({ label: (d.label || 'Unnamed input').slice(0, 48), value: d.deviceId })), { label: 'Never mind', value: null }] }); if (id) { ctx.sfx('start'); app.playLive({ difficulty: S.get('lastDifficulty'), source: 'device', deviceId: id }); }
  });
  const rows = WAYS.map((w, i) => ({ el: h('div.opt.lv-way', null, ic(w.icon), h('div.grow', null, h('div.sten.nm', null, w.name), h('div.dim', null, w.note))), confirm: () => start(w), focus: () => { way = i; fill(steps, w.steps.map((s, k) => h('li', null, h('b.disp', null, k + 1), h('span', null, s)))); }, legend: { confirm: 'Listen to this' } }));
  const dv = h('b'), dn = h('span.dim'), dEl = h('div.opt', null, h('span', null, 'Difficulty'), h('span.grow'), dv, dn), D = (n) => { S.set('lastDifficulty', DIFFICULTIES[(DIFFICULTIES.indexOf(S.get('lastDifficulty')) + n + 5) % 5]); ctx.sfx('toggle'); show(); }, show = () => { text(dv, DIFF_NAME[S.get('lastDifficulty')]); text(dn, DIFF_NOTE[S.get('lastDifficulty')]); }; show();
  rows.push({ el: dEl, confirm: () => D(1), alt1: () => D(-1), alt2: () => D(1), legend: { confirm: 'Next', alt1: 'Easier', alt2: 'Harder' } });
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Live Wire'), h('div.sub', null, 'Play along with anything this PC can hear. The notes are written a few seconds ahead of you.')), h('div.cols.lv', null, h('div.lv-art.paper.ink', { style: '--rot:-1.6deg' }, svg(MODE_ART.live()), h('i.scrap', { style: 'top:-2.1rem;left:34%;transform:rotate(4deg)' })), h('div.col.lv-mid', null, rows.map(r => r.el)), h('div.lv-side', null, h('div.paper.lv-how', { style: '--rot:.8deg' }, h('div.sten', { style: 'font-size:2.6rem;margin-bottom:1rem' }, 'How it goes'), steps), help)));
  focus.set(rows, 0); showHelp(MEM.help); return { el, focus, backdrop: 'wall', legend: () => ({ back: 'Back', move: 'Choose', ...focus.current?.legend }), get way() { return way; } };
}
