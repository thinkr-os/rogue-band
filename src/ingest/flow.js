import { partSummary } from '../ui/band/parts.js';
import { Emitter } from '../core/events.js';
import { apartOf, choose, isStale, mixed, SOURCES, STAMP } from './rules.js';

/**
 * Takes a song of the library apart and writes everybody's notes: guitar and bass from their own sound, the drums, the voice. All of it on this PC, in the
 * menus, one song at a time, and every step is kept as soon as it is done, so a song that starts in between costs one step at most.
 * The chart from the whole mix stays inside the new one (`mixed`), so the way it was before is always one choice away.
 *
 * Events: 'step' {songId, progress 0..1, phase:'load'|'separate'|'notes'|'words'|'finish', done?:true}
 * @param {{library, stems, lyrics?, settings, write:{parts, vocals, drums}, versions:{parts, vocals, drums}, decode}} o   write: the three writers. decode: file → {channels, sampleRate}
 */
export class Ingest extends Emitter {
  /** {songId, progress, phase} while one is on the table. */ now = null;
  #failed = new Set(); #job = null; #ok = null; #okAt = 0; #turn = Promise.resolve();
  constructor({ library, stems, lyrics = null, settings, write, versions, decode, release = null }) { super(); Object.assign(this, { library, stems, lyrics, settings, write, versions, decode, release }); }
  /** Is there a separator, and something to run it on? Asked again now and then: packs may be added while the game is open. */
  async ready() { const t = Date.now(); if (this.#ok === null || (!this.#ok && t - this.#okAt > 30000)) { this.#okAt = t; this.#ok = await this.stems.available().catch(() => false); } return this.#ok; }
  /** A separator came or went: ask again at once. */
  recheck() { this.#ok = null; this.#failed.clear(); }
  /** What the guitar of this song follows: its own wish, else the house rule. */
  source(meta) { const s = meta?.guitarSource || this.settings.get('guitarSource'); return SOURCES.includes(s) ? s : 'auto'; }
  stale(meta) { return isStale(meta, this.versions); }

  /** The next song worth the work: played last first, then what a mode is about to offer, then favourites by plays. null = nothing left. */
  pick(wishes = [], { played = false } = {}) {
    const songs = this.library.songs, open = (m) => m && m.kind === 'file' && m.available !== false && !m.dupeOf && m.analyzed && !(m.duration > 720) && !this.#failed.has(m.id) && this.stale(m), best = songs.filter(m => m.lastPlayed && open(m)).sort((a, b) => b.lastPlayed - a.lastPlayed)[0]; if (best || played) return best?.id ?? null;
    for (const w of wishes) { const m = songs.find(s => s.id === (w?.id ?? w)); if (open(m)) return m.id; } return songs.filter(open).sort((a, b) => (b.plays || 0) - (a.plays || 0))[0]?.id ?? null;
  }
  /** One song in the background. @returns its id, or null when there was nothing to do or a song started */
  async next(wishes, o) { if (this.#job || !this.settings.get('separateInBackground') || !await this.ready()) return null; const id = this.pick(wishes, o); if (!id) return null; try { await this.run(id, { pace: 'quiet' }); return id; } catch (e) { if (e?.name === 'AbortError') return null; this.#failed.add(id); console.warn('taking apart', id, e?.message || e); return id; } }
  /** A song is about to start: the graphics card belongs to it. */
  stop() { this.#job?.abort(new DOMException('A song started.', 'AbortError')); this.release?.(); } // release: gives back graphics memory that was only kept in case another song came

  /** Everything this song still needs. A second call waits for the first. @returns {Promise<Chart>} */
  run(songId, o = {}) { if (o.pace === 'full') this.stop(); const p = this.#turn.then(() => this.#one(songId, o)); this.#turn = p.catch(() => { }); return p; }
  async #one(songId, { pace = 'full', force = false } = {}) {
    const job = this.#job = new AbortController(), { signal } = job, lib = this.library, V = this.versions, say = (phase, progress) => { this.now = { songId, progress, phase }; this.emit('step', this.now); };
    try {
      const meta = lib.get(songId); if (!meta) throw new Error('That song is no longer in your library.'); if (meta.kind !== 'file') throw new Error('This song brought its own notes. They stay as they are.'); let chart = await lib.getChart(songId); if (!chart) throw new Error('Nobody has listened to this song yet.');
      say('load', 0); const a = await this.decode(await lib.getAudio(songId)); signal.throwIfAborted(); let done = apartOf(chart), S = await this.stems.get(songId, undefined, { touch: false }).catch(() => null); signal.throwIfAborted();
      if (S && V.stems && S.separator !== V.stems) S = null; const anew = !!V.stems && done.stems !== V.stems; // separated by an older one: once more, and whatever was heard in it too
      if (!S) { S = await this.stems.separate({ ...a, songId }, { signal, pace, onProgress: (p, i) => say(i?.phase === 'load' ? 'load' : 'separate', .02 + .5 * p) }); await this.stems.put(S).catch(e => console.warn('parts not stored', e)); signal.throwIfAborted(); }
      const keep = async (next, stamp) => { signal.throwIfAborted(); done = { ...done, ...stamp }; chart = { ...next, apart: done }; await this.#store(chart, meta); };
      if (force || anew || done.parts !== V.parts || !chart.byStems) await keep(await this.#instruments(chart, S, signal, (p) => say('notes', .52 + .14 * p)), { parts: V.parts, source: this.source(meta), ...(anew && { vocals: done.vocals ? -1 : 0 }), ...(V.stems && { stems: V.stems }) });
      if (done.vocals !== V.vocals) { say('words', .66); const again = done.vocals === -1; const heard = await this.lyrics?.vocals(songId); await keep(!again && heard?.voices && (heard.v ?? V.vocals) === V.vocals ? { ...chart, vocals: heard } : await this.write.vocals(chart, { vocals: S.parts.vocals, mix: a.channels, sampleRate: S.sampleRate, tags: await this.lyrics?.tags?.(songId) }, { signal, pace, onProgress: ({ progress }) => say('words', .66 + .26 * progress) }), { vocals: V.vocals }); if (chart.vocals && (!heard || again)) this.lyrics?.learn?.(songId, chart.vocals); }
      if (done.drums !== V.drums) await keep(await this.write.drums(chart, a, { signal, onProgress: ({ progress }) => say('finish', .92 + .08 * progress) }), { drums: V.drums });
      this.#failed.delete(songId); this.emit('step', { songId, progress: 1, phase: 'finish', done: true }); return chart;
    } finally { if (this.#job === job) this.#job = null; this.now = null; }
  }
  /** Guitar and bass, once as the song asks for it and once from the instrument somebody insists on. */
  async #instruments(chart, S, signal, on) {
    const base = mixed(chart), auto = await this.write.parts({ stems: S, base }, { signal, onProgress: ({ progress }) => on(progress * .7) }), want = this.source(this.library.get(chart.songId)); let own = null;
    if (!['auto', 'classic'].includes(want)) own = await this.#only(want, S, base, signal); on(1); return choose(chart, { auto, own, want });
  }
  #only(want, S, base, signal) { return S.parts[want] ? this.write.parts({ stems: { ...S, parts: Object.fromEntries(Object.keys(S.parts).map(k => [k, k === want ? S.parts[k] : null])) }, base }, { signal }) : null; }

  /** The guitar of this song follows something else from now on. source: one of SOURCES, or null for the house rule. */
  async follow(songId, source) {
    const lib = this.library, meta = lib.get(songId), wish = () => lib.updateMeta(songId, { guitarSource: source || undefined }), chart = await lib.getChart(songId); if (!chart?.byStems) { await wish(); return chart; } const want = source || this.settings.get('guitarSource') || 'auto'; let own = null;
    if (!['auto', 'classic'].includes(want)) { const S = await this.stems.get(songId, [want], { touch: false }).catch(() => null); if (S?.parts?.[want]) own = await this.#only(want, S, mixed(chart)); else if (source) throw new Error('This song has no such part.'); } await wish(); // a house rule this song cannot follow: the best it has
    const next = { ...choose(chart, { auto: chart.byStems, own, want }), apart: { ...apartOf(chart), source: want } }; await this.#store(next, meta); return next;
  }
  /** Called when the house rule changes: a chart written for another one is put right before it is played. */
  async fresh(chart, meta) { const want = this.source(meta); return !chart?.byStems || (apartOf(chart).source || 'auto') === want ? chart : await this.follow(chart.songId, meta.guitarSource).catch(e => { console.warn('follow', e); return chart; }); }
  async #store(chart, meta) { await this.library.putChart(chart); await this.library.updateMeta(chart.songId, { rating: chart.rating, parts: { ...partSummary(chart), real: true }, apart: STAMP(apartOf(chart)) }); }

  /** The parts of a song for the sound engine, read one after the other so that six of them are never in memory twice. null when there are none. */
  async forPlaying(songId) { if (!await this.stems.has(songId).catch(() => false)) return null; const stems = this.stems; return (async function* () { for (const p of ['guitar', 'bass', 'drums', 'vocals', 'keys', 'other']) { const s = await stems.get(songId, [p]); if (!s) throw new Error('The parts of this song are gone.'); if (s.parts[p]) yield s; } })(); }
}
