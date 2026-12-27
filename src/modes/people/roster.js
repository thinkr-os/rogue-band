import { hash } from '../../core/rng.js';
import { placesFor } from '../../render/characters/places.js';
import { ITEM } from '../catalog.js';
import { owns } from '../shop.js';
import { PIECES, wearOf } from '../closet.js';
import { CAST, isOpen } from '../heist/who.js';
import { UPGRADES_MOVED } from '../heist/meta.js';
import { readResult } from '../results.js';
import { combineRules, describeRules, toTuning } from '../rules.js';
import { plural } from '../text.js';
import { FAMILY, SECTIONS, SECTION_NAME, TOP, isOpen as canPick, levelOf, sourceOf, treeOf, validPicks, xpFor, xpOf } from './skills.js';
/**
 * The people who play here. Somebody makes a character once, gives it a name, and picks it from the list whenever they join, like on that white console with the remote.
 * A character is a body (one of the seven), the clothes on it, a level and a skill tree of their own. They live in v.roster; docs/CHARACTERS.md has the whole story.
 *
 *   profile.roster.view() → everything a screen needs · create · change · copy · remove · play(id): the one whoever owns the save plays as
 *   prepare(request) puts everybody in a PlayRequest on stage as themselves, with their skills · award(…) after a song
 *
 * Without a single character everything is as it was before there were any: look() is what the shop says, and no request is touched.
 * Clothes are owned by the save, not by a character: buy once, and everybody may wear it.
 */
export const MOST = 24, NAME_MAX = 14;
/** What the first draw of a new tree costs, and what every next one adds. Taking points back is free. */
export const SHUFFLE = { base: 500, step: 500, top: 3000 };
/** What was played before there were characters counts, up to here: the rest of the tree is for the songs to come. */
const HEADSTART = 10;
const NAMES = ['Gristle', 'Big Tim', 'Moira', 'The Bishop', 'Soggy Dave', 'Doreen', 'Ketchup', 'Nan', 'Two Coats', 'Haddock', 'Mr. Pips', 'Gravel', 'Loud Susan', 'Clamps', 'The Vicar', 'Fog', 'Puffin', 'Crumpet', 'Sour Phil', 'Tidewater', 'Marmalade', 'Uncle Rot', 'Donair', 'Lady Brine', 'Knuckles', 'Bin Day'];

/** Games between the people in the room are settled with hands, and practice should feel like the real thing. */
const PLAIN = new Set(['practice', 'tutorial', 'demo', 'training', 'duel', 'singoff']);
export function fair(rq) {
  if (PLAIN.has(rq.mode) || rq.context?.kind === 'party') return false; const people = (rq.players || []).filter(p => !p.ai); if (rq.mode === 'battle' && !rq.rival) return false;
  return !(rq.mode === 'teams' && new Set(people.map(p => p.team)).size > 1);
}
/** Session numbers on top of session numbers: skills beside whatever the mode brought along. */
export function addTuning(a = {}, b = {}) { const out = { ...a }; for (const k in b) { const x = a[k], y = b[k]; out[k] = k === 'slots' ? (x ?? 3) + y - 3 : k === 'rockStart' ? y ?? x ?? null : x === undefined || x === null ? y : ADDS.has(k) ? x + y : k === 'sabotageResist' ? Math.max(x, y) : x * y; } return out; }
const ADDS = new Set(['multCap', 'streakStep', 'starStart', 'shields', 'guardEase', 'feverBonus']);

export class Roster {
  constructor(profile) { this.profile = profile; }
  get v() { return this.profile.v.roster; }
  get list() { return this.v.list; }
  get(id) { return id ? this.list.find(c => c.id === id) || null : null; }
  get active() { return this.get(this.v.active); }
  #saved(what = 'change') { const p = this.profile; p.touch(); if (what === 'look') p.emit('look', p.look()); p.emit('change'); }

  // ---------- starting
  /**
   * Once, for a save from before there were characters: whoever has been playing becomes the first one, in what they had on, with a head start for the songs so far.
   * Favours spent on what moved into the tree are given back. @returns {object|null} the new character
   */
  ensure() {
    const v = this.profile.v; this.#refund(); if (this.list.length || !v.stats.songs) return null;
    const host = v.room.places.find(s => s.host), base = PIECES[v.look.villain] ? v.look.villain : 'vane', name = clean(host?.name || v.name) || ITEM[`villain:${base}`].name, hits = v.stats.hits + v.stats.misses;
    const c = this.#make({ name, base, wear: v.wardrobe[base], xp: Math.min(xpFor(HEADSTART), xpOf(v.stats.seconds, hits ? v.stats.hits / hits * 100 : 0)), songs: v.stats.clears }); this.v.active = c.id; if (host) { host.char = c.id; host.who = base; } this.news = `New: you can make characters. You are the first one: ${c.name}, level ${levelOf(c.xp).level}, with ${plural(this.#points(c).left, 'point')} for a skill tree. It is all under Characters.`; this.#saved(); return c;
  }
  /** What an old save should hear once. */
  tell() { const t = [this.news, this.refunded && `Some favours of the Rogue Tour moved into the skill trees. You got ${plural(this.refunded, 'favour')} back.`].filter(Boolean); this.news = this.refunded = null; return t; }
  #refund() { const h = this.profile.v.heist; let back = 0; for (const u of UPGRADES_MOVED) { const n = Math.min(u.max, h.upgrades[u.id] || 0); for (let i = 0; i < n; i++) back += u.cost[i]; delete h.upgrades[u.id]; } if (back) { h.favours += back; this.refunded = back; this.profile.touch(); } }
  #make({ name, base = 'vane', wear = null, xp = 0, songs = 0 }) {
    const v = this.v, now = this.profile.now(), id = `c${++v.n}`, c = { id, name: this.#free(clean(name) || this.idea()), base, wear: wear ? { [base]: { ...wear } } : {}, xp, seed: hash(`${this.profile.v.id}:${id}:${now}`), picks: [], draws: 0, songs, made: now }; v.list.push(c); return c;
  }
  /** No two people in the list with one name: a number goes behind it. */
  #free(name, not = null) { const used = new Set(this.list.filter(c => c !== not).map(c => c.name.toLowerCase())); if (!used.has(name.toLowerCase())) return name; for (let n = 2; ; n++) { const x = `${name.slice(0, NAME_MAX - 1 - String(n).length)} ${n}`; if (!used.has(x.toLowerCase())) return x; } }
  /** A name for somebody who cannot think of one. */
  idea(not = '') { const used = new Set([not, ...this.list.map(c => c.name)]), l = NAMES.filter(n => !used.has(n)); return l.length ? l[Math.floor(Math.random() * l.length)] : 'Somebody'; }

  // ---------- making and changing
  /** Bodies somebody may have: the villains that are in the band already, bought or met in a Heist. */
  bodies() { const v = this.profile.v; return CAST.map(c => { const it = ITEM[`villain:${c.id}`], open = isOpen(c.id, v.heist, x => owns(v, x)); return { id: c.id, name: it.name, text: it.text, open, lockText: open ? null : `${c.lock}, or hire them in the Gear Shop` }; }); }
  create({ name = '', base } = {}) {
    if (this.list.length >= MOST) return { ok: false, text: `${MOST} is a crowd. Retire somebody first.` }; const open = this.bodies().filter(b => b.open).map(b => b.id), used = new Set(this.list.map(c => c.base));
    const c = this.#make({ name, base: open.includes(base) ? base : open.find(b => !used.has(b)) || open[0] }); if (!this.active) { this.v.active = c.id; this.#heist(c); this.profile.emit('character', { id: c.id, what: 'active' }); } this.#saved('look'); return { ok: true, text: `${c.name} is on the list.`, character: c };
  }
  change(id, { name, base } = {}) {
    const c = this.get(id); if (!c) return { ok: false, text: 'Nobody by that name.' };
    if (name !== undefined) { const n = clean(name); if (!n) return { ok: false, text: 'Everybody needs a name.' }; c.name = this.#free(n, c); this.profile.emit('character', { id, what: 'name' }); }
    if (base !== undefined && base !== c.base) { const b = this.bodies().find(x => x.id === base); if (!b?.open) return { ok: false, text: b ? `${b.lockText}.` : 'There is no such body.' }; c.base = base; if (id === this.v.active) this.#heist(c); this.profile.emit('character', { id, what: 'base' }); }
    this.#saved('look'); return { ok: true, text: `${c.name}, as you like them.` };
  }
  copy(id) { const c = this.get(id); if (!c) return { ok: false, text: 'Nobody by that name.' }; const r = this.create({ name: c.name, base: c.base }); if (r.ok) { r.character.wear = structuredClone(c.wear); this.#saved('look'); } return r; }
  remove(id) {
    const v = this.v, i = v.list.findIndex(c => c.id === id); if (i < 0) return { ok: false, text: 'Nobody by that name.' }; if (v.list.length < 2) return { ok: false, text: 'Somebody has to play the guitar.' };
    const [c] = v.list.splice(i, 1); if (v.active === id) v.active = v.list[Math.min(i, v.list.length - 1)].id; this.profile.emit('character', { id, what: 'gone' }); this.#saved('look'); return { ok: true, text: `${c.name} has retired to the coast.` };
  }
  /** Whoever owns this save plays as this one from now on: on the menu's stage, alone, and in the first place of a band. */
  play(id) { const c = this.get(id); if (!c) return { ok: false, text: 'Nobody by that name.' }; if (this.v.active !== id) { this.v.active = id; this.#heist(c); this.profile.emit('character', { id, what: 'active' }); this.#saved('look'); } return { ok: true, text: `You are ${c.name}.` }; }

  /** A Heist starts with the trick of the body somebody has. They can still take another one. */
  #heist(c) { this.profile.v.heist.who = c.base; }

  // ---------- clothes
  /** What a character has on, complete, on the body they have now or on another one. */
  wearing(c, who = c.base) { const v = this.profile.v; return wearOf({ wardrobe: c.wear }, who, id => owns(v, id)); }
  setWear(c, who, wear) { if (wear) c.wear[who] = wear; else delete c.wear[who]; this.#saved('look'); }

  // ---------- levels and skills
  #points(c) { const l = levelOf(c.xp).level; return { all: l, left: Math.max(0, l - c.picks.length) }; }
  /** The rule source of a character, for a Heist or a song. Null when they have learnt nothing yet. */
  source(id) { const c = this.get(id), s = c && sourceOf(c.seed, c.picks); return s ? { id: `skills:${id}`, name: `${c.name}'s skills`, text: 'From the skill tree', stacks: 1, skills: true, ...s } : null; }
  tree(id) {
    const c = this.get(id); if (!c) return null; const have = new Set(c.picks), p = this.#points(c), src = this.source(id), v = this.profile.v, price = this.#price(c);
    return {
      ...this.#view(c), points: p.left, sections: SECTION_NAME.slice(0, SECTIONS).map((name, i) => ({ name, open: !i || treeOf(c.seed).some(n => n.section === i - 1 && n.big && have.has(n.id)) })),
      nodes: treeOf(c.seed).map(n => { const taken = have.has(n.id), open = !taken && canPick(n, have); return { ...n, familyName: FAMILY[n.family], state: taken ? 'taken' : open ? p.left ? 'open' : 'waiting' : 'shut' }; }),
      effects: src ? [...describeRules(combineRules([src])), ...runText(src.run)] : [], shuffle: { price, priceText: `$${price.toLocaleString('en-US')}`, can: v.cash >= price }, note: 'They count everywhere, except in practice and against each other.',
    };
  }
  learn(id, node) {
    const c = this.get(id), n = c && treeOf(c.seed).find(x => x.id === node); if (!n) return { ok: false, text: 'There is nothing there.' }; const have = new Set(c.picks); if (have.has(node)) return { ok: false, text: 'You know that already.' };
    if (!canPick(n, have)) return { ok: false, text: n.step ? 'Something below it comes first.' : 'One of the big ones before it opens this.' }; if (!this.#points(c).left) return { ok: false, text: levelOf(c.xp).full ? 'That is everything you will ever learn. Take some back to change it.' : 'No points left. Play a song.' };
    c.picks.push(node); this.#saved(); return { ok: true, text: `${n.name}: learnt.` };
  }
  /** All points back, same tree. */
  forget(id) { const c = this.get(id); if (!c?.picks.length) return { ok: false, text: 'There is nothing to forget.' }; const n = c.picks.length; c.picks = []; this.#saved(); return { ok: true, text: `${plural(n, 'point')} back.` }; }
  #price(c) { return Math.min(SHUFFLE.top, SHUFFLE.base + SHUFFLE.step * c.draws); }
  /** Another tree, and all points back. Costs money, more every time. */
  shuffle(id) { const c = this.get(id), price = c && this.#price(c), p = this.profile; if (!c) return { ok: false, text: 'Nobody by that name.' }; if (p.v.cash < price) return { ok: false, text: `A new tree is $${price.toLocaleString('en-US')}. You have ${p.header().cashText}.` }; p.addCash(-price, 'A new skill tree'); c.draws++; c.seed = hash(`${c.seed}:${c.draws}`); c.picks = []; this.#saved(); return { ok: true, text: 'A whole new tree, and all your points back.' }; }

  // ---------- on stage
  /**
   * The request as these people play it: skills in `tuning` and `perks`, and on stage everybody as themselves, at the place of their part.
   * Safe to call again with a request that came out of here (a restart): it starts from what the mode asked for. A Heist brings its people's skills itself.
   */
  prepare(request) {
    if (!this.list.length || request.raid) return request; const rq = strip(request), P = rq.players, on = fair(rq), of = (p, i) => this.get(p.char) || (!P || i === 0 && !P.some(x => x.char) && !rq.context?.crew ? this.active : null), kit = (x, c) => {
      const s = on && c && this.source(c.id), mine = s?.mods ? { ...s, run: undefined } : null; if (!mine || (x.perks || rq.perks || []).some(p => p.id?.startsWith('skills:'))) return {};
      const perks = x.perks || (x === rq ? null : rq.perks) || [], tuning = x.tuning || (x === rq ? null : rq.tuning) || {}, r = combineRules([mine]); return { perks: [...perks, mine], tuning: addTuning(tuning, toTuning(r)), bare: { perks: x.perks, tuning: x.tuning } };
    };
    if (!P?.length) { const got = kit(rq, this.active); return got.bare ? { ...rq, ...got } : rq; }
    const players = P.map((p, i) => p.ai ? p : { ...p, ...kit(p, of(p, i)) }), cast = this.#cast(rq, P, of); return { ...rq, players, ...(cast ? { look: { ...(rq.look || this.profile.look()), cast }, bareLook: { look: rq.look } } : {}) };
  }
  /** {lead, bass, singer, drums} → who stands there and in what. Null when nobody in this song has a character. */
  #cast(rq, P, of) {
    const at = placesFor(P.map(p => p.part || p.track || 'guitar')), out = { ...rq.look?.cast }; let n = 0;
    for (const r in at) { const i = at[r], p = P[i], c = p && !p.ai ? of(p, i) : null; if (!c) continue; const who = PIECES[p.villain] ? p.villain : c.base; if (who === c.base || c.wear[who]) { out[r] = { who, wear: this.wearing(c, who) }; n++; } else out[r] = who; } return n ? out : null;
  }

  // ---------- after a song
  /** Everybody who played gets their own experience. @returns {{id, name, xp, level, ups, points}[]} */
  award({ request = {}, results = [], failed = false, chart = null, host = 0 }) {
    if (!this.list.length || ['demo', 'tutorial'].includes(request.mode)) return []; const P = request.players, out = [], seen = new Set();
    for (const [i, raw] of results.entries()) {
      const p = P?.[i]; if (P?.length ? !p || p.ai : i !== host) continue; const c = P?.length ? this.get(p.char) || (i === host && !P.some(x => x.char) ? this.active : null) : this.active; if (!c || seen.has(c.id)) continue; seen.add(c.id);
      const r = readResult(raw, { failed, chart, request }), xp = xpOf(Math.min(r.seconds, 900), r.percent), was = levelOf(c.xp).level; if (!xp) continue; c.xp = Math.min(xpFor(TOP), c.xp + xp); if (!r.failed) c.songs++; const now = levelOf(c.xp);
      out.push({ id: c.id, name: c.name, xp, level: now.level, ups: now.level - was, points: this.#points(c).left });
    } if (out.length) this.profile.touch(); return out;
  }

  // ---------- views
  #view(c) { const l = levelOf(c.xp), p = this.#points(c); return { id: c.id, name: c.name, base: c.base, body: ITEM[`villain:${c.base}`].name, wear: this.wearing(c), level: l.level, into: l.into, need: l.need, progress: l.full ? 1 : l.into / l.need, full: l.full, points: p.left, learnt: c.picks.length, songs: c.songs, active: c.id === this.v.active }; }
  view() { return { list: this.list.map(c => this.#view(c)), active: this.v.active, most: MOST, room: this.list.length < MOST }; }
  one(id) { const c = this.get(id); return c && this.#view(c); }
  /** Repairs what a damaged or hand-edited save got wrong. */
  mend() { const v = this.v; v.list = v.list.filter((c, i) => PIECES[c.base] && v.list.findIndex(x => x.id === c.id) === i).slice(0, MOST); for (const c of v.list) { c.picks = validPicks(c.seed, c.picks, levelOf(c.xp).level); v.n = Math.max(v.n, +c.id.slice(1) || 0); } if (!this.get(v.active)) v.active = v.list[0]?.id || ''; }
}
/** What the skills change about a run, in the words of the tree. */
function runText(run = {}) { const pc = (x) => Math.round(Math.abs(x - 1) * 100), T = { coverMax: x => `+${x} Morale on tour`, startSwag: x => `+${x} swag to start a tour with`, shop: x => `-${pc(x)}% shop prices on tour`, rest: x => `+${pc(x)}% Morale from days off`, boss: () => 'Headliners play slightly worse' }; return Object.entries(run).map(([k, x]) => T[k]?.(x)).filter(Boolean); }
const clean = (n) => String(n || '').replace(/[\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
/** Back to what the mode asked for. */
function strip(rq) { const un = (x) => { if (!x.bare) return x; const { bare, perks, tuning, ...rest } = x; return { ...rest, ...(bare.perks ? { perks: bare.perks } : {}), ...(bare.tuning ? { tuning: bare.tuning } : {}) }; }; let out = un(rq); if (out.bareLook) { const { bareLook, look, ...rest } = out; out = { ...rest, ...(bareLook.look ? { look: bareLook.look } : {}) }; } return out.players ? { ...out, players: out.players.map(un) } : out; }
