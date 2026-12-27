import { rng } from '../core/rng.js';
import { clamp } from '../core/math.js';
import { settings } from '../core/settings.js';
import { DIFFICULTIES } from '../core/types.js';
import { poolFor } from './songs.js';
import { equip } from './attach.js';
import { plural, num, listing } from './text.js';

/**
 * Pass the guitar: one guitar, two to eight people.
 *   versus  everybody plays the same song, best adjusted score takes the round
 *   setlist everybody gets their own song each round
 *   relay   one band: the song list is shared, the guitar moves on after every song, and all points go in one pot
 * A handicap (-2 pro .. +2 "first time holding one") changes the rules a player gets, and the score multiplier that comes with it.
 */
export const HANDICAPS = [
  { level: -2, name: 'Show-off', text: 'Tighter window, misses hurt more, points x0.65', score: .65, mods: { windowMult: .8, rockDrain: 1.4 } },
  { level: -1, name: 'Oven Gloves', text: 'Slightly tighter window, points x0.8', score: .8, mods: { windowMult: .9 } },
  { level: 0, name: 'Even', text: 'No help, no excuses', score: 1, mods: {} },
  { level: 1, name: 'A little help', text: 'Wider window, softer misses, points x1.35', score: 1.35, mods: { windowMult: 1.15, rockDrain: .7, forgive: 2 } },
  { level: 2, name: 'First time holding one', text: 'Much wider window, cannot really fail, points x1.9', score: 1.9, mods: { windowMult: 1.35, rockDrain: .4, forgive: 5, secondLife: 3, startStreak: 10 } },
];
const HC = (n) => HANDICAPS.find(h => h.level === n) || HANDICAPS[2];
/**
 * What the same accuracy is worth, so a beginner can beat an expert. Fewer notes make fewer points, so a turn is scaled by the notes the
 * Expert chart of that song has over the one that was played; FEEL covers what is left (measured on 14 analysed songs). TYPICAL is for charts nobody passed in.
 */
const TYPICAL = { beginner: 6.4, easy: 4, medium: 2, hard: 1.4, expert: 1 }, FEEL = { beginner: 1.04, easy: 1.14, medium: 1, hard: 1, expert: 1 };
function worth(chart, d) { const t = chart?.tracks?.guitar, a = t?.expert?.length, b = t?.[d]?.length; return a > 20 && b > 5 ? Math.min(12, a / b * FEEL[d]) : TYPICAL[d] ?? 1; }
const POINTS = [5, 3, 2, 1, 1, 0, 0, 0];

export class Party {
  constructor({ profile, library }) { this.profile = profile; this.pool = poolFor(library); profile.use('party', this); }
  get p() { return this.profile.v.party; }
  start({ format = 'versus', players, songIds = [], rounds, autoHandicap = true, seed } = {}) {
    const list = (players || []).slice(0, 8).map((p, i) => ({ name: String(p.name || '').trim().slice(0, 16) || `Player ${i + 1}`, difficulty: DIFFICULTIES.includes(p.difficulty) ? p.difficulty : settings.v.lastDifficulty, handicap: clamp(Math.round(p.handicap || 0), -2, 2), points: 0, score: 0, form: [], wins: 0 })); if (list.length < 2) throw new Error('Pass the guitar needs at least two people.');
    const names = new Map(); for (const p of list) { const n = (names.get(p.name) || 0) + 1; names.set(p.name, n); if (n > 1) p.name = `${p.name} ${n}`; }
    let songs = songIds.filter(id => this.pool.has(id)); const need = format === 'setlist' ? (rounds || 2) * list.length : format === 'relay' ? Math.max(rounds || list.length * 2, list.length) : rounds || Math.max(3, songs.length);
    if (songs.length < need) { const r = rng(seed ?? this.profile.now() >>> 0), from = this.pool.gigs(8), n = need - songs.length, short = (e) => (e.dur && e.dur < 230 ? 1.5 : 0) + (this.profile.isFavourite(e.id) ? 2 : 0) + (this.profile.v.songs[e.id]?.clears ? 1 : 0); if (!from.length && !songs.length) throw new Error('Add some music first.'); const used = new Map(songs.map(id => [id, 1])); if (from.length) songs = [...songs, ...this.pool.book({ slots: Array.from({ length: n }, (_, i) => ({ q: .25 + .5 * (i % 4) / 3, prefer: short })), rng: r, used, from }).map(e => e.id)]; else while (songs.length < need) songs.push(songs[songs.length % songIds.length]); }
    this.profile.v.party = { v: 1, format: ['versus', 'setlist', 'relay'].includes(format) ? format : 'versus', players: list, songs: songs.slice(0, need), auto: !!autoHandicap, turn: 0, results: [], pot: 0, over: false, at: this.profile.now() }; this.profile.touch(); return this.view();
  }
  #turns() { const p = this.p; return p.format === 'versus' ? p.songs.length * p.players.length : p.songs.length; }
  /** Who plays what on turn t. In versus the order rotates, so nobody always goes first. */
  #at(t) { const p = this.p, n = p.players.length; if (p.format === 'versus') { const round = Math.floor(t / n); return { player: (t % n + round) % n, song: p.songs[round], round }; } return { player: t % n, song: p.songs[t], round: Math.floor(t / n) }; }
  request() {
    const p = this.p; if (!p || p.over) return null; const x = this.#at(p.turn), who = p.players[x.player], h = HC(who.handicap), eq = equip([{ id: `handicap${h.level}`, name: h.name, text: h.text, mods: h.mods }], p.at + p.turn);
    return { songId: x.song, difficulty: who.difficulty, mode: 'party', modifiers: [], ...(h.level ? eq : { loadout: [] }), context: { kind: 'party', turn: p.turn, name: who.name, title: `${who.name}, round ${x.round + 1}` } };
  }
  record({ r, request, chart }) {
    const p = this.p; if (!p || p.over || request.context.turn !== p.turn) return { noCash: true, exclusive: true }; const x = this.#at(p.turn), who = p.players[x.player], h = HC(who.handicap), adj = Math.round(r.score * h.score * worth(chart, who.difficulty)); who.form.push(r.percent); who.score += adj; p.pot += adj; p.results.push({ turn: p.turn, player: x.player, songId: x.song, round: x.round, score: r.score, adj, stars: r.stars, percent: r.percent, failed: r.failed, skipped: false, handicap: who.handicap, difficulty: who.difficulty }); p.turn++;
    const lines = [`${who.name}: ${num(adj)} points${adj !== r.score ? ` (${num(r.score)} played)` : ''}.`]; this.#roundEnd(x.round, lines); const over = p.turn >= this.#turns(); if (over) { p.over = true; this.profile.v.counters.party = (this.profile.v.counters.party || 0) + 1; }
    const next = over ? null : this.#at(p.turn), v = this.view(); if (next) lines.push(`Pass it to ${p.players[next.player].name}.`); else lines.push(v.verdict);
    return { noCash: true, exclusive: true, headline: over ? v.verdict : `Pass It To ${p.players[next.player].name}`, view: { kind: 'party', title: over ? 'That is the night' : `${who.name} is done`, lines, good: true, party: v }, next: over ? [{ id: 'again', label: 'Same people, new songs', action: { type: 'screen', screen: 'party', args: { again: true } } }] : [{ id: 'next', label: `${p.players[next.player].name} is ready`, action: { type: 'play', request: this.request() } }] };
  }
  #roundEnd(round, lines) {
    const p = this.p, n = p.players.length, rs = p.results.filter(r => r.round === round && !r.skipped), done = p.turn >= this.#turns() || this.#at(p.turn).round !== round; if (!done) return;
    if (p.format !== 'relay' && rs.length) { const order = [...rs].sort((a, b) => b.adj - a.adj); order.forEach((r, i) => { p.players[r.player].points += r.failed && r.adj === 0 ? 0 : POINTS[i] ?? 0; }); const w = p.players[order[0].player]; w.wins++; lines.push(`${w.name} takes the round.`); }
    if (!p.auto || rs.length < n) return; const pot = rs.reduce((s, r) => s + r.adj, 0); // even things out: whoever is left behind gets help, whoever is coasting loses it
    for (const [i, who] of p.players.entries()) { const r = rs.find(x => x.player === i); if (!r) continue; const was = who.handicap; const x = r.adj * (rs.length - 1) / Math.max(1, pot - r.adj); if (r.failed || x < .87) who.handicap = Math.min(2, was + (x < .6 ? 2 : 1)); else if (x > 1.18) who.handicap = Math.max(-2, was - (x > 1.6 ? 2 : 1)); if (who.handicap !== was) lines.push(`${who.name} now plays "${HC(who.handicap).name}".`); }
  }
  /** Somebody went to get drinks. */
  skipTurn() { const p = this.p; if (!p || p.over) return this.view(); const x = this.#at(p.turn); p.results.push({ turn: p.turn, player: x.player, songId: x.song, round: x.round, score: 0, adj: 0, stars: 0, percent: 0, failed: true, skipped: true, handicap: p.players[x.player].handicap, difficulty: p.players[x.player].difficulty }); p.turn++; this.#roundEnd(x.round, []); if (p.turn >= this.#turns()) p.over = true; this.profile.touch(); return this.view(); }
  setPlayer(i, { difficulty, handicap } = {}) { const w = this.p?.players[i]; if (!w) return this.view(); if (DIFFICULTIES.includes(difficulty)) w.difficulty = difficulty; if (Number.isFinite(handicap)) w.handicap = clamp(Math.round(handicap), -2, 2); this.profile.touch(); return this.view(); }
  end() { this.profile.v.party = null; this.profile.touch(); return null; }
  view() {
    const p = this.p; if (!p || !Array.isArray(p.players)) return null; const relay = p.format === 'relay', key = relay ? 'score' : 'points', table = p.players.map((w, i) => { const h = HC(w.handicap); return { index: i, name: w.name, difficulty: w.difficulty, handicap: { level: h.level, name: h.name, text: h.text }, points: w.points, score: w.score, scoreText: num(w.score), wins: w.wins, played: w.form.length, percent: w.form.length ? w.form.reduce((a, b) => a + b, 0) / w.form.length : 0 }; }).sort((a, b) => b[key] - a[key] || b.score - a.score), x = p.over ? null : this.#at(p.turn), top = table.filter(t => t[key] === table[0][key] && (relay || t.score === table[0].score));
    const verdict = !p.over ? '' : relay ? `The band made ${num(p.pot)} points` : top.length > 1 ? `${listing(top.map(t => t.name))} share it` : `${table[0].name} wins the night`;
    return { format: p.format, over: p.over, turn: p.turn, turns: this.#turns(), round: x ? x.round + 1 : null, rounds: relay ? null : Math.ceil(this.#turns() / p.players.length), table, pot: p.pot, potText: num(p.pot), autoHandicap: p.auto, now: x ? { player: x.player, name: p.players[x.player].name, difficulty: p.players[x.player].difficulty, song: this.pool.card(x.song, p.players[x.player].difficulty) } : null, results: p.results.map(r => ({ ...r, name: p.players[r.player].name, card: this.pool.card(r.songId, r.difficulty || 'medium') })), verdict, text: p.over ? verdict : `${p.players[x.player].name} has the guitar. ${plural(this.#turns() - p.turn, 'turn')} to go.`, handicaps: HANDICAPS.map(({ level, name, text }) => ({ level, name, text })) };
  }
}
