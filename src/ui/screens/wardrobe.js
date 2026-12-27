import { h, svg, fill, text, toggle } from '../core/dom.js';
import { goodsArt, wearArt, clothSwatch } from '../art/goods.js';
import { fitSize } from '../art/posters.js';
import { OWN, SLOTS } from '../../modes/closet.js';
import { CAST } from '../../modes/heist/who.js';
import { safe, purse, ic, meter } from './common.js';
const MEM = { who: null, slot: 'body' };
const SHORT = { vane: 'Vane', stitch: 'Stitch', boiler: 'Boiler', hollow: 'Hollow', static: 'Static', vesper: 'Vesper', gorehorn: 'Gorehorn' }, NEXT = { body: 'Outfits', head: 'Heads', extra: 'Extras', dye: 'Colours', pattern: 'Patterns' };
const TAG = { equipped: 'On', owned: 'Yours' }, USUAL = 'usual';
/**
 * The wardrobe: a character, a slot, a piece. Strum through the pieces, yellow and blue turn to the next slot, orange to the next character.
 * Whatever the cursor is on is worn at once by the figure in the hole on the right, bought or not: app.previewLook({kind: 'wear', who, wear, slot}). Without a live picture a printed one shows
 * the character and the colours. params.who opens it on somebody; Back goes to wherever it was opened from.
 * params.char: for one of the saved characters (people/person.js). Then the faces are the bodies they could have, and turning to one puts it on.
 */
export function wardrobe(ctx, params = {}) {
  const app = ctx.app, own = params.char && app.profile?.roster, me = own?.get(params.char) || null, X = me ? ctx.x.closet?.for(me.id) : ctx.x.closet; if (!X) return { el: h('div', null, h('div.center.grow', null, h('div.disp', { style: 'font-size:5.4rem' }, 'Moths'), h('p', { style: 'font-size:2rem' }, 'There is no wardrobe in this build.'))), legend: () => ({ back: 'Back' }) };
  const bodies = me && own.bodies().filter(b => b.open).map(b => b.id), people = me ? bodies.includes(me.base) ? bodies : [me.base, ...bodies] : CAST.map(c => c.id), lead = () => safe(() => app.profile.look().villain), ours = (w) => ['owned', 'equipped'].includes(safe(() => ctx.x.shop.item(`villain:${w}`).state));
  MEM.who = me?.base || [params.who, MEM.who, lead()].find(w => people.includes(w)) || people[0]; let v, printed = '';
  const cast = h('div.wd-cast'), tabs = h('div.sh-tabs.wd-tabs'), list = h('div.scroll.sh-list'), blurb = h('div.sh-blurb.mark'), hole = h('div.sh-hole'), art = h('div.sh-art'), name = h('div.sh-name.disp.misreg'), what = h('p.sh-what'), deal = h('div.sh-deal'), way = h('div.wd-way'), sub = h('div.sub'), purseEl = purse(ctx);
  const focus = ctx.focus({ scroller: list, onChange: (it) => show(it.item) });
  const rail = () => v.rails.find(r => r.kind === MEM.slot), changed = () => SLOTS.some(s => v.wear[s] !== OWN[s]);
  const look = (wear) => {
    const item = { kind: 'wear', who: MEM.who, wear, slot: MEM.slot }, real = !!safe(() => app.previewLook?.(item)), key = JSON.stringify(item); ctx.ui.emit('preview', item); toggle(el, 'real', real); if (real || key === printed) return;
    const same = printed.startsWith(`{"kind":"wear","who":"${MEM.who}"`); printed = key; fill(art, h('div.paper', { class: same ? '' : 'slap', style: '--rot:1.3deg' }, h('div.sh-wanted.disp', null, 'Tonight'), svg(wearArt(MEM.who, wear)), h('i.scrap', { style: 'top:-2.1rem;left:40%;transform:rotate(-3deg)' })));
  };
  const say = (n, t) => { name.style.fontSize = fitSize(n, 40, 'disp', 5) + 'rem'; text(name, n); text(what, t); };
  /** What is left to do, as words and a bar. */
  const towards = (t, p) => fill(way, t ? h('span', null, p ? t.replace(/ \([\d,]+ so far\)/, '') : t) : null, p ? [meter(p.have / p.of, 'var(--brass2)'), h('b', null, `${p.have.toLocaleString('en-US')} of ${p.of.toLocaleString('en-US')}${p.unit ? ` ${p.unit}` : ''}`)] : null);
  const show = (i) => {
    if (i.id === USUAL) { look({ ...OWN }); say(i.name, 'Everything off, and back into what they turned up in. You keep the rest.'); fill(deal, changed() ? null : h('span.sten', null, 'Nothing to undo')); return towards(); }
    look({ ...v.wear, [i.kind]: i.key }); say(i.name, i.text); const sale = i.state === 'buyable' || i.state === 'poor';
    fill(deal, i.state === 'equipped' ? h('span.stamp.hit', { style: '--rot:-4deg' }, 'On') : i.state === 'owned' ? h('span.sten', null, 'Yours') : i.state === 'locked' ? [ic('lock'), h('span.sten', null, i.price ? `${i.priceText}, but not yet` : i.priceText)] : [h('span.tape.bone', null, i.priceText), i.state === 'poor' ? h('span.dim', null, `$${i.need.toLocaleString('en-US')} short`) : null], shared(i) && i.key !== 'none' ? h('span.dim', null, 'Fits all seven') : null);
    towards(i.state === 'locked' ? i.lockText : sale && i.earnText ? `Or for nothing: ${i.earnText[0].toLowerCase()}${i.earnText.slice(1)}` : null, i.state === 'locked' || sale ? i.progress : null);
  };
  const shared = (i) => !i.id.includes('.') && i.key !== OWN[i.kind];
  const on = (i) => { const r = X.wear(MEM.who, i.id); ctx.sfx(r.ok ? 'equip' : 'deny'); if (!r.ok) ctx.toast(r.text, 'warn'); draw(focus.index); };
  const act = async (i) => {
    if (i.id === USUAL) { if (!changed()) { ctx.sfx('deny'); return ctx.toast('This is how they always were.'); } const who = MEM.who; if (!await ctx.ask({ title: 'As they always were?', text: `${v.name} goes back to the usual clothes. Everything you own stays on the rail.`, options: [{ label: 'Change back', value: true }, { label: 'Leave it on', value: false }], cancel: false })) return; const r = X.reset(who); ctx.sfx('rip'); ctx.toast(r.text); return draw(focus.index); }
    if (i.state === 'equipped') { ctx.sfx('deny'); return ctx.toast('Already on.'); } if (i.state === 'locked') { ctx.sfx('deny'); return ctx.toast(`${i.lockText}.`, 'warn'); } if (i.state === 'owned') return on(i);
    if (i.state === 'poor') { ctx.sfx('deny'); return ctx.toast(`${i.priceText} for that. You are $${i.need.toLocaleString('en-US')} short.`, 'warn'); }
    if (!await ctx.ask({ title: i.name, text: `${i.priceText}, no refunds. You have ${v.cashText}.${shared(i) ? ' It fits all seven.' : ''}`, options: [{ label: 'Take it', value: true }, { label: 'Put it back', value: false }], cancel: false })) return;
    const r = X.buy(i.id); if (!r.ok) { ctx.sfx('deny'); return ctx.toast(r.text, 'warn'); } X.wear(MEM.who, i.id); ctx.sfx('buy'); draw(focus.index); ctx.toast(`${i.name}, paid for and on.`, 'cash');
  };
  const LEG = { owned: 'Put it on', equipped: '', buyable: 'Buy', poor: 'Too dear', locked: 'Locked' };
  const row = (i) => { const mark = i.kind === 'dye' && i.key !== 'own' ? svg(clothSwatch(i.key, 'plain')) : i.kind === 'pattern' && i.key !== 'plain' ? svg(clothSwatch(v.wear.dye, i.key)) : null; return { item: i, el: h('div.opt.sh-item', { class: i.state }, i.state === 'locked' ? ic('lock') : i.state === 'equipped' ? ic('check') : h('i.ic'), mark, h('span.grow.nowrap', null, i.name), i.fresh ? h('b.sh-new', null, 'New') : null, h('span.sh-price', null, TAG[i.state] || (i.state === 'locked' ? i.progress ? `${i.progress.have.toLocaleString('en-US')} / ${i.progress.of.toLocaleString('en-US')}` : '' : i.priceText))), confirm: () => act(i), legend: { confirm: LEG[i.state] } }; };
  const draw = (at) => {
    v = X.view(MEM.who); const r = rail(); fill(cast, people.map(w => { const e = h('div.wd-one', { class: w === MEM.who ? 'on' : '' }, h('div.wd-face', null, svg(goodsArt('villain', w))), h('span.sten', null, SHORT[w]), X.view(w).rails.some(q => q.items.some(i => i.fresh && !shared(i))) ? h('i.new') : null); e.addEventListener('click', () => person(w)); return e; }));
    fill(tabs, v.rails.map(q => { const e = h('span.sh-tab.sten', { class: q.kind === MEM.slot ? 'on' : '' }, q.name, q.fresh ? h('i.new') : null); e.addEventListener('click', () => slot(q.kind)); return e; }));
    const played = !me && own !== null && app.profile?.roster?.active; text(sub, me ? `${me.name}, as ${v.name}. Bought once, and everybody may wear it.` : played && played.base === MEM.who ? `${played.name} wears this.` : MEM.who === lead() ? `${v.name} leads the band.` : ours(MEM.who) ? 'Plays in the band when somebody else leads.' : 'Plays in the band. Not yours to lead with yet.'); text(blurb, `${r.text} ${r.owned} of ${r.items.length} yours.`);
    const usual = { id: USUAL, name: 'As they always were' }, rows = [...r.items.map(row), { item: usual, el: h('div.opt.sh-item.wd-usual', { class: changed() ? '' : 'locked' }, ic('repeat'), h('span.grow', null, usual.name)), confirm: () => act(usual), legend: { confirm: changed() ? 'Change back' : '' } }];
    fill(list, rows.map(x => x.el)); focus.set(rows, at ?? Math.max(0, r.items.findIndex(i => i.state === 'equipped'))); X.markSeen(MEM.who, MEM.slot); ctx.relegend();
  };
  const slot = (k) => { MEM.slot = k; ctx.sfx('open'); draw(); }, turn = (n) => slot(SLOTS[(SLOTS.indexOf(MEM.slot) + n + SLOTS.length) % SLOTS.length]), person = (w) => { if (me && !own.change(me.id, { base: w }).ok) return ctx.sfx('deny'); MEM.who = w; ctx.sfx('open'); draw(); }, along = (n) => person(people[(people.indexOf(MEM.who) + n + people.length) % people.length]);
  const near = (n) => NEXT[SLOTS[(SLOTS.indexOf(MEM.slot) + n + SLOTS.length) % SLOTS.length]];
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Wardrobe'), sub, h('div.grow'), purseEl), h('div.cols.sh', null, h('div.col.sh-left', null, cast, tabs, blurb, list), h('div.sh-right', null, hole, art, h('div.sh-card', null, name, what, deal, way))));
  draw();
  return { el, focus, viewport: hole, get backdrop() { return app.engine && app.previewLook ? 'scrim' : 'wall'; }, legend: () => ({ back: 'Back', move: 'Pieces', alt1: near(-1), alt2: near(1), ...(people.length > 1 ? { alt3: me ? 'Next body' : 'Next character' } : {}), ...focus.current?.legend }), leave: () => { ctx.ui.emit('preview', null); safe(() => app.previewLook?.(null)); purseEl?._off?.(); },
    nav: (d) => { if (d === 'alt1' || d === 'left') { turn(-1); return true; } if (d === 'alt2' || d === 'right') { turn(1); return true; } if (people.length < 2 && ['alt3', 'pagedown', 'pageup'].includes(d)) { ctx.sfx('deny'); return true; } if (d === 'alt3' || d === 'pagedown') { along(1); return true; } if (d === 'pageup') { along(-1); return true; } return false; } };
}
