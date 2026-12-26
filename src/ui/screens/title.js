import { h, svg } from '../core/dom.js';
import { villain } from '../art/illustrations.js';
import { safe } from './common.js';
import { NAME } from '../../core/brand.js';
/** Two lines for the logo. Blackletter capitals are unreadable, so the name is set in lower case. */
const LOGO = (() => { const w = NAME.trim().split(/\s+/), c = (s) => s[0].toUpperCase() + s.slice(1).toLowerCase(); if (w.length > 1) return [w.slice(0, -1).map(c).join(' '), c(w.at(-1))]; const m = /^(.{3,})(band|villain)$/i.exec(NAME); return m ? [c(m[1]), c(m[2])] : [c(NAME), '']; })();
/** Boot. Any fret, key or click gets in. */
export function title(ctx) {
  const { app } = ctx, prompt = h('div.press.tape.red', null, 'Press any fret'), note = h('div.t-note.mark');
  const el = h('div', null,
    h('div.t-poster.paper.slap', { style: '--rot:-2.4deg' }, h('div.t-bill.sten', null, h('span', null, 'One night only'), h('span', null, 'No refunds')), svg(villain()), h('div.t-foot.sten', null, 'Your music. His problem.'), h('i.scrap', { style: 'top:-2.2rem;left:8rem;transform:rotate(-4deg)' }), h('i.scrap.gaff', { style: 'bottom:-1.7rem;right:3rem;transform:rotate(5deg)' })),
    h('div.t-logo.disp', { 'aria-label': NAME }, h('div.l1.misreg.slap', { style: '--i:3;--rot:-4deg' }, LOGO[0]), h('div.l2.misreg.slap', { style: '--i:6;--rot:-4deg' }, LOGO[1])),
    h('div.t-press', null, prompt, note), h('p.t-warn', null, 'This game flashes. If flashing lights can harm you, do not play. Settings > Reduce flashing makes it calmer, not safe.'));
  const words = () => { note.textContent = app.audioLocked ? 'Chrome keeps the sound off until you click once or tap a key. Do that first.' : 'No guitar yet? Any key or a click will do.'; }; words(); const off = app.on('audioLocked', words);
  let gone = false; const start = () => { if (gone) return; gone = true; ctx.sfx('start'); const known = ctx.S.get('onboarded') || safe(() => app.profile.v.stats.songs > 0, false); if (known) ctx.reset('menu'); else ctx.reset([{ id: 'menu' }, { id: 'setup' }]); };
  let armed = false; setTimeout(() => { armed = true; }, 250);
  return { el, backdrop: 'scrim', legend: () => null, nav: () => { if (armed) start(); return true; }, raw: (e) => { if (armed && (e.type === 'fret' ? e.down : ['strum', 'star', 'power', 'pause'].includes(e.type))) start(); }, key: (e) => { if (!armed || ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) return false; setTimeout(start, 0); return false; }, enter: () => { el.addEventListener('click', () => armed && setTimeout(start, 0)); }, leave: off };
}
