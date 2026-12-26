import { hash } from '../core/rng.js';
import { clamp } from '../core/math.js';
import { DIFFICULTIES } from '../core/types.js';

/**
 * What the modes know about the player's library: which songs suit a gig, and how hard each one is. Nothing here ever needs a song
 * to be analysed: ratings are estimated from what the rest of the library measured, and replaced by the real rating as it arrives.
 */
const PRIOR = { beginner: 1.2, easy: 2.4, medium: 4, hard: 6, expert: 7.8 };
const FILLER = /\b(skit|interlude|intermission|a ?cappella|acapella|commentary|voicemail|spoken word|binaural)\b/i, OPENER = /^(intro|outro|prelude)\b|\((intro|outro)\)/i;
const strip = (s) => (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
export const normArtist = (s) => { const a = strip(s).replace(/\s*(feat\.?|ft\.?|featuring|with|vs\.?|&|,|;|\/).*$/, '').replace(/^the /, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); return /^(unknown|various|unknown artist|various artists|va|track|)$/.test(a) ? '' : a; };
export const normTitle = (s) => strip(s).replace(/\s*[([](feat|ft|with|prod|explicit|official|lyrics?|album version|bonus|deluxe|clean|dirty|hq|audio|video|remaster)[^)\]]*[)\]]/g, '').replace(/ - copy.*$/, '').replace(/^\d{1,3}[ .\-_]+(?=\S)/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Same recording under two file names gives the same key (except when tags are missing entirely). */
export const songKey = (m) => `${normArtist(m.artist)}|${normTitle(m.title) || m.id}`;

export const TEMPO = [
  { id: 'slow', max: 88, name: 'Slow burn' }, { id: 'swagger', max: 112, name: 'Swagger' },
  { id: 'drive', max: 138, name: 'Drive' }, { id: 'frantic', max: Infinity, name: 'Frantic' },
];
export const tempoOf = (bpm) => bpm > 0 ? TEMPO.find(t => bpm < t.max) : null;
const SKULLS = [[1.5, 'A warm-up'], [3, 'Easy money'], [4.5, 'Fair fight'], [6, 'Tricky'], [7.5, 'Nasty'], [8.8, 'Brutal'], [Infinity, 'Finger surgery']];
export const ratingWord = (r) => SKULLS.find(([m]) => r < m)[1];
export const mmss = (s) => !(s > 0) ? '?:??' : s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Length in seconds, guessed from the file size when tags have not been read yet. 0 = no idea. */
const lengthOf = (m) => m.duration > 0 ? m.duration : m.size > 0 ? m.size * 8 / 256000 : 0;

export class SongPool {
  #sig = ''; #dirty = true; #entries = []; #by = new Map(); #mean = PRIOR; #artist = new Map(); #tiers = null;
  /** @param {{songs: import('../core/types.js').SongMeta[], on?:Function}} library */
  constructor(library) { this.library = library || { songs: [] }; this.library.on?.('change', () => { this.#dirty = true; }); }

  #refresh() {
    const songs = this.library.songs || []; let an = 0; for (const s of songs) if (s.analyzed) an++;
    const sig = songs.length + ':' + an; if (!this.#dirty && sig === this.#sig) return; this.#dirty = false; this.#sig = sig; this.#tiers = null;
    // What this library actually measured, pulled toward the prior while there is little data.
    const sum = {}, cnt = {}; for (const s of songs) if (s.analyzed && s.rating) for (const d of DIFFICULTIES) if (s.rating[d] >= 0) { sum[d] = (sum[d] || 0) + s.rating[d]; cnt[d] = (cnt[d] || 0) + 1; }
    this.#mean = Object.fromEntries(DIFFICULTIES.map(d => [d, ((sum[d] || 0) + PRIOR[d] * 6) / ((cnt[d] || 0) + 6)]));
    const byArtist = new Map(); for (const s of songs) { if (!s.analyzed || !s.rating) continue; const a = normArtist(s.artist); if (!a) continue; const o = byArtist.get(a) || { n: 0, d: 0 }; o.n++; o.d += this.#offset(s); byArtist.set(a, o); }
    this.#artist = new Map([...byArtist].map(([a, o]) => [a, o.d / (o.n + 2)]));
    const seen = new Map(), list = [];
    for (const m of songs) {
      const key = songKey(m), dup = seen.get(key);
      const e = { id: m.id, meta: m, key, artist: normArtist(m.artist) || 'song:' + m.id, bpm: m.bpm || 0, tempo: tempoOf(m.bpm)?.id || null, dur: lengthOf(m), demo: m.kind === 'demo', filler: FILLER.test(m.title || '') || (OPENER.test(m.title || '') && lengthOf(m) < 100), measured: !!(m.analyzed && m.rating), hard: 0, q: .5 };
      e.hard = e.measured ? this.#offset(m) : this.#guess(m, e.artist);
      if (dup) { this.#by.set(m.id, e); if (dup.measured || !e.measured) continue; list[list.indexOf(dup)] = e; seen.set(key, e); continue; } // copies count once
      seen.set(key, e); list.push(e);
    }
    list.sort((a, b) => a.hard - b.hard || (a.id < b.id ? -1 : 1)); list.forEach((e, i) => { e.q = list.length > 1 ? i / (list.length - 1) : .5; });
    this.#entries = list; const by = new Map(); for (const m of songs) by.set(m.id, null); for (const e of list) by.set(e.id, e); for (const [id, e] of this.#by) if (by.has(id) && !by.get(id)) by.set(id, e);
    for (const m of songs) if (!by.get(m.id)) by.set(m.id, seen.get(songKey(m)));
    this.#by = by;
  }
  /** Mean distance from this library's average, over the difficulties people actually play. */
  #offset(m) { let s = 0, n = 0; for (const d of ['easy', 'medium', 'hard', 'expert']) if (m.rating?.[d] >= 0) { s += m.rating[d] - this.#mean[d]; n++; } return n ? s / n : 0; }
  #guess(m, artist) { return (this.#artist.get(artist) || 0) + (m.bpm ? clamp((m.bpm - 110) / 60, -1, 1) * .5 : 0) + ((hash('r' + m.id) % 1000) / 1000 - .5) * 1.6; }

  /** Every distinct song. */
  get all() { this.#refresh(); return this.#entries; }
  get size() { return this.all.length; }
  get(id) { this.#refresh(); return this.#by.get(id) || null; }
  has(id) { this.#refresh(); return this.#by.has(id); }
  meta(id) { return (this.library.songs || []).find(s => s.id === id) || null; }
  /** { value 0..10, measured }: the real rating when known, else the best guess. */
  rating(id, difficulty) {
    const e = this.get(id); if (!e) return { value: PRIOR[difficulty] ?? 4, measured: false }; const r = e.meta.analyzed ? e.meta.rating?.[difficulty] : undefined;
    return r >= 0 ? { value: r, measured: true } : { value: clamp(this.#mean[difficulty] + e.hard, .3, 10), measured: false };
  }
  /**
   * Songs that make a good gig. Rules loosen step by step until at least `min` songs qualify, so a tiny or odd library still fills a poster:
   * `ok` leaves out songs before they are counted.
   * 75 s to 8 min and no skits → 40 s to 12 min → anything at all. Demo songs only step in when the player's own library is too small.
   */
  gigs(min = 12, ok = null) {
    this.#refresh();
    this.#tiers ??= [
      e => !e.filler && (!e.dur || (e.dur >= 75 && e.dur <= 480)), e => !e.dur || (e.dur >= 40 && e.dur <= 720), () => true,
    ].flatMap(f => [e => !e.demo && f(e), f]).map(f => this.#entries.filter(f));
    const t = this.#tiers, own = t[0].length ? [t[0], t[2], t[1], t[3], t[4], t[5]] : [t[1], t[3], t[5], t[2], t[4]];
    const lists = ok ? own.map(x => x.filter(ok)) : own; return lists.find(x => x.length >= min) || lists.reduce((a, b) => b.length > a.length ? b : a, []);
  }
  /** Right length for a stage show? Used to re-book a gig once the real length is known. */
  fits(id) { const e = this.get(id); return !!e && (!e.dur || e.dur <= 720); }

  /**
   * Greedy booking: for each slot take the song closest to the wanted hardness, paying for repeated songs, repeated artists and same-tempo neighbours.
   * @param {{ slots:{q:number, prefer?:(e)=>number, ok?:(e)=>boolean}[], rng:Function, used?:Map<string,number>, usedArtists?:Map<string,number>, taken?:string[], from?:object[], spread?:number }} o
   * @returns {(object|null)[]} pool entries, one per slot
   */
  book({ slots, rng, used = new Map(), usedArtists = new Map(), taken = [], from = this.gigs(Math.max(12, slots.length)), spread = 1.5 }) {
    if (!from.length) return slots.map(() => null);
    const n = from.length, here = new Set(taken), artists = new Map(), out = []; let prev = taken.length ? this.get(taken.at(-1)) : null; for (const id of taken) { const e = this.get(id); if (e) artists.set(e.artist, 1); }
    for (const s of slots) {
      let best = null, bc = Infinity;
      for (let i = 0; i < n; i++) {
        const e = from[i], q = n > 1 ? i / (n - 1) : .5;
        let c = Math.abs(q - s.q) * 20 + (here.has(e.id) ? 60 : 0) + (used.get(e.id) || 0) * 14 + (artists.get(e.artist) || 0) * 4 + Math.min(4, usedArtists.get(e.artist) || 0) * .7;
        if (c - 6 > bc) continue;
        if (prev && e.bpm && prev.bpm && Math.abs(e.bpm - prev.bpm) < 8) c += 1.2; if (prev && e.id === prev.id) c += 8;
        if (s.ok && !s.ok(e)) c += 30; if (s.prefer) c -= s.prefer(e); c += rng() * spread;
        if (c < bc) { bc = c; best = e; }
      }
      out.push(best); here.add(best.id); used.set(best.id, (used.get(best.id) || 0) + 1); artists.set(best.artist, (artists.get(best.artist) || 0) + 1); usedArtists.set(best.artist, (usedArtists.get(best.artist) || 0) + 1); prev = best;
    }
    return out;
  }

  /** Everything the UI needs to print one song on a poster. */
  card(id, difficulty = 'medium') {
    const m = this.meta(id), e = this.get(id); if (!m) return { id, title: 'Missing song', artist: 'No longer in your library', missing: true, duration: 0, length: '?:??', rating: 0, ratingText: '', measured: false, tempo: '', bpm: 0, artUrl: null };
    const r = this.rating(id, difficulty), t = tempoOf(m.bpm);
    return { id, title: m.title || 'Untitled', artist: m.artist || 'Unknown artist', album: m.album || '', artUrl: m.artUrl || null, missing: false, duration: e?.dur || 0, length: m.duration > 0 ? mmss(m.duration) : e?.dur ? '~' + mmss(e.dur) : '?:??', bpm: m.bpm || 0, tempo: t?.name || '', rating: +r.value.toFixed(1), measured: r.measured, ratingText: ratingWord(r.value) + (r.measured ? '' : ' (guess)'), demo: m.kind === 'demo' };
  }
}
const pools = new WeakMap();
/** One shared pool per library, so career, heist and recommendations agree on ratings. */
export function poolFor(library) { if (!library) return new SongPool({ songs: [] }); let p = pools.get(library); if (!p) pools.set(library, p = new SongPool(library)); return p; }
