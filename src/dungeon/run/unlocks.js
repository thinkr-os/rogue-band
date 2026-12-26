import { CLASSES, CLASS, CRATES, classText, itemCard, startingKit, variantOf } from '../armoury/index.js';
import { REACTIONS } from '../armoury/reactions.js';
/**
 * What stays when a run ends. Everything here widens the pool: villains, their variants, and crates of parts and relics. None of it makes a
 * run easier by itself. Crates open by doing something, or for favours if you cannot be bothered.
 */
export const CRATE_COST = 7;
export const CRATE_DEED = {
  fireworks: { stat: 'reactions', n: 500, text: 'Set off 500 reactions' }, morgue: { stat: 'clean', n: 30, text: 'Leave 30 rooms clean' }, switchboard: { stat: 'kinds', n: 9, text: 'Set off 9 different reactions' }, casino: { stat: 'purse', n: 700, text: 'Carry 700 swag at once' }, clinic: { stat: 'close', n: 1, text: 'Finish a song with 12 Cover or less' },
  haunted: { stat: 'ghosts', n: 1, text: 'Beat your own ghost' }, academy: { stat: 'percent', n: 97, text: 'Hit 97% of a song during a Heist' }, arena: { stat: 'parries', n: 1500, text: 'Parry 1,500 attacks' }, vault: { stat: 'vaults', n: 12, text: 'Crack 12 vaults' },
};
const CLASS_STAT = { act: 'act', win: 'wins', kills: 'kills', streak: 'streak', deaths: 'deaths', heat: 'heat' };
/** Stats that keep their best value; all others add up. */
export const BEST_OF = new Set(['act', 'streak', 'purse', 'percent', 'heat', 'encore']);
export function count(stats, x) { for (const k in x) { const n = +x[k] || 0; stats[k] = BEST_OF.has(k) ? Math.max(stats[k] || 0, n) : (stats[k] || 0) + n; } }

const need = (u, stats) => { if (!u) return { have: 1, of: 1 }; const k = Object.keys(u).find(x => CLASS_STAT[x]); return { have: Math.min(u[k], stats[CLASS_STAT[k]] || 0), of: u[k] }; };
export const classOpen = (save, id) => { const c = CLASS[id], n = need(c?.unlock, save.stats); return !!c && (save.open.includes(`class:${id}`) || n.have >= n.of); };
export function variantOpen(save, id, variant) {
  const c = CLASS[id], v = c?.variants.find(x => x.id === variant); if (!v) return false; if (!v.unlock || save.open.includes(`variant:${id}:${variant}`)) return true; const k = save.classes[id]; if (!k) return false; return v.unlock.heat !== undefined ? k.wins > 0 && k.heat >= v.unlock.heat : k.wins >= (v.unlock.win || 1);
}
export const crateOpen = (save, id) => save.open.includes(id) || (save.stats[CRATE_DEED[id]?.stat] || 0) >= (CRATE_DEED[id]?.n ?? Infinity);
/** What rollItem's `open` wants. */
export const openCrates = (save) => CRATES.filter(c => crateOpen(save, c.id)).map(c => c.id);

/** Marks everything the save has earned and returns what is new, ready to print. */
export function checkUnlocks(save, now) {
  const out = [], open = (key, view) => { if (save.open.includes(key)) return; save.open.push(key); save.fresh.push(key); save.deeds[key] = now; out.push(view); };
  save.stats.kinds = save.seen.filter(s => s.startsWith('r:')).length;
  for (const c of CLASSES) {
    if (c.unlock && classOpen(save, c.id)) open(`class:${c.id}`, { kind: 'class', id: c.id, name: c.name, text: `A new villain: ${c.title}. ${c.wants}` });
    for (const v of c.variants) if (v.unlock && variantOpen(save, c.id, v.id)) open(`variant:${c.id}:${v.id}`, { kind: 'variant', id: `${c.id}:${v.id}`, name: v.name, text: `Another way to play ${c.name}. ${v.text}` });
  }
  for (const c of CRATES) if (crateOpen(save, c.id)) open(c.id, { kind: 'crate', id: c.id, name: c.name, text: `${c.text} ${c.items.length} new things can turn up from now on.` }); return out;
}
/** Class select. */
export function classViews(save, difficulty) {
  return CLASSES.map(c => {
    const open = classOpen(save, c.id), n = need(c.unlock, save.stats), k = save.classes[c.id] || { runs: 0, wins: 0, bosses: 0, heat: -1, best: 0 };
    return { id: c.id, name: c.name, title: c.title, flavor: c.flavor, wants: c.wants, tags: c.tags, gauge: c.gauge.name, open, lockText: open ? null : c.unlock.text, progress: open ? null : { have: n.have, of: n.of }, fresh: save.fresh.includes(`class:${c.id}`), stats: { ...k, heatText: k.wins ? `Best Heat ${k.heat}` : 'Never got away' },
      variants: c.variants.map(v => { const vo = open && variantOpen(save, c.id, v.id); return { id: v.id, name: v.name, text: v.text, full: classText(c, v.id), coverMax: (c.rules?.coverMax || 0) + (v.rules?.coverMax || 0), open: vo, lockText: vo ? null : !open ? c.unlock.text : v.unlock.text, fresh: save.fresh.includes(`variant:${c.id}:${v.id}`), kit: startingKit(c.id, v.id, { difficulty }).filter(i => i.kind !== 'class').map(itemCard) }; }) };
  });
}
export function crateViews(save, favours) {
  return CRATES.map(c => { const open = crateOpen(save, c.id), d = CRATE_DEED[c.id]; return { id: c.id, name: c.name, text: c.text, count: c.items.length, open, deed: d.text, have: Math.floor(Math.min(d.n, save.stats[d.stat] || 0)), of: d.n, cost: open ? null : CRATE_COST, can: !open && favours >= CRATE_COST, fresh: save.fresh.includes(c.id) }; });
}
export { CLASSES, CLASS, CRATES, REACTIONS, variantOf };
