import makeStore from './store.worker.js?worker';
import { Emitter } from '../core/events.js';
import { settings as globalSettings } from '../core/settings.js';
import { sendAudio } from './send.js';
import { Separator } from './separator.js';
import { SEPARATOR } from './recipe.js';
export { loadPack, hasPack, packInfo, setPackBase, PackError } from './packs.js';
export { PARTS } from './parts.js';
export { sendAudio } from './send.js';
export { SEPARATOR } from './recipe.js';
/**
 * @typedef {{channels: Float32Array[], level: number, present: number}} Part   as many channels as the mix. level = RMS 0..1. present = 0..1, how sure we are that the instrument plays in this song at all
 * @typedef {{songId: string, sampleRate: number, duration: number, separator: number, parts: Object<'guitar'|'bass'|'drums'|'vocals'|'keys'|'other', Part|null>}} Stems   the parts add up to the mix, sample for sample. null = the song has no such part. separator = the SEPARATOR that made them, 0 = before there was a number
 */
const LIMIT = 12e9;

/** Takes songs apart, keeps the parts. Everything heavy happens in workers. */
export class StemsService extends Emitter {
  #store = null; #calls = new Map(); #id = 0; #packed = new WeakMap(); #limit;
  constructor({ settings = globalSettings } = {}) { super(); this.settings = settings; const gb = +settings?.v?.stemsLimitGB; this.#limit = gb > 0 ? gb * 1e9 : LIMIT; this.separator = new Separator(); }
  #worker() {
    if (this.#store) return this.#store; const w = this.#store = makeStore();
    w.onmessage = ({ data: m }) => { const c = this.#calls.get(m.id); this.#calls.delete(m.id); if (!c) return; if (m.err !== undefined) c.rej(Object.assign(new Error(m.err), { name: m.name || 'Error' })); else c.res(m.ok); };
    w.onerror = (e) => { for (const c of this.#calls.values()) c.rej(new Error(e.message || 'The parts store stopped.')); this.#calls.clear(); w.terminate(); this.#store = null; };
    this.#call('limit', { bytes: this.#limit }).catch(() => { }); return w;
  }
  #call(op, arg, move = []) { const id = ++this.#id, w = this.#worker(); return new Promise((res, rej) => { this.#calls.set(id, { res, rej }); w.postMessage({ id, op, arg }, move); }); }

  /** Can separate() run here and now? @returns {Promise<boolean>} */
  async available() { return (await this.status()).ok; }
  /** {ok, reason: null|'pack-missing'|'no-engine', engine: 'webgpu'|'wasm'|null, model} */
  status() { return this.separator.status(); }

  /**
   * Takes a song apart. Not stored yet: call put(). One song at a time; a second call waits for the first.
   * Aborting stops within 100 ms (the worker and its GPU memory go at once) and rejects with AbortError.
   * @param {{channels: Float32Array[], sampleRate: number, songId: string}} song  the mix. Copied, not taken
   * @param {{onProgress?: (p:number, info:{phase:'load'|'separate'|'finish'})=>void, signal?: AbortSignal, pace?: 'quiet'|'full'}} [o]  pace: 'quiet' leaves the GPU to the menus, 'full' for a song somebody waits for
   * @returns {Promise<Stems>}  rejects with PackError 'pack-missing' when the separator is not installed
   */
  async separate(song, o = {}) {
    const { stems, packed } = await this.separator.run(song, o); if (packed) this.#packed.set(stems, packed); stems.separator = SEPARATOR; return stems;
  }

  /** Wait: the GPU goes quiet within one batch (under 15 ms), nothing is lost, the nets stay loaded. For a song that starts while another one is being taken apart in the background. */
  hold(on = true) { this.separator.hold(on); }
  /** 'quiet' | 'full', also in the middle of a song. */
  pace(p) { this.separator.pace(p); }

  /** Compress and keep. Stems from separate() are already compressed by then, so this is quick. @returns {Promise<number>} bytes used */
  async put(stems) {
    let encoded = this.#packed.get(stems); const info = {}; for (const p in stems.parts) if (stems.parts[p]) info[p] = { level: stems.parts[p].level, present: stems.parts[p].present };
    const channels = Object.values(stems.parts).find(Boolean)?.channels.length || 2;
    if (!encoded) {
      encoded = {}; if (stems.sampleRate !== 48000) throw new Error('Parts are stored at 48 kHz.'); if (!await this.#call('codec')) throw new Error('This browser cannot compress audio.');
      for (const p in stems.parts) { const part = stems.parts[p]; if (!part) { encoded[p] = null; continue; } const key = `${++this.#id}/${p}`, w = this.#worker(); await sendAudio(part.channels, (m, move) => w.postMessage({ op: 'piece', arg: { key, ...m } }, move)); encoded[p] = await this.#call('encode', { key, part: p }); }
    }
    this.#packed.delete(stems); const move = Object.values(encoded).filter(Boolean).flatMap(e => [e.bytes.buffer, e.sizes.buffer]);
    const { bytes, evicted } = await this.#call('commit', { songId: stems.songId, duration: stems.duration, separator: stems.separator ?? 0, channels, info, encoded }, move); this.emit('change', { songId: stems.songId, evicted }); return bytes;
  }
  /**
   * Stored parts, decoded, lined up with the mix to the sample. @param {string[]} [parts] only these: faster, less memory  @returns {Promise<Stems|null>}
   * touch: false = do not count this as playing the song (eviction order).
   */
  get(songId, parts, { touch = true } = {}) { return this.#call('get', { songId, parts, touch }); }
  has(songId) { return this.#call('has', { songId }); }
  async drop(songId) { await this.#call('drop', { songId }); this.emit('change', { songId, evicted: [songId] }); }
  /** {bytes, limit, songs: [{songId, bytes, lastPlayed, duration, separator, parts}]}, most recently played first */
  usage() { return this.#call('usage'); }
  /** Songs that no longer fit go at once, least recently played first. Remembered in settings.stemsLimitGB. */
  async setLimit(bytes) { this.#limit = bytes; this.settings?.set?.('stemsLimitGB', bytes / 1e9); const { limit, evicted } = await this.#call('limit', { bytes }); if (evicted.length) this.emit('change', { evicted }); return limit; }
  /** Frees the model, the GPU and the workers now. Everything starts again by itself when needed. */
  rest() { this.separator.stop(); if (this.#store && !this.#calls.size) { this.#store.terminate(); this.#store = null; } }
}
/** @returns {StemsService} */
export const createStems = (o) => new StemsService(o);
