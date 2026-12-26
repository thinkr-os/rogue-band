import { NS } from '../../core/types.js';
import { lowerBound } from '../../game/notes.js';
import { foeDef } from '../raid/foes.js';
import { EVENT } from '../run/events.js';
import { PLAN } from '../run/plans.js';
import { preview } from '../armoury/index.js';
/**
 * Three ways to think, for people with the same hands.
 *   random    clicks. It shoots when it can and picks whatever is under the finger
 *   sensible  what somebody does who reads the cards and has a feeling for danger, but no plan
 *   strong    reads the scouting report, builds toward what is already on the guitar, counts Cover before every risk
 * A brain only looks at what a player can see: view-models between the songs, raid.state and the signs on the doors inside them.
 * In the song: choose(choice, raid, r) → option or -1 · amp(raid, waited) · slam(raid) · star, hoard, show: how the Rival's own hands behave.
 * Between songs: plan, node, offer, card, shop, rest, event, tinker. All get (view, r, run) and answer in the words of the Run API.
 */
const best = (list, f) => { let b = -1, v = -Infinity; list.forEach((x, i) => { const s = f(x, i); if (s > v) { v = s; b = i; } }); return b; };
const part = (s) => s.cover / Math.max(1, s.coverMax);
const alive = (raid) => raid.foes.filter(f => !f.gone && !f.untouchable);
/** Claws on their way, and what they would cost if none of them were parried. */
function incoming(raid, seconds) { const { notes, front } = raid.session, t = raid.t; let n = 0, dmg = 0; for (let i = Math.max(front, lowerBound(notes, t)); i < notes.length && notes[i].t < t + seconds; i++) { const g = notes[i].tag; if (g?.act && !notes[i].leader && notes[i].state === NS.PENDING) { n++; dmg += raid.bite(g.act.foe, g.dmg || 0); } } return { n, dmg }; }

// ---- what things are worth, in hits of a hammer
const GRADE = { cursed: .7, common: 1, uncommon: 1.7, rare: 2.6, legendary: 3.6 };
function cardWorth(c, wit) {
  if (wit === 1) return (GRADE[c.rarity] || 1) * 1.3 + (c.kind === 'relic' ? 1.4 : 0) + ({ fuse: 1, fit: 1, add: .4, replace: 0, keep: -3 }[c.fit?.action] || 0) + (c.fit?.lines || []).filter(l => /^(Enables|Completes)/.test(l)).length * .8;
  if (c.kind === 'perk') return .8 + GRADE[c.rarity] * .8 + (c.fit?.lines || []).some(l => /^Completes/.test(l)) * 1.2;
  if (c.kind === 'relic') return c.fit?.action === 'keep' ? -3 : 2.2 + GRADE[c.rarity] * .9 + (c.fit?.score || 0) * .45;
  return .5 + GRADE[c.rarity] * .7 + (c.fit?.score || 0) * .75 + ({ fuse: .7, fit: 1.1 }[c.fit?.action] || 0);
}
/** Expected good of an effect from an event or a plan, on the same scale as a card. */
function fxWorth(fx, v) {
  const need = 1 - v.cover / v.coverMax, low = v.cover < 45 ? 1.8 : 1; let s = 0; for (const k in fx) { const x = fx[k]; switch (k) {
    case 'swag': s += x / 30; break; case 'cover': s += x > 0 ? Math.min(x, v.coverMax - v.cover) / 8 * (1 + need) : x / 7 * low; break; case 'coverMax': s += x / 5; break; case 'rerolls': s += x * .7; break; case 'favours': s += x * .1; break;
    case 'perk': s += GRADE[x] ?? 1.5; break; case 'pick': s += (GRADE[x] || 1) + .8; break; case 'part': case 'part2': s += (GRADE[x] || 1) * .8; break; case 'relic': s += 1.5 + (GRADE[x] || 1); break; case 'pickPart': s += (GRADE[x] || 1) + .5; break; case 'pickRelic': s += 2.4 + (GRADE[x] || 1); break;
    case 'lose': s -= x === 'cursed' ? -1 : 1.2; break; case 'losePart': s -= .5; break; case 'loseRelic': s -= 3; break; case 'upgrade': s += x * 1.2; break; case 'recut': s += .3; break; case 'copyRune': s += 1.3; break; case 'rewire': s -= .3; break;
    case 'alarm': s -= x * .7; break; case 'heat': s -= x * 2.5; break; case 'papers': s += 3; break; case 'boss': s += -x * 12; break; case 'reveal': s += .3; break; case 'contract': s -= .8; break; case 'pay': s += (x - 1) * 1.2; break; case 'boon': s += .9; break; case 'raidBoon': s += x === 'garys_brothers' ? -1.2 : x === 'charged' ? .8 : 1.1; break; case 'grudge': s += x === 'call' ? -.6 : .4; break; case 'ghost': s -= .8; break; case 'same': break; default: s += .1; } } return s;
}
const outcome = (choice, v) => { const all = choice.outcomes || [], sum = all.reduce((x, o) => x + (o.p ?? 1), 0) || 1; return all.reduce((s, o) => s + fxWorth(o.fx || {}, v) * (o.p ?? 1) / sum, 0) - (choice.cost?.swag || 0) / 30 - (choice.cost?.cover || 0) / 7; };

// ---- doors, wares and deals
const PAYS = { relic: 5, part: 2.6, power: 1.3, swag: 1.1, wares: .8, deal: .9, double: 2.4, unknown: 1.6 };
function doorWorth(o, raid) {
  const s = raid.state, c = part(s), sign = o.sign, scare = c > .75 ? .55 : c > .5 ? 1.3 : c > .3 ? 2.6 : 4, danger = (sign.danger || 2) - 1; let v = sign.reward === 'cover' ? Math.min(3, (s.coverMax - s.cover) / 9) : sign.reward === 'cool' ? s.alarm * .9 : sign.reward === 'wares' ? (s.swag >= 60 ? 1.8 : .4) : PAYS[sign.reward] ?? 1;
  v -= danger * scare; if (sign.type === 'breather') v += (1 - c) * 4; if (sign.type === 'vault') v += .6; if (sign.type === 'trap') v -= .5; if (sign.type === 'ambush') v -= .4 + (s.alarmLevel >= 3 ? .8 : 0); if (sign.notes === 'denser') v += c > .6 ? .2 : -.6; if (sign.notes === 'sparser') v -= .1; if (raid.build.relics?.includes('fire_exit') && sign.danger >= 3) v += 1.6; return v;
}
const DEALS = { blood_ink: (c, a) => c > .5 ? 1.2 : -1, borrowed_time: (c) => c < .45 ? 3 : -.5, bad_medicine: () => -.5, loud_name: () => .8, glass_grip: () => .3, hungry: () => 1, loan: (c, a) => a === 3 ? 1 : .1, open_wound: () => .3, dead_mans_solo: () => 2.5 };
function wareWorth(o, raid) { const s = raid.state, miss = s.coverMax - s.cover; if (o.price > s.swag) return -9; const own = o.item ? preview(o.item, raid.run.items || [], { difficulty: raid.difficulty })?.score ?? 0 : 0, v = o.item ? .8 + own * .8 : o.kind === 'cover' || /cover/.test(o.id || '') ? Math.min(4, miss / 8) : o.kind === 'power' ? .9 : .7; return v - o.price / 40; }

export const BRAINS = {
  random: {
    id: 'random', name: 'Clicks', star: 'instant', hoard: .1, show: () => .3,
    choose: (c, raid, r) => r.int(c.kind === 'door' ? 0 : -1, c.options.length - 1),
    amp: (raid, waited) => waited > 1.5, slam: (raid) => (raid.state.gauge?.value || 0) >= 8 || raid.build.parts?.whammy?.id === 'dive_bomb',
    plan: (v, r) => r.int(0, v.plan.choices.length - 1), node: (v, r) => r.pick(v.map.nodes.filter(n => n.state === 'open')).id, offer: (v, r) => ({ index: r.pick(v.offer.songs).index, sign: r() < .5 }), card: (v, r) => r() < .1 ? null : r.pick(v.reward.picks).id,
    shop(v, r) { const can = v.shop.items.filter(i => i.can); return can.length && r() < .7 ? ['buy', r.pick(can).id] : ['leave']; }, rest(v, r) { const o = r.pick(v.rest.options.filter(x => x.can)); return [o.id, o.items ? r.pick(o.items).uid : undefined]; }, event: (v, r) => r.pick(v.event.choices.filter(c => c.can)).index, tinker: () => null,
  },
  sensible: {
    id: 'sensible', name: 'Reads the cards', star: 'smart', hoard: .3, show: (b) => b.parts?.whammy && b.parts.whammy.id !== 'dive_bomb' ? 1.2 : .3,
    choose(c, raid, r) {
      const s = raid.state, low = part(s) < .5; if (c.kind === 'door') return best(c.options, o => low ? -(o.sign.danger || 2) + (o.sign.type === 'breather' ? 1.5 : 0) + (o.sign.reward === 'cover' ? .8 : 0) : ({ relic: 3, part: 2, double: 1.5, power: 1, swag: 1 }[o.sign.reward] || .5) - (o.sign.danger || 2) * .5 + r() * .4);
      if (c.kind === 'ware') { const k = best(c.options, o => o.price > s.swag ? -9 : o.price / 50 + (/cover/.test(o.kind) && low ? 3 : 0)); return c.options[k].price <= s.swag ? k : -1; } return part(s) > .6 && r() < .5 ? r.int(0, c.options.length - 1) : -1;
    },
    amp(raid, waited) { const f = raid.front(); if (raid.state.amp.id === 'stolen_ambulance') return raid.state.coverMax - raid.state.cover >= 7; return !!f && (waited > 6 || waited > .6 && (f.elite || f.boss || f.shield > 0 || raid.foes.length > 1)); },
    slam(raid) { const g = raid.state.gauge, n = g?.value || 0; switch (raid.build.classId) { case 'vane': if (n >= g.max * .6) return true; break; case 'stitch': if (n >= (raid.build.variant === 'high_roller' ? 17 : 15)) return true; break; case 'boiler': if (n >= 75 && raid.build.variant !== 'union_rules') return true; break; } return raid.build.parts?.whammy?.id === 'dive_bomb' && alive(raid).length > 0; },
    plan: (v, r) => best(v.plan.choices, (c) => fxWorth(PLAN[c.id].fx, v) + r() * 1.5),
    node(v, r) { const open = v.map.nodes.filter(n => n.state === 'open'), c = v.cover / v.coverMax; return open[best(open, n => ({ gig: 2, medley: 2.6, elite: c > .6 ? 2.9 : c > .4 ? 1 : -2, shop: v.swag > 80 ? 3 : .4, rest: c < .6 ? 6 : 1.5, mystery: 2.3, boss: 9 }[n.type] || 0) + r())].id; },
    offer(v, r) { const low = v.cover < v.coverMax * .5, o = v.offer.songs, i = best(o, x => (low ? ({ quick: 3, soft: 2, slow: 2, accomplice: 3 }[x.angle] || 0) : (x.pay.hi - 25) / 12) - ((x.scouting.report?.danger || 2) - 1) * (low ? 1.5 : .5) + r() * 1.2); return { index: o[i].index, sign: !low && r() < .35 }; },
    card(v, r) { const p = v.reward.picks, i = best(p, c => cardWorth(c, 1) + r() * .8); return p[i].id; },
    shop(v, r) {
      const s = v.shop, low = v.cover < v.coverMax * .5, can = s.items.filter(i => i.can), patch = can.find(i => i.id === 'patch'); if (low && patch) return ['buy', 'patch']; const f = s.fuse.find(x => x.can); if (f && r() < .6) return ['fuse', f.uid];
      const goods = can.filter(i => i.card), i = best(goods, x => cardWorth(x.card, 1) + r()); return i >= 0 && cardWorth(goods[i].card, 1) > 2.4 ? ['buy', goods[i].id] : ['leave'];
    },
    rest(v, r) { const o = v.rest.options.filter(x => x.can), get = (id) => o.find(x => x.id === id), c = v.cover / v.coverMax < .65 ? get('lieLow') : get('fuse') || get('solder') || get('rehearse'); return [c.id, c.items ? r.pick(c.items).uid : undefined]; },
    event(v, r) { const e = EVENT[v.event.id], can = v.event.choices.filter(c => c.can); return can[best(can, c => outcome(e.choices[c.index], v) + r() * 2)].index; },
    tinker: (v, r, run) => improve(run, .8, true),
  },
  strong: {
    id: 'strong', name: 'Has a plan', star: 'smart', hoard: .15, show: (b) => (b.parts?.whammy && b.parts.whammy.id !== 'dive_bomb') || b.variant === 'flagellant' ? 1.7 : .3,
    choose(c, raid) {
      if (c.kind === 'door') return best(c.options, o => doorWorth(o, raid)); if (c.kind === 'ware') { const k = best(c.options, o => wareWorth(o, raid)); return wareWorth(c.options[k], raid) > 0 ? k : -1; }
      const w = (o) => DEALS[o.id]?.(part(raid.state), raid.act) ?? 0, k = best(c.options, w); return w(c.options[k]) > .25 ? k : -1;
    },
    amp(raid, waited) {
      const s = raid.state, f = raid.front(), l = alive(raid), in3 = incoming(raid, 3.5), burn = l.reduce((x, o) => x + (o.status.burn || 0), 0); if (s.amp.id === 'stolen_ambulance') return s.coverMax - s.cover >= 7 && raid.alarm < 4; if (s.amp.id === 'panic_button') return in3.n >= 3 || in3.dmg > s.cover * .4 || waited > 14; if (!f) return false;
      switch (s.amp.id) { case 'last_word': return f.hp <= 440 || f.elite || f.boss || waited > 8; case 'walk_in_freezer': return in3.n > 0 && l.some(o => !o.status.frozen) || waited > 5; case 'blast_furnace': return burn >= 8 || waited > 6; case 'bribe_machine': return f.hp > 200; case 'wall_of_noise': return l.length > 1 || waited > 8; default: return l.length > 1 || f.elite || f.boss || f.hp > 250 || waited > 3; }
    },
    slam(raid) {
      const g = raid.state.gauge, n = g?.value || 0, f = raid.front(); if (f) switch (raid.build.classId) {
        case 'vane': if (n >= g.max || (n >= 12 && n * 14 >= f.hp) || (n >= g.max * .5 && incoming(raid, 3).dmg > raid.state.cover * .3)) return true; break; case 'stitch': if (n >= (raid.build.variant === 'card_counter' ? 18 : 17)) return true; break; case 'boiler': if (raid.build.variant !== 'union_rules' && n >= (raid.state.cover > 60 && alive(raid).length > 1 ? 94 : 84)) return true; break;
      } return raid.build.parts?.whammy?.id === 'dive_bomb' && !!f;
    },
    plan: (v) => best(v.plan.choices, (c) => fxWorth(PLAN[c.id].fx, v)),
    node(v) {
      const at = new Map(v.map.nodes.map(n => [n.id, n])), c = v.cover / v.coverMax, memo = new Map(), worth = (n) => ({ gig: 2, medley: 2.7, elite: c > .75 ? 4.2 : c > .55 ? 2.4 : c > .4 ? -.5 : -4, shop: Math.min(3.4, v.swag / 55) + (c < .5 ? 1 : 0), rest: 1.6 + (1 - c) * 6, mystery: 1.9, boss: 0 }[n.type] || 0) - (n.mark ? 1.2 * (c < .6 ? 2 : .4) : 0);
      const walk = (id) => { if (memo.has(id)) return memo.get(id); const n = at.get(id), x = worth(n) + (n.next?.length ? .82 * Math.max(...n.next.map(walk)) : 0); memo.set(id, x); return x; }; const open = v.map.nodes.filter(n => n.state === 'open'); return open[best(open, n => walk(n.id))].id;
    },
    offer(v) {
      const c = v.cover / v.coverMax, o = v.offer.songs, w = (x) => { const rep = x.scouting.report, fit = rep?.fit?.score ?? .45; return (x.pay.hi - 25) / 22 + fit * 2.4 - ((rep?.danger || 2) - 1) * (c > .7 ? .3 : 1.3) + (rep?.counts ? rep.counts.breathers * (1 - c) * 1.2 + rep.counts.vaults * .3 : 0) + ({ quick: 1.6 * (1.3 - c), accomplice: .5 + (1 - c), slow: .4 + (1 - c) * .8, soft: (1 - c) * 1.2, stranger: .5 }[x.angle] || 0); };
      const i = best(o, w), best1 = w(o[i]); if (v.offer.canReroll && v.rerolls > 1 && best1 < 1.2) return { reroll: true }; const rider = o[i].rider; return { index: o[i].index, sign: !!rider && c > .75 && rider.swag >= 9 && v.act < 3 };
    },
    card(v) { const p = v.reward.picks, i = best(p, c => cardWorth(c, 2)), x = cardWorth(p[i], 2); if (v.reward.reroll.can && v.reward.reroll.price === null && x < ({ boss: 4.6, elite: 4 }[v.reward.kind] || 2.5)) return 'reroll'; return x < .9 ? null : p[i].id; },
    shop(v) {
      const s = v.shop, c = v.cover / v.coverMax, can = s.items.filter(i => i.can), patch = can.find(i => i.id === 'patch'), goods = can.filter(i => i.card).map(i => ({ i, w: cardWorth(i.card, 2) - i.price / 85 })).sort((a, b) => b.w - a.w), f = s.fuse.filter(x => x.can)[0];
      if (patch && c < .55) return ['buy', 'patch']; if (f && f.price <= 60) return ['fuse', f.uid]; if (goods[0]?.w > 1.5) return ['buy', goods[0].i.id]; if (patch && c < .8 && patch.price < 60) return ['buy', 'patch']; const talk = can.find(i => i.id === 'rumour'); if (talk && v.swag > 90 && v.map.nodes.some(n => n.type === 'boss' && n.state === 'ahead')) return ['buy', 'rumour']; if (goods[0]?.w > .6 && v.swag > 140) return ['buy', goods[0].i.id]; return ['leave'];
    },
    rest(v) {
      const o = v.rest.options.filter(x => x.can), get = (id) => o.find(x => x.id === id), c = v.cover / v.coverMax; if (c < .68 && get('lieLow')) return ['lieLow']; const f = get('fuse'), s = get('solder'), up = (l) => [...l].sort((a, b) => b.fitted - a.fitted || (b.rarity === 'uncommon') - (a.rarity === 'uncommon'))[0]; if (f) return ['fuse', up(f.items).uid]; if (s?.items.some(i => i.fitted)) return ['solder', up(s.items).uid]; if (c < .85 && get('lieLow')) return ['lieLow']; return [get('rehearse') ? 'rehearse' : o[0].id];
    },
    event(v) { const e = EVENT[v.event.id], can = v.event.choices.filter(c => c.can); return can[best(can, c => outcome(e.choices[c.index], v))].index; },
    tinker: (v, r, run) => improve(run, .35, false),
  },
};
/** Puts spare things on the guitar while that makes it better. Returns [uid, lane] or null when it is as good as it gets. */
function improve(run, least, simple) {
  let top = null; for (const it of run.items) {
    if (it.kind === 'rune' ? it.lane !== null && it.lane !== undefined : it.kind === 'part' ? it.on !== false : true) continue; const p = preview(it, run.items, { difficulty: run.difficulty }); if (!p || p.action === 'fuse' || p.action === 'keep') continue; const grade = ['common', 'uncommon', 'rare', 'legendary'], up = p.replaces ? grade.indexOf(it.rarity) - grade.indexOf(p.replaces.rarity) : 3;
    if (simple ? up < 1 : p.score < least && up < 2) continue; if (!top || p.score > top.score) top = { score: p.score, uid: it.uid, lane: it.kind === 'rune' ? p.lane : true };
  } return top && [top.uid, top.lane];
}
export { cardWorth, fxWorth, incoming, foeDef };
