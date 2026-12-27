import { h, svg, fill } from '../core/dom.js';
import { iconMarkup, iconFor } from '../art/icons.js';
import { DIFFICULTIES } from '../../core/types.js';
import { fretsOf } from '../../core/frets.js';
import { clamp } from '../../core/math.js';
export const DIFF_NAME = { beginner: 'Beginner', easy: 'Easy', medium: 'Medium', hard: 'Hard', expert: 'Expert' };
const COUNT = { 3: 'Three frets', 4: 'Four frets', 5: 'All five frets' };
/** What a difficulty asks of the hands, on as many frets as are set right now. */
export const DIFF_NOTE = { get beginner() { return `${COUNT[fretsOf('beginner')]}, no rush`; }, get easy() { return `${COUNT[fretsOf('easy')]}, a few chords`; }, get medium() { return COUNT[fretsOf('medium')]; }, get hard() { return `${COUNT[fretsOf('hard')]}, hammer-ons`; }, get expert() { return fretsOf('expert') === 5 ? 'Everything the song has' : `Everything, on ${fretsOf('expert') === 3 ? 'three' : 'four'} frets`; } };
/** The setting `frets`: [value, label]. */
export const FRET_CHOICES = [[0, 'Difficulty decides'], [3, 'Always 3'], [4, 'Always 4'], [5, 'Always 5']];
export { DIFFICULTIES };
/** Optional modules may be missing or throw on odd saves; a menu must still open. */
export const safe = (f, d = null) => { try { const v = f(); return v === undefined ? d : v; } catch (e) { console.warn('ui:', e); return d; } };
export const ic = (n, cls) => svg(iconMarkup(n, cls));
export const icf = (id, fb) => ic(iconFor(id, fb));
export const head = (title, sub, ...right) => h('header.head', null, h('h1.misreg', null, title), sub ? h('div.sub', null, sub) : null, h('div.grow'), right);
/** 0..10 rating as five skulls, half steps. */
export function skulls(rating, { size } = {}) {
  const el = h('span.skulls', size ? { style: `font-size:${size}` } : null); if (rating === undefined || rating === null) { el.append(h('span.dim', { style: 'font-size:.8em' }, 'not rated yet')); return el; }
  const v = clamp(rating / 2, .5, 5); for (let i = 0; i < 5; i++) el.append(ic('skull', v >= i + .75 ? 'on' : v >= i + .25 ? 'half' : '')); el.title = `${(+rating).toFixed(1)} of 10`; return el;
}
export function stars(n, { size, max = 5 } = {}) { const el = h('span.stars', size ? { style: `font-size:${size}` } : null); if (n > 5) el.style.setProperty('--sc', 'var(--blood)'); for (let i = 0; i < max; i++) el.append(ic('star', i < Math.min(5, Math.floor(n)) ? 'on' : '')); return el; }
export const meter = (v, color) => h('div.meter', null, h('i', { style: { '--v': clamp(v || 0).toFixed(3), '--mc': color || '' } }));
/** Who you are and what you have, top right of most menus. */
export function purse(ctx) {
  const p = safe(() => ctx.app.profile?.header?.()); if (!p) return null;
  const el = h('div.purse'); const draw = () => { const d = safe(() => ctx.app.profile.header(), p); fill(el, h('div.tape.bone', { style: 'font-size:2.2rem' }, d.cashText), h('div.lvl', null, h('b', null, `Lv ${d.level}`), h('span', null, d.rank))); }; draw();
  const off = ctx.app.profile.on?.('change', draw); el._off = off; return el;
}
export const opt = (label, { note, icon, cls = '', right } = {}) => h('div.opt', { class: cls }, icon ? icf(icon) : null, h('span.grow.nowrap', null, label), note ? h('span.dim', null, note) : null, right || null);
export const rot = (seed, amt = 1.6) => { let x = 0; for (const c of String(seed)) x = (x * 31 + c.charCodeAt(0)) % 997; return ((x / 997 - .5) * 2 * amt).toFixed(2) + 'deg'; };
/** A block that stamps its children in one after another. */
export const stagger = (els) => { els.forEach((e, i) => { if (e) { e.classList.add('slap'); e.style.setProperty('--i', i); } }); return els; };
export const difficultyIndex = (d) => Math.max(0, DIFFICULTIES.indexOf(d));
export const kv = (label, value) => h('div.kv', null, h('span.dim', null, label), h('b', null, value));
export const songMeta = (ctx, id) => ctx.app.library?.songs?.find(s => s.id === id) || null;
/** Two frames later: safe point for measuring freshly mounted elements. */
export const settled = (f) => requestAnimationFrame(() => requestAnimationFrame(f));
/** Names for a two-player show: [seat 0, seat 1]. */
export const rivalName = (app, r) => r?.name || app.game?.bossById?.(r?.id)?.name || app.modes?.HEROES?.[r?.id]?.name || 'The Headliner';
export const seatNames = (app, rq) => rq?.rival ? [app.profile?.v?.name || 'You', rivalName(app, rq.rival)] : ['Player One', 'Player Two'];
