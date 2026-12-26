import { Emitter } from '../core/events.js';
import { db } from '../core/db.js';
import { readLyrics } from '../vocals/chart/text/lrc.js';
import { SHEET, sheetOf, sheetOfLyrics } from './sheet.js';
export { SHEET, sheetOf, sheetOfLyrics, engrave } from './sheet.js';
/**
 * Keeps the words of every song. get() is quick and never makes a song wait; what is missing is worked out in the menus, one song at a time, the songs somebody
 * asked for first.   events: 'found' {songId, sheet}
 * @param {{library, finder?: {ready():Promise<boolean>, find(songId, {signal, tags}):Promise<object|null>}, store?}} o   finder: see finder.js
 */
export class Lyrics extends Emitter {
  #seen = new Map(); #want = []; #failed = new Set(); #stop = null;
  constructor({ library, finder = null, store = db }) { super(); this.library = library; this.finder = finder; this.store = store; }
  /** @returns {Promise<object|null>} Sheet; without lines when nobody sings; null = not known yet, and then it moves to the front of the queue */
  async get(songId, chart = null) {
    if (chart?.vocals) return sheetOf(chart.vocals); let s = this.#seen.get(songId); if (s) return s;
    s = (await this.store.get('kv', 'lyrics:' + songId).catch(() => null))?.sheet; if (s?.v !== SHEET) s = null; if (!s) { s = sheetOfLyrics((await this.#tags(songId))?.synced); if (s) this.#keep(songId, s); }
    if (s) this.#seen.set(songId, s); else this.want(songId); return s;
  }
  want(songId) { const q = this.#want, i = q.indexOf(songId); if (i >= 0) q.splice(i, 1); q.unshift(songId); q.length = Math.min(q.length, 40); }
  /** Somebody else has listened to this song: keep the words, so nobody has to listen twice. */
  learn(songId, vocals) { return this.#keep(songId, sheetOf(vocals), vocals); }
  /** What the file itself says about its words. */
  tags(songId) { return this.#tags(songId); }
  async #tags(songId) { try { return this.library.get(songId)?.kind === 'demo' ? null : await readLyrics(await this.library.getBlob(songId)); } catch { return null; } }
  #keep(songId, sheet, vocals) { this.#seen.set(songId, sheet); this.emit('found', { songId, sheet }); return this.store.put('kv', 'lyrics:' + songId, { sheet, ...(vocals && { vocals }) }).catch(e => console.warn('lyrics not stored', e)); }
  /** The whole part as it was heard, for whoever writes the singing chart: listening again would take a minute. */
  async vocals(songId) { return (await this.store.get('kv', 'lyrics:' + songId).catch(() => null))?.vocals ?? null; }

  /** Works out one song. @returns {Promise<string|null>} its id, null when there is nothing (more) to do or it was stopped */
  async next() {
    if (this.#stop || !this.finder || !await this.finder.ready()) return null; const id = await this.#pick(); if (!id) return null; const stop = this.#stop = new AbortController();
    try { const v = await this.finder.find(id, { signal: stop.signal, tags: await this.#tags(id) }); stop.signal.throwIfAborted(); this.#want = this.#want.filter(x => x !== id); await this.#keep(id, sheetOf(v), v); return id; }
    catch (e) { if (stop.signal.aborted) return null; this.#failed.add(id); console.warn('lyrics', id, e?.message || e); return id; } finally { this.#stop = null; }
  }
  /** True while somebody waits for the words of a song they played. */
  get asked() { return this.#want.some(id => !this.#failed.has(id)); }
  /** A song is about to start: the graphics card belongs to it. */
  stop() { this.#stop?.abort(); }
  async #pick() {
    const songs = this.library.songs, open = (m) => m && m.kind === 'file' && m.available !== false && !m.dupeOf && m.analyzed && !this.#failed.has(m.id) && !(m.duration > 720);
    for (const id of this.#want) if (open(songs.find(s => s.id === id))) return id; const have = this.have ??= new Set((await this.store.keys('kv').catch(() => [])).filter(k => String(k).startsWith('lyrics:')).map(k => k.slice(7))); for (const id of this.#seen.keys()) have.add(id);
    return songs.filter(m => open(m) && !have.has(m.id)).sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || (b.plays || 0) - (a.plays || 0))[0]?.id ?? null;
  }
  /** {have, left}: songs with an answer, and songs still waiting. */
  count() { const n = this.library.songs.filter(m => m.kind === 'file' && !m.dupeOf).length, have = new Set([...(this.have || []), ...this.#seen.keys()]).size; return { have, left: Math.max(0, n - have) }; }
}
