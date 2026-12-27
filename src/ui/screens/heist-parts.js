import { h, svg, fill } from '../core/dom.js';
import { typeset, fitSize } from '../art/posters.js';
import { heroPortrait } from '../art/illustrations.js';
import { icf, ic, rot } from './common.js';
/** Paper stock per rarity, so the good cards can be told apart from three metres away. */
export const STOCK = { common: '', uncommon: 'kraft', rare: 'red', legendary: 'brass', cursed: 'ink', rogue: 'rogue' };
export const FRET = ['g', 'r', 'y', 'b', 'o'], FRET_NAME = ['green', 'red', 'yellow', 'blue', 'orange'];
const KIND = { rune: 'Fret rune', part: 'Part', relic: 'Relic', perk: 'Crew', class: 'Rogue' }, GRADE = { common: 1, uncommon: 2, rare: 3, legendary: 4, cursed: 0, rogue: 5 };
export const kindName = (c) => c.kind === 'part' && c.slotName ? c.slotName : KIND[c.kind] || 'Crew';
const heroOf = (icon) => /^hero_/.test(icon || '') ? icon.slice(5) : null;
/** Icon of a card: runes sit in a coloured stone, everything else is plain ink. */
export const gem = (c, cls = '') => h('span.gem', { class: `${c.kind === 'rune' ? 'stone' : ''} ${cls}`, style: c.kind === 'rune' && c.color ? `--ec:${c.color}` : null }, icf(c.icon || c.crews?.[0]?.icon, 'question'));
export const pipsOf = (rarity) => { const n = GRADE[rarity]; return n ? h('span.grade', { title: rarity }, Array.from({ length: Math.max(4, n) }, (_, i) => h('i', { class: i < n ? 'on' : '' }))) : null; };
/** One thing you can own: rune, part, relic or crew member. Says what it does, and what it would do for the guitar you have. */
export function cardEl(p, { width = 21, cls = '', compact = false, tight = false } = {}) {
  const fit = p.fit?.lines || [], crews = p.crews || [], old = !p.kind, fuse = p.fit?.action === 'fuse';
  return h('div.perk.paper', { class: `${STOCK[p.rarity] ?? ''} r-${p.rarity} ${compact ? 'compact' : ''} ${cls}`, style: `--rot:${rot(p.cardId || p.id, 1.4)}` },
    h('div.pk-top.sten', null, h('span', null, p.rarityName || p.rarity || ''), h('span', null, old ? p.upgrade ? 'Upgrade' : p.max > 1 ? `${p.owned || 0} of ${p.max}` : '' : kindName(p))), h('div.pk-ic', null, heroOf(p.icon) ? svg(heroPortrait(heroOf(p.icon))) : gem(p)),
    h('div.pk-name', null, typeset(p.name, width, { maxLines: 2, maxSize: 4.6, minSize: 2, maxHeight: 6.4 })), h('p.pk-text', null, p.text), p.upgrade ? h('div.pk-up', null, h('span', null, p.upgrade.from), h('b', null, p.upgrade.to)) : null, (p.props || []).length ? h('ul.pk-props', null, p.props.map(x => h('li', null, x.text))) : null, p.note ? h('p.pk-text', null, p.note) : null, p.flavor ? h('p.pk-flavor.mark', null, p.flavor) : null,
    fit.length ? h('div.pk-fit', { class: fuse ? 'fuse' : '' }, fit.slice(0, 2).map(t => h('div', null, t))) : crews.length ? h('div.pk-crews', null, crews.map(c => [h('div.pk-crew', { class: c.completes ? 'done' : '' }, tight ? null : icf(c.icon), h('span.grow', null, tight ? c.name.replace(/^The /, '') : c.name), h('b', null, c.next ? `${c.have + (p.owned >= p.max ? 0 : 1)}${tight ? '/' : ' of '}${c.next}` : 'All in')), c.completes ? h('div.pk-bonus', null, c.bonusText) : null])) : null);
}
export const perkEl = (p, o) => cardEl(p, o);
/** Cards hold one line or nine: tighten the ones that would spill over, a step at a time. */
export function fitCards(root) { for (const c of root.querySelectorAll('.perk, .choice, .hs-offer')) { if (c.dataset.fit === '1' || !c.clientHeight) continue; c.dataset.fit = '1'; const end = c.clientHeight - parseFloat(getComputedStyle(c).paddingBottom) + 2, low = () => Math.max(...Array.from(c.children, e => e.offsetTop + e.offsetHeight)); for (const k of ['f1', 'f2', 'f3', 'f4']) { if (low() <= end) break; c.classList.add(k); } } }
/** A fret of the guitar: a ring in the fret's colour with whatever has been soldered into it. */
export const fretRing = (lane, card, { off = false } = {}) => h('span.fring', { class: `${card ? 'full' : ''} ${off ? 'dead' : ''}`, style: `--c:var(--${FRET[lane]})${card?.color ? `;--ec:${card.color}` : ''}` }, card ? icf(card.icon, 'question') : off ? ic('cross') : null);
export const neck = (gear) => h('div.neck', null, gear.frets.map(f => fretRing(f.lane, f.card, { off: f.dead })));

export { planMap, TYPE } from './heist-road.js';
export const bigChoice = (icon, title, text, { note, cls = '', width = 24, tag } = {}) => h('div.choice.paper', { class: cls, style: `--rot:${rot(title, 1.3)}` }, tag ? h('div.hs-tag.tape', { class: cls === 'red' ? '' : 'red' }, tag) : null, h('div.ch-ic', null, icf(icon)), h('div.ch-t.disp', { style: `font-size:${fitSize(title, width * 1.7, 'disp', 4.4, 2.2).toFixed(2)}rem` }, title), h('p', null, text), note ? h('p.mark.blood', null, note) : null);
export const crewRow = (c) => h('div.crew', null, h('div.row', null, icf(c.icon), h('b.grow.nowrap', null, c.name), h('span.pips', null, [1, 2, 3, 4, 5].map(i => h('i', { class: `${i <= c.count ? 'on' : ''} ${i === 3 || i === 5 ? 'k' : ''}` })))), h('div.dim', null, c.next ? (c.bonuses.find(b => b.at === c.next)?.text ?? '') : 'Full house. Everything on.'));
export const lines = (l) => l?.length ? h('ul.hs-lines', null, l.map(x => h('li', null, x))) : null;
/** A list on the left, the focused thing explained on the right. */
export const shelf = (rows, card, { scroll = false, head = null } = {}) => { const list = h('div.hs-shelf', { class: scroll ? 'scroll' : '' }, rows.map(r => r.el)); return { list, el: h('div.cols.hs-pick', null, h('div.col.grow', null, head, list), card) }; };
export { ic, fill };
