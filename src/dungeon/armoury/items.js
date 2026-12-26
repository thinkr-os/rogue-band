import { FRETS, LANES, RARITIES } from './contract.js';
import { RUNES, RUNE } from './runes.js';
import { PARTS, PART, SLOTS } from './parts.js';
import { RELICS, RELIC } from './relics.js';
import { CLASS, classNumbers, classText, variantOf } from './classes.js';
import { PROP, rollProps } from './props.js';
/**
 * An item in a run is plain JSON and is all that a save needs:
 *   rune   { kind:'rune', id: element, rarity, lane: 0..4 | null }           null = in the case, not on the guitar
 *   part   { kind:'part', id, rarity, props:[{id, lane?}], on: boolean }     its slot is PART[id].slot
 *   relic  { kind:'relic', id, mem? }                                        always on
 *   class  { kind:'class', id, variant, mem? }                               exactly one
 * `uid` is optional and only there for lists. `mem` belongs to the item: relics that grow write into it during a song.
 */
export const level = (it) => Math.max(0, RARITIES.indexOf(it?.rarity));
export const defOf = (it) => it ? it.kind === 'rune' ? RUNE[it.id] : it.kind === 'part' ? PART[it.id] : it.kind === 'relic' ? RELIC[it.id] : it.kind === 'class' ? CLASS[it.id] : null : null;
export const fitted = (it) => it.kind === 'rune' ? it.lane >= 0 && it.lane < 5 && it.lane !== null : it.kind === 'part' ? it.on !== false : true;
/** The numbers of a definition at one rarity. */
export const at = (v, l) => Object.fromEntries(Object.entries(v || {}).map(([k, x]) => [k, Array.isArray(x) ? x[Math.min(l, x.length - 1)] : x]));

export const makeRune = (id, rarity = 'common', lane = null) => ({ kind: 'rune', id, rarity, lane });
export function makePart(id, rarity = 'common', { rand = null, props, lanes = 5, on = true } = {}) { const l = Math.max(0, RARITIES.indexOf(rarity)); return { kind: 'part', id, rarity, props: props || (rand ? rollProps(rand, PART[id], l, lanes) : []), on }; }
export const makeRelic = (id) => ({ kind: 'relic', id });
export const makeClass = (id, variant) => ({ kind: 'class', id, variant: variant || CLASS[id].variants[0].id });
/** Everything a villain walks in with. */
export function startingKit(classId, variant, { rand = null, difficulty = 'medium' } = {}) {
  const c = CLASS[classId] || CLASS.vane, v = variantOf(c, variant); const lanes = FRETS[difficulty] || 5;
  return [makeClass(c.id, v.id), ...v.kit.map(k => k.rune ? makeRune(k.rune, k.rarity, Math.min(k.lane, lanes - 1)) : k.relic ? makeRelic(k.relic) : makePart(k.part, k.rarity, { rand, lanes }))];
}
/** Drops anything a newer or older game made up, so a save never breaks a build. */
export function validItem(it) {
  if (!it || typeof it !== 'object' || !defOf(it)) return null; const out = { ...it }; if (it.kind === 'rune' || it.kind === 'part') out.rarity = RARITIES.includes(it.rarity) ? it.rarity : 'common';
  if (it.kind === 'rune') out.lane = Number.isInteger(it.lane) && it.lane >= 0 && it.lane < 5 ? it.lane : null; if (it.kind === 'part') { out.props = (Array.isArray(it.props) ? it.props : []).filter(p => PROP[p?.id] && (!PROP[p.id].lane || (p.lane >= 0 && p.lane < 5))).slice(0, 2); out.on = it.on !== false; } if (it.kind === 'class') out.variant = variantOf(CLASS[it.id], it.variant).id; return out;
}

// ---- the workbench ----
/** Two of the same kind and grade become one of the next grade. Relics and legendary things do not fuse. */
export const canFuse = (a, b) => !!a && !!b && a !== b && a.kind === b.kind && (a.kind === 'rune' || a.kind === 'part') && a.id === b.id && a.rarity === b.rarity && level(a) < 3;
const topUp = (part, props, rand) => { const want = level(part) >= 2 ? 2 : 1, out = props.slice(0, want); if (out.length < want && rand) for (const p of rollProps(rand, PART[part.id], 3)) if (out.length < want && !out.some(o => o.id === p.id)) out.push(p); return out; };
/** Keeps the first one's fret and properties; the second one's property fills a free place. */
export function fuse(a, b, rand = null) { if (!canFuse(a, b)) return null; const out = { ...a, rarity: RARITIES[level(a) + 1] }; if (a.kind === 'rune') out.lane = a.lane ?? b.lane ?? null; else { const props = [...(a.props || [])]; for (const p of b.props || []) if (!props.some(q => q.id === p.id)) props.push(p); out.props = topUp(out, props, rand); out.on = a.on !== false || b.on !== false; } delete out.mem; return out; }
export const canUpgrade = (it) => (it?.kind === 'rune' || it?.kind === 'part') && level(it) < 3;
/** One grade up, everything else stays. */
export function upgrade(it, rand = null) { if (!canUpgrade(it)) return null; const out = { ...it, rarity: RARITIES[level(it) + 1] }; if (it.kind === 'part') out.props = topUp(out, it.props || [], rand); return out; }
/** New properties, never the ones it had if there is a choice. */
export function recut(it, rand, lanes = 5) { if (it?.kind !== 'part') return null; let best = null; for (let i = 0; i < 6; i++) { best = rollProps(rand, PART[it.id], level(it), lanes); if (!best.some(p => (it.props || []).some(q => q.id === p.id && q.lane === p.lane))) break; } return { ...it, props: best }; }
/** A rough worth, for "your best rune" and for what a grudge would steal. */
export const worth = (it) => it.kind === 'class' ? 0 : it.kind === 'relic' ? { uncommon: 34, rare: 55, legendary: 90, cursed: 45 }[RELIC[it.id]?.rarity] || 30 : [12, 26, 50, 90][level(it)] + (it.props?.length || 0) * 3 + (PART[it.id]?.slot === 'amp' ? 4 : 0);

// ---- words ----
export const itemName = (it) => { const d = defOf(it); return !d ? 'Something odd' : it.kind === 'class' ? d.name : it.kind === 'rune' ? `${d.name} rune` : d.name; };
/** One or two plain sentences that say exactly what it does at its grade. */
export function itemText(it) { const d = defOf(it); if (!d) return ''; return it.kind === 'relic' ? d.text : it.kind === 'class' ? classText(d, it.variant) : d.text(at(d.v, level(it))); }
export const propText = (p, l) => PROP[p.id].text(at(PROP[p.id].v, l), p);
/** What a card prints. Plain JSON. */
export function itemCard(it) {
  const d = defOf(it); if (!d) return null; const l = level(it), rarity = it.kind === 'relic' ? d.rarity : it.kind === 'class' ? null : RARITIES[l];
  return { kind: it.kind, id: it.id, name: itemName(it), rarity, icon: d.icon || it.kind, color: d.color || null, text: itemText(it), flavor: d.flavor || '', tags: d.tags || [], slot: d.slot || null, slotName: d.slot ? SLOTS.find(s => s.id === d.slot).name : it.kind === 'rune' ? 'Fret rune' : it.kind === 'relic' ? 'Relic' : 'Villain',
    lane: it.kind === 'rune' && it.lane !== null && it.lane !== undefined ? it.lane : null, laneName: it.kind === 'rune' && it.lane >= 0 && it.lane !== null ? LANES[it.lane] : null, fitted: fitted(it), props: (it.props || []).filter(p => PROP[p.id]).map(p => ({ id: p.id, lane: p.lane ?? null, text: propText(p, l) })), hits: d.slot === 'amp' ? at({ h: d.hits }, l).h : null,
    note: it.kind === 'relic' && it.id === 'collector' && it.mem?.n ? `${it.mem.n} so far` : it.kind === 'class' && it.mem?.spoons ? `${it.mem.spoons} teaspoons` : null, title: it.kind === 'class' ? variantOf(d, it.variant).name : null };
}
export { classNumbers, RUNES, PARTS, RELICS };
