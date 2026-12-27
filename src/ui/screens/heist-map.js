import { h, svg, fill } from '../core/dom.js';
import { heroPortrait, emblem } from '../art/illustrations.js';
import { ic, icf, safe } from './common.js';
import { planMap, TYPE } from './heist-parts.js';
import { kindIcon, whose } from './heist-crew.js';
/** The whole act, stop by stop: where you have been, every way on from here and what waits there. For looking only, so it can be opened at any moment. */
export function atlas(ctx, v, focus) {
  const nodes = v.map.nodes, info = h('div.hs-info.paper'), see = nodes.filter(n => n.state !== 'missed').sort((a, b) => a.row - b.row || a.col - b.col), plan = planMap(v, { wide: !ctx.narrow, onPick: id => focus.to(items.findIndex(x => x.n.id === id)), all: true }), X = v.hero, left = nodes.filter(n => ['open', 'ahead'].includes(n.state));
  const WORD = { done: 'Done', here: 'You are here', open: 'You can go here next', ahead: 'Further on' };
  const items = see.map(n => ({ n, el: plan.els.get(n.id), focus: () => { const f = n.foe; fill(info, h('div.hs-pic', null, svg(f ? heroPortrait(f.id) : emblem(TYPE[n.type]))), h('div.grow', null, h('div.dim', null, WORD[n.state], n.crew ? whose(n) : null), h('div.sten', { style: 'font-size:3rem' }, n.peek || n.name, f && n.type !== 'boss' ? `: ${f.name}` : ''), h('p', null, f ? `${f.title}. ` : '', n.text), n.contracts.slice(0, 2).map(c => h('div.hs-term', null, icf('quill'), h('span', null, h('b', null, c.name + ': '), c.text))))); } }));
  // What the signs mean, and how many of each are still in reach.
  const kinds = v.crew ? [] : [...new Set(nodes.map(n => n.type))].filter(t => t !== 'boss').sort((a, b) => Object.keys(TYPE).indexOf(a) - Object.keys(TYPE).indexOf(b)), key = h('div.hm-key.paper.ink', null, kinds.map(t => { const n = nodes.find(x => x.type === t), c = left.filter(x => x.type === t).length; return h('div', { class: c ? '' : 'off' }, ic(TYPE[t]), h('b.nowrap', null, n.name), h('span', null, `×${c}`)); }), v.crew ? crewKey(nodes, left) : null, h('div', null, ic('crown'), h('b.nowrap', null, X.name), h('span', null, '')));
  const el = h('div.hmap', null, h('div.hs-plan.paper.ink', null, h('div.hs-road', null, plan.el)), h('div.hs-under', null, key, info));
  return { el, items, at: Math.max(0, items.findIndex(x => x.n.state === 'here') >= 0 ? items.findIndex(x => x.n.state === 'here') : items.findIndex(x => x.n.state === 'open')) };
}
/** With a crew the same kind of stop can be for one, two or all of you, so the signs are counted by who they are for. */
const crewKey = (nodes, left) => { const id = (n) => kindIcon(n) || TYPE[n.type], seen = new Map(); for (const n of nodes) if (n.type !== 'boss' && !seen.has(id(n))) seen.set(id(n), n.name); return [...seen].map(([k, name]) => { const c = left.filter(n => n.type !== 'boss' && id(n) === k).length; return h('div', { class: c ? '' : 'off' }, ic(k), h('b.nowrap', null, name), h('span', null, `×${c}`)); }); };
/** The same map on a page of its own, for the pause page in the middle of a song. */
export function heistmap(ctx) {
  const focus = ctx.focus(), v = safe(() => ctx.app.heist.view()), main = h('div.hs-main'), el = h('div', null, h('header.head', null, h('h1.misreg', null, 'The Map'), h('div.sub', null, v ? `Act ${v.act}: ${v.actName}. ${Math.round(v.cover)} of ${v.coverMax} Morale left.` : '')), h('div.cols.hs', null, main));
  if (v?.map) { const a = atlas(ctx, v, focus); fill(main, a.el); focus.set(a.items, a.at); } else fill(main, h('p.hs-lead', null, 'You are not on tour.'));
  return { el, focus, backdrop: 'dark', legend: () => ({ back: 'Back', move: 'Stops', confirm: '' }) };
}
