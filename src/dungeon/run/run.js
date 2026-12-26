import { rng, hash } from '../../core/rng.js';
import { clamp } from '../../core/math.js';
import { settings } from '../../core/settings.js';
import { DIFFICULTIES } from '../../core/types.js';
import { poolFor } from '../../modes/songs.js';
import { Songbook, FEW, LEAST } from '../../modes/heist/songbook.js';
import { DIFF_PAY } from '../../modes/rewards.js';
import { equip } from '../../modes/attach.js';
import { withFrets } from '../../game/frets.js';
import { modifiersClash } from '../../game/modifiers.js';
import { makeMap, NODE } from './map.js';
import { perkSources, runRules } from '../../modes/heist/perks.js';
import { UPGRADE, PACKS, metaRules } from './favours.js';
import { makeOffers, ANGLE } from '../../modes/heist/offers.js';
import { DEAL } from '../raid/deals.js';
import { foeDef } from '../raid/foes.js';
import { RELIC, REACTION } from '../armoury/index.js';
import { HeistStore } from './store.js';
import { HEAT, MAX_HEAT, NIGHTS, heatRules, heroTraits, parOf, furyUp } from './heat.js';
import { They, legOf, lastLeg, actOf, castGuards, castHero, heroOf, isHero, their, venueOf } from './acts.js';
import { STOPS, clipsOf, cutChart, goalPercent } from './stops.js';
import { PLAN, dealPlans } from './plans.js';
import { PERK, perkText } from './perks.js';
import { EVENTS, EVENT, bossShare } from './events.js';
import { RAID_BOON, drawTerms, termMods, termPay, TERM } from './boons.js';
import { CASE, arrange, bestRune, buildFrom, byUid, canUpgrade, fitted, fullName, fuseNow, isGear, itemName, level, onGuitar, pairs, receive, recutNow, rewire, scrapOf, spares, starterItems, tidy, upgradeNow, worstPart, worth } from './gear.js';
import { drawCards, drawOne, drawPerks, installLoot, stock } from './loot.js';
import { FUSE_FEE, MARKUP, MISSED, PATCH, SKIP, rerollPrice, START_SWAG, UNSCOUTED, inflation, round5, songPay, songScore } from './economy.js';
import { dodge, grudgeTraits, holdGrudge, soften, worst } from './grudges.js';
import { GHOST_ID, grudgeFoeId } from './cast.js';
import { scout } from './scout.js';
import { CLASS, checkUnlocks, classOpen, count, crateOpen, openCrates, variantOf, variantOpen, CRATE_COST, CRATES } from './unlocks.js';
import { dailyId, dailyPlan, streakAfter } from './daily.js';
import { bestRoom, deathOf } from './summary.js';
import { finishRun, winRun } from './ending.js';
import { mend } from './mend.js';
import { albumView, benchOf, hubView, perkList, runView } from './views.js';

const WALK = { cover: 25, swag: .5, alarm: 2 }, HOLD = 'holds the door', PICKS = { full: 1, quick: 2 };
/** One id per page load. A song that was running under another id was cut off by a crash, a reload or a closed tab. */
const TAB = Math.random().toString(36).slice(2);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * THE RUN: everything around the songs of a Heist. One state machine, plain JSON, saved after every single step.
 *
 *   hub() → start() | startDaily()
 *   phase 'plan'    choosePlan(i)                                              the first decision
 *         'map'     choose(nodeId)
 *         'offer'   request(i, { sign }) → PlayRequest · rerollSongs() · prepare() loads the scouting reports
 *         'playing' set by launch(); record() or settle() ends it, walkOut() gives up, a crash is noticed by the next view()
 *         'reward'  take(key | null) · rerollPerks()
 *         'shop'    buy(id) · sell(uid) · fuse(uid) · rerollShop() · leave()
 *         'rest'    rest('lieLow' | 'rehearse' | 'case') · rest('solder' | 'fuse' | 'restring', uid)
 *         'event'   decide(i)          'result'  next()
 *         'encore'  goOn() · bank()    'over'    close()
 *   any time outside a song: arrange(uid, lane | null) · setDifficulty(d) · abandon()
 *
 * view() is the whole screen as plain JSON for every phase; hub() the screen without a run. Every action returns the next view(). Actions that
 * are not possible right now throw an Error with a sentence for the player.
 * Fields and methods that existed on src/modes/heist's Heist kept their names, so this is a drop-in for `new modes.Heist({ profile, library })`.
 */
export class Run {
  /** @param {{ profile:object, library:object, open?:Function, tab?:string }} o `open` and `tab` are for tests: storage and the id of this page load */
  constructor({ profile, library, open, tab = TAB }) {
    this.profile = profile; this.library = library; this.pool = new Songbook(poolFor(library), () => this.m.songs); profile.library ??= library; this.tab = tab; this.store = new HeistStore({ profile, open }); this.slot = null; this.live = null; this.charts = new Map(); this.reports = new Map(); this.notice = this.store.notice;
    profile.use('heist', this); this._adopt(); this.ready = this.store.ready.then(x => { if (x) { this._adopt(); profile.emit('change'); } return x; }); installLoot();
  }
  /** The heist file. */
  get v() { if (this.store.follow()) { this.slot = null; this._adopt(); } return this.store.v; }
  get m() { return this.profile.v.heist; }
  /** The run on the table: the daily while it is being looked at, else your own. */
  get run() { const { runs } = this.v; if (this.slot && runs[this.slot]) return runs[this.slot]; return runs.main || null; }
  get now() { return this.profile.now(); }

  // ---------- keeping it in one piece
  /** Runs from a damaged file or another version are mended if possible and closed politely if not. */
  _adopt() {
    const v = this.store.v; for (const slot of ['main', 'daily']) { const r = v.runs[slot]; if (!r) continue; const ok = mend(r, slot); if (ok) continue; v.runs[slot] = null; if (slot === 'main') this.m.favours += 5; this.notice = 'A run could not be read any more. It was closed, and you got 5 favours for the trouble.'; }
    const old = this.m.run; if (old) { this.m.run = null; if (old.phase !== 'over') { this.m.favours += 5; this.notice = 'Heists have changed. Your old run was closed, and you got 5 favours for it.'; } this.profile.touch?.(); }
    v.heat = clamp(Math.max(v.heat, this.m.heat || 0), 0, MAX_HEAT); checkUnlocks(v, this.now); v.fresh = v.fresh.slice(-200);
  }
  _save(toast) { const r = this.run; if (r) r.toast = toast ?? null; this.store.save(); this.profile.emit('change'); return this.view(); }
  _need(...phases) { const r = this.run; if (!r) throw new Error('No Heist is running.'); this._wake(r); if (!phases.includes(r.phase)) throw new Error(r.phase === 'playing' ? 'Finish the song first.' : `Not now: this run is at "${r.phase}".`); return r; }

  // ---------- what is in force
  _rules(r = this.run) { return { heat: heatRules(r.heat), meta: metaRules(r.slot === 'daily' ? {} : this.m.upgrades), rr: runRules(perkSources(r.perks)) }; }
  _coverMax(r = this.run) { const { heat, meta, rr } = this._rules(r); return Math.max(20, Math.round(100 + meta.coverMax + heat.coverMax + rr.coverMax + r.coverBonus + buildFrom(r.items, { difficulty: r.difficulty }).rules.coverMax + r.deals.reduce((s, id) => s + (DEAL[id]?.cover || 0), 0))); }
  _heal(n) { const r = this.run, was = r.cover; r.cover = clamp(Math.round(r.cover + n), Math.min(1, r.cover), this._coverMax(r)); return r.cover - was; }
  _seed(...x) { return `${this.run.seed}:${x.join(':')}`; }
  /** The most Cover you can have has changed: gains come with the Cover to fill them, losses only cut off the top. */
  _refit(before) { const r = this.run, max = this._coverMax(r); r.cover = clamp(r.cover + Math.max(0, max - before), 1, max); }
  _packs(r = this.run) { return r.slot === 'daily' ? PACKS.map(p => p.id) : this.m.packs; }
  _open(r = this.run) { return r.slot === 'daily' ? null : openCrates(this.v); }
  _purse() { const s = this.v.stats, n = this.run.swag; if (n > (s.purse || 0)) s.purse = n; }

  /** A stat perk joins the crew. */
  _gainPerk(id) {
    const r = this.run, own = r.perks.find(p => p.id === id); if (!PERK[id] || (own && own.n >= PERK[id].max)) return null; const before = this._coverMax(r); if (own) own.n++; else r.perks.push({ id, n: 1 }); this._refit(before); if (!this.m.found.includes(id)) this.m.found.push(id); this._see(id);
    const c = this.profile.v.counters; if (c) { const crews = {}; for (const p of r.perks) for (const k of PERK[p.id].crews) crews[k] = (crews[k] || 0) + p.n; if (Object.values(crews).some(n => n >= 5)) c.crew5 = 1; if (r.perks.filter(p => PERK[p.id].rarity === 'cursed').length >= 3) c.cursed3 = 1; } return PERK[id];
  }
  _losePerk(which) { const r = this.run, l = r.perks.filter(p => which === 'cursed' ? PERK[p.id].rarity === 'cursed' : true); if (!l.length) return null; const p = rng(this._seed('lose', r.path.length, r.perks.length)).pick(l); if (--p.n <= 0) r.perks.splice(r.perks.indexOf(p), 1); r.cover = Math.min(r.cover, this._coverMax(r)); return PERK[p.id]; }
  /** A rune, part or relic comes in. Returns a sentence. */
  _gainItem(item) {
    const r = this.run, before = this._coverMax(r), g = receive(r, item), name = fullName(g.item); this._see(item.id); const take = item.kind === 'relic' ? RELIC[item.id]?.take : null, bits = []; this._refit(before); if (take?.swag) { r.swag += take.swag; bits.push(`+${take.swag} swag`); } if (take?.cover) bits.push(`${this._heal(take.cover)} Cover`); this._purse(); r.tally.items++;
    if (g.sold && g.where !== 'gone') bits.push(`the case was full: sold ${g.sold.name} for ${g.sold.swag}`); return `${cap(name)}${g.where === 'gone' ? `: the case was full, so it went for ${g.sold.swag} swag` : g.where === 'guitar' ? '' : ' (in the case)'}${bits.length ? `, ${bits.join(', ')}` : ''}`;
  }
  _see(id) { const { seen } = this.v; if (id && !seen.includes(id)) { seen.push(id); if (seen.length > 800) seen.shift(); } }
  _take(card) { if (card.perk) { const p = this._gainPerk(card.perk); return p ? `${p.name} joins the crew.` : 'They were already here.'; } return this._gainItem(card.item) + '.'; }

  // ---------- starting and stopping
  hub() { this.v; return hubView(this); }
  /** Every perk there is, met or not. */
  collection() { return perkList(this); }
  /** Everything else there is: villains, runes, reactions, parts, relics, foes. [{ id, name, items }] */
  album() { return albumView(this); }
  _new(o) {
    const now = this.now; return { v: 1, id: `${o.seed}.${(this.v.stats.runs || 0) + 1}`, act: 0, phase: 'plan', map: null, at: null, path: [], items: [], seq: 0, perks: [], deals: [], spentDeals: [], cover: 0, coverBonus: 0, swag: 0, rerolls: 0, freeFails: 0, boons: [], raidBoons: [], pending: { n: 0, pay: 1 }, alarm: 0, bossMod: 0, bossHurt: 0, rattled: 0, reveal: false,
      hero: null, heroes: [], venues: [], marks: {}, songs: [], events: [], node: null, favours: 0, papers: false, spent: { crash: 0, walk: 0 }, live: null, score: 0, won: false, encoreScore: 0, tally: { kills: 0, elites: 0, bosses: 0, parries: 0, reactions: {}, vaults: 0, clean: 0, rooms: 0, dealt: 0, lost: 0, doors: 0, items: 0, fused: 0, spent: 0, earned: 0 }, best: null, unlocks: [], toast: null, over: null, started: now, baseHeat: o.heat, ...o };
  }
  /**
   * A new run. Closed villains, variants and Heat levels are refused; everything else has a default, so start() alone works.
   * @param {{ classId?:string, variant?:string, heat?:number, difficulty?:string, length?:'full'|'quick', seed?:string|number }} [o]
   */
  start({ classId, variant, heat = 0, difficulty = settings.v.lastDifficulty, length = 'full', seed } = {}) {
    const v = this.v; if (!this.pool.size) throw new Error(this.pool.total ? 'Every song is switched off for Heists.' : 'You need at least one song to plan a Heist.'); if (v.runs.main && v.runs.main.phase !== 'over') throw new Error('A Heist is already running.');
    const id = CLASS[classId] ? classId : classOpen(v, v.last?.classId) ? v.last.classId : 'vane', c = CLASS[id]; if (!classOpen(v, id)) throw new Error(`${c.name} is not in yet. ${c.unlock.text}`); const vr = variantOf(c, variant ?? (v.last?.classId === id ? v.last.variant : undefined)); if (!variantOpen(v, id, vr.id)) throw new Error(`${vr.name} is not open yet. ${vr.unlock.text}`);
    const meta = metaRules(this.m.upgrades), s = String(seed ?? hash(`${this.now}:${v.stats.runs || 0}:${this.profile.v.id}`).toString(36)).slice(0, 40), lvl = clamp(heat | 0, 0, v.heat); this.slot = 'main';
    v.runs.main = this._new({ slot: 'main', seed: s, classId: id, variant: vr.id, heat: lvl, difficulty: DIFFICULTIES.includes(difficulty) ? difficulty : 'medium', length: length === 'quick' ? 'quick' : 'full', swag: START_SWAG + meta.swag, papers: meta.papers > 0 }); v.last = { classId: id, variant: vr.id, heat: lvl, length: v.runs.main.length };
    count(v.stats, { runs: 1 }); this._class(id).runs++; this.m.runs++; v.fresh = v.fresh.filter(f => f !== `class:${id}` && f !== `variant:${id}:${vr.id}`); return this._open1();
  }
  /** Today's job. One attempt; walking away from it counts as the attempt. */
  startDaily({ difficulty = settings.v.lastDifficulty } = {}) {
    const v = this.v, day = dailyId(this.now); if (!this.pool.size) throw new Error(this.pool.total ? 'Every song is switched off for Heists.' : 'You need at least one song to plan a Heist.'); if (v.daily?.day === day) { if (v.runs.daily && !v.daily.done) { this.slot = 'daily'; return this.view(); } throw new Error('You have had your go today. There is a new job at midnight.'); }
    if (v.runs.daily && v.runs.daily.phase !== 'over') { this.slot = 'daily'; finishRun(this, { won: v.runs.daily.won, quit: true }); } const p = dailyPlan(day); this.slot = 'daily'; v.daily = { day, done: false, score: 0, won: false, text: '' }; v.dailyStreak = streakAfter(v.lastDaily, v.dailyStreak, day); v.lastDaily = day;
    v.runs.daily = this._new({ slot: 'daily', day, seed: p.seed, classId: p.classId, variant: p.variant, heat: p.heat, difficulty: DIFFICULTIES.includes(difficulty) ? difficulty : 'medium', length: p.length, swag: START_SWAG + 20, raidBoons: [{ id: p.rule.id, songs: 999 }] }); return this._open1();
  }
  _open1() { const r = this.run; starterItems(r, r.classId, r.variant, rng(`${r.seed}:kit`)); for (const it of r.items) this._see(it.id); this._act(); r.cover = this._coverMax(r); r.node = { id: 'start', type: 'start', plans: dealPlans(rng(`${r.seed}:plan`), r, { grudges: r.slot === 'daily' ? 0 : this.v.grudges.length }) }; r.phase = 'plan'; this.profile.save(); return this._save(actOf(r).text); }
  /** Look at your own run or at today's job. */
  open(slot = 'main') { if (this.v.runs[slot]) this.slot = slot; return this.view(); }
  _class(id) { return this.v.classes[id] ??= { runs: 0, wins: 0, bosses: 0, heat: -1, best: 0 }; }
  abandon() { const r = this.run; if (!r) return null; if (r.phase !== 'over') { this.live = null; finishRun(this, { won: r.won, quit: true }); } return this._save(); }
  close() { const r = this.run; if (r?.phase === 'over') { this.v.runs[r.slot] = null; this.slot = null; this.store.save(); this.profile.emit('change'); } return null; }
  setDifficulty(d) { const r = this.run; if (r && DIFFICULTIES.includes(d) && r.phase !== 'playing' && r.phase !== 'over' && r.difficulty !== d) { r.difficulty = d; this.reports.clear(); this.store.save(); this.profile.emit('change'); } return this.view(); }

  // ---------- favours
  buyUpgrade(id) {
    const m = this.m, u = UPGRADE[id], p = PACKS.find(x => x.id === id), c = CRATES.find(x => x.id === id), n = m.upgrades[id] || 0, cost = u ? u.cost[n] : p ? p.cost : CRATE_COST; if (!u && !p && !c) return { ok: false, text: 'There is no such favour.' }; if (u ? n >= u.max : p ? m.packs.includes(id) : crateOpen(this.v, id)) return { ok: false, text: 'Already arranged.' };
    if (m.favours < cost) return { ok: false, text: `That takes ${plural(cost, 'favour')}. You are owed ${m.favours}.` }; m.favours -= cost; if (u) m.upgrades[id] = n + 1; else if (p) m.packs.push(id); else { this.v.open.push(id); this.v.fresh.push(id); } this.store.save(); this.profile.save(); this.profile.emit('change'); return { ok: true, text: `${(u || p || c).name}: arranged.` };
  }
  /** The player has looked at what is new. */
  seenFresh() { this.v.fresh = []; this.notice = null; this.store.save(); }

  // ---------- acts
  _act() {
    const r = this.run, { rr, meta } = this._rules(r), v = this.v, daily = r.slot === 'daily'; r.act++; const leg = legOf(r), a = actOf(r); r.map = makeMap(r.seed, r.act, leg.map); castGuards(r, r.map.nodes); r.at = null; r.path = []; r.node = null; r.bossMod = 0; r.bossHurt = 0; r.rattled = 0; r.reveal = false; r.rerolls += 1 + meta.rerolls + rr.rerolls; r.bought = 0; r.freeFails = rr.freeFails; r.phase = 'map'; r.marks = {};
    r.hero = castHero(r, daily ? [] : v.grudges); r.heroes = [...r.heroes, r.hero]; const x = rng(this._seed('street', r.act)); r.venues = x.shuffle(a.venues); v.stats.act = Math.max(v.stats.act || 0, r.act);
    const ok = (e) => e.acts.includes(leg.act) && (!e.when || (!daily && (e.when.grudge ? v.grudges.length : v.ghost))), fresh = EVENTS.filter(e => ok(e) && !r.events.includes(e.id)), deck = x.shuffle(fresh.length > 3 ? fresh : EVENTS.filter(ok)); let k = 0; for (const n of r.map.nodes) if (n.type === 'mystery') n.event = deck[k++ % deck.length].id;
    if (daily) return; for (const g of v.grudges) if (g.kind !== 'hero' && this._lives(g, leg)) this._mark('grudge', g.id, x); if (v.ghost && (leg.encore || this._near(Math.min(3, v.ghost.act), leg)) && (v.ghost.act < 2 || r.act > 1)) this._mark('ghost', 'ghost', x);
  }
  _near(act, leg) { const r = this.run; return act === leg.act || (r.length === 'quick' && act === 2 && leg.act === 3); }
  _lives(g, leg) { return leg.encore || this._near(g.act, leg); }
  /** Puts somebody at a stop of this act: High Security if one is free, any riff otherwise. `ahead`: only where the run can still go. */
  _mark(type, id, x, ahead = false) {
    const r = this.run; if (Object.values(r.marks).some(m => m.type === type && m.id === id)) return true; const reach = ahead ? this._ahead() : null, free = r.map.nodes.filter(n => !r.marks[n.id] && !r.path.includes(n.id) && n.row > 0 && (n.type === 'elite' || n.type === 'gig' || n.type === 'medley') && (!reach || reach.has(n.id))), el = free.filter(n => n.type === 'elite'), l = el.length ? el : free;
    const n = l.length ? ahead ? l.sort((a, b) => a.row - b.row)[0] : x.pick(l) : r.map.nodes.find(b => b.type === 'boss' && !r.marks[b.id]); if (!n) return false; r.marks[n.id] = { type, id }; return true;
  }
  _markAt(nodeId) { const m = this.run.marks[nodeId]; if (!m) return null; if (m.type === 'ghost') return this.v.ghost ? { type: 'ghost', who: this.v.ghost } : null; const g = this.v.grudges.find(x => x.id === m.id); return g ? { type: 'grudge', who: g } : null; }
  _heroGrudge() { const r = this.run; return r.slot === 'daily' ? null : this.v.grudges.find(g => g.kind === 'hero' && g.who === r.hero) || null; }
  _node(id) { return this.run.map.nodes.find(n => n.id === id); }
  _next() { const r = this.run; return r.at ? this._node(r.at).next : r.map.nodes.filter(n => n.row === 0).map(n => n.id); }
  _ahead() { const out = new Set(), walk = [...this._next()]; while (walk.length) { const id = walk.pop(); if (out.has(id)) continue; out.add(id); walk.push(...this._node(id).next); } return out; }
  /** What the boss of this act is missing before a note is played, 0..1. */
  _soft() { const r = this.run, { meta, rr } = this._rules(r); return Math.round(clamp(Math.max(bossShare(r.bossMod + meta.boss + rr.boss), 0) + r.bossHurt, 0, .8) * 100) / 100; }
  /** foe ref of the act's boss: traits from Heat, and whatever a grudge of theirs brought along. */
  _heroRef() { const r = this.run, g = this._heroGrudge(); return [r.hero, ...new Set([...heroTraits(r.seed, r.act, r.heat), ...(g ? grudgeTraits(g) : [])])].join('+'); }

  // ---------- the first decision
  choosePlan(i) { const r = this._need('plan'), p = PLAN[r.node.plans[i]]; if (!p) throw new Error('No such plan.'); const x = this._apply(p.fx, 'plan'); r.node.result = { title: p.name, text: p.says, lines: x.lines, pick: x.pick, start: true }; r.phase = 'result'; return this._save(); }

  // ---------- the map
  choose(nodeId) {
    const r = this._need('map'); if (!this._next().includes(nodeId)) throw new Error('You cannot get there from here.'); const n = this._node(nodeId); r.at = nodeId; r.path.push(nodeId);
    if (n.type === 'shop') { r.node = { id: nodeId, type: 'shop', rolls: 0, patches: 0, fused: 0 }; this._stock(); r.phase = 'shop'; } else if (n.type === 'rest') { r.node = { id: nodeId, type: 'rest' }; r.phase = 'rest'; }
    else if (n.type === 'mystery') { r.node = { id: nodeId, type: 'mystery', event: n.event }; r.events.push(n.event); if (!this.v.events.includes(n.event)) this.v.events.push(n.event); if (!this.m.events.includes(n.event)) this.m.events.push(n.event); r.phase = 'event'; }
    else {
      r.node = { id: nodeId, type: n.type, rolls: 0, tries: 0, terms: [], pay: 1 }; if (r.pending.n) { r.node.terms = this._terms(rng(this._seed('pending', nodeId)), r.pending.n, []); r.node.pay = r.pending.pay; r.pending = { n: 0, pay: 1 }; }
      this._offer(); r.phase = 'offer';
    } return this._save();
  }

  // ---------- songs on the table
  /** Contracts that can be signed together with `have`. */
  _terms(r, n, have, sting = 2) { const out = []; for (const id of drawTerms(r, 99, { sting, not: have })) { if (out.length >= n) break; const mod = TERM[id].mod; if (mod && [...have, ...out].some(o => TERM[o].mod && modifiersClash(TERM[o].mod, mod))) continue; out.push(id); } return out; }
  _offer() {
    const r = this.run, n = r.node, a = actOf(r), { rr, meta } = this._rules(r), hard = n.type === 'elite' ? .18 : n.type === 'boss' ? .1 : 0, used = new Map(), key = `${n.id}:${n.rolls}:${r.rattled}`; for (const s of r.songs) used.set(s.songId, (used.get(s.songId) || 0) + 1);
    const list = makeOffers({ pool: this.pool, stats: this.profile.v.songs, seed: this._seed('offer', key), n: Math.min(5, (n.type === 'boss' ? 2 : 3) + meta.songs + rr.songs), q: [clamp(a.q[0] + hard, 0, .75), clamp(a.q[1] + hard, .3, 1)], used, lastArtist: this.pool.get(r.songs.at(-1)?.songId)?.artist, length: r.length, boss: n.type === 'boss', clip: n.type !== 'boss', set: STOPS[n.type].songs });
    const x = rng(this._seed('riders', key)), odds = n.type === 'elite' ? .6 : n.type === 'boss' ? .3 : .42; n.offers = list.map(o => ({ ...o, scouted: [o.songId, ...(o.more || [])].every(id => this.pool.meta(id)?.analyzed), rider: x() < odds ? this._terms(x, 1, n.terms, legOf(r).act >= 2 ? 3 : 2)[0] || null : null })); n.picked = null;
  }
  // ---------- which songs may turn up. The choice is the same one the simple Heist kept, in the same place
  /** For the page "Songs for Heists": every song once, with its switch. `spare`: switched on, but only used when there is too little else. */
  songs() { const l = this.pool; return { on: l.size, total: l.total, only: !!this.m.songs.only, few: l.size < FEW, list: l.all.map(e => ({ id: e.id, title: e.meta.title || 'Untitled', artist: e.meta.artist || 'Unknown artist', folder: e.meta.folder || '', duration: e.dur, on: l.allows(e.id), spare: l.spare(e.id) })) }; }
  setSongs(ids, on) {
    const c = this.m.songs, key = (id) => this.pool.get(id)?.key ?? id; if (!!on === !!c.only) c.ids = [...new Set([...c.ids, ...ids])]; else { const gone = new Set(ids.map(key)); c.ids = c.ids.filter(id => !gone.has(key(id))); } return this._songsChanged();
  }
  /** Everything in, or everything out so that the wanted ones can be picked by hand. Songs added later follow the same choice. */
  setAllSongs(on) { this.m.songs.only = !on; this.m.songs.ids = []; return this._songsChanged(); }
  /** "Never this one": out of Heists for good, and something else takes its place on the table. Costs nothing. */
  ban(songId) {
    const r = this._need('offer'); if (!r.node.offers.some(o => o.songId === songId || o.more?.includes(songId))) throw new Error('That song is not on the table.'); if (this.pool.size <= LEAST) throw new Error(`A Heist needs at least ${plural(LEAST, 'song')}. Switch another one on first.`);
    const name = this.pool.meta(songId)?.title || 'That song'; this.setSongs([songId], false); return this._save(`${name} will not turn up in a Heist again.`);
  }
  /** What lies on the table must still be allowed there. The songs that are stay where they are. */
  _songsChanged() {
    this.pool.reset(); const was = this.slot, { runs } = this.v;
    for (const slot of ['main', 'daily']) { const r = runs[slot]; if (r?.phase !== 'offer' || !this.pool.size || !r.node?.offers?.some(o => !this._allowed(o))) continue; this.slot = slot; const old = r.node.offers, keep = new Set(old.filter(o => this._allowed(o)).map(o => o.songId)); r.live = null; this._offer(); const fresh = r.node.offers.filter(o => !keep.has(o.songId)); r.node.offers = old.map(o => keep.has(o.songId) ? o : fresh.shift()).filter(Boolean); }
    this.slot = was; this.store.save(); this.profile.touch?.(); this.profile.emit('change'); return { on: this.pool.size, total: this.pool.total };
  }
  _allowed(o) { return [o.songId, ...(o.more || [])].every(id => this.pool.allows(id)); }
  rerollSongs() { const r = this._need('offer'); if (r.node.type === 'boss') throw new Error('The boss is not interested in your suggestions.'); this._reroll(r); r.node.rolls++; r.live = null; this._offer(); return this._save('New songs on the table.'); }
  /** { can, left, price, text }: price is null while there are free ones left. */
  rerollInfo(r = this.run) { const price = r.rerolls > 0 ? null : rerollPrice(r.bought || 0), can = price === null || r.swag >= price; return { can, left: r.rerolls, price, text: price === null ? `Reroll (${r.rerolls} left)` : can ? `Reroll for ${price} swag` : `A reroll costs ${price} swag` }; }
  _reroll(r) { const x = this.rerollInfo(r); if (!x.can) throw new Error(`You are out of rerolls, and another one costs ${x.price} swag.`); if (x.price === null) r.rerolls--; else { this._pay(x.price); r.bought = (r.bought || 0) + 1; } }
  back() { const r = this._need('offer'); r.live = null; return this.view(); }
  /** A song that left the library, or a table that never had one, is dealt again. */
  _songs() { const r = this.run, n = r.node; if (!n.offers?.length || n.offers.some(o => ![o.songId, ...(o.more || [])].every(id => this.pool.has(id)))) { if (!this.pool.size) return []; this._offer(); this.store.save(); } return n.offers; }

  /**
   * PlayRequest.raid: everything a raid needs, as plain JSON. The scouting report is built from the very same object.
   * { v, runId, seed, act, heat, encore, node, hero, difficulty, par, track, cast, cover, coverMax, swag, alarm, items, perks, boons, raidBoons, terms, angle, soft, fury, quick, deals, spentDeals, luck, open, shop }
   */
  _spec(i, { signed = false } = {}) {
    const r = this.run, n = r.node, o = n.offers[i], leg = legOf(r), boss = n.type === 'boss', mark = this._markAt(n.id), hg = boss ? this._heroGrudge() : null, { rr, meta, heat } = this._rules(r), max = this._coverMax(r);
    return {
      v: 1, runId: r.id, seed: hash(this._seed('raid', n.id, o.songId, r.rattled)), act: leg.raid, heat: r.heat, encore: leg.encore || 0, node: n.type, hero: boss ? this._heroRef() : this._node(n.id)?.foe || null, difficulty: r.difficulty, par: this._par(), track: 'guitar', cast: [...(mark ? [mark] : []), ...(hg ? [{ type: 'grudge', who: hg }] : [])], cover: Math.min(r.cover, max), coverMax: max, swag: r.swag, alarm: r.alarm,
      items: r.items, perks: r.perks, boons: r.boons, raidBoons: r.raidBoons.map(b => b.id), terms: [...n.terms, ...(signed && o.rider ? [o.rider] : [])], angle: o.angle, soft: boss ? this._soft() : 0, fury: boss ? n.tries : 0, quick: r.length === 'quick', deals: r.deals, spentDeals: r.spentDeals, luck: rr.luck + (o.scouted ? 0 : UNSCOUTED.luck), open: this._open(r), shop: heat.shop * meta.shop * rr.shop,
    };
  }
  _par() { return parOf(this.profile.v.history, this.run.difficulty); }
  /** The hit rate behind the riff score of offer i, or 0 where there is somebody to beat instead. */
  _goal(i, signed = false) { const r = this.run, n = r.node, o = n.offers[i], ids = [...n.terms, ...(signed && o.rider ? [o.rider] : [])]; return STOPS[n.type].goal ? goalPercent({ par: this._par(), act: legOf(r).raid, type: n.type, heat: r.heat, sting: ids.reduce((s, id) => s + TERM[id].sting, 0) }) : 0; }
  _playSeed(i) { const r = this.run, n = r.node; return hash(this._seed('play', n.id, i, n.rolls, r.rattled, n.tries)); }
  /** Reads the charts of the songs on the table, so that view() can show what is inside. Safe to call often; resolves to true when there is news. */
  async prepare() {
    const r = this.run; if (r?.phase !== 'offer') return false; let news = false, given = false; for (const o of [...r.node.offers]) for (const id of [o.songId, ...(o.more || [])]) {
      if (!o.scouted || this.charts.has(id)) continue; let chart = null; try { chart = await this.library?.getChart?.(id); } catch { } if (chart?.tracks) { this.charts.set(id, chart); if (this.charts.size > 32) this.charts.delete(this.charts.keys().next().value); news = true; } else { o.scouted = false; news = given = true; }   // it said it was analysed, but the notes are gone: that makes it a stranger again
    } if (given) this.store.save(); if (news) this.profile.emit('change'); return news;
  }
  /** Scouting report for offer i: { status: 'scouted' | 'loading' | 'unscouted', report? } */
  scouting(i) {
    const r = this.run, o = r?.node?.offers?.[i]; if (!o) return { status: 'unscouted', text: '' }; if (!o.scouted) return { status: 'unscouted', text: 'Nobody has been inside. No floor plan, 35% more swag, and better things lying around.' }; const parts = [o.songId, ...(o.more || [])].map(id => { const c = this.charts.get(id); return c && { ...c, title: this.pool.meta(id)?.title }; }); if (parts.some(c => !c)) return { status: 'loading', text: 'Your man is still inside.' };
    const spec = this._spec(i), cut = this._playSeed(i), key = [parts.map(c => c.songId).join('+'), cut, spec.seed, r.difficulty, settings.v.frets, spec.par, r.heat, spec.hero, r.items.map(it => `${it.id}${it.rarity || ''}${it.lane ?? it.on ?? ''}`).join()].join('|'); let rep = this.reports.get(key); if (!rep) { try { rep = scout(withFrets(cutChart(parts, clipsOf(r.node.type, o), { seed: cut, difficulty: r.difficulty }), settings.v.frets), spec, r.items); } catch (e) { console.error('scouting', e); rep = { ok: false, text: 'Your man came back and will not talk about it.' }; } if (this.reports.size > 24) this.reports.clear(); this.reports.set(key, rep); }
    return { status: 'scouted', report: rep };
  }
  /** Songs worth analysing before the player gets there. */
  wishlist() { const n = this.run?.node; return [...new Set((n?.offers || []).flatMap(o => [o.songId, ...(o.more || [])]))].filter(id => !this.pool.get(id)?.measured); }

  // ---------- playing
  /**
   * The PlayRequest for offer i. Nothing is at stake until launch() starts the raid: a song that fails to load costs nothing.
   * @param {number} i  @param {{ sign?:boolean, difficulty?:string }} [o]  sign: take the Contract that comes with this song
   */
  request(i, { sign = false, difficulty } = {}) {
    const r = this._need('offer'), n = r.node; if (difficulty && difficulty !== r.difficulty && DIFFICULTIES.includes(difficulty)) r.difficulty = difficulty; const o = this._songs()[i]; if (!o) throw new Error('No such song on the table.'); const signed = !!(sign && o.rider), boss = n.type === 'boss', guard = this._node(n.id)?.foe, d = boss ? heroOf(r.hero) : guard ? heroOf(guard) : venueOf(r.venues[r.path.length % r.venues.length]), clips = clipsOf(n.type, o), percent = this._goal(i, signed), spec = JSON.parse(JSON.stringify(this._spec(i, { signed }))), seed = this._playSeed(i);
    const sources = [...perkSources(r.perks), ...r.boons.map(b => ({ id: 'boon', ...b, stacks: 1 }))]; n.picked = i; r.live = { index: i, signed, node: n.id, songId: o.songId, started: false, tab: this.tab, at: this.now };
    const request = { songId: o.songId, ...(clips ? { clips } : {}), ...(percent ? { goal: { percent } } : {}), difficulty: r.difficulty, mode: 'heist', modifiers: termMods(spec.terms), seed, venue: d.venue, dressing: { ...d.dressing }, ...equip(sources, seed, boss), assist: { noFail: true }, raid: spec, context: { kind: 'heist', runId: r.id, nodeId: n.id, index: i, noRestart: true, title: boss || guard ? `${heroOf(boss ? r.hero : guard).name}, act ${r.act}` : `${NODE[n.type].name}, act ${r.act}` } };
    this.live = { request, raid: null, tally: null }; this.store.save(); return request;
  }
  /** launch() calls this the moment the raid exists. From here on leaving has a price. */
  began({ request, raid = null, tally = null } = {}) { const r = this.run; if (!r?.live || r.phase !== 'offer' || (request && request.context?.runId !== r.id)) return false; r.live.started = true; r.live.tab = this.tab; r.phase = 'playing'; this.live = { request: request || this.live?.request || null, raid, tally }; this.store.save(); this.profile.emit('change'); return true; }
  /** The song never started (it would not load, the player changed their mind): nothing happened. */
  cancel() { const r = this.run; if (!r?.live) return this.view(); if (r.live.started) return this.walkOut(); r.live = null; this.live = null; return this._save(); }
  /** A song was running when the page went away. */
  _wake(r) {
    if (r.phase !== 'playing' || r.live?.tab === this.tab) return; if (!r.live?.started) { r.phase = 'offer'; r.live = null; return; }
    if (r.spent.crash < 1) { r.spent.crash++; r.phase = 'offer'; r.live = null; r.toast = 'The lights went out in the middle of a song. Nobody saw anything, this once: same Cover, same songs.'; this.store.save(); return; } this._walk(r, null, true); this.store.save();
  }
  /** Leaving a song that has begun. The first time you always live; after that it can end the run. */
  walkOut() { const r = this.run; if (!r || r.phase !== 'playing') return this.view(); const res = this._result(); this._walk(r, res); return this._save(r.toast); }
  _walk(r, res, crash = false) {
    this.slot = r.slot; const boss = r.node.type === 'boss', lines = [], free = r.freeFails > 0; r.live = null; this.live = null; r.phase = 'offer'; if (free) { r.freeFails--; r.toast = 'Airtight Alibi: you were never here. Pick another song.'; return; }
    const from = Math.min(r.cover, res ? Math.max(1, res.coverLeft) : r.cover), left = from - WALK.cover; r.spent.walk++; const cut = Math.floor(r.swag * WALK.swag); r.swag -= cut; r.alarm = clamp(r.alarm + WALK.alarm, 0, 4); const loose = onGuitar(r.items), torn = loose.length > 2 ? rng(this._seed('torn', r.node.id, r.spent.walk)).pick(loose) : null; if (torn) r.items.splice(r.items.indexOf(torn), 1);
    count(this.v.stats, { walkouts: 1 }); r.cover = r.spent.walk === 1 ? Math.max(1, left) : Math.max(0, left); lines.push(`-${Math.round(from - r.cover)} Cover`, `-${cut} swag`); if (torn) lines.push(`your ${fullName(torn)} stayed behind`); lines.push('the next song starts with 2 more Alarm');
    if (r.cover <= 0) { finishRun(this, { won: r.won, cause: 'Walked out once too often', walked: true }); return; } r.cover = Math.min(r.cover, this._coverMax(r)); r.toast = `${crash ? 'The song was cut off again, and this time it counts' : 'You walked out'}: ${lines.join(', ')}.`;
    if (boss) { r.rattled++; if (++r.node.tries >= NIGHTS) this._outstayed(); else this._offer(); } else { r.node = null; r.phase = 'map'; }
  }
  /** The boss is still standing after the last night there is. */
  _outstayed() { const h = heroOf(this.run.hero); return finishRun(this, { won: this.run.won, outstayed: true, cause: `${h.name} was still standing after ${NIGHTS} nights.` }); }
  _result() { const l = this.live; try { return l?.raid?.finish?.() || null; } catch (e) { console.error('raid result', e); return null; } }

  /** Called by profile.recordResult. `raw` is GameSession.finish(); the RaidResult comes along as raw.raid, or from the raid that launch() made. */
  record({ request, raw = {}, meta, chart }) {
    const r = Object.values(this.v.runs).find(x => x && x.id === request?.context?.runId), gone = { view: { kind: 'heist', title: 'That job is over', lines: ['The run this song belonged to has ended.'], good: false }, noCash: true, exclusive: true, next: [{ id: 'run', label: 'Back to Heists', action: { type: 'screen', screen: 'heist' } }] };
    if (!r || !['offer', 'playing'].includes(r.phase) || !r.live || r.node?.id !== request.context.nodeId) return gone; this.slot = r.slot; return this.settle({ raid: raw.raid || this._result(), raw, tally: this.live?.tally, chart, meta, request });
  }
  /**
   * The end of a song. @param {{ raid:object|null, raw?:object, tally?:object, chart?:object, meta?:object, request?:object }} x  raid: RaidResult
   * @returns the part of the results screen that belongs to the Heist (see profile.recordResult)
   */
  settle({ raid, raw = {}, tally = null, chart = null, meta = null, request = null }) {
    const r = this.run, v = this.v, n = r.node, o = n.offers[r.live.index] || n.offers[0], type = n.type, boss = type === 'boss', leg = legOf(r), angle = ANGLE[o.angle], { rr } = this._rules(r), lines = [], title = meta?.title || [o.songId, ...(o.more || [])].map(id => this.pool.meta(id)?.title || 'A song').join(' / '), artist = meta?.artist || '', coverIn = r.cover, percent = clamp(raw.percent ?? raid?.ghost?.accuracy ?? 0, 0, 100), heroName = heroOf(r.hero).name, signed = r.live.signed, soft = boss ? this._soft() : 0, guard = this._node(n.id)?.foe ? heroOf(this._node(n.id).foe) : null, goal = request?.goal || null;
    const res = raid || guess(raw, r, this._coverMax(r), boss); for (const it of request?.raid?.items || []) { const own = byUid(r.items, it.uid); if (own && it.mem) own.mem = it.mem; }   // relics remember what happened
    const t = r.tally, kills = res.kills || [], clean = (res.clean || []).length, x = tally || {}; r.live = null; this.live = null; r.phase = 'offer'; n.tries++; r.alarm = 0;
    t.kills += kills.length; t.elites += kills.filter(k => k.kind === 'elite').length; t.clean += clean; t.rooms += (res.rooms || []).length; t.dealt += res.damageDealt || 0; t.lost += (res.damageTaken || []).reduce((s, d) => s + d.amount, 0); t.parries += x.parries || 0; t.vaults += x.vaults || 0; t.doors += x.doors || 0; for (const k in x.reactions || {}) { t.reactions[k] = (t.reactions[k] || 0) + x.reactions[k]; if (REACTION[k]) this._see('r:' + k); }
    for (const id of res.deals || []) if (DEAL[id] && !r.deals.includes(id)) { r.deals.push(id); lines.push(`Signed for good: ${DEAL[id].name}.`); } for (const id of res.spentDeals || []) if (!r.spentDeals.includes(id)) r.spentDeals.push(id);
    for (const k of kills) if (!k.id.startsWith('grudge_')) this._see('f:' + k.id); const best = bestRoom(res.rooms, title); if (best && (!r.best || best.value > r.best.value)) r.best = best; let busted = !!res.busted || !(res.coverLeft > 0);
    count(v.stats, { songs: 1, kills: kills.length, clean, parries: x.parries || 0, vaults: x.vaults || 0, reactions: Object.values(x.reactions || {}).reduce((s, k) => s + k, 0), streak: raw.bestStreak || 0, percent: busted ? 0 : percent, close: !busted && res.coverLeft <= 12 ? 1 : 0 });
    r.cover = busted ? 0 : Math.max(1, Math.round(res.coverLeft)); const moved = Math.trunc(res.swag || 0); if (moved) { r.swag = Math.max(0, r.swag + moved); if (moved > 0) t.earned += moved; lines.push(`${moved > 0 ? '+' : ''}${moved} swag picked up on the way.`); this._purse(); }
    const down = boss && !busted && !!(res.boss ? res.boss.down : res.cleared), ok = !busted && (!boss || down);
    const points = Math.round(raw.score || 0), won = ok && (boss || (guard ? !!(res.boss ? res.boss.down : res.cleared) : !goal || (goal.points > 0 ? points >= goal.points : percent >= goal.percent)));   // surviving is one thing, getting what you came for another
    r.songs.push({ songId: o.songId, title: title.slice(0, 120), percent, stars: raw.stars || 0, score: raw.score || 0, ok, won, type, act: r.act, difficulty: r.difficulty, kills: kills.length, clean, cover: r.cover });
    let headline = null, over = null, saved = false; if (busted && r.papers) { r.papers = false; busted = false; saved = true; r.cover = Math.min(25, this._coverMax(r)); lines.push(`Forged Papers: "Not me, officer. I am Belgian." ${r.cover} Cover left.`); }
    if (!busted) this._carry(res.drops || [], lines); this._settleScores(kills, down, lines); if (coverIn > r.cover && !busted && !saved) lines.push(`-${Math.round(coverIn - r.cover)} Cover inside.`);
    for (const b of [...r.boons, ...r.raidBoons]) if (b.songs < 900) b.songs--; r.boons = r.boons.filter(b => b.songs > 0); r.raidBoons = r.raidBoons.filter(b => b.songs > 0);
    if (ok) {
      const pay = songPay({ type, act: leg.raid + (leg.encore || 0), percent, cleanRooms: clean, streak: raw.bestStreak || 0, fc: !!raw.fc, angle: angle.fx.swag || 1, unscouted: !o.scouted, sign: termPay([...n.terms, ...(signed ? [o.rider] : [])]), pay: n.pay, scale: (r.length === 'quick' ? 1.35 : 1) * (won ? 1 : MISSED), rr }); r.swag += pay.total; t.earned += pay.total; for (const l of pay.lines) lines.push(`${l.label}: ${l.amount > 0 ? '+' : ''}${l.amount} swag.`);
      if (rr.interest) { const i = Math.min(40, Math.round((r.swag - pay.total) * rr.interest)); if (i > 0) { r.swag += i; lines.push(`Interest: +${i} swag.`); } } const heal = this._heal(rr.coverPerGig + (angle.fx.cover || 0)); if (heal > 0) lines.push(`+${heal} Cover.`); if (angle.fx.rerolls) { r.rerolls++; lines.push('+1 reroll.'); }
      const s = songScore({ type: won ? type : 'gig', act: r.act, percent, kills: kills.length, cleanRooms: clean, heat: r.heat, length: r.length }); r.score += s; if (r.won) r.encoreScore += s; this._purse();
    }
    if (busted) { const death = deathOf(res, { title, artist, chart, coverIn }); this._remember({ res, death, title }); over = finishRun(this, { won: r.won, cause: death.line, death }); headline = r.won ? 'The Encore Ends Here' : 'Busted'; }
    else if (boss && down) {
      this.m.bosses++; t.bosses++; this._class(r.classId).bosses++; count(v.stats, { bosses: 1 }); if (r.slot !== 'daily') for (const g of v.grudges) if (!leg.encore && g.kind !== 'hero' && this._lives(g, leg) && Object.values(r.marks).some(m => m.id === g.id)) dodge(g, `${r.seed}:${r.act}`);
      headline = `${heroName} Is Down`; if (lastLeg(r)) { if (!r.won) { winRun(this); headline = 'Clean Away'; } else count(v.stats, { encore: leg.encore }); r.node = { id: n.id, type: 'encore' }; r.phase = 'encore'; } else { const h = this._heal(this._coverMax(r) * .18); if (h > 0) lines.push(`You have the run of the place. +${h} Cover.`); this._reward('boss'); }
    } else if (boss && n.tries >= NIGHTS) { over = this._outstayed(); headline = r.won ? 'The Encore Ends Here' : 'The Last Night'; lines.push(`${heroName} is still standing, and the city has stopped looking the other way.`);
    } else if (boss) {
      r.bossHurt = Math.min(.8, r.bossHurt + clamp((1 - soft) * (1 - (x.bossLeft ?? .5)), .15, .6)); r.rattled++; this._offer(); headline = `${heroName} ${cap(HOLD)}`; const h = heroOf(r.hero), S = h.they === 'they' ? '' : 's'; lines.push(`${They(h)} ${S ? 'is' : 'are'} still standing, but only just. Next time ${h.they} start${S} with ${Math.round(this._soft() * 100)}% less health, and ${their(h)} hits land ${Math.round((furyUp(n.tries) - 1) * 100)}% harder than on the first night. ${NIGHTS - n.tries === 1 ? 'There is one night left.' : `There are ${NIGHTS - n.tries} nights left.`}`);
    } else if (won) { this._reward(type); headline = guard ? `${guard.name} Is Down` : type === 'medley' ? 'Smashed, Grabbed' : null; if (goal?.points) lines.unshift(`Riff score: ${points.toLocaleString('en-US')} of ${goal.points.toLocaleString('en-US')}. Beaten.`); }
    else if (ok) { r.phase = 'map'; r.node = null; headline = guard ? 'Shown The Door' : 'Fingerprints Everywhere'; lines.unshift(guard ? `${guard.name} is still standing. You got out, the good drawer did not.` : `Riff score: ${points.toLocaleString('en-US')} of ${(goal.points || 0).toLocaleString('en-US')}. Not enough: half the money, and nothing from the shelf.`); } else { r.phase = 'map'; r.node = null; headline = 'You Were Never Here'; lines.push('No loot, but no handcuffs either.'); }
    if (!over) for (const u of checkUnlocks(v, this.now)) r.unlocks.push(u); r.toast = over ? null : lines.find(l => l.startsWith('The case was full')) || null; this.store.save(); this.profile.emit('change'); const max = this._coverMax(r);
    const view = { kind: 'heist', title: boss ? heroName : guard ? guard.name : NODE[type].name, lines, good: won, goal: goal ? { points: goal.points || 0, score: points, won } : null, rounds: res.boss?.rounds || null, cover: r.cover, coverMax: max, hurt: Math.max(0, Math.round(coverIn - r.cover)), swag: r.swag, totalSwag: r.swag, kills: kills.length, clean, rooms: (res.rooms || []).length, room: best ? { name: best.name, accuracy: best.accuracy, clean: best.clean } : null, over: over ? { won: over.won, title: over.title, text: over.text, lines: over.lines, favours: over.favours, death: over.death } : null, story: null };
    return { noCash: !over, cash: over ? over.payout : null, xp: over ? [{ label: over.won ? 'Pulled off the Heist' : 'Went down swinging', amount: over.xp }] : [], unlocks: over?.unlockViews || [], headline: headline || undefined, boss, view, exclusive: true, next: [{ id: 'run', label: over ? 'See the damage' : r.phase === 'encore' ? 'Listen to that crowd' : won ? 'Divide the loot' : 'Back to the job', action: { type: 'screen', screen: 'heist' } }] };
  }
  /** What was picked up inside, in as few lines as possible. */
  _carry(drops, lines) {
    const r = this.run, got = [], extra = []; let sold = 0, n = 0; for (const d of drops) { if (!d.item) continue; const was = r.swag, had = r.items.length, name = this._gainItem(d.item).split(/: the case was full|, the case was full/)[0], gone = r.swag - was; if (gone > 0 && r.items.length <= had) { sold += gone; n++; } got.push(name); if (d.item.kind === 'relic') extra.push(`${itemName(d.item)}: ${RELIC[d.item.id]?.text || ''}`); }
    if (got.length) lines.push(`You carried out: ${got.join(', ')}.`); lines.push(...extra); if (n) lines.push(`The case was full, so ${n === 1 ? 'the cheapest thing in it' : `the ${n} cheapest things in it`} went for ${sold} swag.`);
  }
  /** Grudges and ghosts that were met: beaten ones pay up. */
  _settleScores(kills, down, lines) {
    const r = this.run, v = this.v; if (r.slot === 'daily') return; for (const g of [...v.grudges]) {
      if (!(g.kind === 'hero' ? down && g.who === r.hero : kills.some(k => k.id === grudgeFoeId(g)))) continue; v.grudges = v.grudges.filter(x => x !== g); count(v.stats, { grudges: 1 }); delete r.marks[Object.keys(r.marks).find(k => r.marks[k].id === g.id)];
      if (g.part && canUpgrade({ ...g.part })) { const back = { ...g.part, rarity: ['common', 'uncommon', 'rare', 'legendary'][Math.min(3, level(g.part) + 1)] }; delete back.uid; lines.push(`${g.name} is even with you. You take it back, one grade better: ${this._gainItem(back)}.`); } else lines.push(`${g.name} is even with you: ${this._gainItem(g.part ? { ...g.part } : drawOne({ seed: this._seed('even', g.id), rarity: 'rare', kinds: ['part', 'rune'], run: r, act: legOf(r).raid, open: this._open(r) }))}.`);
    }
    if (v.ghost && kills.some(k => k.id === GHOST_ID)) { const g = v.ghost; v.ghost = null; count(v.stats, { ghosts: 1 }); for (const k in r.marks) if (r.marks[k].type === 'ghost') delete r.marks[k]; const old = (g.gear || []).filter(i => i && (isGear(i) || i.kind === 'relic')).sort((a, b) => worth(b) - worth(a)), it = old[0]; lines.push(it ? `You buried yourself, and took the good part: ${this._gainItem({ ...it, mem: undefined })}.` : 'You buried yourself. It was a small service.'); }
  }
  /** Whoever did it will tell people about it, and so will your ghost. */
  _remember({ res, death, title }) {
    const r = this.run, v = this.v; if (r.slot === 'daily' || r.won) return; const at = this.now, act = legOf(r).act, taken = onGuitar(r.items).sort((a, b) => worth(b) - worth(a)), pick = taken.length ? rng(this._seed('trophy', r.songs.length)).pick(taken.slice(0, 3)) : null, part = pick ? { ...pick, mem: undefined, uid: undefined } : null;
    const last = {}; for (const d of res.damageTaken || []) if (!d.price && d.t >= death.t - 25) last[d.id] = (last[d.id] || 0) + d.amount; const known = (id) => foeDef(id) && id !== 'sirens' && id !== GHOST_ID, id = known(death.id) ? death.id : Object.keys(last).filter(known).sort((a, b) => last[b] - last[a])[0]; if (id) {
      const old = v.grudges.find(g => grudgeFoeId(g) === id), d = foeDef(id), kind = old ? old.kind : isHero(id) ? 'hero' : d.kind === 'elite' || d.kind === 'headliner' ? 'elite' : 'thug', got = holdGrudge(v.grudges, { kind, who: old ? old.who : id, grudgeId: old?.id, name: d.name, she: isHero(id) ? !!heroOf(id).she : undefined, part, partName: part ? itemName(part) : '', partValue: worth, song: title, act, at, seed: `${r.id}:${r.songs.length}`, level: 1 + heatRules(r.heat).grudge }); v.grudges = got.list; r.grudge = got.grudge.id;
    }
    if (r.songs.length >= 2) { const rooms = res.ghost?.rooms || [], curve = rooms.map(x => clamp(x[1] / 100)).slice(0, 32); v.ghost = { id: `ghost-${r.id}`, name: 'Your Ghost', classId: r.classId, variant: r.variant, heat: r.heat, act, difficulty: r.difficulty, runes: res.ghost?.runes || [], gear: r.items.filter(i => i.kind !== 'class').map(i => ({ ...i, uid: undefined, mem: undefined })), curve, percent: res.ghost?.accuracy ?? r.songs.at(-1).percent, at, cause: title.slice(0, 200) }; }
  }

  // ---------- rewards
  _reward(kind, { min = null, only = null, n = null, after = null } = {}) { const r = this.run, { rr, heat } = this._rules(r), id = r.node?.id || 'start'; r.node = { ...(r.node || { id, type: 'start' }), reward: { kind, min, only, rolls: 0, round: 1, rounds: kind === 'event' || kind === 'rest' || kind === 'start' ? 1 : PICKS[r.length] || 1, after, n: n || Math.max(2, 3 + rr.choices + (kind === 'gig' || kind === 'medley' ? heat.choices : 0)) } }; this._fill(); r.phase = 'reward'; }
  _fill() { const r = this.run, w = r.node.reward, { rr } = this._rules(r), last = r.songs.at(-1); w.picks = drawCards({ seed: this._seed('reward', r.node.id, w.kind, w.round, w.rolls, r.songs.length), kind: w.kind === 'event' ? 'gig' : w.kind, n: w.n, run: r, act: legOf(r).raid, luck: rr.luck * 2 + (last && w.kind !== 'event' && r.node.offers && !r.node.offers.find(o => o.songId === last.songId)?.scouted ? UNSCOUTED.luck : 0), open: this._open(r), packs: this._packs(r), min: w.min, only: w.only }); if (!w.picks.length) w.picks = drawCards({ seed: this._seed('spare', r.node.id, w.rolls), kind: 'gig', n: 2, run: r, act: 1, open: this._open(r), packs: this._packs(r), only: 'part' }); }
  /** Take a card by its key, or nothing: that pays a little swag. */
  take(key) {
    const r = this._need('reward'), w = r.node.reward; let toast; if (key) { const c = w.picks.find(p => p.key === key || p.perk === key); if (!c) throw new Error('That one is not on the table.'); toast = this._take(c); } else { const s = this._skip(w); r.swag += s; r.tally.earned += s; this._purse(); toast = `You took ${s} swag instead.`; }
    if (w.round < w.rounds) { w.round++; w.rolls = 0; this._fill(); return this._save(toast); } if (w.kind === 'boss') { this._act(); return this._save(actOf(r).text); } r.node = null; r.phase = 'map'; return this._save(toast);
  }
  _skip(w) { return Math.round((SKIP[w.kind] ?? 20) * (this.run.length === 'quick' ? .7 : 1)); }
  rerollPerks() { const r = this._need('reward'); this._reroll(r); r.node.reward.rolls++; this._fill(); return this._save('Fresh faces.'); }

  // ---------- the Fence
  _stock() { const r = this.run, n = r.node, { rr } = this._rules(r); n.items = stock({ seed: this._seed('shop', n.id, n.rolls), run: r, act: legOf(r).raid, luck: rr.luck * 2, open: this._open(r), packs: this._packs(r) }); }
  _factor() { const { heat, meta, rr } = this._rules(); return heat.shop * meta.shop * rr.shop * inflation(legOf(this.run).raid) * MARKUP; }
  _price(it) { return round5(it.base * this._factor() * (it.id === 'patch' ? 1 + this.run.node.patches * PATCH.grow : 1)); }
  _fee(it) { return this.run.phase === 'shop' ? round5((FUSE_FEE[it.rarity] || 0) * this._factor()) : 0; }
  _rollPrice() { return 15 + 15 * this.run.node.rolls; }
  _why(it) {
    const r = this.run; if (it.sold) return 'Sold'; if (it.id === 'patch' && r.cover >= this._coverMax(r)) return 'Your Cover is perfect already'; if (it.id === 'laundry' && !r.perks.some(p => PERK[p.id].rarity === 'cursed')) return 'Nothing to wash'; if (it.id === 'lookout' && r.alarm <= -2) return 'He is already up there'; if (it.perk && (r.perks.find(p => p.id === it.perk)?.n || 0) >= PERK[it.perk].max) return 'You have enough of those';
    if (it.item?.kind === 'relic' && r.items.some(x => x.kind === 'relic' && x.id === it.item.id)) return 'You already have one'; const p = this._price(it); return r.swag < p ? `${p - r.swag} swag short` : null;
  }
  _pay(n) { const r = this.run; r.swag -= n; r.tally.spent += n; }
  buy(id) {
    const r = this._need('shop'), it = r.node.items.find(i => i.id === id); if (!it) throw new Error('Not on the shelf.'); const why = this._why(it); if (why) throw new Error(why + '.'); this._pay(this._price(it)); let toast = 'Pleasure doing business.';
    if (it.perk || it.item) toast = this._take(it); else if (it.id === 'patch') { r.node.patches++; toast = `+${this._heal(PATCH.heal)} Cover. Nobody will recognise you, Gary.`; } else if (it.id === 'rumour') { r.bossMod -= .06; toast = `${heroOf(r.hero).name} has heard something upsetting.`; } else if (it.id === 'lookout') { r.alarm -= 2; toast = 'He is on the roof. He has a kazoo.'; } else if (it.id === 'tokens') { r.rerolls += 2; toast = 'Two rerolls.'; } else if (it.id === 'laundry') { const p = this._losePerk('cursed'); toast = `${p.name} is gone. The stain is not.`; }
    if (!it.again) it.sold = true; return this._save(toast);
  }
  /** The Fence buys spares. */
  sell(uid) { const r = this._need('shop'), it = byUid(r.items, uid); if (!it || !isGear(it)) throw new Error('He will not touch that.'); if (fitted(it)) throw new Error('Take it off the guitar first.'); const s = scrapOf(it); r.items.splice(r.items.indexOf(it), 1); r.swag += s; this._purse(); return this._save(`${s} swag for the ${fullName(it)}.`); }
  /** Two of a kind become one better one. At the Fence for a fee, in a hideout for free (rest('fuse', uid)). */
  fuse(uid) { const r = this._need('shop', 'rest'); if (r.phase === 'rest') return this.rest('fuse', uid); const p = this._pair(uid), fee = this._fee(p.a); if (r.swag < fee) throw new Error(`${fee - r.swag} swag short.`); this._pay(fee); return this._save(this._fuse(p)); }
  _pair(uid) { const r = this.run, l = pairs(r.items), p = l.find(x => x.a.uid === uid || x.b.uid === uid) || (byUid(r.items, uid) ? l.find(x => { const i = byUid(r.items, uid); return x.a.kind === i.kind && x.a.id === i.id && x.a.rarity === i.rarity; }) : null); if (!p) throw new Error('It takes two of the same thing in the same grade.'); return p; }
  _fuse(p) { const r = this.run, out = fuseNow(r, p.a, p.b, rng(this._seed('fuse', r.tally.fused, p.a.uid))); r.tally.fused++; count(this.v.stats, { fused: 1 }); return `Fused: ${fullName(out)}.`; }
  rerollShop() { const r = this._need('shop'), p = this._rollPrice(); if (r.swag < p) throw new Error(`${p - r.swag} swag short.`); this._pay(p); const old = r.node.items; r.node.rolls++; this._stock(); for (const it of r.node.items) if (it.kind === 'service' && !it.again) it.sold = old.find(o => o.id === it.id)?.sold || false; return this._save('Out with the old.'); }
  leave() { const r = this._need('shop'); r.node = null; r.phase = 'map'; return this._save('The shutter comes down behind you.'); }

  // ---------- hideout: one job per visit
  _restHeal() { const { heat, meta, rr } = this._rules(); return Math.round(this._coverMax() * .28 * heat.rest * meta.rest * rr.rest); }
  rest(id, uid) {
    const r = this._need('rest'), done = (toast) => { r.node = null; r.phase = 'map'; return this._save(toast); }, x = rng(this._seed('bench', r.node.id)); if (id === 'lieLow') return done(`+${this._heal(this._restHeal())} Cover. You slept in the bath. It was lovely.`);
    if (id === 'rehearse') { this._reward('rest'); return this._save('You run it again, slower, with the lights off.'); } if (id === 'case') { r.bossMod -= .08; r.reveal = true; return done(`You watched ${heroOf(r.hero).name} rehearse for two hours. You know where it hurts.`); } const work = benchOf(r, this)[id]; if (!work) throw new Error('No such plan.'); uid ??= work[0]?.uid;
    if (id === 'fuse') return done(this._fuse(this._pair(uid))); const it = byUid(r.items, uid); if (id === 'solder') { if (!it || !this._solder(it)) throw new Error('That needs a better workshop than this.'); return done(`${cap(fullName(upgradeNow(r, it, x)))}. It smells of burning, but in a good way.`); } if (id === 'restring') { if (!it || it.kind !== 'part') throw new Error('Only parts have properties.'); recutNow(r, it, x); return done(`Your ${itemName(it)} does something else now.`); }
  }
  /** The iron in the hideout goes up to rare. Legendary things are made by fusing. */
  _solder(it) { return canUpgrade(it) && level(it) < 2; }

  // ---------- the guitar, any time between songs
  /** lane 0..4 for a rune, null or 'case' to take anything off, true (or nothing) to put a part on. */
  arrange(uid, lane = true) { const r = this.run; if (!r) throw new Error('No Heist is running.'); this._wake(r); if (r.phase === 'playing') throw new Error('Not with your hands full.'); if (r.phase === 'over') throw new Error('It is a bit late for that.'); const before = this._coverMax(r), no = arrange(r, uid, lane); if (no) throw new Error(no); this._refit(before); return this._save(r.toast); }

  // ---------- events
  _can(ch) {
    const r = this.run, n = ch.need || {}, v = this.v, daily = r.slot === 'daily'; if (ch.cost?.swag > r.swag) return `Costs ${ch.cost.swag} swag`; if (n.perks > r.perks.length) return 'You have nothing to lose yet'; if (n.cursed && !r.perks.some(p => PERK[p.id].rarity === 'cursed')) return 'You are not cursed, as far as she can tell'; if (n.noPerk && r.perks.some(p => p.id === n.noPerk)) return 'He already has your signature';
    if (n.part && r.items.filter(isGear).length < n.part + 1) return 'You need that guitar'; if (n.rune && onGuitar(r.items).filter(i => i.kind === 'rune').length < n.rune) return n.rune > 1 ? `Takes ${n.rune} runes on the guitar` : 'There is no rune on your guitar'; if (n.relic && !r.items.some(i => i.kind === 'relic')) return 'You have no relic'; if (n.grudge && (daily || !v.grudges.length)) return 'Nobody holds a grudge against you'; if (n.ghost && (daily || !v.ghost)) return 'You have not died properly yet';
    if (n.room && spares(r.items).length >= CASE) return 'The case is full'; if (n.noPapers && r.papers) return 'You are insured already'; return null;
  }
  decide(i) {
    const r = this._need('event'), ev = EVENT[r.node.event], ch = ev.choices[i]; if (!ch) throw new Error('No such choice.'); const no = this._can(ch); if (no) throw new Error(no + '.'); if (ch.cost?.swag) this._pay(ch.cost.swag);
    const x = rng(this._seed('event', r.node.id, i)), { rr } = this._rules(r), w = ch.outcomes.map(o => o.p * (o.good ? 1 + rr.luck * 2 : 1)), sum = w.reduce((a, b) => a + b, 0); let t = x() * sum, k = 0; while (k < w.length - 1 && (t -= w[k]) >= 0) k++; const o = ch.outcomes[k], got = this._apply(o.fx || {}, `event:${r.node.id}`); r.node.result = { title: ev.name, text: o.text, lines: got.lines, pick: got.pick, choice: i, outcome: k }; r.phase = 'result'; return this._save();
  }
  /** The one place where fx (events, the opening plan) become real. @returns {{ lines:string[], pick:object|null }} */
  _apply(fx, key) {
    const r = this.run, v = this.v, lines = [], say = (s) => { if (s) lines.push(s); }, x = rng(this._seed('fx', key)), act = legOf(r).raid, one = (rarity, kinds, k) => drawOne({ seed: this._seed('fx', key, k), rarity, kinds, run: r, act, open: this._open(r) });
    if (fx.coverMax) { const b = this._coverMax(r); r.coverBonus += fx.coverMax; this._refit(b); r.cover = Math.min(r.cover, this._coverMax(r)); say(`${fx.coverMax > 0 ? '+' : ''}${fx.coverMax} maximum Cover`); } if (fx.cover > 0) { const h = this._heal(fx.cover); say(h > 0 ? `+${h} Cover` : 'Your Cover was perfect already'); } else if (fx.cover < 0) { const was = r.cover; r.cover = Math.max(1, r.cover + fx.cover); say(`${r.cover - was} Cover`); }
    if (fx.swag) { const was = r.swag; r.swag = Math.max(0, r.swag + fx.swag); this._purse(); say(`${r.swag >= was ? '+' : ''}${r.swag - was} swag`); } if (fx.rerolls) { r.rerolls += fx.rerolls; say(`+${plural(fx.rerolls, 'reroll')}`); } if (fx.favours) { r.favours += fx.favours; say(`+${plural(fx.favours, 'favour')} at the end of the run`); }
    if (fx.lose) { const p = this._losePerk(fx.lose); if (p) say(`Lost: ${p.name}`); } if (fx.losePart) { const it = fx.losePart === 'worst' ? worstPart(r.items) : x.pick(r.items.filter(isGear)); if (it) { r.items.splice(r.items.indexOf(it), 1); say(`Lost: ${fullName(it)}`); } } if (fx.loseRelic) { const l = r.items.filter(i => i.kind === 'relic'); if (l.length) { const it = x.pick(l), b = this._coverMax(r); r.items.splice(r.items.indexOf(it), 1); this._refit(b); say(`Lost: ${itemName(it)}`); } }
    if (fx.perk) { const o = { owned: r.perks, packs: this._packs(r), act: 3 }, id = fx.perk[0] === ':' ? fx.perk.slice(1) : drawPerks(1, this._seed('fxperk', key), { ...o, exact: fx.perk })[0] || drawPerks(1, this._seed('fxperk2', key), { ...o, min: 'common' })[0], p = id && this._gainPerk(id); if (p) say(`${p.name}: ${perkText(p.id)}`); else { r.swag += 60; this._purse(); say('+60 swag'); } }
    for (const k of ['part', 'part2']) if (fx[k]) say(this._gainItem(one(fx[k], ['part', 'rune'], k))); if (fx.relic) { const it = one(fx.relic, ['relic'], 'relic'); if (it?.kind === 'relic' && !r.items.some(i => i.kind === 'relic' && i.id === it.id)) say(`${itemName(it)}: ${RELIC[it.id].text}`), this._gainItem(it); else say(this._gainItem(it)); }
    if (fx.upgrade) { const n = fx.same ? 1 : fx.upgrade, l = x.shuffle(onGuitar(r.items).filter(canUpgrade)).slice(0, n); for (let it of l) for (let k = 0; k < (fx.same ? fx.upgrade : 1); k++) if (canUpgrade(it)) { it = upgradeNow(r, it, x); say(`Better: ${fullName(it)}`); } if (!l.length) { r.swag += 60; say('Nothing left to improve: +60 swag'); } }
    if (fx.recut) { const l = x.shuffle(onGuitar(r.items).filter(i => i.kind === 'part')).slice(0, fx.recut); for (const it of l) { recutNow(r, it, x); say(`New properties: ${itemName(it)}`); } } if (fx.copyRune) { const b = bestRune(r.items); if (b) say(this._gainItem({ ...b, lane: null, uid: undefined, mem: undefined })); } if (fx.rewire && rewire(r, x)) say('Your runes have traded frets');
    if (fx.contract) { r.pending = { n: Math.min(2, r.pending.n + fx.contract), pay: Math.max(r.pending.pay, fx.pay || 1) }; say(`Your next song has a Contract${fx.pay > 1 ? ` and pays ${fx.pay === 2 ? 'double' : `${Math.round((fx.pay - 1) * 100)}% more`}` : ''}`); } if (fx.boon) { r.boons.push({ ...fx.boon }); say(`${fx.boon.name}: ${fx.boon.text} (${plural(fx.boon.songs, 'song')})`); }
    if (fx.raidBoon) { const b = RAID_BOON[fx.raidBoon], own = r.raidBoons.find(o => o.id === b.id); if (own) own.songs += fx.songs; else r.raidBoons.push({ id: b.id, songs: fx.songs }); say(`${b.name}: ${b.text} (${plural(fx.songs, 'song')})`); } if (fx.alarm) { r.alarm = clamp(r.alarm + fx.alarm, -2, 4); say(`Your next song starts with ${Math.abs(fx.alarm)} ${fx.alarm > 0 ? 'more' : 'less'} Alarm`); } if (fx.heat) { r.heat = Math.min(MAX_HEAT, r.heat + fx.heat); say(`This run is now at Heat ${r.heat}: ${HEAT[r.heat].name}`); }
    if (fx.boss) { r.bossMod += fx.boss; say(`${heroOf(r.hero).name} will start with ${Math.round(this._soft() * 100)}% less health`); } if (fx.papers) { r.papers = true; say('Forged Papers, in a very convincing font'); } if (fx.reveal) { r.reveal = true; say('You know what waits at every stop in this act'); }
    if (fx.grudge) { const g = worst(v.grudges); if (g) { if (fx.grudge === 'soften' || fx.soften) { soften(g); say(`${g.name} has calmed down a little`); } if (fx.grudge === 'call') { if (g.kind === 'hero') { r.hero = g.who; r.heroes[r.heroes.length - 1] = g.who; say(`${g.name} is the boss of this act now`); } else if (this._mark('grudge', g.id, x, true)) say(`${g.name} waits for you in this act. The map shows where`); } } } if (fx.ghost && v.ghost && this._mark('ghost', 'ghost', x, true)) say('Your ghost waits for you in this act. The map shows where');
    const pick = fx.pickPart ? { only: 'part', min: fx.pickPart, n: 3 } : fx.pickRelic ? { only: 'relic', min: fx.pickRelic, n: 3 } : fx.pick ? { only: 'perk', min: fx.pick, n: key === 'plan' ? 4 : 3 } : null; return { lines, pick };
  }
  next() {
    const r = this._need('result'), x = r.node.result, pick = x.pick; if (pick) { x.pick = null; this._reward('event', pick); return this._save(); } if (x.start && metaRules(r.slot === 'daily' ? {} : this.m.upgrades).startPick && !x.inside) { r.node = { id: 'start', type: 'start' }; this._reward('start'); return this._save(); } r.node = null; r.phase = 'map'; return this._save();
  }

  // ---------- the encore
  /** Stay. The win is safe; the loot in your pockets and the encore bonus are not. */
  goOn() { const r = this._need('encore'), h = this._heal(this._coverMax(r) * .2); this._reward('boss'); return this._save(`They want more. +${h} Cover.`); }
  /** Leave with everything. */
  bank() { this._need('encore'); finishRun(this, { won: true, banked: true }); return this._save(); }

  // ---------- views
  /** The whole screen for the run on the table, or null without one. */
  view() { const r = this.run; if (!r) return null; this._wake(r); return runView(this); }
}
const cap = (s) => s ? s[0].toUpperCase() + s.slice(1) : s;

/** A song that was played without a raid attached (an old build, a failed launch) still has to end somehow. */
function guess(raw, r, max, boss) { const p = raw.percent || 0, lost = raw.failed ? 45 : Math.max(0, (93 - p) * 1.1); const cover = Math.max(0, Math.min(r.cover, max) - lost); return { cleared: !raw.failed, busted: cover <= 0, coverLeft: cover, coverMax: max, kills: [], drops: [], swag: 0, clean: [], rooms: [], damageDealt: 0, damageTaken: [], deals: [], boss: boss ? { id: r.hero, down: !raw.failed && p >= 70 } : null, ghost: { accuracy: p, rooms: [], runes: [] } }; }

