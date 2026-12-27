import { h, svg, fill, toggle } from '../core/dom.js';
import { wearArt } from '../art/goods.js';
import { meter, safe } from '../screens/common.js';
import { plural } from '../core/fmt.js';
/** The characters of this save. Null in a build without them. */
export const rosterOf = (ctx) => ctx.app.profile?.roster || null;
export const face = (c) => h('div.pp-face', null, svg(wearArt(c.base, c.wear)));
export const levelBar = (c) => h('div.pp-lvl', null, h('b.nowrap', null, `Level ${c.level}`), meter(c.progress, 'var(--brass2)'), h('span.nowrap', null, c.full ? 'As good as it gets' : `${c.into} of ${c.need}`));
export const pointsText = (n) => n ? `${plural(n, 'point')} to spend` : '';
/** Somebody large in the hole on the right: the living figure when there is an engine, else a poster. `el` gets the class `real`. */
export function stand(ctx, el) {
  const hole = h('div.sh-hole'), art = h('div.sh-art'); let printed = '';
  return { hole, art, show(who, wear, slot = 'body') {
    const item = { kind: 'wear', who, wear, slot }, real = !!safe(() => ctx.app.previewLook?.(item)), key = JSON.stringify(item); ctx.ui.emit('preview', item); toggle(el(), 'real', real); if (real || key === printed) return; printed = key;
    fill(art, h('div.paper.slap', { style: '--rot:1.3deg' }, h('div.sh-wanted.disp', null, 'Tonight'), svg(wearArt(who, wear)), h('i.scrap', { style: 'top:-2.1rem;left:40%;transform:rotate(-3deg)' })));
  }, end() { ctx.ui.emit('preview', null); safe(() => ctx.app.previewLook?.(null)); } };
}
