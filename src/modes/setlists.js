import { rng } from '../core/rng.js';
import { settings } from '../core/settings.js';
import { DIFFICULTIES } from '../core/types.js';
import { poolFor, mmss } from './songs.js';
import { plural, num, money } from './text.js';

/** Setlists: saved lists of songs, and the queue that plays them one after the other with a running total. */
export class Setlists {
  constructor({ profile, library }) { this.profile = profile; this.pool = poolFor(library); profile.library ??= library; profile.use('setlist', this); }
  get v() { return this.profile.v; }
  #get(id) { return this.v.setlists.find(s => s.id === id) || null; }
  #done() { this.profile.touch(); this.profile.emit('change'); }
  #view(s) { const cards = s.songs.map(id => this.pool.card(id, settings.v.lastDifficulty)), sec = cards.reduce((n, c) => n + c.duration, 0); return { id: s.id, name: s.name, count: s.songs.length, length: sec, lengthText: sec ? mmss(sec) : '', text: `${plural(s.songs.length, 'song')}${sec ? `, ${mmss(sec)}` : ''}`, songs: cards }; }
  all() { return this.v.setlists.map(s => this.#view(s)); }
  get(id) { const s = this.#get(id); return s && this.#view(s); }
  create(name = '', songIds = []) { let n = this.v.setlists.length + 1, id; do id = 's' + n++; while (this.#get(id)); this.v.setlists.push({ id, name: String(name).trim().slice(0, 40) || `Setlist ${this.v.setlists.length + 1}`, songs: songIds.slice(0, 200), created: this.profile.now() }); this.#done(); return id; }
  rename(id, name) { const s = this.#get(id); if (s && String(name).trim()) { s.name = String(name).trim().slice(0, 40); this.#done(); } return this.get(id); }
  remove(id) { this.v.setlists = this.v.setlists.filter(s => s.id !== id); this.#done(); }
  add(id, songId) { const s = this.#get(id); if (s && s.songs.length < 200) { s.songs.push(songId); this.#done(); } return this.get(id); }
  drop(id, index) { const s = this.#get(id); if (s?.songs[index] !== undefined) { s.songs.splice(index, 1); this.#done(); } return this.get(id); }
  move(id, from, to) { const s = this.#get(id); if (s?.songs[from] !== undefined) { const [x] = s.songs.splice(from, 1); s.songs.splice(Math.max(0, Math.min(s.songs.length, to)), 0, x); this.#done(); } return this.get(id); }
  /** A set shaped like a show: starts friendly, climbs, breathes, and ends on the hardest song. Fills about `minutes`. */
  suggest(minutes = 25, seed = this.profile.now()) {
    const from = this.pool.gigs(8), r = rng(`set${seed}`), shape = [.3, .5, .65, .4, .75, .55, .85, .5, .95]; if (!from.length) return []; const want = Math.max(2, Math.min(40, Math.round(minutes * 60 / 215))), slots = Array.from({ length: want }, (_, i) => ({ q: i === want - 1 ? .95 : shape[Math.floor(i / want * (shape.length - 1))], prefer: e => (this.profile.isFavourite(e.id) ? 3 : 0) + (this.v.songs[e.id]?.clears ? 1 : 0) }));
    const out = [], songs = this.pool.book({ slots, rng: r, spread: 5 }); let sec = 0; for (const e of songs) { if (!e || (out.includes(e.id) && out.length >= from.length) || sec > minutes * 60 - 60) continue; if (out.includes(e.id)) continue; out.push(e.id); sec += e.dur || 215; } return out;
  }

  // ---------- the queue
  play(which, { difficulty = settings.v.lastDifficulty, shuffle = false } = {}) {
    const s = Array.isArray(which) ? { name: 'Tonight\'s set', songs: which } : this.#get(which), songs = (s?.songs || []).filter(id => this.pool.has(id)); if (!songs.length) throw new Error('Nothing in that setlist is in your library.');
    this.v.queue = { name: s.name, songs: shuffle ? rng(this.profile.now() >>> 0).shuffle(songs) : [...songs], i: 0, difficulty: DIFFICULTIES.includes(difficulty) ? difficulty : 'medium', results: [], at: this.profile.now() }; this.profile.touch(); return this.nextRequest();
  }
  /** Request for the song the queue is at, or null when the set is over. Resumes after closing the tab. */
  nextRequest() { const q = this.v.queue; if (!q) return null; while (q.i < q.songs.length && !this.pool.has(q.songs[q.i])) q.i++; if (q.i >= q.songs.length) return null; return { songId: q.songs[q.i], difficulty: q.difficulty, mode: 'quickplay', modifiers: [], loadout: [], context: { kind: 'setlist', index: q.i, title: `${q.name}, song ${q.i + 1} of ${q.songs.length}` } }; }
  queue() {
    const q = this.v.queue; if (!q || !Array.isArray(q.songs)) return null; const t = { score: q.results.reduce((n, r) => n + r.score, 0), stars: q.results.reduce((n, r) => n + r.stars, 0), percent: q.results.length ? q.results.reduce((n, r) => n + r.percent, 0) / q.results.length : 0 };
    return { name: q.name, index: q.i, total: q.songs.length, difficulty: q.difficulty, song: q.i < q.songs.length ? this.pool.card(q.songs[q.i], q.difficulty) : null, upNext: q.songs.slice(q.i + 1, q.i + 6).map(id => this.pool.card(id, q.difficulty)), done: q.results.map(r => ({ ...r, card: this.pool.card(r.songId, q.difficulty) })), totals: { ...t, scoreText: num(t.score), text: `${num(t.score)} points, ${plural(t.stars, 'star')}` }, finished: q.i >= q.songs.length };
  }
  skip() { if (this.v.queue) { this.v.queue.i++; this.profile.touch(); } return this.queue(); }
  stop() { this.v.queue = null; this.profile.touch(); }
  record({ r, request }) {
    const q = this.v.queue; if (!q || request.context.index !== q.i) return {}; q.results.push({ songId: request.songId, score: r.score, stars: r.stars, percent: r.percent, failed: r.failed }); q.i++; const next = this.nextRequest(), all = q.results, stars = all.reduce((n, x) => n + x.stars, 0), clears = all.filter(x => !x.failed).length;
    if (next) return { view: { kind: 'setlist', title: q.name, lines: [`Song ${q.i} of ${q.songs.length} done.`, `Next: ${this.pool.meta(next.songId)?.title}.`], good: !r.failed, queue: this.queue() }, next: [{ id: 'next', label: `Next: ${this.pool.meta(next.songId)?.title}`, action: { type: 'play', request: next } }] };
    const bonus = clears >= 3 ? Math.min(600, clears * 20 + stars * 6) : 0; return { extra: bonus ? [{ id: 'set', label: `Played the whole set (${plural(clears, 'song')})`, amount: Math.round(bonus / 5) * 5 }] : [], headline: 'Thank You, Good Night', view: { kind: 'setlist', title: q.name, lines: [`That was the set: ${num(all.reduce((n, x) => n + x.score, 0))} points and ${plural(stars, 'star')} over ${plural(all.length, 'song')}.`, ...(bonus ? [`The promoter adds ${money(bonus)}.`] : [])], good: true, queue: this.queue(), finished: true }, next: [{ id: 'setlists', label: 'Back to setlists', action: { type: 'screen', screen: 'setlists' } }] };
  }
}
