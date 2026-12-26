import { ORDER } from './contract.js';
import { RUNE, runeHooks } from './runes.js';
import { PART } from './parts.js';
import { PROP } from './props.js';
import { RELIC } from './relics.js';
import { CLASS, classNumbers, classText, variantOf } from './classes.js';
import { at, fitted, itemText, level, validItem } from './items.js';
import { offBeat, st } from './kit.js';
import { Wiring } from './wiring.js';

const SLOT_ORDER = { pickup: ORDER.pickup, whammy: ORDER.whammy, strum: ORDER.strum, amp: ORDER.amp, strap: ORDER.strap };
/**
 * Everything on the guitar, wired up for one song. Cheap (well under a millisecond), so build it again whenever the guitar changes; use a fresh one per Raid.
 *
 * @param {object[]} items  see items.js. Things in the case and unknown things are ignored. A second part for the same slot replaces the first
 * @param {{difficulty?:string}} opts
 * @returns {{ runes:(string|null)[], levels:number[], effects:object[], gauge:object|null, amp:object|null, parts:object, relics:string[], classId:string|null, rules:object, flags:object, items:object[], wiring:Wiring }}
 *   runes / levels: per fret, green to orange. amp: {id, name, icon, text, hits} or null: no amp, nothing to charge.
 *   gauge: {name, value, max}, kept up to date by the class. rules: whole-run rules ({coverMax}).
 */
export function buildFrom(items = [], { difficulty = 'medium' } = {}) {
  const b = { difficulty, items: [], runes: [null, null, null, null, null], runeV: [null, null, null, null, null], levels: [0, 0, 0, 0, 0], parts: { pickup: null, whammy: null, strum: null, amp: null, strap: null }, relics: [], classId: null, variant: null, gauge: null, amp: null,
    flags: { chargeRate: 1, threshold: 0 }, rules: { coverMax: 0 }, memo: {}, effects: [], rewriters: [], onExecute: [] };
  const w = new Wiring(b); Object.defineProperty(b, 'wiring', { value: w, enumerable: false }); Object.defineProperty(b, 'memo', { value: {}, writable: true, enumerable: false });
  const add = (e) => { b.effects.push(e); return e; }, flag = (f) => { for (const k in f || {}) b.flags[k] = k === 'chargeRate' ? b.flags[k] * f[k] : typeof f[k] === 'number' ? (b.flags[k] || 0) + f[k] : f[k]; };
  const runes = [], parts = {}, relics = []; let cls = null;
  // The very same objects go into the build where they are valid, because a growing relic writes into its item's mem.
  for (const raw of items) {
    const v = validItem(raw); if (!v || !fitted(v)) continue; const it = raw.rarity === v.rarity && (raw.props?.length || 0) === (v.props?.length || 0) ? raw : v;
    if (v.kind === 'rune') runes[v.lane] = it; else if (v.kind === 'part') parts[PART[v.id].slot] = it; else if (v.kind === 'relic') { if (!relics.some(r => r.id === v.id)) relics.push(it); } else cls = it;
  }
  add({ id: 'wiring', name: 'Wiring', text: 'Keeps the guitar in one piece.', order: -1, hidden: true, hooks: coreHooks(b, w) });
  if (cls) {
    const c = CLASS[cls.id], v = variantOf(c, cls.variant), x = classNumbers(c, v.id), mem = cls.mem || {}; b.classId = c.id; b.variant = v.id; b.items.push(cls); b.gauge = { name: c.gauge.name, value: 0, max: x.max }; for (const r of [c.rules, v.rules]) if (r?.coverMax) b.rules.coverMax += r.coverMax;
    add({ id: c.id, kind: 'class', name: c.name, text: classText(c, v.id), order: ORDER.class, hooks: c.make(w, mem, x, b.gauge, () => { cls.mem = mem; }), item: cls });
  }
  for (let l = 0; l < 5; l++) { const it = runes[l]; if (!it) continue; const r = RUNE[it.id], v = at(r.v, level(it)); b.items.push(it); b.runes[l] = r.id; b.runeV[l] = v; b.levels[l] = level(it); add({ id: `${r.id}@${l}`, kind: 'rune', element: r.id, lane: l, name: r.name, text: itemText(it), order: ORDER.rune + l, hooks: runeHooks(r, l, v, w), item: it }); }
  if (runes.some(Boolean)) add({ id: 'reactions', kind: 'reaction', name: 'Reactions', text: 'Two runes played together react.', order: ORDER.reaction, hidden: true, hooks: { hit(api, c) { if (c.lanes) w.chord(api, c); } } });
  for (const slot of ['pickup', 'whammy', 'strum', 'amp', 'strap']) {
    const it = parts[slot]; if (!it) continue; const d = PART[it.id], l = level(it), v = at(d.v, l); b.items.push(it); b.parts[slot] = it;
    if (slot === 'amp') { const hits = at({ h: d.hits }, l).h; b.amp = { id: d.id, name: d.name, icon: d.icon, text: d.text(v), hits }; add({ id: d.id, kind: 'part', slot, name: d.name, text: d.text(v), order: ORDER.amp, hooks: ampHooks(d, v, w, hits), item: it }); }
    else add({ id: d.id, kind: 'part', slot, name: d.name, text: d.text(v), order: SLOT_ORDER[slot], hooks: d.make(v, w, it), item: it });
    (it.props || []).forEach((p, i) => { const q = PROP[p.id]; if (!q) return; const pv = at(q.v, l); flag(q.flags?.(pv)); add({ id: `${d.id}:${q.id}${i}`, kind: 'prop', slot, name: d.name, text: q.text(pv, p), order: ORDER.prop, hidden: true, hooks: q.make(pv, p, w), item: it }); });
  }
  const rewriters = []; for (const it of relics) {
    const d = RELIC[it.id], mem = it.mem || {}, keep = () => { it.mem = mem; }; b.items.push(it); b.relics.push(d.id); flag(typeof d.flags === 'function' ? d.flags(mem) : d.flags); if (d.rules?.coverMax) b.rules.coverMax += d.rules.coverMax;
    if (d.rewrite) rewriters.push([d.stage || 0, d.rewrite]); if (d.onExecute) b.onExecute.push((api, foe, left) => d.onExecute(api, foe, left, w, mem, keep));
    add({ id: d.id, kind: 'relic', name: d.name, text: d.text, order: ORDER.relic, hooks: d.make(w, mem), item: it });
  }
  b.rewriters.push(...rewriters.sort((x, y) => x[0] - y[0]).map(x => x[1])); b.effects.sort((x, y) => x.order - y.order); return b;
}

/** An amp fills from played notes and waits for the button. */
function ampHooks(d, v, w, hits) {
  const h = { hit(api, c, self) { if (!c.auto) w.charge(api, 1 / hits); d.more.hit?.(api, c, self, v); }, ampFire(api, c, self) { d.fire(api, v, w, self); } };
  if (d.more.modThreat) h.modThreat = d.more.modThreat; return h;
}

/** The part of the build that belongs to no item: song facts, who is held, who is insured, whose turn it is to change notes. */
function coreHooks(b, w) {
  return {
    raidStart(api, c) { w.reset(); w.tune(c); b.memo = {}; api.after(.01, () => w.rewrite(api)); },
    beat: (api) => w.rewrite(api), door: (api) => w.rewrite(api),
    roomEnter() { w.enterRoom(); },
    hit(api, c) { const n = c.note; if (n && (n.dur > 0 || n.mates) && n.kind !== 3) w.held.add(n); if (c.acc === 'perfect' && n) w.answer(api, n.beat ?? api.beat); if (w.heart && n && api.beat <= w.heart.until && offBeat(n.beat ?? api.beat) < .12) api.guard(w.heart.n); },
    sustainEnd(api, c) { w.held.delete(c.note?.leader || c.note); },
    starOn() { w.star = true; }, starOff() { w.star = false; },
    kill(api, c) { const due = b.memo.insured?.[c.foe?.uid]; if (due) { delete b.memo.insured[c.foe.uid]; if (st(c.foe, 'burn')) api.swag(due); } w.kept.delete(c.foe?.uid); },
  };
}

