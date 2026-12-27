import { NAME } from '../core/brand.js';
import { Emitter } from '../core/events.js';
import { settings } from '../core/settings.js';
import { DIFFICULTIES } from '../core/types.js';
import { SaveStore } from './storage.js';
import { loadSave, freshSave, looksLikeSave, HISTORY_MAX } from './save.js';
import { readResult } from './results.js';
import { styleOf } from '../core/frets.js';
import { bookBand, bookPart } from '../game/band/records.js';
import { addScore, scoresFor, bestScore, starsFor, UNSCORED } from './scores.js';
import { payout, notoriety } from './rewards.js';
import { levelOf, rankOf } from './notoriety.js';
import { ITEM } from './catalog.js';
import { ACHIEVEMENTS, checkAchievements, progressOf } from './achievements.js';
import { songGoals, goalMet } from './goals.js';
import { lockedItems, itemView, validLook, claimGifts, owns } from './shop.js';
import { wornBy, isWear } from './closet.js';
import { Roster } from './people/roster.js';
import { normArtist } from './songs.js';
import { money, num, duration, when, dayKey, dayNumber, pickBy } from './text.js';

const QUIPS = {
  fail: ['The amp survived. Your reputation did not.', 'Technically, it was a performance.', 'They will remember this. You should try not to.', 'Somebody threw a shoe. It was a good shoe.', 'Rehearsal. Call it a rehearsal.'],
  poor: ['You got to the end, and so did they.', 'Loud. Let us focus on loud.', 'A promising start, a promising end, and a middle.', 'Nobody asked for their money back. Nobody was brave enough.'],
  good: ['That is going on somebody\'s record.', 'The bouncers were nodding.', 'You could feel the neighbours moving out.', 'Better than it had any right to be.'],
  great: ['Somebody fainted. Somebody else is wearing their shoes. Perfect night.', 'The council is holding an emergency meeting.', 'You did that on purpose, and everyone knows it.', 'The Headliners just cancelled a barbecue.'],
  fc: ['Not one mistake. That is not talent, that is no social life.', 'Nothing missed. Nobody spared.', 'The critics found no gaps, because you left none.'],
};
const tier = (r) => r.failed ? 'fail' : r.fc ? 'fc' : r.stars >= 5 ? 'great' : r.stars >= 3 ? 'good' : 'poor';
const HEAD = { fail: ['Booed Off', 'Show Over', 'Unplugged'], poor: ['You Lived', 'It Happened', 'Good Enough'], good: ['Solid Racket', 'Nice Work', 'Loud And Clear'], great: ['Encore, Whether They Like It Or Not', 'Scandalous', 'Lock Up Your Speakers'], fc: ['The Perfect Set', 'Flawless'] };

export class Profile extends Emitter {
  #store; #now; #timer = 0; #dirty = false; #handlers = {}; library = null;
  /** @param {{store?:SaveStore, now?:()=>number}} o */
  constructor({ store = new SaveStore(), now = Date.now } = {}) {
    super(); this.#store = store; this.#now = now; this.roster = new Roster(this); const got = store.read(); this.recovered = null;
    if (got.data) { this.#adopt(got.data); if (got.damaged) this.recovered = 'Your save was damaged. The last good copy is back in place.'; }
    else { this.v = freshSave(now(), (Math.random() * 4294967296) >>> 0); claimGifts(this.v); this.fresh = true; }
    this.ready = this.#recover(got); this.#listen();
  }
  #adopt(raw) { const r = loadSave(raw); if (r.newer) { this.#store.stash('newer', raw); this.recovered = 'This save comes from a newer version of the game. A copy was kept, and everything this version understands was loaded.'; } this.v = r.save; claimGifts(this.v); this.roster.mend(); if (this.#open) this.roster.ensure(); this.v.look = validLook(this.v); this.repairs = r.repairs; this.fresh = false; }
  /** localStorage came up empty or damaged: the IndexedDB mirror may know better. */
  async #recover(got) {
    if (!got.data || got.damaged) { const b = await this.#store.readBackup(); if (b && (!got.data || b.rev > got.rev) && !(this.fresh && this.v.stats.songs)) { this.#adopt(b.data); this.#store.rev = b.rev; this.recovered = 'Your save was recovered from the backup.'; this.save(); this.emit('change'); } }
    if (this.recovered) this.emit('recovered', { text: this.recovered }); return this;
  }
  /** Another tab saved: follow it, unless this one has changes of its own. */
  #listen() {
    const w = globalThis; if (!w.addEventListener || !w.document) return;
    w.addEventListener('storage', e => { if (!this.#dirty && e.key?.startsWith(this.#store.key + '.')) { const rev = this.#store.rev, g = this.#store.read(); if (g.data && g.rev > rev) { this.#adopt(g.data); this.emit('change'); } } });
    w.addEventListener('pagehide', () => this.flush()); w.document.addEventListener('visibilitychange', () => { if (w.document.hidden) this.flush(); });
  }
  /** Marks the save dirty; the write itself happens a moment later, so a burst of changes costs one write and none lands inside a song. */
  touch() { this.#dirty = true; if (!this.#timer) { this.#timer = setTimeout(() => this.flush(), 400); this.#timer.unref?.(); } }
  save() { this.#dirty = true; return this.flush(); }
  flush() {
    clearTimeout(this.#timer); this.#timer = 0; if (!this.#dirty) return true; this.#dirty = false; this.v.updated = this.#now(); const ok = this.#store.write(this.v);
    if (!ok && !this.warned) { this.warned = true; this.emit('saveFailed', { text: 'The browser would not store your progress here. A backup is being kept, but export your save to be safe.' }); } return ok;
  }
  #open = false;
  /** Whoever has been playing gets a character out of it. The game calls this once; without it a save from before stays as it is. */
  people() { this.#open = true; this.roster.ensure(); return this.ready.then(() => this.roster.ensure()); }
  /** Career, Heist, challenges and so on plug in here; results are routed by request.context.kind. */
  use(kind, handler) { this.#handlers[kind] = handler; return this; }
  now() { return this.#now(); }

  // ---------- who you are
  get level() { return levelOf(this.v.xp).level; }
  header() {
    const l = levelOf(this.v.xp), next = lockedItems(this.v).filter(i => !isWear(i) && i.unlock.level > l.level).sort((a, b) => a.unlock.level - b.unlock.level)[0];
    return { name: this.v.name || 'Nobody Yet', level: l.level, rank: rankOf(l.level), into: Math.round(l.into), need: l.need, progress: l.into / l.need, cash: this.v.cash, cashText: money(this.v.cash), nextUnlock: next ? `Level ${next.unlock.level} unlocks ${next.name}` : null };
  }
  rename(name) { this.v.name = String(name).replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24); this.touch(); this.emit('change'); return this.v.name; }
  /** What src/render needs to dress the stage. `wear` is only there when somebody has changed clothes: {villain id: {body?, head?, extra?, dye?, pattern?}}. */
  look() { const c = this.roster.active, wear = wornBy(c ? { wardrobe: { ...this.v.wardrobe, [c.base]: c.wear[c.base] } } : this.v, id => owns(this.v, id)); return { ...this.v.look, ...(c ? { villain: c.base } : {}), ...(wear ? { wear } : {}) }; }
  setPref(key, value) { if (key !== 'preferredVenue' && key !== 'lastVenue') return; if (this.v[key] === value) return; this.v[key] = value; this.touch(); this.emit('change'); }
  addCash(delta, why) { const d = Math.round(delta); this.v.cash = Math.max(0, this.v.cash + d); if (d > 0) this.v.stats.earned += d; else this.v.stats.spent -= d; this.touch(); this.emit('cash', { delta: d, cash: this.v.cash, why }); }
  addXp(n) { const a = levelOf(this.v.xp).level; this.v.xp += n; const b = levelOf(this.v.xp).level, ups = []; for (let l = a + 1; l <= b; l++) { ups.push({ level: l, rank: rankOf(l) }); this.emit('levelUp', ups.at(-1)); } this.v.counters.level = Math.max(this.v.counters.level || 1, b); this.touch(); return ups; }
  isFavourite(id) { return this.v.favourites.includes(id); }
  toggleFavourite(id) { const f = this.v.favourites, i = f.indexOf(id); if (i >= 0) f.splice(i, 1); else f.push(id); this.touch(); this.emit('change'); return i < 0; }

  // ---------- after a song
  /** The one call that turns a finished song into everything it earned. See Outcome in types.js. */
  recordResult({ request = {}, meta = null, chart = null, results = [], failed = false, winner = null }) {
    const ctx = request.context || {}, me = Math.max(0, ctx.crew?.host ?? 0), guest = ctx.crew?.host < 0, kind = ctx.kind || request.mode || 'quickplay', mode = request.mode || 'quickplay', now = this.#now();
    if (mode === 'demo' || mode === 'tutorial') return null; if (mode === 'practice') return this.#handlers.practice?.record?.({ request, meta, chart, results }) ?? null;
    const v = this.v, songId = request.songId || meta?.id || chart?.songId || 'live', difficulty = DIFFICULTIES.includes(request.players?.[me]?.difficulty) ? request.players[me].difficulty : request.difficulty || 'medium', live = mode === 'live';
    const r = readResult(results[me], { failed, chart, request }); if (results[me]?.assisted === undefined && settings.v.autoStrumAssist) r.assisted = true;
    const won = winner === 0 || winner?.player === 0 || winner?.index === 0 || winner?.winner === 0, before = this.header(), locked = new Set(lockedItems(v).map(i => i.id)), had = new Set(v.owned);
    const clip = !!request.clips, song = live || clip ? null : (v.songs[songId] ??= { title: '', artist: '', plays: 0, clears: 0, fails: 0, first: now, last: 0, bestPercent: 0, bestStars: 0, missed: 0, goals: [], nearFc: null, lastPercent: 0, lastDifficulty: difficulty }), firstPlay = !!song && song.plays === 0;
    const lost = mode === 'battle' && !!request.rival && winner !== null && !won, paid = lost && !r.failed ? { ...r, failed: true, stars: 0 } : r;  // a lost fight pays like a failed show, however well it was played
    const today = dayKey(now), repeats = v.history.reduce((n, h) => n + (h.songId === songId && !h.failed && h.mode !== 'party' && dayKey(h.at) === today ? 1 : 0), 0);

    const track = request.players?.[me]?.track || request.track || 'guitar', board = kind === 'heist' ? 'heist' : ['battle', 'duel', 'coop', 'band', 'karaoke'].includes(mode) ? mode : 'solo', fretted = track === 'guitar' || track === 'bass';
    const pass = kind === 'party' || guest; this.#count(r, { difficulty, mode, now, song, meta, songId, live, won, pass, fretted, winner: request.rival ? winner : null });
    const high = live || pass || clip || UNSCORED.has(mode) || results[me]?.difficulties?.length > 1 ? { rank: null, isBest: false, first: false, previous: null, gain: 0, text: '' } : addScore(v, songId, { difficulty, mode: board, track, frets: fretted ? styleOf(difficulty, chart?.frets ?? 0) : 0 }, r, now), beatBest = high.isBest && !high.first;
    const c = { meta, songId, artist: normArtist(meta?.artist) || songId, mode, kind, difficulty, contracts: r.modifiers.length, firstPlay, beatBest, hour: new Date(now).getHours(), won, winner, now };

    if (!pass && fretted && !clip) this.#handlers.practice?.absorb?.({ r, songId, difficulty, track });
    const job = kind === 'heist' ? v.heist.run : null, wins = v.heist.wins, cast = new Set(job?.crew?.people?.map(p => p.who) || [job?.who]);
    const part = this.#handlers[kind]?.record?.({ r, c, request, meta, chart, winner, results, raw: results[me] }) || {};
    if (v.heist.wins > wins) for (const w of cast) if (w) v.counters['getaway:' + w] = (v.counters['getaway:' + w] || 0) + 1; // who has got away before: some clothes ask
    const goals = []; if (song && !r.failed && !pass) for (const g of songGoals(songId, difficulty)) if (!song.goals.includes(g.id) && goalMet(g, r)) { song.goals.push(g.id); goals.push({ text: g.text, cash: g.cash }); }
    const jobs = !pass && this.#handlers.jobs?.track?.(r, c) || [], extra = [...(part.extra || [])];
    if (goals.length) extra.push({ id: 'goals', label: goals.length > 1 ? `${goals.length} song goals` : `Goal: ${goals[0].text}`, amount: goals.reduce((s, g) => s + g.cash, 0) });
    for (const j of jobs) extra.push({ id: 'job', label: `Side gig: ${j.text}`, amount: j.cash });
    const fixed = part.cash || (part.noCash ? { lines: [], total: 0 } : null); let cash;  // a Heist pays in swag until the run ends
    if (fixed) { const lines = [...fixed.lines, ...extra.map(e => ({ ...e, text: money(e.amount) }))], total = lines.reduce((n, l) => n + l.amount, 0); cash = { lines, total, text: money(total) }; } else cash = payout({ r: paid, difficulty, door: part.door || null, beatBest, repeats: part.door ? 0 : repeats, extra });
    const due = cash.total - (part.cash?.paid ? part.cash.total : 0);
    const xp = notoriety({ r: paid, difficulty, boss: !!part.boss, encore: !!part.encore, firstPlay, won }); for (const l of part.xp || []) if (l.amount) { xp.lines.push(l); xp.total += l.amount; }
    if (due) this.addCash(due, meta?.title || 'Song'); const levelUps = this.addXp(xp.total);

    const booked = clip || guest ? null : this.#book({ mode, songId, results, winner, now }), earned = pass ? this.checkAchievements() : this.checkAchievements(r, c);
    v.history.unshift({ songId, title: meta?.title || '', artist: meta?.artist || '', difficulty, mode: guest ? 'party' : kind, score: r.score, stars: r.stars, percent: r.percent, fc: r.fc, failed: r.failed, at: now, cash: cash.total }); v.history.length = Math.min(v.history.length, HISTORY_MAX);
    const unlocks = (part.unlocks || []).filter(u => !isWear(ITEM[u.id])), open = new Set(lockedItems(v).map(i => i.id)), news = [...new Set([...locked].filter(id => !open.has(id)).concat(v.owned.filter(id => !had.has(id))))];
    for (const id of news) if (!isWear(ITEM[id])) { const i = itemView(v, id); if (!unlocks.some(u => u.id === id)) unlocks.push({ kind: 'item', id, name: i.name, text: i.state === 'owned' ? 'Yours now' : `In the shop for ${i.priceText}` }); }
    const people = this.roster.award({ request, results, failed, chart, host: me }); for (const p of people) if (p.ups) unlocks.push({ kind: 'feature', id: `skills:${p.id}`, name: `${p.name}: level ${p.level}`, text: `${p.points} ${p.points === 1 ? 'point' : 'points'} to spend in the skill tree` });
    const clothes = this.#clothes(news.filter(id => isWear(ITEM[id]))); if (clothes) unlocks.push(clothes);
    for (const u of unlocks) this.emit('unlock', u);
    const k = tier(paid), seed = `${songId}${v.stats.songs}`; this.save();
    const out = { news: booked, headline: part.headline || pickBy(HEAD[k], seed), quip: part.quip || pickBy(QUIPS[k], seed + 'q'), failed: r.failed, cash, xp: { ...xp, before, after: this.header(), levelUps }, highScore: high, unlocks, achievements: earned, goals, ...(people.length ? { people } : {}), mode: part.view || null, next: this.#next({ request, r, part, song, songId, difficulty }) };
    this.emit('change'); return out;
  }
  /** New clothes are one line on the results page, however many there are: what is already yours first, else what is for sale now. The rest is marked in the wardrobe. */
  #clothes(ids) {
    const all = ids.map(id => ({ ...itemView(this.v, id), who: ITEM[id].who })), mine = all.filter(i => i.state === 'owned'), l = mine.length ? mine : all, n = l.length; if (!n) return null; const [a, b] = l, names = n === 1 ? a.name : `${a.name}${n > 2 ? `, ${b.name} and ${n - 2} more` : ` and ${b.name}`}`;
    if (n === 1) return { kind: 'item', id: a.id, name: a.name, text: mine.length ? `New in the wardrobe${a.who ? `, for ${ITEM[`villain:${a.who}`].name}` : ', fits everybody'}` : `In the wardrobe for ${a.priceText}` }; return { kind: 'item', id: 'wardrobe', name: mine.length ? `${n} new things to wear` : `${n} things to wear, for sale`, text: names };
  }
  /** Records per part and per line-up, with names. */
  #book({ mode, songId, results, winner, now }) {
    if (mode !== 'band' && mode !== 'karaoke' || songId === 'live') return null; const book = this.v.band ??= {};
    return mode === 'band' ? winner?.players ? bookBand(book, winner, { at: now }) : null : { players: [bookPart(book, results[0], { songId, at: now, name: results[0]?.name || this.v.name || '' })], band: [] };
  }
  /** `pass`: somebody else had the guitar. The evening counts, their hands do not. */
  #count(r, { difficulty, mode, now, song, meta, songId, live, won, winner, pass, fretted }) {
    const s = this.v.stats, add = (k, n) => { s[k] = (s[k] || 0) + (n || 0); }, day = dayKey(now);
    add('songs', 1); add('seconds', r.seconds); s.byMode[mode] = (s.byMode[mode] || 0) + 1; const hour = new Date(now).getHours(); s.byHour[hour] = (s.byHour[hour] || 0) + 1; if (s.lastDay !== day) { s.dayStreak = s.lastDay && dayNumber(day) - dayNumber(s.lastDay) === 1 ? s.dayStreak + 1 : 1; s.bestDayStreak = Math.max(s.bestDayStreak, s.dayStreak); s.days++; s.lastDay = day; }
    if (song) { song.title = meta?.title || song.title; song.artist = meta?.artist || song.artist; song.plays++; song.last = now; } if (pass) return;
    add(r.failed ? 'fails' : 'clears', 1); add('hits', r.hits); add('misses', r.misses); add('perfects', r.perfects); add('overstrums', r.overstrums); add('stars', r.stars); add('fiveStars', r.stars >= 5 ? 1 : 0); add('fcs', r.fc ? 1 : 0);
    add('villainy', r.villainy); add('powers', r.powers); add('loot', r.loot); add('rolls', r.rolls); add('drops', r.drops); add('phrases', r.phrases); add('whammySeconds', r.whammySeconds); s.bestStreak = Math.max(s.bestStreak, r.bestStreak); if (live) add('liveSongs', 1);
    if (!r.failed) { s.byDifficulty[difficulty] = (s.byDifficulty[difficulty] || 0) + 1; if (r.modifiers.length) { add('contracts', 1); for (const m of r.modifiers) this.v.counters['contract:' + m] = (this.v.counters['contract:' + m] || 0) + 1; } }
    if (mode === 'battle' && winner !== null) add(won ? 'battlesWon' : 'battlesLost', 1);
    if (!song) return;
    song.lastPercent = r.percent; song.lastDifficulty = difficulty; song[r.failed ? 'fails' : 'clears']++; if (!fretted) return; song.missed += r.misses; // a voice or a drummer says nothing about the guitar part
    if (!r.failed) { song.bestPercent = Math.max(song.bestPercent, r.percent); song.bestStars = Math.max(song.bestStars, r.stars); if (r.fc) { if (song.nearFc?.difficulty === difficulty) song.nearFc = null; } else if (r.misses > 0 && r.misses <= 8 && r.total >= 40) song.nearFc = { difficulty, misses: r.misses }; const a = normArtist(meta?.artist); if (a) this.v.artists[a] = (this.v.artists[a] || 0) + 1; }
    if (r.missTimes.length) this.v.lastMisses = { songId, difficulty, at: now, times: r.missTimes.slice(0, 400).map(t => +t.toFixed(2)) }; else if (!r.failed) this.v.lastMisses = null;
  }
  /** Give out anything newly earned. Called after songs, purchases and heists. */
  checkAchievements(r = null, c = null) {
    const got = checkAchievements(this.v, r, c, this.#now()).map(x => ({ id: x.id, name: x.name, text: x.text, reward: money(x.reward), icon: x.icon, cash: x.reward }));
    for (const g of got) { this.addCash(g.cash, g.name); this.emit('achievement', g); } claimGifts(this.v); return got;
  }
  #next({ request, r, part, song, songId, difficulty }) {
    const out = [...(part.next || [])]; if (part.exclusive) return out;
    const i = DIFFICULTIES.indexOf(difficulty), clean = { songId, difficulty, mode: 'quickplay', modifiers: request.modifiers || [] };
    if (song && this.v.lastMisses?.songId === songId && r.missTimes.length > 4 && r.percent < 94) out.push({ id: 'drill', label: 'Drill the bits you missed', action: { type: 'practice', args: { songId, difficulty, drill: true } } });
    out.push({ id: 'retry', label: r.failed ? 'Try that again' : r.misses > 0 && r.misses <= 8 ? `Again: ${r.misses} short of a full combo` : 'Play it again', action: { type: 'replay', request } });
    if (song && !r.failed && r.stars >= 5 && r.percent >= 95 && i < 4) out.push({ id: 'harder', label: `Try it on ${DIFFICULTIES[i + 1][0].toUpperCase()}${DIFFICULTIES[i + 1].slice(1)}`, action: { type: 'play', request: { ...clean, difficulty: DIFFICULTIES[i + 1] } } });
    if (song && r.failed && i > 0 && song.fails >= 2) out.push({ id: 'easier', label: `Drop to ${DIFFICULTIES[i - 1][0].toUpperCase()}${DIFFICULTIES[i - 1].slice(1)}`, action: { type: 'play', request: { ...clean, difficulty: DIFFICULTIES[i - 1] } } });
    return out;
  }

  // ---------- views
  scores(songId, difficulty, mode, track) { return scoresFor(this.v, songId, difficulty, mode, track); }
  best(songId, difficulty) { return bestScore(this.v, songId, difficulty); }
  songView(songId, difficulty = settings.v.lastDifficulty) {
    const s = this.v.songs[songId], best = {}; for (const d of DIFFICULTIES) { const b = this.best(songId, d); if (b) best[d] = b; }
    return { stars: starsFor(this.v, songId), best, plays: s?.plays || 0, lastPlayed: when(s?.last || 0, this.#now()), favourite: this.isFavourite(songId), goals: songGoals(songId, difficulty).map(g => ({ id: g.id, text: g.text, cash: g.cash, cashText: money(g.cash), done: !!s?.goals.includes(g.id) })) };
  }
  historyView(n = 30) { return this.v.history.slice(0, n).map(h => ({ ...h, when: when(h.at, this.#now()), cashText: money(h.cash) })); }
  achievementsView() { return ACHIEVEMENTS.map(x => { const at = this.v.achievements[x.id] || 0, have = at ? x.need : progressOf(x, this.v), hide = x.secret && !at; return { id: x.id, name: hide ? 'Classified' : x.name, text: hide ? 'You will know it when you do it.' : x.text, secret: x.secret, done: !!at, at, have, need: x.need, progress: have / x.need, reward: money(x.reward), icon: hide ? 'lock' : x.icon }; }); }
  statsView() {
    const s = this.v.stats, acc = s.hits + s.misses ? s.hits / (s.hits + s.misses) * 100 : 0, songs = Object.entries(this.v.songs), fav = songs.sort((a, b) => b[1].plays - a[1].plays)[0]?.[1], art = Object.entries(this.v.artists).sort((a, b) => b[1] - a[1])[0];
    const artName = art && Object.values(this.v.songs).find(x => normArtist(x.artist) === art[0])?.artist;
    return [
      { title: 'On stage', rows: [['Songs played', num(s.songs)], ['Songs finished', num(s.clears)], ['Booed off', num(s.fails)], ['Time on stage', duration(s.seconds)], ['Days active', `${num(s.days)} (best run ${num(s.bestDayStreak)})`]] },
      { title: 'Hands', rows: [['Notes hit', num(s.hits)], ['Hit rate', `${acc.toFixed(1)}%`], ['Perfect hits', num(s.perfects)], ['Longest streak', num(s.bestStreak)], ['Full combos', num(s.fcs)], ['Five-star shows', num(s.fiveStars)], ['Stray strums', num(s.overstrums)]] },
      { title: 'Methods', rows: [['Times gone Rogue', num(s.villainy)], ['Powers fired', num(s.powers)], ['Shred Rolls', num(s.rolls)], ['Drops', num(s.drops)], ['Songs under Contract', num(s.contracts)], ['Headliners beaten', `${num(s.battlesWon)} of ${num(s.battlesWon + s.battlesLost)}`]] },
      { title: 'Money', rows: [['Earned', money(s.earned)], ['Spent', money(s.spent)], ['In hand', money(this.v.cash)], ['Rogue Tours finished', `${num(this.v.heist.wins)} of ${num(this.v.heist.runs)}`]] },
      { title: 'Known influences', rows: [['Most played song', fav ? `${fav.title || 'Untitled'} (${fav.plays})` : 'None yet'], ['Most played artist', artName || 'None yet'], ['Different songs', num(songs.length)], ['Different artists', num(Object.keys(this.v.artists).length)]] },
    ].map(g => ({ title: g.title, rows: g.rows.map(([label, value]) => ({ label, value })) }));
  }

  // ---------- moving a save around
  exportJSON() { return JSON.stringify({ app: 'guitar-villain', exported: new Date(this.#now()).toISOString(), save: this.v }, null, 1); }
  exportBlob() { return new Blob([this.exportJSON()], { type: 'application/json' }); }
  exportName() { return `rogue-band-${(this.v.name || 'save').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'save'}-${dayKey(this.#now())}.json`; }
  importJSON(text) {
    let x; try { x = JSON.parse(text); } catch { return { ok: false, error: 'That file is not a save. It could not be read as JSON.' }; } const raw = x?.save ?? x;
    if (!looksLikeSave(raw)) return { ok: false, error: `That file is JSON, but not a ${NAME} save.` };
    this.#store.stash('undo', this.v); this.#adopt(raw); this.save(); this.emit('change'); const h = this.header(), warn = this.repairs ? ` ${this.repairs} damaged ${this.repairs === 1 ? 'entry was' : 'entries were'} skipped.` : '';
    return { ok: true, repairs: this.repairs, summary: `${h.name}, level ${h.level}, ${h.cashText}, ${num(this.v.stats.songs)} songs played.${warn}` };
  }
  /** Puts back whatever the last import or reset replaced. */
  async undoImport() { const u = await this.#store.readStash('undo'); if (!u) return { ok: false, error: 'There is nothing to undo.' }; const cur = this.v; this.#adopt(u.data); this.#store.stash('undo', cur); this.save(); this.emit('change'); return { ok: true }; }
  reset() { this.#store.stash('undo', this.v); this.v = freshSave(this.#now(), (Math.random() * 4294967296) >>> 0); claimGifts(this.v); this.v.look = validLook(this.v); this.fresh = true; this.save(); this.emit('change'); }
}
export const createProfile = (opts) => new Profile(opts);
