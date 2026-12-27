import { h, svg, fill } from '../core/dom.js';
import { fitSize } from '../art/posters.js';
import { rigOf } from './rig.js';
import { airDrums, bassPoster, bandPoster, guitarPoster } from './art.js';
import { camName } from './words.js';
/** Remembered in settings.instrument, so the song screen and every "play" that does not say otherwise knows what you are on. */
export const INSTRUMENTS = [
  { id: 'guitar', name: 'Guitar', art: guitarPoster, stock: '', line: 'Lead. The plastic one with the five buttons, or the keyboard if you must.', needs: () => 'Needs: the guitar' },
  { id: 'bass', name: 'Bass', art: bassPoster, stock: 'kraft', line: 'Same guitar, lower, and nobody thanks you. The song falls over without it.', needs: () => 'Needs: the guitar' },
  { id: 'drums', name: 'Drums', art: airDrums, stock: '', line: 'No drums required. The camera watches your hands and a foot, and the air hits back.', needs: (ctx) => ctx.S.get('drumCheck') ? `Ready. Watching through ${camName(ctx.S.get('drumCamera'))}` : 'Needs: a camera, some room, two sticks or spoons if you have them' },
  { id: 'band', name: 'A band', art: bandPoster, stock: 'red', line: (ctx) => 'band' in ctx.router.screens ? 'Up to four of you on one stage: guitar, bass, thin air and somebody who sings. Shared crowd, shared blame.' : 'Two of you on one stage: one on guitar, one on thin air. Shared crowd, shared Rogue meter, shared blame.', needs: (ctx) => 'band' in ctx.router.screens ? 'Needs: friends' : 'Needs: a guitar, a camera and a friend' },
];
const LAST = { id: null };
/** First time: camera, soundcheck, then on. After that straight in. */
const firstTime = (ctx, after, now) => { if (ctx.S.get('drumCheck') || ctx.S.get('drumSkipped')) return now(); ctx.go('drumcam', { first: true, done: after }); };
/** Drums from here on, and to a song: back to the one in params.songId, or to all of them. */
export function playDrums(ctx, params = {}) {
  const go = (first) => { ctx.S.set('instrument', 'drums'); if (params.done) return params.done('drums'); if (params.songId && ctx.router.backTo('song')) return; if (first) ctx.reset(['menu', { id: 'library', params: { mode: 'quickplay' } }]); else ctx.go('library', { mode: 'quickplay' }); };
  firstTime(ctx, () => go(true), () => go(false));
}
/** params: {songId?, pick?, done?(track)}. With a song the choice goes straight back to it. pick: the row to start on. */
export function instrument(ctx, params = {}) {
  const { S } = ctx, rig = rigOf(ctx), copy = h('div.vs-copy'), art = h('div.vs-art'), focus = ctx.focus(); let shown = null;
  const on = (track) => { S.set('instrument', track); if (params.done) return params.done(track); if (params.songId && ctx.router.backTo('song')) return; ctx.go('library', { mode: 'quickplay' }); };
  const choose = (m) => {
    LAST.id = m.id; if (m.id === 'band' && 'band' in ctx.router.screens) return ctx.go('band', { id: params.songId }); if (m.id === 'band') return ready(() => ctx.router.go('drumband', { id: params.songId }), () => ctx.go('drumband', { id: params.songId })); if (m.id === 'drums') return playDrums(ctx, params); ctx.sfx('confirm'); on(m.id);
  };
  const ready = (after, now) => firstTime(ctx, after, now);
  const rows = INSTRUMENTS.map((m) => ({ el: h('div.opt.vs-mode.disp.dk-inst', { style: `font-size:${fitSize(m.name, 34, 'disp', 8).toFixed(2)}rem` }, m.name), confirm: () => choose(m), alt1: ['drums', 'band'].includes(m.id) ? () => ctx.go('drums') : undefined, legend: { confirm: 'This one', ...(['drums', 'band'].includes(m.id) ? { alt1: 'Camera and kit' } : {}) }, focus: () => { if (shown === m.id) return; shown = m.id; fill(copy, h('p', null, typeof m.line === 'function' ? m.line(ctx) : m.line), h('div.mark.brass', null, m.needs(ctx))); fill(art, h('div.paper.slap', { class: m.stock, style: '--rot:1.4deg' }, svg(m.art()), h('i.scrap', { style: 'top:-2.1rem;left:38%;transform:rotate(3deg)' }))); } }));
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'What Do You Play?'), h('div.sub', null, 'Nobody checks if you are any good.')), h('div.cols.vs', null, h('div.vs-list', null, rows.map(r => r.el)), copy, art)); focus.set(rows, Math.max(0, INSTRUMENTS.findIndex(m => m.id === (params.pick || LAST.id || S.get('instrument') || 'guitar')))); LAST.id = params.pick || LAST.id; params.pick = null;   // coming back lands on the row you left
  // Coming back from a drum screen the kit may still be steering: a camera that is on stays on for this screen. It is never switched on from here.
  return { el, focus, backdrop: 'wall', enter: () => { if (rig.live) rig.hold('screen'); }, leave: () => rig.drop('screen'), tick: () => rig.pedal(), legend: () => ({ back: 'Back', move: 'Instruments', ...focus.current?.legend }) };
}
