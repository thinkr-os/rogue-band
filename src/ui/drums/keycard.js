import { h, fill } from '../core/dom.js';
import { DrumKeys } from '../../game/drums/keys.js';
import { DRUM_LANES, KICK, drumHex } from '../../drums/lanes.js';
/** Sizes the card may have in a full band, in rem, largest first. Smaller than this nobody can read it from a chair. */
export const CARD = [25.5, 22, 19, 17].map(w => [w, w * 9 / 16]);
const SHORT = { hat: 'Hat', floor: 'Floor' };
/** The drums on the keyboard, drawn the way the hands find them: the second stick above, the first below, the kick underneath. Everything in em: 1 em = 1/19 of its width. */
export function keyCard() {
  const el = h('div.dk-card', { hidden: true }), cols = new Map(); let S0 = null;
  const paint = (S = S0) => { for (const [lane, c] of cols) c.style.setProperty('--c', drumHex(lane, S?.get('colorblind'))); };
  return { el, paint, on: false, timer: 0,
    draw(keys, S) {
      S0 = S; const kick = S.get('drumKickKey'), labels = (keys || new DrumKeys({ kick: /^(Key|Space|Digit|Arrow)/.test(kick) ? kick : 'Space' })).labels; cols.clear();
      const cap = (t, cls = '') => h('b', { class: cls }, t || ''), col = (l, i) => { const [main, second] = labels[l.id], e = h('div.dk-ck', null, cap(second, 'up'), cap(main), h('span', null, SHORT[l.id] || l.name)); cols.set(i, e); return e; }, foot = h('div.dk-cf', null, cap(labels.kick.join(' or ')), h('span', null, DRUM_LANES[KICK].name)); cols.set(KICK, foot);
      fill(el, h('div.dk-cr', null, DRUM_LANES.slice(0, KICK).map(col)), foot); paint(S);
    } };
}
