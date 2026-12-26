import { hash } from '../core/rng.js';
import { settings } from '../core/settings.js';

import { poolFor } from './songs.js';
import { playerForm } from './career/heroes.js';
import { dayKey, plural } from './text.js';

const COMFORT = [[.2, 2], [.3, 2.8], [.4, 3.6], [.5, 4.5], [.6, 5.4], [.7, 6.4], [.8, 7.4], [.9, 8.6], [1, 9.6]];
/** The quickplay front page: a few short rows, each with a reason. Rows without songs are left out, and no song appears twice. */
export class Recommend {
  constructor({ profile, library }) { this.profile = profile; this.pool = poolFor(library); }
  #song(id) { return this.profile.v.songs[id]; }
  /** Songs that feel like this one: same artist, close tempo, similar difficulty. Lower is closer. */
  #distance(a, b) { return (a.artist === b.artist ? 0 : 1.6) + (a.bpm && b.bpm ? Math.min(2.5, Math.min(Math.abs(a.bpm - b.bpm), Math.abs(a.bpm - b.bpm * 2), Math.abs(a.bpm * 2 - b.bpm)) / 14) : 1.2) + Math.abs(a.q - b.q) * 3 + (a.dur && b.dur ? Math.min(1, Math.abs(a.dur - b.dur) / 120) : .5); }
  #near(e, n, skip = new Set()) { return this.pool.gigs(12).filter(x => x.id !== e.id && !skip.has(x.id)).map(x => ({ e: x, d: this.#distance(e, x) + (this.#song(x.id)?.plays ? .8 : 0) })).sort((a, b) => a.d - b.d).slice(0, n).map(x => x.e); }
  because(songId, n = 8) { const e = this.pool.get(songId); return e ? this.#near(e, n).map(x => this.#card(x, x.artist === e.artist ? 'Same artist' : 'Same kind of trouble')) : []; }
  #card(e, why) { return { ...this.pool.card(e.id, settings.v.lastDifficulty), why }; }

  rows({ perRow = 8 } = {}) {
    const v = this.profile.v, d = settings.v.lastDifficulty, now = this.profile.now(), day = dayKey(now), gigs = this.pool.gigs(12), all = this.pool.all, used = new Set(), out = [], jitter = (e) => (hash(day + e.id) % 1000) / 1000;
    if (!all.length) return [];
    const row = (id, title, text, list, why) => { const picks = list.filter(e => e && !used.has(e.id)).slice(0, perRow); if (!picks.length) return; for (const e of picks) used.add(e.id); out.push({ id, title, text, songs: picks.map(e => this.#card(e, why(e))) }); };
    const crushed = v.history.find(h => !h.failed && h.stars >= 5 && h.mode !== 'heist' && h.mode !== 'party' && this.pool.has(h.songId)), known = Object.entries(v.songs).map(([id, s]) => ({ e: this.pool.get(id), s })).filter(x => x.e);
    row('almost', 'So close to perfect', 'A handful of notes between you and a full combo.', known.filter(x => x.s.nearFc).sort((a, b) => a.s.nearFc.misses - b.s.nearFc.misses).map(x => x.e), e => { const n = this.#song(e.id).nearFc; return `${plural(n.misses, 'note')} short on ${n.difficulty}`; });
    if (crushed) { const e = this.pool.get(crushed.songId), t = this.pool.meta(crushed.songId)?.title; row('because', `Because you crushed ${t}`, 'Same energy, new victims.', this.#near(e, perRow + 4, used), x => x.artist === e.artist ? 'Same artist' : x.bpm && e.bpm && Math.abs(x.bpm - e.bpm) < 9 ? `Also around ${Math.round(x.bpm)} bpm` : 'Same kind of trouble'); }
    row('grudge', 'Unfinished business', 'They threw you off stage. Go back.', known.filter(x => x.s.fails > 0 && x.s.clears === 0).sort((a, b) => b.s.last - a.s.last).map(x => x.e), e => `Booed off ${plural(this.#song(e.id).fails, 'time')}`);
    const form = playerForm(v.history, d); if (form !== null) { const [, want] = COMFORT.find(([f]) => form <= f) || COMFORT.at(-1); row('level', 'Exactly your problem', 'Hard enough to sweat, not hard enough to cry.', gigs.map(e => ({ e, c: Math.abs(this.pool.rating(e.id, d).value - want) + (this.#song(e.id)?.plays ? .7 : 0) + jitter(e) * .8 })).sort((a, b) => a.c - b.c).map(x => x.e), e => `${this.pool.rating(e.id, d).value.toFixed(1)} out of 10 on ${d}`); }
    row('fresh', 'Fresh meat', 'You have never played these. They have no idea.', gigs.filter(e => !this.#song(e.id)?.plays).sort((a, b) => jitter(a) - jitter(b)), e => e.bpm ? `${Math.round(e.bpm)} bpm, never played` : 'Never played');
    row('quick', 'Three minutes of your time', 'In, out, no fingerprints.', gigs.filter(e => e.dur >= 60 && e.dur <= 190).sort((a, b) => jitter(b) - jitter(a)), e => `Only ${this.pool.card(e.id).length}`);
    row('old', 'They think you forgot', 'Songs you have not touched in a while.', known.filter(x => x.s.clears && now - x.s.last > 21 * 86400000).sort((a, b) => b.s.bestStars - a.s.bestStars || a.s.last - b.s.last).map(x => x.e), e => `Last played ${Math.round((now - this.#song(e.id).last) / 86400000)} days ago`);
    row('favourites', 'Favourites', 'Your words, not ours.', v.favourites.map(id => this.pool.get(id)), e => this.#song(e.id)?.clears ? `Finished ${plural(this.#song(e.id).clears, 'time')}` : 'Not played yet');
    row('long', 'Bring a sandwich', 'Long ones. You will need water.', all.filter(e => e.dur > 600).sort((a, b) => a.dur - b.dur), e => this.pool.card(e.id).length); return out;
  }
  /** One good song, no questions asked: never the last few, usually something new, at a level that fits. */
  surprise(seed = this.profile.now()) {
    const recent = new Set(this.profile.v.history.slice(0, 15).map(h => h.songId)), from = this.pool.gigs(12), form = playerForm(this.profile.v.history, settings.v.lastDifficulty) ?? .5; let best = null, bc = Infinity;
    for (const e of from) { const c = Math.abs(e.q - Math.min(.9, form)) * 2.5 + (recent.has(e.id) ? 6 : 0) + (this.#song(e.id)?.plays ? .5 : 0) - (this.profile.isFavourite(e.id) ? .6 : 0) + (hash(seed + e.id) % 1000) / 1000 * 3; if (c < bc) { bc = c; best = e; } } return best?.id ?? null;
  }
}

