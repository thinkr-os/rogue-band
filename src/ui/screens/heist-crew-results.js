import { h, fill } from '../core/dom.js';
import { breakLines, fitSize } from '../art/posters.js';
import { inkText } from '../band/lineup.js';
import { results as band } from '../band/results.js';
import { PART_ICON } from '../band/words.js';
import { mark } from '../band/icons.js';
import { meter } from './common.js';
/**
 * After a crew's stop: the band's page with everybody's card on it, but the middle says what it meant for the job, and the way on leads back to the job instead of
 * playing a stop again that is already over. Every other song keeps the page it had.
 */
export function results(ctx, params = {}) {
  const { app } = ctx, d = params.results ? params : app.lastResults || {}, o = d.rewards || {}, m = o.mode, s = band(ctx, params), mid = s.el?.querySelector('.bn-mid'), acts = s.el?.querySelector('.rs-acts'); if (!d.request?.goal?.crew || !m || !mid || !acts || !o.next?.length) return s;
  const P = d.request.players, c = m.crew, asked = (e) => { const p = P.find(p => p.id === e.id); return h('span.cgr-who', { style: `--pc:${p?.hex || '#efe6d2'};--pt:${inkText(p?.color)}` }, h('i', null, mark(PART_ICON[p?.part] || 'guitar')), e.away ? 'had nothing to do' : h('span', null, h('b', null, `${Math.round(e.percent)}%`), `, ${e.asked}% asked`)); };
  fill(mid, h('div.rs-ct.sten', null, m.title), c ? h('div.cgr-sum', null, h('b.sten', { class: m.good ? '' : 'blood' }, `${c.percent}%`), h('div.grow', null, h('div.dim', null, c.each.length > 1 ? 'of what was asked of you together' : 'of what was asked'), h('div.cgr-each', null, c.each.map(asked)))) : null, h('div.cgr-lines', null, m.lines.slice(0, ctx.narrow ? 3 : 4).map(l => h('div', null, l))), h('div.rs-cover', null, h('span', null, `Morale ${m.cover} of ${m.coverMax}`), meter(m.cover / m.coverMax, m.cover / m.coverMax < .35 ? 'var(--blood)' : 'var(--bone)')));
  const head = s.el.querySelector('.rs-head'); if (o.headline && head) { const W = ctx.narrow ? 40 : Math.max(15, .6 * (60 * innerWidth / innerHeight - 36) - 32), L = breakLines(o.headline, o.headline.length > 16 ? 2 : 1); fill(head, L.map(l => h('div.disp.misreg', { style: `font-size:${fitSize(l, W, 'disp', L.length > 1 ? 5.6 : 7.2).toFixed(2)}rem` }, l))); }
  const on = () => { ctx.sfx('confirm'); app.quit(); ctx.reset(['menu', 'heist']); }, items = o.next.map((n, i) => ({ el: h('div.opt.rs-act', { class: i ? '' : 'first' }, h('span.grow', null, n.label)), confirm: on, legend: { confirm: 'On with it' } })); fill(acts, items.map(i => i.el)); s.focus.set(items, 0); s.back = () => { on(); return true; }; const legend = s.legend; s.legend = () => { const l = legend(); return l.back ? { ...l, back: '' } : l; }; return s;
}
