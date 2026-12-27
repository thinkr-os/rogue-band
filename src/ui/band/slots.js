import { h, fill, css, toggle } from '../core/dom.js';
import { fitSize } from '../art/posters.js';
import { DIFF_NAME } from '../screens/common.js';
import { PLACES } from './lineup.js';
import { PART_ICON } from './words.js';
import { mark } from './icons.js';
/**
 * The four player places, small, on the main menu: who is in, on what, and where there is still room. Yellow or a click opens the band page, which changes them.
 * Null without app.room.
 */
export function playerStrip(ctx) {
  const room = ctx.app.room; if (!room?.line) return null; const go = (at) => ctx.go('band', at === undefined ? {} : { at });
  const boxes = Array.from({ length: PLACES }, (_, i) => { const el = h('div.ps-slot', { 'data-i': i }); el.addEventListener('click', (e) => { e.stopPropagation(); go(i); }); return el; }), el = h('div.ps-strip', null, boxes);
  const draw = () => { const P = new Map(room.people.map(p => [p.id, p])); room.line.places.forEach((s, i) => { const p = s && !s.ghost ? P.get(s.id) : null, b = boxes[i]; toggle(b, 'on', !!p); toggle(b, 'off', !!p && !p.here); css(b, '--pc', p ? p.hex : 'transparent'); fill(b, h('b.ps-n.sten', null, i + 1), ...(p ? [mark(PART_ICON[p.part]), h('span.ps-t', null, h('b.nowrap', p.name.length > 7 ? { style: `--fs:${fitSize(p.name, 7, "body", 2).toFixed(2)}rem` } : null, p.name), h('small.nowrap', null, p.here ? DIFF_NAME[p.difficulty] : 'not awake'))] : [h('span.ps-t', null, h('b.ps-add.nowrap', null, '+ Player'))])); }); };
  draw(); const off = room.on('change', draw); return { el, go, dispose: () => off?.() };
}
