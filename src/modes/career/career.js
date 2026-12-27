import { rng, hash } from '../../core/rng.js';
import { settings } from '../../core/settings.js';
import { clamp } from '../../core/math.js';
import { DIFFICULTIES } from '../../core/types.js';
import { DISTRICTS, DISTRICT, TWISTS, TWIST, EPILOGUE } from './districts.js';
import { poolFor } from '../songs.js';
import { drawGoal, goalText, goalMet, goalValue } from '../goals.js';
import { drawContracts, contractInfo } from '../contracts.js';
import { claimGifts, itemView } from '../shop.js';
import { equip } from '../attach.js';
import { HEROES, playerForm, fightSkill, rivalFor } from './heroes.js';
import { ITEM } from '../catalog.js';
import { money, plural } from '../text.js';

const GIGS = ['g1', 'g2', 'g3', 'g4', 'g5'], ALL = [...GIGS, 'encore', 'boss'], PAY = { gig: 1, encore: 1.5, boss: 2.4 }, FREE_SWAPS = 3, WALKOVER = 5;
const kindOf = (k) => k === 'encore' || k === 'boss' ? k : 'gig';

export class Career {
  constructor({ profile, library }) { this.profile = profile; this.pool = poolFor(library); profile.library ??= library; profile.use('career', this); }
  get v() { return this.profile.v.career; }
  get difficulty() { return this.v.difficulty || settings.v.lastDifficulty; }
  setDifficulty(d) { if (DIFFICULTIES.includes(d)) { this.v.difficulty = d; this.profile.touch(); } }

  // ---------- state
  #gig(id) { return this.v.gigs[id] || null; }
  #cleared(d, k) { return (this.#gig(`${d.id}.${k}`)?.clears || 0) > 0; }
  state(d) { return this.v.districts[d.id]?.taken ? 'taken' : d.index === 0 || this.v.districts[DISTRICTS[d.index - 1].id]?.taken ? 'open' : 'locked'; }
  #stars(d, keys = GIGS) { return keys.reduce((n, k) => n + Math.min(5, this.#gig(`${d.id}.${k}`)?.stars || 0), 0); }
  /** Stars open the encore. The bar drops by one for every show beyond the seventh, so persistence always gets there too. */
  #gate(d) {
    const s = this.v.districts[d.id], have = this.#stars(d), clears = GIGS.filter(k => this.#cleared(d, k)).length, plays = GIGS.reduce((n, k) => n + (this.#gig(`${d.id}.${k}`)?.plays || 0), 0);
    const need = Math.max(3, d.gate - Math.max(0, plays - 7)), open = !!s?.bribed || !!s?.taken || (have >= need && clears >= 3), price = Math.round((120 + 60 * d.index) * (1 + Math.max(0, need - have) * .5) / 10) * 10;
    const text = open ? s?.bribed ? 'The promoter is full, and happy.' : 'They want an encore.' : clears < 3 ? `Finish ${plural(3 - clears, 'more show')} and earn ${plural(Math.max(0, need - have), 'more star')} to open the encore.`.replace(' and earn 0 more stars', '') : `${plural(need - have, 'more star')} and they will want an encore.`;
    return { need, have, open, text, bribe: !open && plays >= 5 ? price : null };
  }
  #lock(d, k) {
    if (this.state(d) === 'locked') return `Win over ${DISTRICTS[d.index - 1].name} first.`; if (this.v.districts[d.id]?.taken) return null;
    const n = GIGS.filter(x => this.#cleared(d, x)).length;
    if (k === 'encore') return this.#gate(d).open ? null : this.#gate(d).text; if (k === 'boss') return this.#cleared(d, 'encore') ? null : `Play the encore. ${d.hero.name} will hear about it.`;
    return (k === 'g4' || k === 'g5') && n < 2 && !this.#cleared(d, k) && !this.v.districts[d.id]?.bribed ? `Finish ${plural(2 - n, 'more show')} here first.` : null;
  }

  // ---------- booking
  #counts(skip) { const used = new Map(), artists = new Map(); for (const [id, s] of Object.entries(this.v.districts)) for (const [k, x] of this.#slots(s)) { if (skip === `${id}.${k}` || !x) continue; used.set(x.songId, (used.get(x.songId) || 0) + 1); const a = this.pool.get(x.songId)?.artist; if (a) artists.set(a, (artists.get(a) || 0) + 1); } return { used, usedArtists: artists }; }
  #slots(s) { return [...GIGS.map((k, i) => [k, s.gigs[i]]), ['encore', s.encore], ['boss', s.boss]]; }
  #target(d, k) { return k === 'encore' ? d.encoreQ : k === 'boss' ? d.bossQ : d.q[GIGS.indexOf(k)]; }
  /** Songs the player keeps coming back to make better encores and boss fights than strangers do. */
  #affinity = (e) => { const s = this.profile.v.songs[e.id]; return (this.profile.isFavourite(e.id) ? 3 : 0) + (s ? Math.min(2, s.clears * .5) : 0); };
  #book(d) {
    const s = this.v.districts[d.id] ??= { opened: 0, taken: 0, gigs: [], encore: null, boss: null, bribed: false, swaps: 0, seen: [] }; if (s.gigs.length === 5 && s.encore && s.boss) return s; if (!this.pool.size) return null;
    const r = rng(this.v.seed ^ hash(d.id)), c = this.#counts(), songs = this.pool.book({ slots: ALL.map(k => ({ q: this.#target(d, k), prefer: k === 'encore' || k === 'boss' ? this.#affinity : undefined })), rng: r, ...c });
    const riders = r.shuffle([0, 1, 2, 3, 4]).slice(0, 2), sting = d.index < 3 ? 1 : 2, special = r.int(1, 4), twists = r.shuffle(TWISTS), seen = new Map(this.#counts().used);
    const make = (e, i) => { const k = ALL[i], again = seen.has(e.id); seen.set(e.id, 1); const rider = riders.includes(i) ? drawContracts(r, 1, { sting })[0] : null; return { songId: e.id, twist: k === 'boss' ? null : again || i === special ? twists[i % twists.length].id : null, rider, hustle: drawGoal(`${this.v.seed}${d.id}${k}`, 'medium', clamp(.15 + d.index * .1 + (k === 'encore' ? .1 : 0)), { types: k === 'boss' ? ['streak', 'villainy', 'powers', 'perfects'] : undefined }), note: null, measured: e.measured }; };
    const made = songs.map(make); s.gigs = made.slice(0, 5); s.encore = made[5]; s.boss = made[6]; s.opened ||= this.profile.now(); this.profile.touch(); return s;
  }
  #rebook(d, k, note, prefer = () => 0) {
    const s = this.v.districts[d.id], id = `${d.id}.${k}`, old = this.#slots(s).find(([x]) => x === k)[1], c = this.#counts(id); c.used.set(old.songId, (c.used.get(old.songId) || 0) + 6);
    const taken = this.#slots(s).filter(([x, y]) => x !== k && y).map(([, y]) => y.songId), r = rng(hash(id) ^ this.v.seed ^ (s.swaps + 1) * 7919 ^ hash(old.songId)), e = this.pool.book({ slots: [{ q: this.#target(d, k), prefer }], rng: r, taken, ...c })[0]; if (!e || e.id === old.songId) return false;
    const next = { ...old, songId: e.id, measured: e.measured, note }; if (k === 'encore') s.encore = next; else if (k === 'boss') s.boss = next; else s.gigs[GIGS.indexOf(k)] = next; this.profile.touch(); return true;
  }
  /** Posters are printed from estimates. As songs are analysed, moved or deleted, shows that have not been played yet are put right, once, with a note. */
  #correct(d) {
    const s = this.v.districts[d.id]; if (!s?.gigs?.length || !this.pool.size) return;
    for (const [k, x] of this.#slots(s)) {
      if (!x) continue; const e = this.pool.get(x.songId), title = this.pool.meta(x.songId)?.title;
      if (!e || !this.pool.has(x.songId)) { const was = this.profile.v.songs[x.songId]?.title; this.#rebook(d, k, `${was ? `"${was}"` : 'The first booking'} left your library. New booking.`); continue; }
      if (this.#cleared(d, k)) continue;
      if (!this.pool.fits(x.songId) && this.pool.gigs(5).some(g => this.pool.fits(g.id)) && this.#rebook(d, k, `"${title}" turned out to be ${Math.round(e.dur / 60)} minutes long. The promoter wept. Swapped.`)) continue;
      if (!x.measured && e.measured) {
        x.measured = true; const from = this.pool.gigs(12), at = from.indexOf(e), q = at < 0 ? .5 : at / Math.max(1, from.length - 1), off = q - this.#target(d, k); this.profile.touch();
        if (!x.note && from.length >= 15 && Math.abs(off) > .34) this.#rebook(d, k, `"${title}" turned out ${off > 0 ? 'nastier' : 'gentler'} than the poster said. Swapped.`, g => g.measured ? 2.5 : 0);
      }
    }
  }
  /** Ask for a different song. The first few are free, then the promoter wants paying. */
  swap(gigId) {
    const [did, k] = gigId.split('.'), d = DISTRICT[did], s = this.v.districts[did]; if (!d || !s || !ALL.includes(k)) return { ok: false, text: 'No such show.' };
    if (this.#cleared(d, k)) return { ok: false, text: 'That one has been played. It is history now.' }; const price = s.swaps < FREE_SWAPS ? 0 : 60 + 30 * d.index;
    if (this.profile.v.cash < price) return { ok: false, text: `The promoter wants ${money(price)} for another change.` };
    if (!this.#rebook(d, k, null)) return { ok: false, text: 'Your library has nothing else that fits this slot.' }; s.swaps++; if (price) this.profile.addCash(-price, 'Poster change'); this.profile.save();
    const slot = this.#slots(s).find(([x]) => x === k)[1]; slot.note = null; return { ok: true, text: `Now playing: ${this.pool.meta(slot.songId)?.title}.`, left: Math.max(0, FREE_SWAPS - s.swaps) };
  }
  bribe(districtId) {
    const d = DISTRICT[districtId], g = d && this.state(d) === 'open' ? this.#gate(d) : null; if (!g?.bribe) return { ok: false, text: 'Nobody here lets you buy them dinner yet. Play a few more shows.' };
    if (this.profile.v.cash < g.bribe) return { ok: false, text: `The promoter wants ${money(g.bribe)}. You have ${money(this.profile.v.cash)}.` };
    this.v.districts[d.id].bribed = true; this.profile.addCash(-g.bribe, 'Promoter'); this.profile.save(); return { ok: true, text: 'Three courses and a cheese board. The encore is on.' };
  }
  /** After enough defeats the Hero can be sent the wrong address. The district falls, the glory does not. */
  walkover(districtId) {
    const d = DISTRICT[districtId], id = `${districtId}.boss`; if (!d || this.state(d) !== 'open' || (this.#gig(id)?.losses || 0) < WALKOVER) return { ok: false, text: 'Not an option yet.' };
    const g = this.v.gigs[id]; g.clears = 1; const taken = this.#take(d); this.profile.save(); this.profile.emit('change'); return { ok: true, text: `${d.hero.name} turns up at the wrong venue, in full costume. ${d.name} is yours. Nobody has to know who drew the map.`, ...taken };
  }
  restart() { const c = this.v; c.runs++; c.seed = hash(`${c.seed}:${c.runs}`); c.districts = {}; c.gigs = {}; c.finished = 0; this.profile.save(); this.profile.emit('change'); }

  // ---------- playing
  #skill(d, difficulty = this.difficulty) { return fightSkill({ base: HEROES[d.hero.id].skill, edge: d.edge, form: playerForm(this.profile.v.history, difficulty), losses: this.#gig(`${d.id}.boss`)?.losses || 0 }); }
  request(gigId, { difficulty = this.difficulty, rider = false, track = 'guitar' } = {}) {
    const [did, k] = gigId.split('.'), d = DISTRICT[did]; if (!d || !ALL.includes(k)) throw new Error('Unknown show: ' + gigId); if (this.#lock(d, k)) throw new Error(this.#lock(d, k));
    const s = this.#book(d); if (!s) throw new Error('There are no songs to play yet. Add some music first.'); this.#correct(d); const x = this.#slots(s).find(([q]) => q === k)[1], boss = k === 'boss', t = TWIST[x.twist];
    return {
      songId: x.songId, difficulty, track, mode: boss ? 'battle' : 'career', modifiers: rider && x.rider ? [x.rider] : [], loadout: [], venue: d.venue, dressing: { ...d.dressing }, ...(t ? equip([t], hash(gigId + this.v.seed), boss) : {}),
      ...(boss ? { rival: rivalFor(d.hero.id, this.#skill(d, difficulty), difficulty) } : {}), context: { kind: 'career', gigId, districtId: d.id, rider: !!(rider && x.rider), title: boss ? `${d.hero.name}, ${d.venueName}` : `${this.#name(d, k)}, ${d.venueName}` },
    };
  }
  #name(d, k) { return k === 'encore' ? 'Encore' : k === 'boss' ? `Versus ${d.hero.name}` : d.gigNames[GIGS.indexOf(k)]; }
  #take(d) {
    const s = this.v.districts[d.id]; s.taken = this.profile.now(); const gifts = claimGifts(this.profile.v).map(id => { const i = itemView(this.profile.v, id); return { kind: 'item', id, name: i.name, text: 'Taken as a trophy. It is yours.' }; });
    const next = DISTRICTS[d.index + 1], unlocks = [...gifts, ...(next ? [{ kind: 'district', id: next.id, name: next.name, text: next.blurb }] : [])]; if (!next) this.v.finished ||= this.profile.now(); if (next) this.#book(next); return { unlocks, next };
  }
  /** Called by profile.recordResult. */
  record({ r, request, winner, c }) {
    const { gigId, rider } = request.context, [did, k] = gigId.split('.'), d = DISTRICT[did]; if (!d) return {}; const kind = kindOf(k), boss = kind === 'boss', s = this.#book(d), x = this.#slots(s).find(([q]) => q === k)[1];
    const g = this.v.gigs[gigId] ??= { stars: 0, score: 0, percent: 0, clears: 0, plays: 0, hustle: false, rider: false, difficulty: c.difficulty, fc: false, losses: 0, songId: request.songId }; const first = g.clears === 0, wasOpen = this.#gate(d).open, bossReady = this.#cleared(d, 'encore'), clearsBefore = GIGS.filter(q => this.#cleared(d, q)).length, taken = !!s.taken;
    const ok = boss ? c.won && !(r.failed && winner === null) : !r.failed; g.plays++; g.songId = request.songId; const extra = [], lines = []; let unlocks = [], headline, quip, story = null, next = null;
    if (ok) {
      g.clears++; if (r.score > g.score) { g.score = r.score; g.percent = r.percent; g.difficulty = c.difficulty; } g.stars = Math.max(g.stars, r.stars, boss ? 1 : 0); g.fc ||= r.fc;
      if (x.hustle && !g.hustle && goalMet(x.hustle, r)) { g.hustle = true; const amount = this.#hustlePay(d, x); extra.push({ id: 'hustle', label: `Side hustle: ${goalText(x.hustle)}`, amount }); lines.push(`Side hustle done: ${goalText(x.hustle)}.`); }
      if (rider && !g.rider) { g.rider = true; extra.push({ id: 'rider', label: `Rider honoured: ${contractInfo(x.rider).name}`, amount: this.#riderPay(d) }); }
    } else if (boss) g.losses++;
    const door = { label: boss ? `The fee from ${d.hero.name}` : `The door at ${d.venueName}`, amount: d.pay * PAY[kind] * (ok ? first ? 1 : .6 : 1) }, gate = this.#gate(d), done = GIGS.filter(q => this.#cleared(d, q)).length;
    if (boss) {
      if (ok && !taken) { const t = this.#take(d); unlocks = t.unlocks; next = t.next; headline = `${d.name} Is Yours`; quip = d.prize; story = { title: d.hero.name, text: d.story.win }; lines.push(next ? `Next: ${next.name}.` : 'That was the last one. The city is yours.'); if (!next) story.epilogue = EPILOGUE; }
      else if (ok) { headline = 'Beaten Again'; lines.push(`${d.hero.name} would like you to stop.`); }
      else { headline = `${d.hero.name} Wins`; quip = null; story = { title: d.hero.name, text: d.story.lose }; lines.push(g.losses >= WALKOVER ? 'You could also just send him the wrong address. Ask the promoter.' : 'He heard you practising. He will be a little more nervous next time.'); }
    } else if (ok) {
      if (kind === 'encore' && !bossReady) { headline = `${d.hero.name} Has Heard`; story = { title: d.hero.name, text: d.story.boss }; lines.push(`${d.hero.name} is waiting.`); }
      else if (gate.open && !wasOpen) { headline = 'They Want An Encore'; story = { title: d.venueName, text: d.story.encore }; lines.push('The encore is open.'); }
      else if (clearsBefore < 3 && done >= 3 && !gate.open) { story = { title: d.name, text: d.story.half }; lines.push(gate.text); }
      else if (!taken) lines.push(gate.open ? 'The encore is waiting.' : gate.text);
    } else lines.push(g.plays >= 3 ? 'Stuck? Drop the difficulty, or ask for a different song. Nobody is keeping count. (I am. It is three.)' : 'The show stays on the poster. Go again when you are ready.');
    const n = this.#nextGig(next || d), buttons = []; if (story?.epilogue) buttons.push({ id: 'epilogue', label: 'Look at your city', action: { type: 'screen', screen: 'career' } });
    if (ok && n) buttons.push({ id: 'next', label: `Next: ${n.name}`, action: { type: 'play', request: this.request(n.id, { difficulty: c.difficulty }) } }); buttons.push({ id: 'poster', label: 'Back to the poster', action: { type: 'screen', screen: 'career', args: { districtId: (next || d).id } } });
    if (story) for (const beat of ['win', 'boss', 'encore', 'half']) if (d.story[beat] === story.text) this.markSeen(d.id, beat);
    return { door, extra, unlocks, headline, quip, boss, encore: kind === 'encore' && ok, next: buttons, view: { kind: 'career', title: this.#name(d, k), lines, good: ok, gigId, districtId: d.id, story, taken: boss && ok && !taken, stars: { have: gate.have, need: gate.need, open: gate.open } } };
  }
  #hustlePay(d, x) { return Math.round(goalValue(x.hustle) * (1 + d.index * .25) / 5) * 5; }
  #riderPay(d) { return 60 + d.index * 25; }
  #nextGig(d) {
    if (!d || this.state(d) === 'locked' || !this.#book(d)) return null; for (const k of ['boss', 'encore', 'g1', 'g3', 'g2', 'g4', 'g5']) if (!this.#cleared(d, k) && !this.#lock(d, k)) return this.#view(d, k);
    if (this.state(d) === 'taken') return null; const weak = [...GIGS].sort((a, b) => (this.#gig(`${d.id}.${a}`)?.stars || 0) - (this.#gig(`${d.id}.${b}`)?.stars || 0))[0]; return this.#view(d, weak);  // all played, too few stars: the weakest show has the most to give
  }

  // ---------- views
  #view(d, k) {
    const s = this.v.districts[d.id], x = s ? this.#slots(s).find(([q]) => q === k)?.[1] : null, id = `${d.id}.${k}`, g = this.#gig(id), lock = this.#lock(d, k), kind = kindOf(k), clears = g?.clears || 0, t = x && TWIST[x.twist], pay = Math.round(d.pay * PAY[kind] * (clears ? .6 : 1) / 5) * 5;
    return {
      id, kind, name: this.#name(d, k), song: x && this.state(d) !== 'locked' ? this.pool.card(x.songId, this.difficulty) : null, state: clears ? 'cleared' : lock ? 'locked' : 'open', lockText: lock || undefined, stars: g?.stars || 0, score: g?.score || 0, percent: g?.percent || 0, fc: !!g?.fc, plays: g?.plays || 0,
      pay, payText: `${money(pay)} and up`, hustle: x?.hustle ? { text: goalText(x.hustle), done: !!g?.hustle, cash: this.#hustlePay(d, x), cashText: money(this.#hustlePay(d, x)) } : null, rider: x?.rider ? { ...contractInfo(x.rider), cash: this.#riderPay(d), done: !!g?.rider } : null, twist: t ? { name: t.name, text: t.text } : null, note: x?.note || null, canSwap: !!x && !clears && !lock, swapsLeft: Math.max(0, FREE_SWAPS - (s?.swaps || 0)),
    };
  }
  district(id) {
    const d = DISTRICT[id], st = this.state(d); if (st !== 'locked') { this.#book(d); this.#correct(d); } const losses = this.#gig(`${id}.boss`)?.losses || 0;
    return {
      id, index: d.index, name: d.name, venueName: d.venueName, venue: { id: d.venue, dressing: { ...d.dressing } }, vibe: d.vibe, blurb: d.blurb, state: st, lockText: st === 'locked' ? `Win over ${DISTRICTS[d.index - 1].name} first.` : undefined,
      hero: { ...d.hero, skill: this.#skill(d), rattled: losses, walkover: st === 'open' && losses >= WALKOVER }, gigs: GIGS.map(k => this.#view(d, k)), encore: this.#view(d, 'encore'), boss: this.#view(d, 'boss'), stars: this.#stars(d, ALL), starsMax: 35, gate: this.#gate(d), prize: d.prize, prizeItem: ITEM[d.prizeItem] ? { id: d.prizeItem, name: ITEM[d.prizeItem].name } : null,
    };
  }
  view() {
    if (!this.pool.size) return { empty: true, text: 'Goodwell is quiet. Add some music and the posters will print themselves.', difficulty: this.difficulty, difficulties: DIFFICULTIES, stars: 0, starsMax: 245, percent: 0, taken: 0, total: DISTRICTS.length, finished: false, districts: [], current: null, next: null };
    const districts = DISTRICTS.map(d => this.district(d.id)), cur = districts.find(d => d.state === 'open') || districts.at(-1), stars = districts.reduce((n, d) => n + d.stars, 0), cleared = districts.reduce((n, d) => n + [...d.gigs, d.encore, d.boss].filter(g => g.state === 'cleared').length, 0), taken = districts.filter(d => d.state === 'taken').length;
    return { empty: false, difficulty: this.difficulty, difficulties: DIFFICULTIES, stars, starsMax: 245, percent: Math.round(cleared / 49 * 100), taken, total: DISTRICTS.length, finished: taken === DISTRICTS.length, epilogue: taken === DISTRICTS.length ? EPILOGUE : undefined, districts, current: cur.id, next: this.#nextGig(DISTRICT[cur.id]) };
  }
  story(districtId, beat) { return DISTRICT[districtId]?.story[beat] || ''; }
  markSeen(districtId, beat) { const d = DISTRICT[districtId]; if (!d || this.state(d) === 'locked') return; this.#book(d); const s = this.v.districts[districtId]; if (s && !s.seen.includes(beat)) { s.seen.push(beat); this.profile.touch(); } }
  /** The next story card the player has not seen, for when they walk in through the menu. */
  pendingStory() {
    for (const d of DISTRICTS) { const s = this.v.districts[d.id]; if (this.state(d) === 'locked') break; const seen = s?.seen || []; if (s?.taken) { if (!seen.includes('win')) return { districtId: d.id, beat: 'win', title: d.hero.name, text: d.story.win }; continue; } for (const [beat, on, title] of [['intro', true, d.name], ['boss', this.#cleared(d, 'encore'), d.hero.name], ['encore', this.#gate(d).open && !this.#cleared(d, 'encore'), d.venueName], ['half', GIGS.filter(k => this.#cleared(d, k)).length >= 3 && !this.#gate(d).open, d.name]]) if (on && !seen.includes(beat)) return { districtId: d.id, beat, title, text: d.story[beat] }; }
    return null;
  }
  /** Songs worth analysing first: what the player is about to be offered. */
  wishlist(n = 8) { const d = DISTRICTS.find(x => this.state(x) === 'open') || DISTRICTS[0], s = this.#book(d); return s ? this.#slots(s).map(([, x]) => x.songId).filter((id, i, a) => a.indexOf(id) === i && !this.pool.get(id)?.measured).slice(0, n) : []; }
}
