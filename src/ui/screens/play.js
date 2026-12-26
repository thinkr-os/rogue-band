import { h } from '../core/dom.js';
/** The song is running: the HUD shows everything and the guitar belongs to the highway, so this screen only keeps the menus out of the way. */
export function play() { return { el: h('div'), backdrop: 'none', legend: () => null, nav: () => true, back: () => true }; }
