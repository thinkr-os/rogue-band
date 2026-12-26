import { h, text, css } from '../core/dom.js';
import { songArt, typeset, stockFor, roleFor } from '../art/posters.js';
import { TIPS, SHED_TIPS } from '../data/tips.js';
import { hasShed } from '../woodshed/index.js';
import { DIFF_NAME, songMeta, skulls } from './common.js';
let at = Math.floor(Math.random() * TIPS.length);
/** Tonight's poster is pulled through the screen print as the song loads: ink stops exactly where the work is. */
export function loading(ctx) {
  const tips = hasShed(ctx.app) ? [...TIPS, ...SHED_TIPS] : TIPS, rq = ctx.app.request || {}, live = rq.mode === 'live', m = songMeta(ctx, rq.songId) || (live ? { id: 'live', title: 'Whatever Is Playing', artist: 'Live Wire' } : rq.mode === 'training' ? { id: 'shed', title: 'The Woodshed', artist: 'Bring your own hands' } : { id: 'x', title: 'Tonight', artist: '' }), stock = stockFor(m.id), W = ctx.narrow ? 30 : 34;
  const print = () => [h('div.lp-art', null, songArt(m, { delay: 0, red: stock === 'red' })), h('div.lp-type', null, typeset(m.title, W, { role: roleFor(m.id), maxLines: 3, maxSize: 7.4, maxHeight: 11 })), h('div.lp-artist.sten.nowrap', null, m.artist || 'Unknown artist'), h('hr.rule'), h('div.row', { style: 'font-size:1.7rem;gap:1.4rem;margin-top:.5rem' }, h('b', null, DIFF_NAME[rq.difficulty] || ''), rq.context?.title ? h('span.nowrap', null, rq.context.title) : m.rating ? skulls(m.rating[rq.difficulty]) : null)];
  const ink = h('div.ld-ink', null, print()), pull = h('div.ld-pull', null, h('i')), phase = h('div.ld-phase.sten'), pc = h('b.ld-pc'), tip = h('p.ld-tip.mark'), bar = h('i'); let goal = 0, p = 0, tipT = 0;
  text(tip, tips[at = (at + 1) % tips.length]); text(phase, 'Finding the tape'); const off = ctx.app.on('loading', ({ phase: f, progress }) => { if (f) text(phase, f); goal = Math.max(goal, Math.min(1, progress || 0)); });
  const el = h('div', null, h('div.ld', null, h('div.ld-poster.paper', { class: stock, style: '--rot:-1.6deg' }, ink, pull), h('div.ld-side', null, h('div.ld-big', null, phase, pc), h('div.meter', null, bar), tip)));
  return { el, backdrop: 'wall', legend: () => null, nav: () => true, leave: () => off?.(), tick: (dt) => { p += (goal - p) * Math.min(1, dt * 7); if (goal - p < .004) p = goal; css(ink, 'clipPath', `inset(-2rem -2rem ${((1 - p) * 100).toFixed(1)}% -2rem)`); css(pull, 'transform', `translateY(${(p * 100).toFixed(1)}%)`); css(bar, '--v', p.toFixed(3)); text(pc, Math.round(p * 100) + '%'); if ((tipT += dt) > 5.5) { tipT = 0; text(tip, tips[at = (at + 1) % tips.length]); } } };
}
