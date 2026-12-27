import { SHOP, ALL, SHOP_KINDS, SETS, ITEM, STARTER_LOOK, FEATS } from './catalog.js';
import { WEAR_KINDS, DEEDS, CLOTHES, PIECES, OWN, choices, isWear, wearId, wearOf } from './closet.js';
import { DISTRICT, DISTRICTS } from './career/districts.js';
import { ACHIEVEMENT, progressOf } from './achievements.js';
import { levelOf } from './notoriety.js';
import { money, num } from './text.js';
export { SHOP };

/** `unlock`: every condition listed must hold. `gift` items cannot be bought, they are handed over when their condition is met. `earn` items are for sale and also handed over once that is done. */
export const unlocked = (v, item) => meets(v, item.unlock);
function meets(v, u) {
  if (!u) return true;
  return (!u.level || levelOf(v.xp).level >= u.level) && (!u.owns || owns(v, u.owns)) && (!u.district || !!v.career.districts[u.district]?.taken) && (!u.heist || v.heist.wins >= u.heist) && (u.heat === undefined || Object.keys(v.heist.beaten).some(h => +h >= u.heat)) &&
    (!u.feat || feat(v, u.feat)) && (!u.achievement || !!v.achievements[u.achievement]) && (!u.daily || v.challenges.bestStreak >= u.daily);
}
/** Has a neck been earned? Camouflage of the last three kinds is only given to somebody who has the one before it. */
const feat = (v, key) => { const f = FEATS[key] || DEEDS[key]; return f.have(v) >= f.n && (!f.after || feat(v, f.after)); };
export function lockText(item, v = null) {
  const u = item.unlock || {}, out = [];
  if (u.owns) out.push(`Made to match ${ITEM[u.owns].name}. Get that first`); if (u.level) out.push(`Reach fame level ${u.level}`); if (u.district) out.push(`Beat ${DISTRICT[u.district].hero.name} on ${DISTRICT[u.district].name}`.replace(' on The ', ' in the ')); if (u.heist) out.push(u.heist === 1 ? 'Finish a Rogue Tour' : `Finish ${u.heist} Rogue Tours`);
  if (u.heat !== undefined) out.push(`Finish a Rogue Tour at Hype ${u.heat}`); if (u.achievement) out.push(`Earn "${ACHIEVEMENT[u.achievement].name}": ${ACHIEVEMENT[u.achievement].text}`); if (u.daily) out.push(`Finish the daily ${u.daily} days in a row`);
  if (u.feat) { const f = FEATS[u.feat] || DEEDS[u.feat]; out.push(f.text + (v ? ` (${num(Math.min(f.n, Math.floor(f.have(v))))} so far)` : '')); if (f.after && !(v && feat(v, f.after))) out.push(`Needs ${ITEM[`${item.kind}:${f.after}`].name} first`); }
  return out.join('. ');
}
/** How far along the player is with what `u` asks for: the part furthest from done, or null when there is nothing to count. */
function progress(v, u) {
  if (!u) return null; const f = u.feat && (FEATS[u.feat] || DEEDS[u.feat]), x = u.achievement && ACHIEVEMENT[u.achievement], top = Math.max(-1, ...Object.keys(v.heist.beaten).map(Number)), d = u.district && DISTRICT[u.district];
  const all = [f && [f.have(v), f.n], x && [progressOf(x, v), x.need], u.level && [levelOf(v.xp).level, u.level], u.heist && [v.heist.wins, u.heist], u.daily && [v.challenges.bestStreak, u.daily], u.heat && [top, u.heat], d && [DISTRICTS.filter(q => q.index <= d.index && v.career.districts[q.id]?.taken).length, d.index + 1, 'districts']].filter(Boolean);
  const [have, of, unit] = all.sort((a, b) => a[0] / a[1] - b[0] / b[1])[0] || []; return of ? { have: Math.min(of, Math.max(0, Math.floor(have))), of, ...(unit ? { unit } : {}) } : null;
}
export const owns = (v, id) => !!ITEM[id] && (ITEM[id].price === 0 && !ITEM[id].gift || v.owned.includes(id));
/** What still stands between the player and each item. */
export const lockedItems = (v) => ALL.filter(i => !owns(v, i.id) && !unlocked(v, i));
/** A look made only of things that exist and are owned. */
export function validLook(v) { const out = {}; for (const k of SHOP_KINDS) { const key = v.look?.[k.kind]; out[k.kind] = owns(v, `${k.kind}:${key}`) ? key : STARTER_LOOK[k.kind]; } return out; }
/** Hand over gifts whose condition is now met. Returns the new item ids. */
export function claimGifts(v) { const out = []; for (const i of ALL) if ((i.gift || i.earn) && !v.owned.includes(i.id) && (i.gift ? unlocked(v, i) : meets(v, i.earn))) { v.owned.push(i.id); out.push(i.id); } return out; }

/** `who`: for clothes, on whom. */
export function itemView(v, id, who = ITEM[id]?.who, wear = null) {
  const i = ITEM[id]; if (!i) return null; const own = owns(v, id), open = own || unlocked(v, i), on = own && (isWear(i) ? !!who && (wear || wearOf(v, who, x => owns(v, x)))[i.kind] === i.key : (i.kind === 'villain' && v.roster?.list.find(c => c.id === v.roster.active)?.base || v.look[i.kind]) === i.key);
  const state = on ? 'equipped' : own ? 'owned' : !open || i.gift ? 'locked' : v.cash >= i.price ? 'buyable' : 'poor';
  return { id, kind: i.kind, key: i.key, name: i.name, text: i.text, price: i.price, priceText: i.gift ? isWear(i) ? 'Earned, not sold' : 'Not for sale' : i.price ? money(i.price) : 'Free', state, lockText: state === 'locked' ? lockText(i, v) : null, need: state === 'poor' ? i.price - v.cash : 0, fresh: open && !v.seenItems.includes(id) && (!isWear(i) || !!i.unlock || !!i.earn && own), progress: state === 'locked' ? progress(v, i.unlock) : i.earn && !own ? progress(v, i.earn) : null, earnText: i.earn && !own ? lockText({ ...i, unlock: i.earn }, v) : null, set: SETS.find(s => s.id === i.set)?.name || null };
}

export class Shop {
  constructor({ profile }) { this.profile = profile; }
  view() {
    const v = this.profile.v, shelves = SHOP_KINDS.map(k => { const items = SHOP.filter(i => i.kind === k.kind).map(i => itemView(v, i.id)); return { kind: k.kind, name: k.name, text: k.text, items, owned: items.filter(i => i.state === 'owned' || i.state === 'equipped').length, fresh: items.some(i => i.fresh) }; });
    const wants = shelves.flatMap(s => s.items).filter(i => i.state === 'poor').sort((a, b) => a.need - b.need)[0], can = shelves.flatMap(s => s.items).filter(i => i.state === 'buyable').length;
    return { cash: v.cash, cashText: money(v.cash), shelves, owned: shelves.reduce((n, s) => n + s.owned, 0), total: SHOP.length, sets: this.sets(), tip: can ? `You can afford ${can === 1 ? 'one thing' : `${can} things`} in here.` : wants ? `${money(wants.need)} short of ${wants.name}.` : 'You own everything. Buy a bigger van.' };
  }
  item(id) { return itemView(this.profile.v, id); }
  buy(id) {
    const p = this.profile, i = itemView(p.v, id); if (!i) return { ok: false, text: 'There is no such thing.' };
    if (i.state === 'owned' || i.state === 'equipped') return { ok: false, text: 'You already own it.' }; if (i.state === 'locked') return { ok: false, text: i.lockText || 'Not for sale.' }; if (i.state === 'poor') return { ok: false, text: `You are ${money(i.need)} short.` };
    const waiting = () => lockedItems(p.v).filter(x => !isWear(x)).length, locked = waiting(); p.v.owned.push(id); p.addCash(-i.price, i.name); const achievements = p.checkAchievements(), more = locked - waiting(); p.save(); p.emit('change'); return { ok: true, text: `${i.name} is yours.${more > 0 ? ` ${more > 1 ? `${more} things` : 'Something'} to go with it just came in.` : ''}`, achievements };
  }
  equip(id) { const p = this.profile, i = isWear(ITEM[id]) ? null : ITEM[id]; if (!i || !owns(p.v, id)) return { ok: false, text: i ? 'You do not own that yet.' : 'There is no such thing.' }; const c = i.kind === 'villain' && p.roster?.active; if (c) return p.roster.change(c.id, { base: i.key }); p.v.look[i.kind] = i.key; p.touch(); p.emit('look', p.look()); p.emit('change'); return { ok: true, text: `${i.name}, on.` }; }
  /** Every guitar with the board, notes and flames made for it. */
  sets() { const v = this.profile.v; return SETS.map(s => { const mine = s.items.filter(id => owns(v, id)); return { ...s, items: [...s.items], owned: mine.length, total: s.items.length, complete: mine.length === s.items.length, worn: s.items.every(id => v.look[ITEM[id].kind] === ITEM[id].key) }; }); }
  /** Puts on every piece of a set that is owned. */
  equipSet(setId) { const s = SETS.find(x => x.id === setId), mine = s?.items.filter(id => owns(this.profile.v, id)) || []; if (!mine.length) return { ok: false, text: s ? 'You own none of it yet.' : 'There is no such thing.' }; for (const id of mine) this.equip(id); return { ok: true, text: mine.length === s.items.length ? `${s.name}. The full set.` : `${s.name}, as far as it goes.` }; }
  /** Clears the "new" marks for a shelf the player has looked at. */
  markSeen(kind) { const v = this.profile.v; for (const i of SHOP) if ((!kind || i.kind === kind) && (owns(v, i.id) || unlocked(v, i)) && !v.seenItems.includes(i.id)) v.seenItems.push(i.id); this.profile.touch(); }
}

/** The wardrobe: who wears what. Buying goes through the same till as everything else. */
export class Closet {
  constructor({ profile, shop, char = null }) { this.profile = profile; this.shop = shop; this.char = char; }
  /** The same rails for one of the saved characters, on whatever body they try. */
  for(char) { return new Closet({ profile: this.profile, shop: this.shop, char }); }
  /** Whose clothes these are: a saved character's, or those of one of the seven when the machine plays them. Without for(), the body of whoever plays here is them. */
  #whose(who) { const R = this.profile.roster, c = this.char ? R?.get(this.char) : R?.active; return c && (this.char || c.base === who) ? c : null; }
  /** What somebody has on: {body, head, extra, dye, pattern}. */
  wearing(who) { const v = this.profile.v, c = this.#whose(who); if (c) return this.profile.roster.wearing(c, who); return wearOf(v, who, id => owns(v, id)); }
  /** Everything there is for one character, a rail per slot. */
  view(who) {
    const v = this.profile.v, wear = this.wearing(who), rails = WEAR_KINDS.map(k => { const items = Object.keys(choices(who, k.kind)).map(key => itemView(v, wearId(who, k.kind, key), who, wear)); return { ...k, items, owned: items.filter(i => i.state === 'owned' || i.state === 'equipped').length, fresh: items.some(i => i.fresh) }; });
    return { who, name: ITEM[`villain:${who}`].name, cash: v.cash, cashText: money(v.cash), wear, rails, owned: rails.reduce((n, r) => n + r.owned, 0), total: rails.reduce((n, r) => n + r.items.length, 0) };
  }
  buy(id) { return this.shop.buy(id); }
  wear(who, id) {
    const p = this.profile, i = ITEM[id]; if (!isWear(i) || !PIECES[who] || i.who && i.who !== who) return { ok: false, text: i?.who ? `That was made for ${ITEM[`villain:${i.who}`].name}.` : 'There is no such thing.' }; if (!owns(p.v, id)) return { ok: false, text: 'You do not own that yet.' };
    const c = this.#whose(who), wear = { ...this.wearing(who), [i.kind]: i.key }; if (c) p.roster.setWear(c, who, wear); else { p.v.wardrobe[who] = wear; this.#changed(); } return { ok: true, text: `${i.name}, on.` };
  }
  /** Back to what they always wore. */
  reset(who) { const c = this.#whose(who); if (c) this.profile.roster.setWear(c, who, null); else { delete this.profile.v.wardrobe[who]; this.#changed(); } return { ok: true, text: 'As you were.' }; }
  #changed() { const p = this.profile; p.touch(); p.emit('look', p.look()); p.emit('change'); }
  /** Clears the "new" marks of one rail. */
  markSeen(who, kind) { const v = this.profile.v; for (const i of CLOTHES) if (i.kind === kind && (!i.who || i.who === who) && (owns(v, i.id) || unlocked(v, i)) && !v.seenItems.includes(i.id)) v.seenItems.push(i.id); this.profile.touch(); }
}
