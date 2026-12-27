import { h, svg, fill, text } from '../core/dom.js';
import { playerPortrait } from '../art/goods.js';
import { fitSize } from '../art/posters.js';
import { num, plural } from '../core/fmt.js';
import { safe, icf, kv, meter, stars } from './common.js';
const TABS = ['Record', 'Trophies', 'Diary'];
/** The rap sheet: who you are, what you have won, what you played. Yellow and blue turn the page. */
export function stats(ctx, params = {}) {
  const P = ctx.app.profile; let tab = Math.max(0, TABS.indexOf(params.tab) >= 0 ? TABS.indexOf(params.tab) : +params.tab || 0);
  const head = h('div.ra-tabs'), body = h('div.scroll.ra-rows'), sub = h('div.sub'), focus = ctx.focus({ scroller: body, wrap: false }), d = safe(() => P.header(), {}) || {};
  const card = h('div.ra-card.paper.kraft', null, h('div.row.sten', { style: 'justify-content:space-between;font-size:1.7rem' }, h('span', null, 'Musicians\' Union'), h('span', null, 'No. 0451')), svg(playerPortrait(ctx.app)), h('div.n.disp', { style: `font-size:${fitSize(d.name || 'Nobody', ctx.narrow ? 20 : 29, 'disp', 4.6)}rem` }, d.name || 'Nobody'), h('div.r', null, h('b', null, `Level ${d.level || 1}. `), d.rank || ''), meter(d.progress, '#b3150a'), h('div.x', null, d.nextUnlock || `${num(d.need - d.into)} fame to the next level`), h('i.scrap', { style: 'top:-2.1rem;left:36%;transform:rotate(-4deg)' }));
  const VIEW = [
    () => { text(sub, 'Everything anybody wrote down.'); const groups = safe(() => P.statsView(), []) || [], els = groups.map(g => h('div.ra-g', null, h('div.hd.sten', null, g.title), g.rows.map(r => kv(r.label, r.value)))); fill(body, h('div.ra-groups', null, els)); return []; },
    () => {
      const l = safe(() => P.achievementsView(), []) || [], n = l.filter(a => a.done).length; text(sub, `${n} of ${l.length} trophies.`); l.sort((a, b) => b.done - a.done || (b.at || 0) - (a.at || 0) || b.progress - a.progress);
      const rows = l.map(a => ({ el: h('div.opt.ac', { class: (a.done ? 'done ' : '') + (a.secret ? 'secret' : '') }, icf(a.secret && !a.done ? 'question' : a.icon, 'trophy'), h('div.grow', null, h('div.nm.nowrap', null, a.secret && !a.done ? 'A secret' : a.name), h('div.dim.nowrap', null, a.secret && !a.done ? 'You will know it when you have done it.' : a.text)), h('div.rt', null, a.done ? h('b', null, 'Done') : a.need > 1 ? [h('span', null, `${num(a.have)} of ${num(a.need)}`), meter(a.progress, 'var(--brass2)')] : null, a.reward ? h('span.brass', null, a.reward) : null)) })); fill(body, rows.map(r => r.el)); return rows;
    },
    () => {
      const l = safe(() => P.historyView(60), []) || []; text(sub, l.length ? `The last ${plural(l.length, 'show')}.` : 'Nothing yet.');
      const rows = l.map(r => { const m = ctx.app.library?.songs?.find(s => s.id === (r.songId || r.id)); return { el: h('div.opt.hi', null, h('span.m.dim', null, r.when), h('span.grow.nowrap', null, r.title || m?.title || 'A song you no longer have'), r.failed ? h('b.blood', null, 'Booed off') : r.stars !== undefined ? stars(r.stars) : null, h('b', { style: 'width:10rem;text-align:right' }, r.failed ? '' : num(r.score)), h('b.brass', { style: 'width:8rem;text-align:right' }, r.cashText || '')), confirm: m ? () => ctx.go('song', { id: m.id }) : null, legend: m ? { confirm: 'Open the song' } : {} }; });
      fill(body, rows.length ? rows.map(r => r.el) : h('div.center', { style: 'height:100%' }, h('div.disp', { style: 'font-size:5rem' }, 'No record yet'), h('p', { style: 'font-size:2rem;margin-top:1rem' }, 'Play something and it goes in here. Forever.'))); return rows;
    },
  ];
  const draw = () => { fill(head, TABS.map((t, i) => { const e = h('span.sh-tab.sten', { class: i === tab ? 'on' : '' }, t); e.addEventListener('click', () => turn(i)); return e; })); body.scrollTop = 0; focus.set(VIEW[tab](), 0); ctx.relegend(); };
  const turn = (i) => { tab = (i + TABS.length) % TABS.length; ctx.sfx('open'); draw(); };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Track Record'), sub, h('div.grow'), head), h('div.cols.rap', null, card, body)); draw();
  return { el, focus, backdrop: 'wall', legend: () => ({ back: 'Back', alt1: TABS[(tab + TABS.length - 1) % TABS.length], alt2: TABS[(tab + 1) % TABS.length], move: focus.items.length ? 'Scroll' : '', ...focus.current?.legend }), nav: (d2, info) => { if (d2 === 'alt1' || d2 === 'left') { turn(tab - 1); return true; } if (d2 === 'alt2' || d2 === 'right') { turn(tab + 1); return true; } if ((d2 === 'up' || d2 === 'down') && focus.items.length && info?.step > 1) { focus.move((d2 === 'up' ? -1 : 1) * info.step); return true; } return !focus.items.length && (d2 === 'up' || d2 === 'down'); }, whammy: (v, dt) => { if (focus.items.length) body.scrollTop += v * dt * 1600; } };
}
