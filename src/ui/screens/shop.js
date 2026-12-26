import { h, svg, fill, text, toggle } from '../core/dom.js';
import { goodsArt, wearArt } from '../art/goods.js';
import { CAST } from '../../modes/heist/who.js';
import { fitSize } from '../art/posters.js';
import { safe, purse, ic } from './common.js';
const MEM = { shelf: 0, at: {} };
const TAG = { equipped: 'In use', owned: 'Yours', poor: '', buyable: '', locked: '' };
const PIECE = { guitar: 'Guitar', board: 'Highway', gems: 'Notes', flames: 'Flames' };
/** The matching sets as one more shelf. Older profiles without sets simply do not get it. */
const setShelf = (X, v) => !v.sets?.length || !X.equipSet ? [] : [{ kind: 'set', name: 'Sets', text: 'A guitar, and the neck that was made for it.', owned: v.sets.filter(s => s.complete).length, fresh: false, items: v.sets.map(s => ({ ...s, kind: 'set', set: null, state: s.worn ? 'equipped' : s.owned ? 'owned' : 'locked', pieces: s.items.map(id => X.item(id)) })) }];
/** The way into the wardrobe: a shelf with the seven of them on it. Every line opens the screen `wardrobe` on somebody. */
const closetShelf = (X, W) => { if (!W) return []; const all = CAST.map(c => W.view(c.id)), pieces = all.map(v => v.rails.flatMap(r => r.items)), own = new Map(pieces.flat().map(i => [i.id, i.state === 'owned' || i.state === 'equipped'])); return [{ kind: 'wardrobe', name: 'Wardrobe', text: 'Clothes for all seven.', owned: [...own.values()].filter(Boolean).length, of: own.size, fresh: pieces.flat().some(i => i.fresh), items: all.map(v => { const it = X.item(`villain:${v.who}`); return { id: `closet:${v.who}`, kind: 'closet', key: v.who, name: v.name, text: it.text, state: 'owned', owned: v.owned, total: v.total, fresh: v.rails.some(r => r.items.some(i => i.fresh && i.id.includes('.'))), set: null }; }) }]; };
/**
 * The Black Market. The right half is a hole for the 3D view: every focused item is announced as ui event 'preview' {kind, key, id} (null when leaving).
 * If the app has `previewLook(item|null)` and it returns true, the engine draws the item in ui.viewport and the printed version stays away.
 */
export function shop(ctx) {
  const X = ctx.x.shop, app = ctx.app; if (!X) return { el: h('div', null, h('div.center.grow', null, h('div.disp', { style: 'font-size:5.4rem' }, 'Shutters down'), h('p', { style: 'font-size:2rem' }, 'The market is closed in this build.'))), legend: () => ({ back: 'Back' }) };
  const stock = () => { const w = X.view(); w.shelves = [...w.shelves, ...setShelf(X, w), ...closetShelf(X, ctx.x.closet)]; return w; }; let v = stock(), art = null; MEM.shelf = Math.min(MEM.shelf, v.shelves.length - 1); const tabs = h('div.sh-tabs'), list = h('div.scroll.sh-list'), blurb = h('div.sh-blurb.mark'), hole = h('div.sh-hole'), art2 = h('div.sh-art'), name = h('div.sh-name.disp.misreg'), what = h('p.sh-what'), deal = h('div.sh-deal'), purseEl = purse(ctx), tip = h('div.sub');
  const focus = ctx.focus({ scroller: list, onChange: (it, i) => { MEM.at[v.shelves[MEM.shelf].kind] = i; show(it.item); } });
  const print = (kind, key, title) => fill(art2, h('div.paper.slap', { class: kind === 'villain' ? 'kraft' : kind === 'board' || kind === 'flames' ? 'ink' : '', style: '--rot:1.3deg' }, kind === 'villain' ? h('div.sh-wanted.disp', null, 'Wanted') : null, svg(kind === 'villain' ? wearArt(key, safe(() => ctx.x.closet.wearing(key), {})) : goodsArt(kind, key)), title || null, h('i.scrap', { style: 'top:-2.1rem;left:40%;transform:rotate(-3deg)' })));
  const showSet = (s) => {
    const [guitar, ...rest] = s.pieces, real = !!safe(() => app.previewLook?.({ kind: 'guitar', key: guitar.key, id: guitar.id })); ctx.ui.emit('preview', { kind: 'guitar', key: guitar.key, id: guitar.id, set: s.id }); toggle(el, 'real', real);
    if (!real && art !== s.id) { art = s.id; print('guitar', guitar.key, h('div.sh-trio', null, rest.map(p => h('div', null, svg(goodsArt(p.kind, p.key)))))); }
    name.style.fontSize = fitSize(s.name, real ? 60 : 38, 'disp', 6.2) + 'rem'; text(name, s.name); text(what, s.text);
    fill(deal, h('div.sh-bits', null, s.pieces.map(p => h('div', { class: p.state === 'owned' || p.state === 'equipped' ? 'has' : '' }, ic(p.state === 'owned' || p.state === 'equipped' ? 'check' : p.state === 'locked' ? 'lock' : 'cash'), h('span.dim', null, PIECE[p.kind]), h('span', null, p.name), p.state === 'poor' || p.state === 'buyable' ? h('b', null, p.priceText) : null))));
  };
  const showCloset = (i) => { const item = { kind: 'villain', key: i.key, id: `villain:${i.key}` }, real = !!safe(() => app.previewLook?.(item)); ctx.ui.emit('preview', item); toggle(el, 'real', real); if (!real && art !== i.id) { art = i.id; print('villain', i.key); } name.style.fontSize = fitSize(i.name, real ? 60 : 38, 'disp', 6.2) + 'rem'; text(name, i.name); text(what, i.text); fill(deal, h('span.sten', null, `${i.owned} of ${i.total} pieces yours`)); };
  const dress = (who) => ctx.go('wardrobe', { who });
  const show = (i) => {
    if (i.kind === 'set') return showSet(i); if (i.kind === 'closet') return showCloset(i);
    const real = !!safe(() => app.previewLook?.({ kind: i.kind, key: i.key, id: i.id })); ctx.ui.emit('preview', { kind: i.kind, key: i.key, id: i.id }); toggle(el, 'real', real);
    if (!real && art !== i.id) { art = i.id; print(i.kind, i.key); }
    name.style.fontSize = fitSize(i.name, real ? 60 : 38, 'disp', 6.2) + 'rem'; text(name, i.name); text(what, i.text);
    fill(deal, i.state === 'equipped' ? h('span.stamp.hit', { style: '--rot:-4deg' }, 'In use') : i.state === 'owned' ? h('span.sten', null, 'Yours') : i.state === 'locked' ? [ic('lock'), h('span', null, i.lockText || 'Not for sale')] : [h('span.tape.bone', null, i.priceText), i.state === 'poor' ? h('span.dim', null, `$${i.need.toLocaleString('en-US')} short`) : null]);
  };
  const wear = (id) => { const r = X.equipSet(id); ctx.sfx(r.ok ? 'equip' : 'deny'); ctx.toast(r.text, r.ok ? '' : 'warn'); if (r.ok) draw(); };
  const setOf = (i) => i.set ? v.sets?.find(s => s.name === i.set) : null;
  const act = (i) => {
    if (i.kind === 'closet') return dress(i.key);
    if (i.kind === 'set') { if (i.state !== 'locked' && i.state !== 'equipped') return wear(i.id); if (i.state === 'equipped') { ctx.sfx('deny'); return ctx.toast('Already on, all of it.'); } MEM.shelf = v.shelves.findIndex(s => s.kind === 'guitar'); MEM.at.guitar = v.shelves[MEM.shelf].items.findIndex(x => x.id === i.items[0]); ctx.sfx('open'); return draw(); }
    if (i.state === 'equipped') { ctx.sfx('deny'); ctx.toast('Already on.'); return; } if (i.state === 'locked') { ctx.sfx('deny'); ctx.toast(i.lockText || 'Not for sale.', 'warn'); return; }
    if (i.state === 'owned') { const r = X.equip(i.id); ctx.sfx(r.ok ? 'equip' : 'deny'); if (!r.ok) ctx.toast(r.text, 'warn'); return draw(); }
    if (i.state === 'poor') { ctx.sfx('deny'); ctx.toast(`${i.priceText} for that. You are $${i.need.toLocaleString('en-US')} short.`, 'warn'); return; }
    ctx.ask({ title: i.name, text: `${i.priceText}, no receipt. You have ${v.cashText}.`, options: [{ label: 'Take it', value: true }, { label: 'Put it back', value: false }], cancel: false }).then(ok => { if (!ok) return; const r = X.buy(i.id); if (!r.ok) { ctx.sfx('deny'); return ctx.toast(r.text, 'warn'); } ctx.sfx('buy'); X.equip(i.id); draw(); ctx.toast(r.text || `${i.name}. Suits you.`, 'cash'); });
  };
  const draw = () => {
    v = stock(); text(tip, v.tip); const s = v.shelves[MEM.shelf]; fill(tabs, v.shelves.map((x, i) => { const e = h('span.sh-tab.sten', { class: i === MEM.shelf ? 'on' : '' }, x.name, x.fresh ? h('i.new') : null); e.addEventListener('click', () => shelf(i)); return e; })); text(blurb, `${s.text} ${s.owned} of ${s.of || s.items.length} yours.`);
    const items = s.items.map(i => ({ item: i, el: h('div.opt.sh-item', { class: i.state }, i.state === 'locked' ? ic('lock') : i.state === 'equipped' ? ic('check') : h('i.ic'), h('span.grow.nowrap', null, i.name), i.fresh ? h('b.sh-new', null, 'New') : null, h('span.sh-price', null, i.total ? i.worn ? 'In use' : `${i.owned} of ${i.total}` : TAG[i.state] || (i.state === 'locked' ? '' : i.priceText))), confirm: () => act(i), alt3: i.kind === 'villain' && ctx.x.closet ? () => dress(i.key) : setOf(i)?.owned > 1 && !setOf(i).worn ? () => wear(setOf(i).id) : null, legend: { confirm: i.kind === 'closet' ? 'Open the wardrobe' : i.kind === 'set' ? { owned: i.complete ? 'Put it all on' : 'Wear what you have', equipped: 'In use', locked: 'Show me the guitar' }[i.state] : { owned: 'Put it on', equipped: 'In use', buyable: 'Buy', poor: 'Too dear', locked: 'Locked' }[i.state], alt3: i.kind === 'villain' && ctx.x.closet ? 'Wardrobe' : setOf(i)?.owned > 1 && !setOf(i).worn ? 'Whole set' : null } }));
    fill(list, items.map(i => i.el)); const at = MEM.at[s.kind] ?? Math.max(0, s.items.findIndex(i => i.state === 'equipped')); focus.set(items, at); if (s.kind !== 'wardrobe') X.markSeen(s.kind);
  };
  const shelf = (i) => { MEM.shelf = (i + v.shelves.length) % v.shelves.length; ctx.sfx('open'); draw(); };
  const el = h('div', null, h('header.head', null, h('h1.misreg', null, 'Black Market'), tip, h('div.grow'), purseEl), tabs, h('div.cols.sh', null, h('div.col.sh-left', null, blurb, list), h('div.sh-right', null, hole, art2, h('div.sh-card', null, name, what, deal))));
  draw();
  return { el, focus, viewport: hole, get backdrop() { return app.engine && app.previewLook ? 'scrim' : 'wall'; }, legend: () => ({ back: 'Back', move: 'Goods', alt1: 'Previous shelf', alt2: 'Next shelf', ...focus.current?.legend }), leave: () => { ctx.ui.emit('preview', null); safe(() => app.previewLook?.(null)); purseEl?._off?.(); },
    nav: (d) => { if (d === 'alt1' || d === 'left') { shelf(MEM.shelf - 1); return true; } if (d === 'alt2' || d === 'right') { shelf(MEM.shelf + 1); return true; } return false; } };
}
