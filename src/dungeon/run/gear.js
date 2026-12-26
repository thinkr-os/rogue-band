import { FRETS, LANES, PART, PROP, RARITIES, RUNE, buildFrom, canFuse, canUpgrade, defOf, describe, fitted, fuse, itemCard, itemName, itemText, laneUsage, level, makeRune, preview, recut, songFit, startingKit, upgrade, validItem, worth } from '../armoury/index.js';
import { SCRAP } from './economy.js';
/**
 * The guitar and the case, as a run keeps them. Items have the armoury's own shape (see armoury/items.js) plus a `uid` that is unique in this run.
 * Everything here works on a plain list of items and leaves saving, prices and sentences around it to the run.
 */
/** How many spare parts fit in the case. One more, and the Fence takes the cheapest one off your hands. */
export const CASE = 6;
export const isSpare = (it) => (it.kind === 'rune' || it.kind === 'part') && !fitted(it);
export const isGear = (it) => it.kind === 'rune' || it.kind === 'part';
export const spares = (items) => items.filter(isSpare);
export const onGuitar = (items) => items.filter(it => isGear(it) && fitted(it));
export const byUid = (items, uid) => items.find(it => it.uid === uid) || null;
export const scrapOf = (it) => it.kind === 'relic' ? 0 : SCRAP[it.rarity] || 0;
/** "rare Ember rune", "common Bellows" */
export const fullName = (it) => it.kind === 'relic' || it.kind === 'class' ? itemName(it) : `${it.rarity} ${itemName(it)}`;
const slotOf = (it) => it.kind === 'part' ? PART[it.id].slot : null;
/** An item from a file, or null. */
export function soundItem(raw) { const it = validItem(raw); if (it?.props) it.props = it.props.filter(p => !PROP[p.id].lane || Number.isInteger(p.lane)); return it; }
/** Items of a save: unknown ones go, doubles on one fret or in one slot move to the case, everybody gets a uid. */
export function tidy(run) {
  const seen = new Set(), out = []; let cls = false; run.seq = Number.isInteger(run.seq) ? run.seq : 0;
  for (const raw of Array.isArray(run.items) ? run.items : []) {
    const it = soundItem(raw); if (!it || (it.kind === 'class' && cls)) continue; if (it.kind === 'class') cls = true; else if (it.kind === 'relic') { if (seen.has('relic' + it.id)) continue; seen.add('relic' + it.id); }
    else { const key = it.kind === 'rune' ? 'lane' + it.lane : 'slot' + slotOf(it); if (fitted(it)) { if (seen.has(key)) { if (it.kind === 'rune') it.lane = null; else it.on = false; } else seen.add(key); } }
    if (it.mem && (typeof it.mem !== 'object' || Array.isArray(it.mem))) delete it.mem; out.push(it);
  }
  const uids = new Set(); for (const it of out) { const n = /^i(\d+)$/.exec(it.uid || ''); if (n) run.seq = Math.max(run.seq, +n[1]); } for (const it of out) { if (!/^i\d+$/.test(it.uid || '') || uids.has(it.uid)) it.uid = `i${++run.seq}`; uids.add(it.uid); }
  run.items = out; return run;
}
export function starterItems(run, classId, variant, rand) { run.items = startingKit(classId, variant, { rand, difficulty: run.difficulty }).map(it => ({ ...it, uid: `i${++run.seq}` })); return run.items; }

/** The best empty fret for a rune, or null when all frets of this difficulty are taken. */
export function freeFret(items, rune, difficulty, usage = null) {
  const taken = new Set(items.filter(i => i.kind === 'rune' && fitted(i)).map(i => i.lane)); let best = null, bs = -Infinity;
  for (let l = 0; l < (FRETS[difficulty] || 5); l++) if (!taken.has(l)) { const s = preview(rune, items, { lane: l, difficulty, usage })?.score ?? 0; if (s > bs) { bs = s; best = l; } } return best;
}
/**
 * Something new comes in: onto the guitar when its place is free, into the case when not. A case that is too full loses its cheapest thing.
 * @returns {{ item:object, where:'guitar'|'case'|'gone', sold:{name:string, swag:number}|null }}
 */
export function receive(run, item) {
  const items = run.items, it = { ...item, uid: `i${++run.seq}` }; let where = 'case';
  if (it.kind === 'relic') { items.push(it); return { item: it, where: 'guitar', sold: null }; }
  if (it.kind === 'rune') { it.lane = null; it.lane = freeFret(items, it, run.difficulty); if (it.lane !== null) where = 'guitar'; } else { it.on = !items.some(o => o.kind === 'part' && fitted(o) && slotOf(o) === slotOf(it)); if (it.on) where = 'guitar'; }
  items.push(it); const sold = squeeze(run); return { item: it, where: items.includes(it) ? where : 'gone', sold };
}
/** Sells the cheapest spare while the case is too full. Never one half of a pair if something else can go. */
export function squeeze(run) {
  let sold = null; while (spares(run.items).length > CASE) {
    const l = spares(run.items), paired = (it) => run.items.some(o => canFuse(o, it)), x = [...l].sort((a, b) => paired(a) - paired(b) || worth(a) - worth(b))[0], swag = scrapOf(x); run.items.splice(run.items.indexOf(x), 1); run.swag += swag; sold = { name: fullName(x), swag: swag + (sold?.swag || 0) };
  } return sold;
}
/**
 * Move things around. Free, any time between songs. `lane` 0..4 puts a rune on a fret (whatever is there trades places with it), null puts anything into
 * the case; parts take `true` or nothing to go on. Returns a refusal as a sentence, or null.
 */
export function arrange(run, uid, lane) {
  const it = byUid(run.items, uid); if (!it || !isGear(it)) return 'That is bolted on.'; const off = lane === null || lane === 'case', full = spares(run.items).length >= CASE;
  if (off) { if (!fitted(it)) return null; if (full) return 'The case is full.'; if (it.kind === 'rune') it.lane = null; else it.on = false; return null; }
  if (it.kind === 'part') { const old = run.items.find(o => o !== it && o.kind === 'part' && fitted(o) && slotOf(o) === slotOf(it)); if (old) old.on = false; it.on = true; return null; }
  if (!Number.isInteger(lane) || lane < 0 || lane > 4) return 'There is no such fret.'; if (lane >= (FRETS[run.difficulty] || 5)) return `${cap(run.difficulty)} never uses the ${LANES[lane]} fret.`;
  const old = run.items.find(o => o !== it && o.kind === 'rune' && o.lane === lane); if (old) old.lane = it.lane; it.lane = lane; return null;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Every fusion the bench could do right now, one per kind and grade: [{a, b, into}]. The one on the guitar survives. */
export function pairs(items) {
  const out = [], done = new Set(), gear = items.filter(isGear).sort((a, b) => fitted(b) - fitted(a)); for (const a of gear) { const key = `${a.kind}:${a.id}:${a.rarity}`; if (done.has(key)) continue; const b = gear.find(o => canFuse(a, o)); if (!b) continue; done.add(key); out.push({ a, b, into: fuse(a, b) }); } return out;
}
export function fuseNow(run, a, b, rand) { const out = fuse(a, b, rand); if (!out) return null; out.uid = a.uid; run.items.splice(run.items.indexOf(b), 1); run.items[run.items.indexOf(a)] = out; return out; }
export function upgradeNow(run, it, rand) { const out = upgrade(it, rand); if (!out) return null; run.items[run.items.indexOf(it)] = out; return out; }
export function recutNow(run, it, rand) { const out = recut(it, rand, FRETS[run.difficulty] || 5); if (!out) return null; run.items[run.items.indexOf(it)] = out; return out; }
/** The runes trade frets. With two or more of them nothing stays where it was. */
export function rewire(run, r) { const l = run.items.filter(i => i.kind === 'rune' && fitted(i)).sort((a, b) => a.lane - b.lane), n = l.length; if (n < 2) return false; const lanes = l.map(i => i.lane), k = r.int(1, n - 1); l.forEach((it, i) => { it.lane = lanes[(i + k) % n]; }); return true; }
export const worstPart = (items) => { const l = items.filter(isGear); return l.length ? l.sort((a, b) => fitted(a) - fitted(b) || worth(a) - worth(b)).reduce((m, x) => worth(x) < worth(m) ? x : m, l[0]) : null; };
export const bestRune = (items) => onGuitar(items).filter(i => i.kind === 'rune').sort((a, b) => worth(b) - worth(a) || a.lane - b.lane)[0] || null;

/** What the case, the bench and the guitar screen print. `usage` is the song the player is looking at, if any. */
export function gearView(run, { usage = null, fee = null } = {}) {
  const b = buildFrom(run.items, { difficulty: run.difficulty });
  return {
    ...describe(b, { usage }), frets5: FRETS[run.difficulty] || 5, caseSize: CASE, case: spares(run.items).map(it => ({ uid: it.uid, ...itemCard(it), scrap: scrapOf(it) })), on: onGuitar(run.items).map(it => ({ uid: it.uid, lane: it.kind === 'rune' ? it.lane : null, slot: slotOf(it), name: itemName(it), rarity: it.rarity })),
    fusions: pairs(run.items).map(p => ({ a: p.a.uid, b: p.b.uid, name: itemName(p.a), from: p.a.rarity, to: p.into.rarity, text: itemText(p.into), card: itemCard(p.into), fee: fee ? fee(p.a) : null })),
  };
}
/** "How it fits your build" for a card that is on offer, most telling line first. */
export function fitLines(item, run, usage = null) {
  const p = preview(item, run.items, { difficulty: run.difficulty, usage }); if (!p) return { lines: [], action: 'add', score: 0, lane: null }; const lines = [...p.lines];
  if (p.action === 'fuse') lines[0] = lines[0].replace(/^Fuses with/, 'Can be fused with'); else if (p.action === 'fit' && item.kind === 'rune') lines.unshift(`Goes on your empty ${LANES[p.lane]} fret.`); else if (p.action === 'fit') lines.unshift(`Your ${{ pickup: 'pickup slot', whammy: 'whammy bar', strum: 'strum bar', amp: 'amp', strap: 'strap' }[slotOf(item)]} is empty.`); else if (p.action === 'replace') lines[0] = lines[0].replace(/^Replaces/, 'Would replace');
  return { lines: lines.slice(0, 3), action: p.action, score: p.score, lane: p.lane };
}
export { FRETS, RARITIES, RUNE, buildFrom, canFuse, canUpgrade, defOf, fitted, itemCard, itemName, itemText, laneUsage, level, makeRune, songFit, validItem, worth };
