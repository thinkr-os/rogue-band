import makeWorker from './get.worker.js?worker';
import { Emitter } from '../../core/events.js';
import { abortError, forgetPacks, packInfo } from '../packs.js';
import { BUNDLES, PACKS, bytesOf } from './catalogue.js';
import { forget, started } from './fetch.js';
import { removePack } from './shelf.js';
/**
 * "Better Notes": the extras a player can fetch with one button. The game is complete without them.
 * view(id) → {id, state: 'unknown'|'none'|'part'|'getting'|'have', got, total, phase, stored, bare, error: {code, message}|null, waiting, able}
 *   part: an earlier try stopped half way. stored: in this browser and removable; otherwise a packs folder beside the page brought it. bare: works, without the optional net. able: false = no graphics card for it.
 * Events: 'change' {id} at every step, 'have' {id} when one has become usable.
 */
export class Extras extends Emitter {
  #v = {}; #worker = null; #queue = []; #job = null; #held = false; #can = null;
  constructor({ make = makeWorker, info = packInfo } = {}) { super(); this.make = make; this.info = info; for (const id in BUNDLES) this.#v[id] = { id, state: 'unknown', got: 0, total: BUNDLES[id].packs.reduce((n, p) => n + bytesOf(p), 0), phase: '', stored: false, bare: false, error: null, waiting: false, able: undefined }; }
  view(id) { return this.#v[id]; }
  has(id) { return this.#v[id].state === 'have'; }
  #set(id, o) { Object.assign(this.#v[id], o); this.emit('change', { id }); }
  /** What is here already? */
  async look() {
    forgetPacks(); for (const [id, b] of Object.entries(BUNDLES)) {
      if (this.#job?.id === id || this.#v[id].waiting) continue; const infos = await Promise.all(b.packs.map(p => this.info(p))), have = b.packs.every((p, i) => infos[i] || b.optional.includes(p)); let got = 0;
      for (const [i, p] of b.packs.entries()) got += infos[i] ? bytesOf(p) : await started(PACKS[p]).catch(() => 0); this.#set(id, { state: have ? 'have' : got ? 'part' : 'none', got, stored: infos.some(x => x?.stored), bare: have && infos.some(x => !x), able: await this.can(id) });
    } return this;
  }
  /** Can this computer use it? The same limits the nets ask for. @returns {Promise<boolean>} */
  async can(id) { const a = await (this.#can ??= (async () => { try { const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); return a && !a.info?.isFallbackAdapter && a.limits.maxComputeWorkgroupStorageSize >= 32768 ? { words: a.features.has('shader-f16') && a.limits.maxStorageBufferBindingSize >= 7e8 } : null; } catch { return null; } })()); return !!a && (id !== 'words' || a.words); }

  /** Fetches a bundle, and first what it needs. Resolves when it is usable, also if somebody else already asked for it. Rejects with GetError or AbortError; what has come down stays for the next try. */
  async get(id) {
    for (const n of BUNDLES[id].needs) if (!this.has(n)) { this.#set(id, { waiting: true, error: null }); try { await this.get(n); if (!this.#v[id].waiting) throw abortError(); } finally { this.#set(id, { waiting: false }); } } if (this.has(id)) return;
    if (this.#job?.id === id) return this.#job.promise; const queued = this.#queue.find(q => q.id === id); if (queued) return queued.promise;
    navigator.storage?.persist?.().catch(() => { }); // ask the browser not to clear this when the disk gets tight
    const q = { id, dead: false }; q.promise = new Promise((res, rej) => { q.res = res; q.rej = rej; }); this.#queue.push(q); this.#set(id, { state: 'getting', phase: 'download', error: null }); this.#next(); return q.promise;
  }
  async #next() {
    if (this.#job || !this.#queue.length) return; const q = this.#job = this.#queue.shift(), { id } = q, b = BUNDLES[id]; let before = 0, err = null;
    try { for (const p of b.packs) { if (q.dead) throw abortError(); if (!await this.info(p)) try { await this.#fetch(p, (e) => this.#set(id, e.got !== undefined ? { got: before + e.got } : e)); forgetPacks(); } catch (e) { if (e.code !== 'gone' || !b.optional.includes(p)) throw e; console.warn('without', p, e.message); } before += bytesOf(p); } } catch (e) { err = e; }
    this.#worker?.terminate(); this.#worker = null; this.#job = null; if (!err || err.name === 'AbortError') this.#set(id, { error: null }); else this.#set(id, { error: { code: err.code || 'other', message: err.message } });
    await this.look(); if (err) q.rej(err); else { this.emit('have', { id }); q.res(); } this.#next();
  }
  #fetch(name, on) {
    return new Promise((res, rej) => { const w = this.#worker ??= this.make(); if (this.#held) w.postMessage({ op: 'hold', on: true }); w.onmessage = ({ data: m }) => { if (m.done) res(); else if (m.err !== undefined) rej(Object.assign(new Error(m.err), { name: m.name || 'Error', code: typeof m.code === 'string' ? m.code : undefined })); else on(m); }; w.onerror = (e) => { e.preventDefault?.(); rej(new Error(e.message || 'The download stopped.')); }; w.postMessage({ op: 'get', name, pack: PACKS[name] }); });
  }
  /** Stops a download. What has come down is kept. */
  stop(id) { if (this.#v[id].waiting) return this.#set(id, { waiting: false }); const i = this.#queue.findIndex(q => q.id === id); if (i >= 0) { const [q] = this.#queue.splice(i, 1); q.rej(abortError()); this.look(); return; } if (this.#job?.id === id) { this.#job.dead = true; this.#worker?.postMessage({ op: 'stop' }); } }
  /** During a song nothing is fetched or written; the download waits where it is. */
  hold(on) { if (this.#held === !!on) return; this.#held = !!on; this.#worker?.postMessage({ op: 'hold', on: this.#held }); }
  /** Gives the disk space back. Charts that were written with it stay. */
  async remove(id) { this.stop(id); for (const p of BUNDLES[id].packs) { await removePack(p); await forget(PACKS[p]); } await this.look(); this.emit('gone', { id }); }
}
export const createExtras = (o) => new Extras(o);
