import { h, fill, text } from '../core/dom.js';
import { fitSize } from '../art/posters.js';
import { ic, purse } from '../screens/common.js';
import { face, levelBar, pointsText, rosterOf, stand } from './shared.js';
const MEM = { id: null };
/** Everybody who plays here. Green plays as the one under the cursor; whoever that is stands on the menu's stage and goes along into everything for one person. */
export function characters(ctx, params = {}) {
  const R = rosterOf(ctx), list = h('div.scroll.pp-list'), name = h('div.sh-name.disp.misreg'), what = h('div.pp-what'), purseEl = purse(ctx), S = stand(ctx, () => el), focus = ctx.focus({ scroller: list, onChange: (it) => show(it.c) });
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Characters'), h('div.sub', null, 'Who is playing? Each has a level and a skill tree.'), h('div.grow'), purseEl), h('div.cols.sh', null, h('div.col.sh-left', null, list), h('div.sh-right', null, S.hole, S.art, h('div.sh-card', null, name, what))));
  let v; const say = (n) => { name.style.fontSize = fitSize(n, 40, 'disp', 5) + 'rem'; text(name, n); };
  const show = (c) => {
    if (!c) { const last = v.list.find(x => x.id === MEM.id) || v.list[0]; S.show(last?.base || 'vane', {}); say('Somebody New'); fill(what, h('p', null, 'Give them a name, a body and something to wear. They start at level 1, with a skill tree nobody else has.')); return; }
    MEM.id = c.id; S.show(c.base, c.wear); say(c.name); fill(what, levelBar(c), h('p', null, h('span', null, `${c.body}. ${c.songs ? `${c.songs.toLocaleString('en-US')} ${c.songs === 1 ? 'song' : 'songs'} finished.` : 'Has not finished a song yet.'}`), c.points ? h('b.brass', null, `${pointsText(c.points)}.`) : null));
  };
  const play = (c) => { if (c.active) return ctx.go('person', { id: c.id }); const r = R.play(c.id); ctx.sfx('equip'); ctx.toast(r.text, 'good'); draw(focus.index); };
  const make = () => { const r = R.create(); if (!r.ok) { ctx.sfx('deny'); return ctx.toast(r.text, 'warn'); } ctx.sfx('open'); MEM.id = r.character.id; ctx.go('person', { id: r.character.id, fresh: true }); };
  const more = async (c) => {
    const a = await ctx.ask({ title: c.name, text: `Level ${c.level}. A copy gets the same body and clothes, but starts at level 1 with a tree of its own.`, options: [{ label: 'Make a copy', value: 'copy' }, { label: 'Retire them', value: 'gone' }, { label: 'Leave them be', value: null }], cancel: null }); if (!a) return;
    if (a === 'gone' && !await ctx.ask({ title: `Retire ${c.name}?`, text: `Level ${c.level} and everything they learnt goes with them. The clothes stay here. There is no way back.`, stock: 'red', options: [{ label: 'Retire them', value: true }, { label: 'Keep them', value: false }], cancel: false, initial: 1 })) return;
    const r = a === 'copy' ? R.copy(c.id) : R.remove(c.id); ctx.sfx(!r.ok ? 'deny' : a === 'copy' ? 'stamp' : 'rip'); ctx.toast(r.text, r.ok ? 'info' : 'warn'); if (r.character) MEM.id = r.character.id; draw(a === 'gone' ? focus.index : undefined);
  };
  const row = (c) => ({ c, el: h('div.opt.pp-one', { class: c.active ? 'on' : '' }, face(c), h('span.grow', null, h('b.pp-n.nowrap', null, c.name), h('small.nowrap', null, `Level ${c.level}, ${c.body}`)), c.points ? h('b.sh-new', null, c.points === 1 ? '1 point' : `${c.points} points`) : null, c.active ? h('span.pp-now.sten', null, ic('check'), 'Playing') : null), confirm: () => play(c), alt1: () => ctx.go('person', { id: c.id }), alt2: () => ctx.go('skills', { id: c.id }), alt3: () => more(c), legend: { confirm: c.active ? 'Change' : `Play as ${c.name}`, alt1: c.active ? '' : 'Change', alt2: 'Skill tree', alt3: 'Copy or retire' } });
  const draw = (at) => {
    v = R.view(); const rows = v.list.map(row); rows.push({ c: null, el: h('div.opt.pp-one.pp-add', { class: v.room ? '' : 'off' }, h('div.pp-face', null, h('b.disp', null, '+')), h('b.pp-n.grow', null, 'New character')), confirm: make, legend: { confirm: 'Make somebody' } });
    fill(list, rows.map(r => r.el)); const i = v.list.findIndex(c => c.id === (params.id || MEM.id || v.active)); params.id = null; focus.set(rows, at !== undefined ? Math.min(at, rows.length - 1) : Math.max(0, i)); ctx.relegend();
  };
  draw(); return { el, focus, viewport: S.hole, get backdrop() { return ctx.app.engine && ctx.app.previewLook ? 'scrim' : 'wall'; }, legend: () => ({ back: 'Back', move: 'People', ...focus.current?.legend }), leave: () => { S.end(); purseEl?._off?.(); } };
}
