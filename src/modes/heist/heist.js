import { rng, hash } from '../../core/rng.js';
import { clamp } from '../../core/math.js';
import { settings } from '../../core/settings.js';
import { DIFFICULTIES } from '../../core/types.js';
import { poolFor } from '../songs.js';
import { Songbook, FEW, LEAST } from './songbook.js';
import { CAST, MEMBER, trickOf, isOpen } from './who.js';
import { ITEM } from '../catalog.js';
import { owns } from '../shop.js';
import { DISTRICT } from '../career/districts.js';
import { playerForm, fightSkill } from '../career/heroes.js';
import { contractInfo, drawContracts, contractBonus, stingOf } from '../contracts.js';
import { DIFF_PAY } from '../rewards.js';
import { combineRules, describeRules } from '../rules.js';
import { equip } from '../attach.js';
import { money, plural, num } from '../text.js';
import { makeMap, STOP } from './map.js';
import { FOE, WHO, bossesOf, guardsOf, rivalOf } from './foes.js';
import { HEAT, MAX_HEAT, heatRules, ACTS } from './heat.js';
import { PERKS, PERK, RARITY, perkSources, perkCard, crewView, crewCount, runRules } from './perks.js';
import { EVENTS, EVENT } from './events.js';
import { UPGRADES, UPGRADE, PACKS, metaRules } from './meta.js';
import { makeOffers, parFor, damageFor, ANGLE } from './offers.js';
import { KIND, CREW, dealStops, featured, onStage, songsFor, sharedRun, lineFor, roomFor, twins, judge, crewPercent, skillOf, isFight } from './crew.js';
import { castFor, partsIn, learn, formOf } from '../room.js';
import { placesFor } from '../../render/characters/places.js';

/** Seconds of each song at a stop that is not a boss. */
const CLIP = { gig: 45, medley: 32, elite: 80 }, FIGHT = new Set(['elite', 'boss']);
const RANK = ['common', 'uncommon', 'rare', 'legendary', 'rogue'], BASE = { gig: 38, medley: 56, elite: 70, boss: 95 }, STAR_PAY = [.45, .6, .75, .9, 1.05, 1.25, 1.4], FAIL = { gig: 42, medley: 44, elite: 34, boss: 45 }, SKIP = { gig: 25, medley: 30, elite: 35, boss: 70, rest: 15, start: 30 }, WALKOUT = 8;
const PARTS = ['guitar', 'bass', 'drums', 'vocals'], HELP = ['The brother-in-law', 'A support act', 'An intern with a tambourine'], names = (l) => l.length < 2 ? l[0] || '' : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;
const HEROES_HIT = ['"Is that my brother\'s guitar?"', '"We could simply talk about this."', '"I told them you would come. They laughed."', '"There is still time to be nice!"', '"I have been practising. Please notice."'];

/** Every note hit. A stray strum in between is showing off, not a miss. */
const everyNote = (p) => !p.failed && p.hits > 0 && p.misses === 0;

export class Heist {
  constructor({ profile, library }) { this.profile = profile; this.pool = new Songbook(poolFor(library), () => this.m.songs); profile.library ??= library; profile.use('heist', this); this.#check(); }
  get m() { return this.profile.v.heist; }
  get run() { return this.m.run; }
  /** A run from a damaged save or an older build is closed politely, with a few favours for the trouble, instead of crashing the menu. */
  #check() {
    const r = this.m.run; if (!r) return; let ok = false; const nums = ['cover', 'coverBonus', 'swag', 'rerolls', 'freeFails', 'bossMod', 'heat', 'favours', 'rattled'], lists = ['path', 'perks', 'boons', 'songs', 'events', 'venues', 'heroes'], isNode = (n, ids) => n && STOP[n.type] && Number.isFinite(n.row) && Number.isFinite(n.col) && Array.isArray(n.contracts) && Array.isArray(n.next) && n.next.every(x => ids.has(x)) && (n.type !== 'mystery' || EVENT[n.event]);
    if (r.crew !== undefined && !this.#crewOk(r)) this.#alone(r);
    try {
      const nodes = r.map.nodes, ids = new Set(nodes.map(n => n.id)); ok = r.v === 1 && typeof r.id === 'string' && typeof r.seed === 'string' && ACTS[r.act - 1] && WHO[r.hero] && HEAT[r.heat] && DIFFICULTIES.includes(r.difficulty) && nums.every(k => Math.abs(r[k]) < 1e7) && lists.every(k => Array.isArray(r[k])) && Number.isFinite(r.pending.n) && Number.isFinite(r.pending.pay) && nodes.every(n => isNode(n, ids)) && nodes.some(n => n.type === 'boss')
        && (!r.at || ids.has(r.at)) && r.venues.length > 0 && r.venues.every(x => DISTRICT[x]) && r.perks.every(p => p && (!PERK[p.id] || p.n > 0 && p.n <= PERK[p.id].max)) && r.boons.every(b => b && b.songs > 0) && r.songs.every(s => s && Number.isFinite(s.score) && Number.isFinite(s.percent)) && this.#fits(r); if (ok) { r.perks = r.perks.filter(p => PERK[p.id]); this.view(); }
    } catch { ok = false; }
    if (!ok) { this.m.run = null; this.m.favours += 5; this.profile.touch(); }
  }
  #crewOk(r) {
    const c = r.crew, id = new Set(); try { return Array.isArray(c.people) && c.people.length > 0 && c.people.length <= CREW.most && c.people.every(p => typeof p.id === 'string' && !id.has(p.id) && id.add(p.id) && PARTS.includes(p.part) && DIFFICULTIES.includes(p.difficulty) && MEMBER[p.who]) && new Set(c.people.map(p => p.who)).size === c.people.length && c.counts && Object.values(c.counts).every(Number.isFinite) && [c.last, c.gone, c.brought].every(Array.isArray)
      && r.map.nodes.every(n => !['gig', 'medley', 'elite', 'boss'].includes(n.type) || KIND[n.crew.kind] && Array.isArray(n.crew.who) && n.crew.who.every(x => id.has(x) || r.path.includes(n.id))) && (r.phase !== 'offer' || KIND[r.node.crew.kind] && r.node.cast.length > 0 && r.node.cast.every(x => id.has(x.id) && PARTS.includes(x.part))); } catch { return false; }
  }
  /** Back to a run for one: the map stays, the stops become ordinary ones. */
  #alone(r, p = r.crew?.people?.[0]) { if (MEMBER[p?.who]) r.who = p.who; if (DIFFICULTIES.includes(p?.difficulty)) r.difficulty = p.difficulty; delete r.crew; r.avg = undefined; for (const n of r.map?.nodes || []) delete n.crew; if (r.node) for (const k of ['crew', 'cast', 'out', 'could']) delete r.node[k]; }
  /** Does the stop we are standing on hold what its phase needs? */
  #fits(r) {
    const n = r.node, num = (...x) => x.every(Number.isFinite); switch (r.phase) {
      case 'map': return true; case 'over': return !!r.over && Array.isArray(r.over.lines) && num(r.over.cash, r.over.score); case 'rest': return !!n; case 'event': return !!EVENT[n.event]; case 'result': return Array.isArray(n.result.lines);
      case 'offer': return Array.isArray(n.offers) && n.offers.length > 0 && n.offers.every(o => typeof o?.songId === 'string' && ANGLE[o.angle] && (n.type !== 'medley' || Array.isArray(o.more))) && Array.isArray(n.contracts) && ['gig', 'medley', 'elite', 'boss'].includes(n.type) && num(n.tries, n.rolls, n.pay);
      case 'reward': return Array.isArray(n.reward.picks) && n.reward.picks.every(p => PERK[p]) && num(n.reward.n, n.reward.rolls); case 'shop': return Array.isArray(n.items) && n.items.every(i => i && num(i.base) && (i.kind !== 'perk' || PERK[i.perk])) && num(n.rolls, n.patches); default: return false;
    }
  }
  #save(toast) { if (this.run) this.run.toast = toast ?? null; this.profile.save(); this.profile.emit('change'); return this.view(); }
  #need(...phases) { const r = this.run; if (!r) throw new Error('You are not on tour.'); if (!phases.includes(r.phase)) throw new Error(`Not now: this run is at "${r.phase}".`); return r; }

  // ---------- what is in force
  #crew() { const c = this.run.crew; if (c) return [...c.people.map(p => { const { mods, run, ...t } = trickOf(p.who); return { ...t, run: sharedRun(run, c.people.length) }; }), ...c.people.map(p => { const s = this.#skills(p.char || ''); return s && { ...s, mods: undefined, run: sharedRun(s.run, c.people.length) }; }).filter(Boolean), ...perkSources(this.run.perks)]; const t = trickOf(this.run.who), s = this.#skills(); return [t, s, ...perkSources(this.run.perks)].filter(Boolean); }
  /** What a character has learnt (people/roster.js), as one more source. Alone it is whoever owns the save. */
  #skills(id = this.profile.v.roster.active) { return this.profile.roster.source(id); }
  #sources() { return [...this.#crew(), ...this.run.boons.map(b => ({ id: 'boon', ...b, stacks: 1 }))]; }
  /** What one of several takes on stage: their own trick, and everything that belongs to the crew. */
  #sourcesOf(p) { const { run, ...t } = trickOf(p.who); const s = this.#skills(p.char || ''); return [...(t.mods ? [t] : []), ...(s?.mods ? [{ ...s, run: undefined }] : []), ...perkSources(this.run.perks), ...this.run.boons.map(b => ({ id: 'boon', ...b, stacks: 1 }))]; }
  #rules() { const run = this.run, heat = heatRules(run.heat), meta = metaRules(this.m.upgrades), rr = runRules(this.#crew()); return { heat, meta, rr }; }
  #coverMax() { const { heat, rr } = this.#rules(); const max = Math.max(30, 100 + heat.coverMax + rr.coverMax + this.run.coverBonus); return this.run.crew ? Math.round(max) : max; }
  #heal(n) { const r = this.run, was = r.cover; r.cover = clamp(Math.round(r.cover + n), 0, this.#coverMax()); return r.cover - was; }
  #seed(...x) { return `${this.run.seed}:${x.join(':')}`; }
  #gain(id) {
    const r = this.run, own = r.perks.find(p => p.id === id), before = this.#coverMax(); if (!PERK[id] || (own && own.n >= PERK[id].max)) return null; if (own) own.n++; else r.perks.push({ id, n: 1 });
    const d = this.#coverMax() - before; r.cover = clamp(r.cover + Math.max(0, d), 1, this.#coverMax()); if (!this.m.found.includes(id)) this.m.found.push(id);
    const c = this.profile.v.counters; if (Object.values(crewCount(r.perks)).some(n => n >= 5)) c.crew5 = 1; if (r.perks.filter(p => PERK[p.id].rarity === 'cursed').length >= 3) c.cursed3 = 1; if (d < 0) r.cover = Math.min(r.cover, this.#coverMax()); return PERK[id];
  }
  #lose(which) { const r = this.run, c = r.perks.filter(p => which === 'cursed' ? PERK[p.id].rarity === 'cursed' : true); if (!c.length) return null; const p = rng(this.#seed('lose', r.path.length, r.perks.length)).pick(c); if (--p.n <= 0) r.perks.splice(r.perks.indexOf(p), 1); r.cover = Math.min(r.cover, this.#coverMax()); return PERK[p.id]; }
  /** n different perks, leaning toward crews the player is already building: among the picks after a song there is always one that fits. */
  /** Curses attract curses: every one in the van makes the next more likely, so collecting them is a plan and not a miracle. */
  #draw(n, seed, { kind = 'gig', min = null, exact = null, not = [], form = 0 } = {}) {
    const run = this.run, r = rng(seed), have = crewCount(run.perks), curses = run.perks.filter(p => PERK[p.id].rarity === 'cursed').length, out = [], tilt = { gig: {}, shop: { uncommon: 1.4 }, elite: { common: .4, uncommon: 1.3, rare: 2.6, legendary: 3, rogue: 2 }, medley: { common: .75, uncommon: 1.4, rare: 1.6, legendary: 1.5, rogue: 1.5 }, boss: { common: 0, uncommon: .5, rare: 3, legendary: 5, rogue: 3 }, rest: { rare: .5, legendary: 0, cursed: 0 }, start: { uncommon: 0, rare: 0, legendary: 0, cursed: 0 } }[kind] || {};
    const pool = PERKS.filter(p => (!p.pack || this.m.packs.includes(p.pack)) && !not.includes(p.id) && (run.perks.find(o => o.id === p.id)?.n || 0) < p.max);
    const good = { common: 1 - .6 * form, rare: 1 + 4 * form, legendary: 1 + 7 * form }, weight = (k) => k === 'rogue' ? 9 * Math.max(0, (form - .6) / .4) : RARITY[k].weight * (good[k] ?? 1);
    const w = (p) => { if (exact) return p.rarity === exact ? exact === 'rogue' && p.crews.some(c => have[c] >= 2) ? 2 : 1 : 0; if (min && (p.rarity === 'cursed' || RANK.indexOf(p.rarity) < RANK.indexOf(min))) return 0; if (p.rarity === 'cursed' && run.act === 1 && kind === 'gig') return 0; return weight(p.rarity) * (tilt[p.rarity] ?? 1) * (p.crews.some(c => have[c] >= 2) ? 1.7 : 1) * (p.rarity === 'cursed' ? 1 + 2.5 * curses : 1); };
    while (out.length < n) { const c = pool.filter(p => !out.includes(p.id)), sum = c.reduce((s, p) => s + w(p), 0); if (!(sum > 0)) break; let x = r() * sum; const got = c.find(p => (x -= w(p)) < 0) || c.findLast(p => w(p) > 0); out.push(got.id); }
    const fits = (p) => p.crews.some(c => have[c] >= 2 && have[c] < 5), own = out.length > 1 && ['gig', 'medley', 'elite', 'boss'].includes(kind) && !exact && !out.some(id => fits(PERK[id])) ? pool.filter(p => fits(p) && w(p) > 0) : [];
    if (own.length) { let x = r() * own.reduce((s, p) => s + w(p), 0); out[out.length - 1] = (own.find(p => (x -= w(p)) < 0) || own.at(-1)).id; } return out;
  }

  // ---------- starting and stopping
  hub() {
    const m = this.m, r = this.run, top = Math.min(MAX_HEAT, m.heat);
    return {
      hasRun: !!r, run: r ? { act: r.act, actName: ACTS[r.act - 1].name, cover: r.cover, coverMax: this.#coverMax(), heat: r.heat, songs: r.songs.length, difficulty: r.difficulty, swag: r.swag, over: r.phase === 'over', who: this.#who(r.who)?.name } : null, canStart: this.pool.size > 0, empty: !this.pool.total ? 'library' : !this.pool.size ? 'songs' : null, text: this.pool.size ? 'Play your way up from the pubs, one song at a time. Lose all your Morale and the band splits up.' : this.pool.total ? 'Every song is switched off for Rogue Tours. Switch some on.' : 'You need at least one song to go on tour.',
      people: CAST.map(c => this.#who(c.id)), who: this.#open1(m.who), songs: { on: this.pool.size, total: this.pool.total, only: !!m.songs.only, few: this.pool.size < FEW },
      heats: HEAT.map(h => ({ level: h.level, name: h.name, text: h.text, unlocked: h.level <= top, beaten: !!m.beaten[h.level], lockText: h.level <= top ? null : `Finish a Rogue Tour at Hype ${h.level - 1}`, bonus: h.level ? `+${h.level * 12}% cash, +${h.level * 10}% favours` : '' })), favours: m.favours, favoursText: plural(m.favours, 'favour'),
      upgrades: UPGRADES.map(u => { const n = m.upgrades[u.id] || 0, full = n >= u.max; return { id: u.id, name: u.name, text: u.text, level: n, max: u.max, cost: full ? null : u.cost[n], can: !full && m.favours >= u.cost[n], done: full }; }),
      packs: PACKS.map(p => ({ id: p.id, name: p.name, text: p.text, level: m.packs.includes(p.id) ? 1 : 0, max: 1, cost: m.packs.includes(p.id) ? null : p.cost, can: !m.packs.includes(p.id) && m.favours >= p.cost, done: m.packs.includes(p.id) })),
      records: m.records.map(x => ({ ...x, text: `${MEMBER[x.who] ? `${ITEM[`villain:${x.who}`].name}: ` : ''}${x.won ? 'made it' : `split up in act ${x.act}`}, Hype ${x.heat}, ${plural(x.songs, 'song')}`, scoreText: num(x.score) })), stats: { runs: m.runs, wins: m.wins, found: m.found.length, perks: PERKS.length, bosses: m.bosses },
    };
  }
  collection() { return PERKS.map(p => ({ ...perkCard(p.id), found: this.m.found.includes(p.id), locked: !!p.pack && !this.m.packs.includes(p.pack), lockText: p.pack && !this.m.packs.includes(p.pack) ? `Buy "${PACKS.find(x => x.id === p.pack).name}"` : null })); }
  // ---------- who goes
  #who(id) {
    const c = MEMBER[id]; if (!c) return null; const v = this.profile.v, it = ITEM[`villain:${id}`], open = isOpen(id, this.m, x => owns(v, x)), runs = this.m.records.filter(x => x.who === id);
    return { id, name: it.name, flavor: it.text, trick: c.trick, text: c.text, flaw: c.flaw, style: c.style, perk: perkCard(c.perk), open, lockText: open ? null : `${c.lock}, or hire them in the shop`, wins: runs.filter(x => x.won).length };
  }
  #open1(id) { return isOpen(id, this.m, x => owns(this.profile.v, x)) ? id : CAST[0].id; }

  // ---------- which songs may turn up
  /** Every song once, with its switch. `spare`: switched on, but only used when there is too little else (skits, very short or long ones). */
  songs() { const l = this.pool; return { on: l.size, total: l.total, only: !!this.m.songs.only, list: l.all.map(e => ({ id: e.id, title: e.meta.title || 'Untitled', artist: e.meta.artist || 'Unknown artist', folder: e.meta.folder || '', duration: e.dur, on: l.allows(e.id), spare: l.spare(e.id) })) }; }
  setSongs(ids, on) {
    const c = this.m.songs, l = this.pool; if (!!on === !!c.only) { const have = new Set(c.ids); for (const id of ids) if (!have.has(id)) { have.add(id); c.ids.push(id); } } else { const gone = new Set(ids.map(id => l.get(id)?.key ?? id)); c.ids = c.ids.filter(id => !gone.has(l.get(id)?.key ?? id)); } return this.#songsChanged();
  }
  /** Everything in, or everything out so the wanted ones can be picked by hand. Songs added later follow the same choice. */
  setAllSongs(on) { this.m.songs.only = !on; this.m.songs.ids = []; return this.#songsChanged(); }
  /** What is on the table must still be allowed there. */
  #songsChanged() { this.pool.reset(); const r = this.run; if (r) { r.avg = undefined; if (r.phase === 'offer' && this.pool.size) for (let i = 0; i < r.node.offers.length; i++) this.#replace(i); } this.profile.touch(); return { on: this.pool.size, total: this.pool.total }; }
  #replace(i) {
    const n = this.run.node, bad = (o) => [o.songId, ...(o.more || [])].some(id => !this.pool.allows(id)); if (!bad(n.offers[i])) return; const taken = new Set(n.offers.filter((o, k) => k !== i).flatMap(o => [o.songId, ...(o.more || [])]));
    n.swaps = (n.swaps || 0) + 1; const list = this.#deal(`swap${n.swaps}`), o = list.find(x => ![x.songId, ...(x.more || [])].some(id => taken.has(id))) || list.find(x => !taken.has(x.songId)) || list[0]; if (o) n.offers[i] = o; if (n.picked === i) n.picked = null;
  }
  /** "Never this one": out of Heists for good, and something else takes its place on the table. Costs nothing. */
  ban(songId) {
    const r = this.#need('offer'); if (!r.node.offers.some(o => o.songId === songId || o.more?.includes(songId))) throw new Error('That song is not on the table.'); if (this.pool.size <= LEAST) throw new Error(`A tour needs at least ${plural(LEAST, 'song')}. Switch another one on first.`);
    const name = this.pool.meta(songId)?.title || 'That song'; this.setSongs([songId], false); return this.#save(`${name} will not turn up on tour again.`);
  }

  buyUpgrade(id) {
    const m = this.m, u = UPGRADE[id], p = PACKS.find(x => x.id === id), n = m.upgrades[id] || 0, cost = u ? u.cost[n] : p?.cost; if (!u && !p) return { ok: false, text: 'There is no such favour.' }; if (u ? n >= u.max : m.packs.includes(id)) return { ok: false, text: 'Already arranged.' };
    if (m.favours < cost) return { ok: false, text: `That takes ${plural(cost, 'favour')}. You are owed ${m.favours}.` }; m.favours -= cost; if (u) m.upgrades[id] = n + 1; else m.packs.push(id); this.profile.save(); this.profile.emit('change'); return { ok: true, text: `${(u || p).name}: arranged.` };
  }
  start({ heat = 0, difficulty = settings.v.lastDifficulty, length = 'full', seed, who, crew = null } = {}) {
    if (!this.pool.size) throw new Error(this.pool.total ? 'Every song is switched off for Rogue Tours.' : 'You need at least one song to go on tour.'); if (this.run && this.run.phase !== 'over') throw new Error('You are already on tour.');
    const m = this.m, meta = metaRules(m.upgrades), s = String(seed ?? (hash(`${this.profile.now()}:${m.runs}:${this.profile.v.id}`)).toString(36)); m.runs++; const people = crew?.length > 1 ? this.#cast(crew) : null; m.who = people ? people[0].who : this.#open1(who ?? m.who); if (people) difficulty = people[0].difficulty;
    m.run = { v: 1, who: m.who, id: `${s}.${m.runs}`, seed: s, heat: clamp(heat | 0, 0, Math.min(MAX_HEAT, m.heat)), difficulty: DIFFICULTIES.includes(difficulty) ? difficulty : 'medium', length: length === 'quick' ? 'quick' : 'full', act: 0, phase: 'map', map: null, at: null, path: [], perks: [], cover: 0, coverBonus: 0, swag: 20, rerolls: 0, freeFails: 0, boons: [], pending: { n: 0, pay: 1 }, bossMod: 0, reveal: false, songs: [], events: [], node: null, favours: 0, papers: meta.papers > 0, started: this.profile.now(), toast: null, over: null };
    if (people) m.run.crew = { people, counts: {}, last: [], gone: [], brought: people.map(p => p.who) };
    this.#act(); if (people) for (const p of people) this.#gain(MEMBER[p.who].perk); else this.#gain(MEMBER[m.who].perk); m.run.swag += Math.round(this.#rules().rr.startSwag); this.run.cover = this.#coverMax(); if (meta.startPick) { this.run.node = { id: 'start', type: 'start' }; this.#reward('start'); } return this.#save(ACTS[0].text);
  }
  #act() {
    const r = this.run, { rr, meta } = this.#rules(); r.act++; r.map = makeMap(r.seed, r.act, r.length); r.at = null; r.path = []; r.node = null; r.bossMod = 0; r.rattled = 0; r.reveal = false; r.rerolls += 1 + meta.rerolls + rr.rerolls; r.freeFails = rr.freeFails; r.phase = 'map';
    const a = ACTS[r.act - 1], x = rng(this.#seed('act', r.act)), seen = r.heroes || [], cast = bossesOf(r.act); r.hero = x.pick(cast); const doors = x.shuffle(guardsOf(r.act)); let g = 0; r.heroes = [...seen, r.hero]; r.venues = x.shuffle(a.venues);
    const deck = x.shuffle(EVENTS.filter(e => e.acts.includes(r.act) && !r.events.includes(e.id))), all = deck.length ? deck : x.shuffle(EVENTS.filter(e => e.acts.includes(r.act))); let k = 0; for (const n of r.map.nodes) if (n.type === 'mystery') n.event = all[k++ % all.length].id;
    const h = heatRules(r.heat), sting = Math.min(r.act === 1 ? 1 : 2, 2) + (r.act === 3 ? h.sting : 0);
    for (const n of r.map.nodes) { if (n.type === 'elite') n.guard = doors[g++ % doors.length]; const c = n.type === 'elite' ? h.eliteContracts : n.type === 'boss' ? h.bossContracts : n.type === 'gig' && h.gigContracts && (r.act > 1 || r.heat >= MAX_HEAT) && rng(this.#seed('c', n.id))() < h.gigContracts ? 1 : 0; n.contracts = c ? drawContracts(rng(this.#seed('contract', n.id)), c, { sting, avoid: ['noNet', 'perfectOnly'] }).filter(id => id !== 'noNet' && id !== 'perfectOnly') : []; }
    if (r.crew) this.#share();
  }

  // ---------- several people. Nothing below runs for one
  #songsWith(part) { let n = 0; for (const e of this.pool.gigs(12)) if (partsIn(e.meta)[part] === true && ++n >= LEAST) return true; return part === 'guitar'; }
  #share(only) { const r = this.run, c = r.crew; dealStops({ done: new Set(r.path), map: r.map, seed: r.seed, people: c.people, can: (part) => this.#songsWith(part === 'bass' ? 'guitar' : part), counts: c.counts, last: c.last, only }); }
  /** Who may come along with a crew of n: whoever is open, and if that leaves nobody to choose from, the next ones in line, on loan. */
  crewCast(n = 2) { const l = CAST.map(c => this.#who(c.id)); let free = l.filter(p => p.open).length; return l.map(p => p.open || free > n ? p : (free++, { ...p, open: true, loan: true, lockText: null })); }
  /** People of the room as members of a run: their own character if it is free, else the first that is. */
  #cast(people, had = []) {
    const open = this.crewCast(people.length).filter(p => p.open).map(p => p.id), out = [], taken = new Set(had.map(p => p.who)); for (const p of people.slice(0, CREW.most)) { const old = had.find(x => x.id === p.id), who = old?.who || [p.who, ...open].find(id => open.includes(id) && !taken.has(id)); taken.add(who);
      out.push({ id: String(p.id), name: p.name || 'Somebody', colour: p.colour || '', hex: p.hex || '', part: PARTS.includes(p.part) ? p.part : 'guitar', difficulty: DIFFICULTIES.includes(p.difficulty) ? p.difficulty : 'medium', frets: p.frets || 0, noFail: !!p.noFail, kind: p.kind || 'strings', device: p.device || '', label: p.label || '', host: !!p.host, who, ...(p.char ? { char: String(p.char) } : {}) }); } return out;
  }
  /**
   * The people in the room have changed, between two stops: somebody joined, left, or plays something else. The map stays. Stops about somebody who left go to those who are here.
   * One guitarist left: from here on it is an ordinary run for one. Nobody at all (a restart, everybody still waking up their guitar): nothing changes.
   */
  setCrew(people = []) {
    const r = this.run; if (!r || r.phase === 'over' || !people.length) return this.view(); const c = r.crew, was = c?.people || [{ id: '', who: r.who, part: 'guitar' }];
    if (people.length < 2 && !c) return this.view(); if (people.length === 1 && people[0].part === 'guitar') { const p = this.#cast(people, [...was, ...c.gone])[0]; this.#alone(r, p); r.cover = Math.min(r.cover, this.#coverMax()); if (r.phase === 'offer') this.#offer(); return this.#save(`${p.name} carries on alone.`); }
    const known = c ? [...was, ...c.gone] : [{ ...was[0], id: (people.find(p => p.host) || people[0]).id }], now = this.#cast(people, known.filter(x => people.some(p => p.id === x.id))), came = now.filter(p => !was.some(x => x.id === p.id) && (c || p.who !== r.who)), left = c ? was.filter(x => !now.some(p => p.id === x.id)) : [], same = c && JSON.stringify(now) === JSON.stringify(c.people), swap = now.filter(p => was.some(x => x.id === p.id && x.part !== p.part));
    if (same) return this.view(); if (!c) r.crew = { people: now, counts: {}, last: [], gone: [], brought: r.brought || [r.who] }; const C = r.crew, seen = Object.values(C.counts), mean = seen.length ? seen.reduce((a, b) => a + b, 0) / Math.max(1, was.length) : 0; C.people = now; r.difficulty = (now.find(p => p.host) || now[0]).difficulty; C.gone = [...C.gone.filter(x => !now.some(p => p.id === x.id)), ...left].slice(-8); for (const p of came) C.counts[p.id] ??= +mean.toFixed(3); C.last = C.last.filter(id => now.some(p => p.id === id));
    if (came.length || left.length || swap.length || !c) {
      const fresh = came.length > 0 || !c; this.#share(() => fresh); for (const p of came) if (!C.brought.includes(p.who)) { C.brought.push(p.who); this.#gain(MEMBER[p.who].perk); } r.cover = Math.min(r.cover, this.#coverMax());
      if (r.phase === 'offer') { r.node.crew = this.#node(r.at).crew = this.#stop(r.node.type, r.node.crew, true); r.node.picked = null; this.#offer(); } return this.#save([came.length ? `${names(came.map(p => p.name))} ${came.length > 1 ? 'are' : 'is'} in.` : '', left.length ? `${names(left.map(p => p.name))} left the band. Creative differences.` : ''].filter(Boolean).join(' ') || null);
    } return this.#save(r.toast);
  }
  /** The stop as it is played: what the map says, unless that would put the same person on stage alone twice in a row or name somebody who is gone. */
  #stop(type, stop, again = false) {
    const c = this.run.crew, here = c.people.map(p => p.id), alone = stop && (stop.kind === 'spot' || stop.kind === 'champ'); if (stop && stop.who.every(id => here.includes(id)) && (!alone || !c.last.includes(stop.who[0]) || again)) return { kind: stop.kind, who: [...stop.who] };
    const at = this.#node(this.run.at), one = { nodes: [{ id: at.id, row: at.row, col: at.col, type, next: [] }] }; if (c.people.length > 1 && alone) { const next = c.people.filter(p => !c.last.includes(p.id) && this.#songsWith(p.part === 'bass' ? 'guitar' : p.part)).sort((a, b) => (c.counts[a.id] || 0) - (c.counts[b.id] || 0))[0]; if (next) return { kind: stop.kind, who: [next.id] }; } dealStops({ map: one, seed: `${this.run.seed}:again`, people: c.people, counts: c.counts, last: c.last }); return one.nodes[0].crew;
  }
  /** Their last hit rates. Solo rules trust them after five songs. A crew has no time for that with somebody who struggles: what they can do counts in full from the first one. Somebody who starts well is asked for more bit by bit, fully after three: seven lines sung without a slip prove little. */
  #rowsOf(p) { const own = formOf(this.profile.v.room, p.id, p.part, p.difficulty); if (own.length < 3 && p.host && p.part === 'guitar') { const h = this.profile.v.history.filter(x => x.difficulty === p.difficulty && !x.failed && x.mode !== 'party'); if (h.length) return h; } const n = own.reduce((s, x) => s + x.percent, 0) / own.length < 80 ? 5 : Math.min(5, own.length * 2); return own.length && own.length < 5 ? Array.from({ length: n }, (_, i) => own[i % own.length]) : own; }
  #weight(p, songId) { const strings = p.part === 'guitar' || p.part === 'bass', a = this.run.avgs ??= {}, all = strings && a[p.difficulty] === undefined ? this.pool.gigs(12) : null; if (all) a[p.difficulty] = all.reduce((s, e) => s + this.pool.rating(e.id, p.difficulty).value, 0) / Math.max(1, all.length); return { rating: strings ? this.pool.rating(songId, p.difficulty).value : 0, average: strings ? a[p.difficulty] : 0, sting: (this.run.node.contracts || []).reduce((s, c) => s + stingOf(c), 0) }; }
  /** What is fair to ask of one person at this stop: a hit rate from their own recent form, or where the one they are up against would end up. */
  #asked(p, songId, foe) { const r = this.run, w = this.#weight(p, songId); return roomFor(foe ? lineFor(this.#skill(foe, skillOf(this.#rowsOf(p))), w) : parFor({ history: this.#rowsOf(p), difficulty: p.difficulty, ...w, act: r.act, tight: heatRules(r.heat).tight })); }
  #onStage(n = this.run.node) { const c = this.run.crew; return n.cast.map(x => ({ ...c.people.find(p => p.id === x.id), part: x.part })); }
  #goal(n, songId) {
    const foe = isFight(n.crew.kind) ? this.#foe(n) : null, cast = this.#onStage(n), led = (id) => n.crew.kind === 'pass' ? n.crew.who.filter(x => x === id).length : 0, each = cast.map(p => ({ id: p.id, name: p.name, part: p.part, difficulty: p.difficulty, percent: this.#asked(p, songId, foe), ...(w => w === 1 ? {} : { weight: w })((1 + CREW.lead * led(p.id)) * (this.#rowsOf(p).length ? 1 : CREW.stranger)) }));
    return { crew: true, kind: n.crew.kind, percent: Math.round(each.reduce((s, x) => s + x.percent, 0) / each.length * 2) / 2, need: CREW.need[foe ? 'fight' : 'riff'][each.length - 1] + (this.run.crew.people.length === 2 ? twins(cast.map(p => this.#rowsOf(p)), cast.map(p => DIFFICULTIES.indexOf(p.difficulty))) : 0), each, ...(n.crew.kind === 'pass' ? { leads: [...n.crew.who] } : {}) };
  }
  #crewRequest(n, o, i, base) {
    const r = this.run, k = n.crew.kind, foe = isFight(k) ? this.#foe(n) : null, cast = this.#onStage(n), stage = castFor({ people: cast.map(p => ({ ...p, here: true })), mode: 'heist', has: { guitar: true, bass: true, drums: true, vocals: true }, only: cast.map(p => p.id) }), duel = k === 'champ' && (cast[0].part === 'guitar' || cast[0].part === 'bass'), goal = this.#goal(n, o.songId);
    const players = stage.players.map((x, s) => ({ ...x, villain: cast[s].who, ...equip(this.#sourcesOf(cast[s]), base.seed + s, duel) })), rest = r.crew.people.filter(p => !cast.some(x => x.id === p.id)), hero = foe ? WHO[foe].hero : null, { goal: _g, rival: _r, perks: _p, tuning: _t, loadout: _l, ...plain } = base;
    return { ...plain, difficulty: players[0].difficulty, track: players.find(p => p.track === 'bass' || p.track === 'guitar')?.track || 'guitar', mode: duel ? 'battle' : 'band', look: { ...this.profile.look(), villain: cast[0].who, cast: this.#places(cast) }, players, ...(duel ? { rival: rivalOf(foe, this.#skill(foe, skillOf(this.#rowsOf(cast[0]))), cast[0].difficulty) } : { fill: 'original', goal: { ...goal, ...(foe ? { foes: this.#foes(foe, cast) , title: hero.name } : {}) } }),
      context: { ...base.context, title: `${foe ? hero.name : KIND[k].name}, act ${r.act}`, crew: { kind: k, host: cast.findIndex(p => p.host), on: cast.map(p => p.id), cheer: ['spot', 'champ', 'pair'].includes(k) ? rest.map(p => p.id) : [], out: (n.out || []).map(x => x.id) } } };
  }
  /** Everybody's own character where their part stands on stage. A third guitar has no place there. */
  #places(cast) { const at = placesFor(cast.map(p => p.part)); return Object.fromEntries(Object.entries(at).filter(([, i]) => i !== null).map(([r, i]) => [r, cast[i].who])); }
  /** Whoever runs the place, and one of the payroll for everybody else on stage. */
  #foes(id, cast) { const g = guardsOf(this.run.act), more = [...g.filter(x => x !== id).map(x => WHO[x].hero.name), ...HELP]; return cast.map((p, i) => ({ name: i ? more[(i - 1) % more.length] : WHO[id].hero.name, part: p.part, against: p.id })); }
  /** What the band did, in the shape of one player's results, and how it was judged. */
  #took(n, o, request, res, c, results, winner) {
    const band = winner?.mode === 'band' ? winner : null, L = band?.players?.filter(p => !p.ai) || results || [], cast = this.#onStage(n); if (request.mode === 'battle') { if (res.percent > 0 && !res.failed) learn(this.profile.v.room, cast[0].id, cast[0].part, cast[0].difficulty, res.percent); return { res, ok: c.won && !(res.failed && winner === null), behind: 0, goal: null }; }
    const failed = band ? band.failed : res.failed, goal = request.goal?.crew ? request.goal : this.#goal(n, o.songId), j = judge(goal, L, { unisons: band?.unisons, harmonies: band?.harmonies, cheers: request.cheers }); if (!failed) L.forEach((p, i) => { if (goal.each[i] && !p.away && p.percent > 0) learn(this.profile.v.room, goal.each[i].id, goal.each[i].part, goal.each[i].difficulty, p.percent); });
    const mean = (f) => L.reduce((s, p) => s + (f(p) || 0), 0) / Math.max(1, L.length), score = band?.score ?? L.reduce((s, p) => s + p.score, 0); return { res: { ...res, failed, score, percent: +mean(p => p.percent).toFixed(2), stars: failed ? 0 : clamp(Math.round(band?.stars ?? mean(p => p.stars)), 0, 6), bestStreak: Math.max(0, ...L.map(p => p.bestStreak || 0)), fc: L.length > 0 && L.every(p => p.fc) }, every: L.length > 0 && L.every(everyNote), ok: !failed && (!isFight(n.crew.kind) || j.ok), behind: j.behind, goal, j, saves: band?.saves || 0 };
  }
  #crewLine(t, n) { const by = (id) => this.run.crew.people.find(p => p.id === id)?.name || 'Somebody', l = t.j ? [...t.j.each].filter(x => !x.away).sort((a, b) => b.x - a.x || (b.percent - b.asked) - (a.percent - a.asked)) : [], top = l[0]; return l.length > 1 && top.x > .05 ? `Best of the night: ${by(top.id)}, ${top.percent.toFixed(1)}% with ${top.asked}% asked.` : ''; }
  abandon() { const r = this.run; if (!r) return null; if (r.phase !== 'over') this.#over(false, 'quit'); return this.#save(); }
  /** Is this request a fight that ends the run when it is lost? Leaving it half way is losing it. */
  final(request) { const x = request?.context, r = this.run; return !!r && r.phase === 'offer' && r.node?.type === 'boss' && x?.kind === 'heist' && x.runId === r.id && x.nodeId === r.node.id; }
  /** Somebody left the stage on purpose. A job keeps; a boss does not. */
  walkOut(request) { if (!this.final(request)) return false; this.run.cover = 0; this.#over(false, 'left'); this.#save(); return true; }
  close() { if (this.run?.phase === 'over') { this.m.run = null; this.profile.save(); this.profile.emit('change'); } return null; }
  /** `id`: whose, in a crew. Without it the owner's. Nobody joins or leaves by this, whoever is still looking for their guitar. */
  setDifficulty(d, id) {
    const r = this.run, p = r?.crew?.people.find(x => id ? x.id === id : x.host) || (id ? null : r?.crew?.people[0]); if (r && DIFFICULTIES.includes(d)) { if (p) p.difficulty = d; if (!r.crew || p && (p.host || p === r.crew.people[0])) r.difficulty = d; this.profile.touch(); } return this.view();
  }

  // ---------- the map
  #node(id) { return this.run.map.nodes.find(n => n.id === id); }
  #open() { const r = this.run; return r.at ? this.#node(r.at).next : r.map.nodes.filter(n => n.row === 0).map(n => n.id); }
  choose(nodeId) {
    const r = this.#need('map'); if (!this.#open().includes(nodeId)) throw new Error('You cannot get there from here.'); const n = this.#node(nodeId); r.at = nodeId; r.path.push(nodeId);
    if (n.type === 'shop') { r.node = { id: nodeId, type: 'shop', rolls: 0, patches: 0 }; this.#stock(); r.phase = 'shop'; } else if (n.type === 'rest') { r.node = { id: nodeId, type: 'rest' }; r.phase = 'rest'; }
    else if (n.type === 'mystery') { r.node = { id: nodeId, type: 'mystery', event: n.event }; r.events.push(n.event); if (!this.m.events.includes(n.event)) this.m.events.push(n.event); r.phase = 'event'; }
    else { r.node = { id: nodeId, type: n.type, rolls: 0, tries: 0, contracts: [...n.contracts], pay: 1 }; if (r.crew) r.node.crew = n.crew = this.#stop(n.type, n.crew); if (r.pending.n) { r.node.contracts.push(...drawContracts(rng(this.#seed('pending', nodeId)), r.pending.n, { sting: 2, avoid: [...n.contracts, 'noNet', 'perfectOnly'] }).filter(id => id !== 'noNet' && id !== 'perfectOnly')); r.node.pay = r.pending.pay; r.pending = { n: 0, pay: 1 }; } this.#offer(); r.phase = 'offer'; }
    return this.#save();
  }

  // ---------- playing
  #offer() {
    const r = this.run, n = r.node; if (r.crew) { const stage = onStage(r.crew, n.crew), s = songsFor(this.pool.gigs(12), stage, e => partsIn(e.meta), Math.min(LEAST + 1, this.pool.size)); n.cast = s.cast.map(p => ({ id: p.id, part: p.part })); n.out = s.out; n.could = s.could; }
    n.offers = this.#deal();
  }
  #table() { const r = this.run, n = r.node; if (!r.crew) return this.pool; const cast = this.#onStage(n), l = this.pool.gigs(12).filter(e => { const h = partsIn(e.meta); return cast.every(p => h[p.part] === true); }); return { gigs: () => l.length ? l : this.pool.gigs(12) }; }
  #deal(more = '') {
    const r = this.run, n = r.node, a = ACTS[r.act - 1], { rr, meta } = this.#rules(), hard = { elite: .12, medley: .06, boss: .1 }[n.type] || 0, used = new Map(); for (const s of r.songs) used.set(s.songId, (used.get(s.songId) || 0) + 1);
    return makeOffers({ pool: this.#table(), stats: this.profile.v.songs, seed: this.#seed('offer', n.id, n.rolls, r.rattled || 0, ...(more ? [more] : [])), n: (n.type === 'boss' ? 2 : 3) + meta.songs + rr.songs, q: [clamp(a.q[0] + hard, 0, .75), clamp(a.q[1] + hard, .3, 1)], used, lastArtist: this.pool.get(r.songs.at(-1)?.songId)?.artist, length: r.length, boss: n.type === 'boss', clip: n.type !== 'boss', set: n.type === 'medley' ? 3 : 1 });
  }
  #par(songId) { const r = this.run, all = this.pool.gigs(12), avg = r.avg ??= all.reduce((s, e) => s + this.pool.rating(e.id, r.difficulty).value, 0) / Math.max(1, all.length); return parFor({ history: this.profile.v.history, difficulty: r.difficulty, rating: this.pool.rating(songId, r.difficulty).value, average: avg, sting: (r.node.contracts || []).reduce((s, c) => s + stingOf(c), 0), act: r.act, tight: heatRules(r.heat).tight }); }
  rerollSongs() { const r = this.#need('offer'); if (r.node.type === 'boss') throw new Error('The Headliner is not interested in your suggestions.'); if (r.rerolls < 1) throw new Error('You are out of rerolls.'); r.rerolls--; r.node.rolls++; r.node.picked = null; this.#offer(); return this.#save('New songs on the table.'); }
  /** Who waits at this stop: the boss, or the guard on a high-security door. */
  #foe(n) { const r = this.run; return n.type === 'boss' ? r.hero : this.#node(n.id)?.guard || guardsOf(r.act)[hash(r.seed + n.id) % guardsOf(r.act).length]; }
  #skill(id = this.run.hero, form = this.run.crew ? this.#crewForm() : playerForm(this.profile.v.history, this.run.difficulty)) { const r = this.run, { heat, rr } = this.#rules(), guard = !!FOE[id]?.guard; return fightSkill({ base: WHO[id].skill, edge: WHO[id].edge + ACTS[r.act - 1].edge + heat.boss + rr.boss + (guard ? 0 : r.bossMod), form, losses: guard ? 0 : r.rattled || 0, step: .08 }); }
  #crewForm() { const l = this.run.crew.people.map(p => skillOf(this.#rowsOf(p))).filter(x => x !== null); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null; }
  /** The PlayRequest for offer `i`. Asking again after walking out of a song costs Cover, except the first time. */
  request(i, { difficulty } = {}) {
    const r = this.#need('offer'), n = r.node, o = n.offers[i]; if (!o) throw new Error('No such song on the table.'); if (difficulty && !r.crew && difficulty !== r.difficulty && DIFFICULTIES.includes(difficulty)) { r.difficulty = difficulty; r.avg = undefined; }
    if (n.tries >= 2 && n.type !== 'boss') r.cover = Math.max(1, r.cover - WALKOUT); n.tries++; n.picked = i; const boss = n.type === 'boss', fight = FIGHT.has(n.type), id = fight ? this.#foe(n) : null, d = boss ? WHO[id] : DISTRICT[r.venues[r.path.length % r.venues.length]], sec = CLIP[n.type], par = this.#par(o.songId), seed = hash(this.#seed('play', n.id, i, n.rolls, (r.rattled || 0) + (r.again || 0) * 7)); this.#save();
    const base = {
      songId: o.songId, difficulty: r.difficulty, mode: fight ? 'battle' : 'heist', modifiers: [...n.contracts], seed, venue: d.venue, dressing: { ...d.dressing }, ...(MEMBER[r.who] ? { look: { ...this.profile.look(), villain: r.who } } : {}), ...equip(this.#sources(), seed, fight),
      ...(boss ? {} : { clips: [o.songId, ...(o.more || [])].map(songId => ({ songId, seconds: sec })) }), ...(fight ? {} : { goal: { percent: par } }),
      ...(fight ? { rival: rivalOf(id, this.#skill(id), r.difficulty) } : {}), context: { kind: 'heist', runId: r.id, nodeId: n.id, index: i, noRestart: true, title: `${fight ? WHO[id].hero.name : STOP[n.type].name}, act ${r.act}` },
    }; return r.crew ? this.#crewRequest(n, o, i, base) : base;
  }
  /** What losing here means, said before anybody plays. */
  #stakes(n) {
    const r = this.run, { heat, rr } = this.#rules(), cost = (x) => Math.round(x * rr.damage * heat.damage * ACTS[r.act - 1].hit); if (n.type === 'boss') return { final: true, text: rr.bossLives > (r.again || 0) ? `Lose to ${WHO[r.hero].hero.name} and it does not count, once. After that the tour is over.` : `Lose to ${WHO[r.hero].hero.name} and the tour is over. No second go.` };
    if (!rr.damage) return { final: false, text: 'You are Untouchable: nothing here can cost you Morale.' };
    return { final: false, text: `${n.type === 'elite' ? 'Lose and it costs' : 'Miss the riff score and it costs'} ${n.type === 'elite' ? `about ${cost(FAIL.elite)}` : `${cost(17)} to ${cost(50)}`} Morale.` };
  }
  back() { this.#need('offer'); return this.view(); }
  /** Called by profile.recordResult. */
  record({ r: res, c, request, winner, results }) {
    const run = this.run, x = request.context; if (!run || run.id !== x.runId || run.phase !== 'offer' || run.node?.id !== x.nodeId) return { view: { kind: 'heist', title: 'That show is over', lines: ['The tour this song belonged to has ended.'], good: false }, exclusive: true, next: [{ id: 'run', label: 'Back to the tour', action: { type: 'screen', screen: 'heist' } }] };
    const n = run.node, took = run.crew && n.crew ? this.#took(n, n.offers[x.index] || n.offers[0], request, res, c, results, winner) : null; if (took) res = took.res; const boss = n.type === 'boss', fight = FIGHT.has(n.type), ok = took ? took.ok : fight ? c.won && !(res.failed && winner === null) : !res.failed, o = n.offers[x.index] || n.offers[0], angle = ANGLE[o.angle], { heat, rr } = this.#rules(), lines = [], par = took ? took.goal?.percent ?? 0 : this.#par(o.songId), goal = took ? 0 : request.goal?.points || 0, behind = goal ? Math.max(0, 1 - res.score / goal) : 0; let hurt = 0, swag = 0;
    if (ok) {
      const cb = contractBonus(n.contracts) * rr.contractPay * 1.5; swag = (BASE[n.type] + run.act * 8) * STAR_PAY[res.stars] * (angle.fx.swag || 1) * (n.type === 'elite' ? rr.elite : 1) * (1 + cb) * n.pay * rr.swag + rr.swagPerStreak * res.bestStreak + (res.fc ? rr.swagOnFC + 15 : 0);
      if (!fight && took) hurt = took.behind > 0 ? damageFor(par - (100 - par) * took.behind, par) * (angle.fx.damage || 1) : 0; else if (!fight) hurt = (goal ? behind ? damageFor(par - (100 - par) * behind * 2.2, par) : 0 : damageFor(res.percent, par)) * (angle.fx.damage || 1);
    } else hurt = FAIL[n.type] * (angle.fx.damage || 1);
    const again = boss && !ok && rr.bossLives > (run.again || 0), beaten = boss && !ok && !again; hurt = Math.round(hurt * rr.damage * heat.damage * ACTS[run.act - 1].hit); if (beaten) hurt = run.cover; if (again) { hurt = 0; run.again = (run.again || 0) + 1; } if (!ok && !boss && run.freeFails > 0) { run.freeFails--; hurt = 0; lines.push('Technical Difficulties: that never happened.'); }
    swag = Math.round(swag); if (swag) { run.swag += swag; lines.push(`+${swag} swag.`); }
    if (rr.interest && ok) { const i = Math.min(40, Math.round((run.swag - swag) * rr.interest)); if (i > 0) { run.swag += i; lines.push(`+${i} interest.`); } }
    if (beaten) run.cover = 0; else if (hurt) { run.cover -= hurt; lines.push(ok && took ? `The crew made ${crewPercent(took.j, took.goal)}% of what was asked: -${hurt} Morale.` : ok ? goal ? `Riff score ${num(res.score)}, needed ${num(goal)}: -${hurt} Morale.` : `A bit scruffy (${res.percent.toFixed(1)}%, needed ${par}%): -${hurt} Morale.` : `-${hurt} Morale.`); } else if (ok && !fight) lines.push(goal ? `Riff score beaten: ${num(res.score)} of ${num(goal)}. No Morale lost.` : 'Clean show. No Morale lost.');
    if (took) { const l = this.#crewLine(took, n); if (l) lines.push(l); const fans = request.cheers > 0 ? names(request.context.crew.cheer.map(id => run.crew.people.find(p => p.id === id)?.name).filter(Boolean)) : ''; if (fans) lines.push(request.cheers >= .99 ? `${fans} cheered all the way.` : `${fans} cheered.`); if (took.saves) lines.push(took.saves > 1 ? `${took.saves} times somebody was pulled back on stage.` : 'Somebody was pulled back on stage.'); featured(run.crew, n.crew); }
    if (ok && run.cover > 0) { const back = this.#heal(rr.coverPerGig + (angle.fx.cover || 0)); if (back > 0) lines.push(`+${back} Morale.`); if (angle.fx.rerolls) { run.rerolls++; lines.push('+1 reroll.'); } }
    for (const b of run.boons) b.songs--; run.boons = run.boons.filter(b => b.songs > 0); run.songs.push({ songId: o.songId, score: res.score, stars: res.stars, percent: res.percent, ok, type: n.type, act: run.act, difficulty: c.difficulty }); const song = { form: this.#form(), exact: ok && (took ? took.every : everyNote(res)) ? 'rogue' : null };
    if (run.cover <= 0 && run.papers && !beaten) { run.papers = false; run.cover = 15; lines.push('Reunion Tour: you split up for eleven minutes. 15 Morale left.'); }
    const hero = WHO[fight ? this.#foe(n) : run.hero].hero; let headline, story = null, over = null;
    if (beaten) { lines.push(`${hero.name} won. There is no second go at a Headliner: the tour ends here.`); over = this.#over(false, 'boss'); headline = 'The Band Split Up'; }
    else if (run.cover <= 0) { run.cover = 0; over = this.#over(false); headline = 'The Band Split Up'; }
    else if (boss && ok) { this.m.bosses++; if (run.act >= 3) { over = this.#over(true); headline = 'Sold Out'; } else { headline = `${hero.name} Is Off The Bill`; const h = this.#heal(this.#coverMax() * .15); lines.push(`The stage is yours. +${h} Morale.`); this.#reward('boss', song); } story = null; }
    else if (again) { headline = 'That One Did Not Count'; lines.push(`One More Time: ${hero.name} has to do all of that again. So do you.`); }
    else if (ok) { this.#reward(n.type, song); headline = fight ? `${hero.name}, Outplayed` : n.type === 'medley' && !hurt ? 'Three For Three' : !hurt ? 'In And Out' : null; }
    else { run.phase = 'map'; run.node = null; headline = fight ? `${hero.name} Kept The Slot` : 'Tough Crowd'; lines.push('No prize, and somebody threw a pie. It was a good pie. Next town.'); }
    if (run.phase === 'reward') { const w = run.node.reward; if (w.exact) lines.push(w.picks.every(id => PERK[id].rarity === 'rogue') ? 'Every note hit. Everything on the table is Rogue.' : 'Every note hit. Every Rogue card you do not have yet is on the table.'); else if (w.picks.some(id => PERK[id].rarity === 'rogue')) lines.push('That was close to perfect. There is a Rogue card on the table.'); else if (w.form >= .6) lines.push('You are on form. The good cards are coming out.'); }
    run.toast = lines.at(-1) || null; const view = { kind: 'heist', title: fight ? hero.name : took ? KIND[n.crew?.kind ?? took.kind]?.name || STOP[n.type].name : STOP[n.type].name, lines, good: ok && !((goal || took) && hurt), goal, score: res.score, cover: run.cover, coverMax: this.#coverMax(), hurt, swag, totalSwag: run.swag, par, ...(took?.j ? { crew: { percent: crewPercent(took.j, took.goal), kind: took.goal.kind, each: took.j.each.map(e => ({ ...e, name: took.goal.each.find(g => g.id === e.id)?.name || '' })) } } : {}), over: over ? { won: over.won, title: over.title, text: over.text, lines: over.lines, favours: over.favours } : null, story };
    return { noCash: !over, cash: over ? over.payout : null, xp: over ? [{ label: over.won ? 'Finished the tour' : 'Went out loud', amount: over.xp }] : [], unlocks: over?.unlockViews || [], headline: headline || undefined, boss, view, exclusive: true, next: [{ id: 'run', label: over ? 'See how it went' : again ? 'Go again' : ok ? 'Pick a prize' : 'Back on the road', action: { type: 'screen', screen: 'heist' } }] };
  }

  // ---------- rewards
  /** How well the last three songs went, 0 to 1: 80% of the notes is nothing special, all of them is 1. The better, the rarer the cards. */
  #form() { const L = this.run.songs.slice(-3); return L.length ? +(L.reduce((n, s) => n + (s.ok ? clamp((s.percent - 80) / 20) : 0), 0) / L.length).toFixed(3) : 0; }
  #reward(kind, { min = null, exact = null, form = 0 } = {}) {
    const r = this.run, { rr, heat } = this.#rules(); r.node = { ...(r.node || { id: 'start', type: 'start' }), reward: { kind, min, ...(exact ? { exact } : {}), ...(form ? { form } : {}), rolls: 0, n: Math.max(2, 3 + rr.choices + heat.choices) } }; this.#fill(); r.phase = 'reward';
  }
  #fill() { const r = this.run, w = r.node.reward; const seed = this.#seed('reward', r.node.id, w.kind, w.rolls, r.songs.length), more = (o) => { if (w.picks.length < w.n) w.picks = [...w.picks, ...this.#draw(w.n - w.picks.length, seed + (o.min || ''), { kind: w.kind, not: w.picks, ...o })]; }; w.picks = []; if (w.exact) { more({ exact: w.exact }); more({ min: 'legendary' }); more({ min: 'uncommon' }); } else more({ min: w.min, form: w.form || 0 }); }
  take(perkId) {
    const r = this.#need('reward'), w = r.node.reward; let toast; if (perkId) { if (!w.picks.includes(perkId)) throw new Error('That one is not on the table.'); this.#gain(perkId); toast = `${PERK[perkId].name} joins the crew.`; } else { const s = SKIP[w.kind] ?? 25; r.swag += s; toast = `You took ${s} swag instead.`; }
    if (w.kind === 'boss') { this.#act(); return this.#save(ACTS[r.act - 1].text); } r.node = null; r.phase = 'map'; return this.#save(toast);
  }
  rerollPerks() { const r = this.#need('reward'); if (r.rerolls < 1) throw new Error('You are out of rerolls.'); r.rerolls--; r.node.reward.rolls++; this.#fill(); return this.#save('Fresh faces.'); }

  // ---------- shop
  #stock() {
    const r = this.run, n = r.node, x = rng(this.#seed('shop', n.id, n.rolls)), ids = this.#draw(3, this.#seed('stock', n.id, n.rolls), { kind: 'shop' }), top = this.#draw(1, this.#seed('top', n.id, n.rolls), { kind: 'elite', min: 'rare', not: ids }), sale = x.int(0, Math.max(0, ids.length - 1));
    n.items = [...ids, ...top].map((id, i) => ({ id: `perk:${id}`, kind: 'perk', perk: id, base: RARITY[PERK[id].rarity].price * x.range(.9, 1.1) * (i === sale ? .6 : 1), sale: i === sale, sold: false }));
    n.items.push({ id: 'patch', kind: 'service', name: 'Fish And Chips For All', text: 'Recover 20 Morale.', base: 55, again: true }, { id: 'rumour', kind: 'service', name: 'A Vicious Rumour', text: 'This act\'s Headliner plays worse.', base: 62, sold: false }, { id: 'tokens', kind: 'service', name: 'Two Spare Phones', text: 'Two rerolls.', base: 38, sold: false }, { id: 'laundry', kind: 'service', name: 'Laundrette, Hot Wash', text: 'Get rid of a cursed perk.', base: 45, sold: false });
  }
  #price(it) { const { heat, rr } = this.#rules(); return Math.max(5, Math.round(it.base * heat.shop * rr.shop * (it.id === 'patch' ? 1 + this.run.node.patches * .5 : 1) / 5) * 5); }
  #why(it) { const r = this.run; if (it.sold) return 'Sold'; if (it.id === 'patch' && r.cover >= this.#coverMax()) return 'Everybody is happy already'; if (it.id === 'laundry' && !r.perks.some(p => PERK[p.id].rarity === 'cursed')) return 'Nothing to wash'; if (it.kind === 'perk' && (r.perks.find(p => p.id === it.perk)?.n || 0) >= PERK[it.perk].max) return 'You have enough of those'; if (r.swag < this.#price(it)) return `${this.#price(it) - r.swag} swag short`; return null; }
  buy(itemId) {
    const r = this.#need('shop'), it = r.node.items.find(i => i.id === itemId); if (!it) throw new Error('Not on the shelf.'); const why = this.#why(it); if (why) throw new Error(why + '.'); r.swag -= this.#price(it); let toast = 'Pleasure doing business.';
    if (it.kind === 'perk') { this.#gain(it.perk); toast = `${PERK[it.perk].name} joins the crew.`; } else if (it.id === 'patch') { r.node.patches++; toast = `+${this.#heal(20)} Morale. Even Gary got seconds.`; } else if (it.id === 'rumour') { r.bossMod -= .06; toast = `${WHO[r.hero].hero.name} has heard something upsetting.`; } else if (it.id === 'tokens') { r.rerolls += 2; toast = 'Two rerolls.'; } else if (it.id === 'laundry') { const p = this.#lose('cursed'); toast = `${p.name} is gone. The stain is not.`; }
    if (!it.again) it.sold = true; return this.#save(toast);
  }
  #rollPrice() { return 15 + 15 * this.run.node.rolls; }
  rerollShop() { const r = this.#need('shop'), p = this.#rollPrice(); if (r.swag < p) throw new Error(`${p - r.swag} swag short.`); r.swag -= p; const old = r.node.items; r.node.rolls++; this.#stock(); for (const it of r.node.items) if (it.kind === 'service' && !it.again) it.sold = old.find(o => o.id === it.id)?.sold || false; return this.#save('Out with the old.'); }
  leave() { const r = this.#need('shop'); r.node = null; r.phase = 'map'; return this.#save('The shutter comes down behind you.'); }

  // ---------- hideout
  #restHeal() { const { heat, rr } = this.#rules(); return Math.round(this.#coverMax() * .27 * heat.rest * rr.rest); }
  rest(id) {
    const r = this.#need('rest'); if (id === 'lieLow') { const h = this.#heal(this.#restHeal()); r.node = null; r.phase = 'map'; return this.#save(`+${h} Morale. You slept in the bath. It was lovely.`); }
    if (id === 'rehearse') { this.#reward('rest'); return this.#save('You run it again, slower, with the lights off.'); } if (id === 'case') { r.bossMod -= .07; r.reveal = true; r.node = null; r.phase = 'map'; return this.#save(`You watched ${WHO[r.hero].hero.name} soundcheck for two hours. You know every trick now.`); }
    throw new Error('No such plan.');
  }

  // ---------- events
  #can(ch) { const r = this.run; if (ch.cost?.swag > r.swag) return `Costs ${ch.cost.swag} swag`; if (ch.need?.perks > r.perks.length) return 'You have nothing to lose yet'; if (ch.need?.cursed && !r.perks.some(p => PERK[p.id].rarity === 'cursed')) return 'You are not cursed, as far as she can tell'; if (ch.need?.noPerk && r.perks.some(p => p.id === ch.need.noPerk)) return 'He already has your signature'; return null; }
  decide(i) {
    const r = this.#need('event'), ev = EVENT[r.node.event], ch = ev.choices[i]; if (!ch) throw new Error('No such choice.'); const no = this.#can(ch); if (no) throw new Error(no + '.'); if (ch.cost?.swag) r.swag -= ch.cost.swag;
    const x = rng(this.#seed('event', r.node.id, i)), { rr } = this.#rules(), w = ch.outcomes.map(o => o.p * (o.good ? 1 + rr.luck * 2 : 1)), sum = w.reduce((a, b) => a + b, 0); let t = x() * sum, o = ch.outcomes.at(-1); for (let k = 0; k < w.length; k++) { t -= w[k]; if (t < 0) { o = ch.outcomes[k]; break; } }
    const lines = [], fx = o.fx || {}; if (fx.coverMax) { r.coverBonus += fx.coverMax; r.cover = clamp(r.cover, 1, this.#coverMax()); lines.push(`${fx.coverMax > 0 ? '+' : ''}${fx.coverMax} maximum Morale`); }
    if (fx.cover > 0) lines.push(`+${this.#heal(fx.cover)} Morale`); else if (fx.cover < 0) { const was = r.cover; r.cover = Math.max(1, r.cover + fx.cover); lines.push(`${r.cover - was} Morale`); }
    if (fx.swag) { const was = r.swag; r.swag = Math.max(0, r.swag + fx.swag); lines.push(`${r.swag >= was ? '+' : ''}${r.swag - was} swag`); } if (fx.rerolls) { r.rerolls += fx.rerolls; lines.push(`+${plural(fx.rerolls, 'reroll')}`); } if (fx.favours) { r.favours += fx.favours; lines.push(`+${fx.favours} favours at the end of the tour`); }
    if (fx.lose) { const p = this.#lose(fx.lose); if (p) lines.push(`Lost: ${p.name}`); }
    if (fx.perk) { const id = fx.perk[0] === ':' ? fx.perk.slice(1) : (this.#draw(1, this.#seed('eventperk', r.node.id), { exact: fx.perk })[0] || this.#draw(1, this.#seed('eventperk2', r.node.id), { min: 'common' })[0]), p = id && this.#gain(id); if (p) lines.push(`${p.name}: ${p.text}`); else { r.swag += 60; lines.push('+60 swag'); } }
    if (fx.contract) { r.pending = { n: r.pending.n + fx.contract, pay: Math.max(r.pending.pay, fx.pay || 1) }; lines.push('Your next song has a Contract'); } if (fx.boon) { r.boons.push({ ...fx.boon }); lines.push(`${fx.boon.name}: ${fx.boon.text} (${plural(fx.boon.songs, 'song')})`); } if (fx.boss) { r.bossMod += fx.boss; lines.push(`${WHO[r.hero].hero.name} is rattled`); } if (fx.reveal) { r.reveal = true; lines.push('You know what waits at every stop in this act'); }
    r.node.result = { title: ev.name, text: o.text, lines, pick: fx.pick || null }; r.phase = 'result'; return this.#save();
  }
  next() { const r = this.#need('result'), pick = r.node.result.pick; if (pick) { this.#reward('event', { min: pick }); return this.#save(); } r.node = null; r.phase = 'map'; return this.#save(); }

  // ---------- the end
  /** `how` it ended when it was not won: 'quit' put it down, 'boss' lost to a boss, 'left' walked out on one, '' ran out of Cover. */
  #over(won, how = '') {
    const r = this.run, m = this.m, done = r.songs.filter(s => s.ok), acts = won ? 3 : r.act - 1, dp = done.length ? done.reduce((s, x) => s + (DIFF_PAY[x.difficulty] ?? 1), 0) / done.length : 1, hot = 1 + r.heat * .12, score = Math.round(done.reduce((s, x) => s + x.score, 0) * (1 + r.heat * .1)), lines = [], add = (label, x) => { const a = Math.round(x / 5) * 5; if (a) lines.push({ id: 'heist', label, amount: a, text: money(a) }); };
    add(`${plural(done.length, 'song')} on the setlist`, done.length * 95 * dp); add(acts === 1 ? 'One Headliner outplayed' : `${acts} Headliners outplayed`, acts * 280 * dp); if (won) add('Sold out the last night', 1400 * dp); add('Leftover swag', Math.min(600, r.swag) * .8); if (r.heat) add(`Hype ${r.heat} bonus`, lines.reduce((s, l) => s + l.amount, 0) * (hot - 1));
    const total = lines.reduce((s, l) => s + l.amount, 0), favours = Math.round((done.length * .5 + acts * 2.5 + (won ? 5 : 0)) * (1 + r.heat * .1)) + r.favours, unlocks = [], unlockViews = [];
    m.favours += favours; if (won) { m.wins++; m.beaten[r.heat] = this.profile.now(); if (r.heat >= m.heat && m.heat < MAX_HEAT) { m.heat++; const h = HEAT[m.heat]; unlocks.push(`Hype ${m.heat}: ${h.name}. ${h.text}`); unlockViews.push({ kind: 'heat', id: `heat${m.heat}`, name: `Hype ${m.heat}: ${h.name}`, text: h.text }); } }
    if (done.length) { m.records.push({ who: r.who || '', score, heat: r.heat, won, act: r.act, songs: done.length, at: this.profile.now(), difficulty: r.difficulty, seed: r.seed, perks: r.perks.map(p => p.id) }); m.records.sort((a, b) => b.score - a.score); m.records.length = Math.min(10, m.records.length); }
    if (total) this.profile.addCash(total, 'Rogue Tour'); this.profile.checkAchievements();
    const best = [...done].sort((a, b) => b.percent - a.percent)[0], hero = WHO[r.hero].hero.name;
    r.phase = 'over'; r.over = { won, quit: how === 'quit', title: won ? 'Sold Out' : how === 'quit' ? 'You Walked' : 'The Band Split Up', text: won ? 'The van is full, the merch is gone, and somewhere behind you three Headliners are asking who books you.' : how === 'quit' ? 'You went home early. The van needed a wash anyway. So did you.' : how === 'boss' ? `${hero} beat you, and nobody gets a second go at a Headliner.` : how === 'left' ? `You walked out on ${hero}. The promoter kept the deposit.` : `Musical differences: the music was fine, the sandwiches were not. ${hero} sent flowers.`, score, cash: total, favours, unlocks, seed: r.seed,
      lines: [...(r.crew ? [{ label: 'Played by', value: names(r.crew.people.map(p => p.name)) }] : MEMBER[r.who] ? [{ label: 'Played by', value: ITEM[`villain:${r.who}`].name }] : []), { label: 'Songs played', value: `${done.length} of ${r.songs.length}` }, { label: 'Headliners beaten', value: `${acts} of 3` }, { label: 'Crew', value: plural(r.perks.reduce((s, p) => s + p.n, 0), 'perk') }, ...(best ? [{ label: 'Cleanest song', value: `${this.pool.meta(best.songId)?.title || 'A song'} (${best.percent.toFixed(1)}%)` }] : []), { label: 'Score', value: num(score) }] };
    return { ...r.over, payout: { lines, total, text: money(total), paid: true }, xp: won ? 500 + r.heat * 80 : acts * 120, unlockViews };
  }

  // ---------- views
  view() {
    const r = this.run; if (!r) return null; const max = this.#coverMax(); if (r.cover > max && r.phase !== 'over') r.cover = max; const a = ACTS[r.act - 1], d = WHO[r.hero], peek = r.reveal || metaRules(this.m.upgrades).reveal, src = this.#sources();
    const base = {
      id: r.id, seed: r.seed, phase: r.phase, who: this.#who(r.who), act: r.act, actName: a.name, actText: a.text, hero: { id: d.hero.id, name: d.hero.name, title: d.hero.title, text: d.hero.text, taunt: FOE[r.hero] ? d.hero.taunt : HEROES_HIT[hash(r.seed + r.act) % HEROES_HIT.length], hint: r.bossMod < 0 || r.reveal ? FOE[r.hero]?.weak.hint : undefined, skill: this.#skill() }, cover: r.cover, coverMax: max, swag: r.swag, rerolls: r.rerolls, heat: r.heat, heatRules: HEAT.slice(1, r.heat + 1).map(h => h.text), difficulty: r.difficulty, length: r.length, songs: r.songs.length,
      perks: r.perks.map(p => ({ ...perkCard(p.id, r.perks), owned: p.n })), crews: crewView(r.perks), boons: r.boons.map(b => ({ name: b.name, text: b.text, songs: b.songs })), effects: describeRules(combineRules(src.filter(s => !s.skills))), map: this.#mapView(peek), toast: r.toast, papers: r.papers,
    };
    if (r.crew) base.crew = this.#crewView(); const form = this.#form(); if (r.phase === 'offer' && form >= .4) base.form = { value: form, text: form >= .75 ? 'You are on fire. Rare cards turn up a lot, and a Rogue one might.' : 'You are on form. Rare cards turn up more often.' };
    const n = r.node, fill = { offer: () => ({ offer: this.#offerView() }), reward: () => ({ reward: this.#rewardView() }), shop: () => ({ shop: { name: STOP.shop.name, text: 'No refunds, no receipts, and please do not play the riff from that one song.', items: n.items.map(it => { const why = this.#why(it); return { id: it.id, kind: it.kind, name: it.perk ? PERK[it.perk].name : it.name, text: it.perk ? PERK[it.perk].text : it.text, price: this.#price(it), can: !why, why, sold: !!it.sold, sale: !!it.sale, perk: it.perk ? perkCard(it.perk, r.perks) : undefined }; }), reroll: { price: this.#rollPrice(), can: r.swag >= this.#rollPrice() } } }),
      rest: () => ({ rest: { name: STOP.rest.name, text: 'A room above a laundrette. It smells of soap and solder. Nobody is allowed to say "soundcheck".', options: [{ id: 'lieLow', name: 'Lie in', text: `Recover ${Math.min(this.#restHeal(), max - r.cover)} Morale`, can: r.cover < max }, { id: 'rehearse', name: 'Rehearse', text: 'Pick up a new perk', can: true }, { id: 'case', name: 'Watch their soundcheck', text: `${d.hero.name} plays worse, and you see what the mystery stops are`, can: true }] } }),
      event: () => { const e = EVENT[n.event]; return { event: { id: e.id, name: e.name, art: e.art, text: e.text, choices: e.choices.map((c, index) => { const why = this.#can(c); return { index, text: c.text, hint: c.hint, cost: c.cost?.swag, can: !why, why }; }) } }; }, result: () => ({ result: { title: n.result.title, text: n.result.text, lines: n.result.lines, pick: !!n.result.pick } }), over: () => ({ over: { ...r.over, cashText: money(r.over.cash) } }) };
    return { ...base, ...(fill[r.phase]?.() || {}) };
  }
  #person(p) { return { id: p.id, name: p.name, colour: p.colour, hex: p.hex, part: p.part }; }
  #crewView() { const c = this.run.crew, n = c.people.length; return { size: n, people: c.people.map(p => { const w = this.#who(p.who); return { ...this.#person(p), difficulty: p.difficulty, who: p.who, character: w.name, trick: w.trick, text: w.text, flaw: w.flaw, featured: Math.round(c.counts[p.id] || 0) }; }), note: 'A trick works for whoever brought it. If it is about Morale, swag or shops, everybody gets a part of it.' }; }
  #stopView(k) { const c = this.run.crew, who = k.who.map(id => c.people.find(p => p.id === id)).filter(Boolean); return { kind: k.kind, name: KIND[k.kind].name, text: KIND[k.kind].text, who: who.map(p => this.#person(p)), names: names([...new Set(who.map(p => p.name))]) }; }
  #mapView(peek) {
    const r = this.run, open = new Set(r.phase === 'map' ? this.#open() : []), ahead = new Set(), walk = [...(r.at ? this.#node(r.at).next : r.map.nodes.filter(n => n.row === 0).map(n => n.id))]; while (walk.length) { const id = walk.pop(); if (ahead.has(id)) continue; ahead.add(id); walk.push(...this.#node(id).next); }
    return { rows: r.map.rows, cols: r.map.cols, nodes: r.map.nodes.map(n => ({ id: n.id, row: n.row, col: n.col, type: n.type, name: n.type === 'boss' ? WHO[r.hero].hero.name : r.crew && n.crew ? KIND[n.crew.kind].name : STOP[n.type].name, text: r.crew && n.crew ? KIND[n.crew.kind].text : STOP[n.type].text, ...(r.crew && n.crew ? { crew: this.#stopView(n.crew) } : {}), foe: FIGHT.has(n.type) ? (id => ({ id, name: WHO[id].hero.name, title: WHO[id].hero.title }))(this.#foe(n)) : undefined, state: n.id === r.at ? 'here' : r.path.includes(n.id) ? 'done' : open.has(n.id) ? 'open' : ahead.has(n.id) ? 'ahead' : 'missed', next: n.next, contracts: n.contracts.map(contractInfo), peek: peek && n.type === 'mystery' ? EVENT[n.event].name : undefined })) };
  }
  #offerView() {
    const r = this.run, n = r.node, band = r.crew ? this.#onStage(n) : null, boss = n.type === 'boss', fight = FIGHT.has(n.type), id = fight ? this.#foe(n) : null, d = fight ? WHO[id] : null, songs = n.offers.filter(o => this.pool.has(o.songId)); if (!songs.length && this.pool.size) { this.#offer(); this.profile.touch(); }
    return {
      node: n.type, title: fight ? d.hero.name : STOP[n.type].name, text: fight ? `${d.hero.title}. ${d.hero.text}` : n.type === 'medley' ? 'Three songs in one go, half a minute each. Pick a set.' : 'Three songs would work here. Pick one.'.replace('Three', ['No', 'One', 'Two', 'Three', 'Four', 'Five'][n.offers.length] || 'Several'),
      songs: n.offers.map((o, index) => { const e = this.pool.get(o.songId), par = this.#par(o.songId); return { index, card: this.pool.card(o.songId, r.difficulty), tag: ANGLE[o.angle].name, angle: o.angle, why: e ? ANGLE[o.angle].why(e, this.profile.v.songs[o.songId]) : '', par, more: (o.more || []).map(x => this.pool.card(x, r.difficulty)), seconds: CLIP[n.type] ? CLIP[n.type] * (1 + (o.more?.length || 0)) : 0, parText: boss ? 'The whole song. Outplay them' : fight ? `${CLIP.elite} seconds. Outplay them` : band?.length > 1 ? 'Riff score: fair for all' : `Riff score: like hitting ${band ? this.#asked(band[0], o.songId) : par}%` }; }),
      ...(r.crew ? { crew: this.#offerCrew(n), ...(fight ? {} : { title: KIND[n.crew.kind].name }) } : {}), contracts: n.contracts.map(contractInfo), contractText: n.contracts.length ? `Contract bonus: about ${Math.round(contractBonus(n.contracts) * this.#rules().rr.contractPay * 150)}% more swag` : '', canReroll: !boss && r.rerolls > 0, boss: fight ? { id, name: d.hero.name, title: d.hero.title, taunt: d.hero.taunt, skill: this.#skill(id), rattled: boss ? r.rattled || 0 : 0, guard: !boss, hint: boss && (r.bossMod < 0 || r.reveal) ? FOE[id]?.weak.hint : undefined } : null, stakes: this.#stakes(n), prize: boss && r.act >= 3 ? null : r.crew ? 'If nobody misses a note, every card after this one is Rogue.' : 'Hit every note and every card after this one is Rogue.', warn: n.tries >= 2 && !boss ? `Walking off again costs ${WALKOUT} Morale.` : null,
    };
  }
  /** Who plays what at this stop, who cheers, who sits out and why, and what taking songs apart would bring. */
  #offerCrew(n) {
    const c = this.run.crew, cast = this.#onStage(n), rest = c.people.filter(p => !cast.some(x => x.id === p.id)), out = n.out || [], asBass = cast.filter(p => p.part === 'guitar' && c.people.find(x => x.id === p.id).part === 'bass'), of = n.offers.filter(o => this.pool.has(o.songId)), foe = isFight(n.crew.kind) ? this.#foe(n) : null, v = this.#stopView(n.crew);
    return { ...v, play: cast.map(p => ({ ...this.#person(p), difficulty: p.difficulty, asked: of.map(o => this.#asked(p, o.songId, foe)), leads: n.crew.kind === 'pass' ? n.crew.who.map((id, i) => id === p.id ? i + 1 : 0).filter(Boolean) : [] })), cheer: rest.filter(p => !out.some(o => o.id === p.id)).map(p => this.#person(p)),
      out: [...out.map(o => ({ id: o.id, name: o.name, why: `Not enough songs with ${o.part === 'vocals' ? 'a singer' : 'drums'} yet, so ${o.name} sits this one out.` })), ...asBass.map(p => ({ id: p.id, name: p.name, why: `Not enough songs with a bassline yet, so ${p.name} plays guitar.` }))], could: n.could || 0, couldText: (out.length || asBass.length) && n.could ? `${plural(n.could, 'more song')} would do if somebody took ${n.could === 1 ? 'it' : 'them'} apart.` : '', foes: foe ? this.#foes(foe, cast) : [] };
  }
  #rewardView() { const r = this.run, w = r.node.reward, skip = SKIP[w.kind] ?? 25; return { rogue: !!w.exact, title: w.exact ? 'Everything Is Rogue' : { boss: 'The Headliner\'s own rack', elite: 'The good flight case', medley: 'Three pockets full', start: 'Local Contact', rest: 'Something you worked out', event: 'Take your pick' }[w.kind] || 'Pick a prize', kind: w.kind, picks: w.picks.map(id => perkCard(id, r.perks)), skip: { swag: skip, text: `Take ${skip} swag instead` }, reroll: { can: r.rerolls > 0, left: r.rerolls }, lines: r.toast ? [r.toast] : [] }; }
  /** Songs worth analysing before the player gets there. */
  wishlist() { const n = this.run?.node; return (n?.offers || []).flatMap(o => [o.songId, ...(o.more || [])]).filter(id => !this.pool.get(id)?.measured); }
}
