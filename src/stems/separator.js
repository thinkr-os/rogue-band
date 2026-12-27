import makeWorker from './separate.worker.js?worker';
import { PackError, abortError, hasPack, loadPack } from './packs.js';
import { sendAudio } from './send.js';
import { opusSupported } from './opus.js';
import { ALONE, CPU_PASS, LONGEST, MODEL, PASSES } from './recipe.js';
const netsOf = (passes) => [...new Set(passes.map(p => p.pack))].map(pack => ({ ...passes.find(p => p.pack === pack), want: [...new Set(passes.filter(p => p.pack === pack).flatMap(p => p.want))] })); // each net once, with everything any pass wants from it
const REST = 20000; // ms after the last song until the nets leave the GPU
/** Owns the separation worker: starts it for the first song, feeds it, throws it away after a rest, on abort and when the graphics device dies. */
export class Separator {
  #worker = null; #calls = new Map(); #id = 0; #turn = Promise.resolve(); #timer = 0; #engine = null; #progress = null; #held = false; #pace = 'full';
  cpuOnly = false; // tests: as if there were no graphics device
  async status() {
    const [all, runtime, weights] = await Promise.all([Promise.all(PASSES.map(p => hasPack(p.pack))).then(a => a.every(Boolean)), hasPack(CPU_PASS.pack), hasPack(CPU_PASS.weights)]);
    this.#engine ??= (async () => { try { const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }); return a && !a.info?.isFallbackAdapter && a.limits.maxComputeWorkgroupStorageSize >= 32768 ? 'webgpu' : null; } catch { return null; } })();
    const gpu = this.cpuOnly ? null : await this.#engine, engine = gpu || (runtime && typeof WebAssembly !== 'undefined' ? 'wasm' : null), passes = engine === 'wasm' ? [CPU_PASS] : all ? PASSES : ALONE; return { ok: weights && !!engine, reason: !weights ? 'pack-missing' : engine ? null : 'no-engine', engine, passes, model: passes === PASSES ? MODEL : 'htdemucs-6s' };
  }
  #start() {
    const w = this.#worker = makeWorker(), calls = this.#calls = new Map(); this.ready = null; w.onmessage = ({ data: m }) => { if (m.progress !== undefined) return this.#progress?.(m.progress); const c = calls.get(m.id); calls.delete(m.id); if (!c) return; if (m.err !== undefined) c.rej(Object.assign(new Error(m.err), { name: m.name || 'Error' })); else c.res(m.ok); };
    w.onerror = (e) => { e.preventDefault?.(); for (const c of calls.values()) c.rej(new Error(e.message || 'The separator stopped.')); calls.clear(); if (this.#worker === w) this.#worker = null; }; if (this.#held) w.postMessage({ op: 'hold', arg: true }); w.postMessage({ op: 'pace', arg: this.#pace });
  }
  #call(op, arg, move = []) { const id = ++this.#id, calls = this.#calls, w = this.#worker; return new Promise((res, rej) => { calls.set(id, { res, rej }); w.postMessage({ id, op, arg }, move); }); }
  /** Songs wait for each other. */
  run(song, o = {}) { if (o.signal?.aborted) return Promise.reject(abortError()); const turn = this.#turn.then(() => this.#one(song, o)); this.#turn = turn.catch(() => { }); return Promise.race([turn, aborted(o.signal)]); }
  async #one({ channels, sampleRate, songId }, { onProgress, signal, pace = 'full' }) {
    if (signal?.aborted) throw abortError(); const st = await this.status(); if (!st.ok) throw st.reason === 'pack-missing' ? new PackError('pack-missing', 'This needs Better Notes. You find it at the bottom of the main menu.') : Object.assign(new Error('This browser gives the page no graphics device to work with.'), { name: 'NoEngine' });
    const seconds = channels[0].length / sampleRate; if (seconds > LONGEST) throw new RangeError(`Songs longer than ${LONGEST / 60} minutes are not taken apart.`); clearTimeout(this.#timer); this.pace(pace); const stop = () => this.stop(); signal?.addEventListener('abort', stop); const tell = (p, phase) => onProgress?.(p, { phase });
    try {
      for (let attempt = 0; ; attempt++) try {
        if (!this.#worker) this.#start(); const w = this.#worker, encode = await opusSupported(); if (signal?.aborted) throw abortError(); const fresh = !this.ready;
        if (fresh && st.engine === 'wasm') { this.ready = (async () => { const load = (name, from) => loadPack(name, { signal, onProgress: (p) => tell(.05 * (from + p * .8), 'load') }), runtime = await load(CPU_PASS.pack, 0), weights = await load(CPU_PASS.weights, 1); if (this.#worker !== w) throw abortError(); await this.#call('cpu', { pass: CPU_PASS, runtime, weights }, [runtime, weights]); })(); this.first = this.ready; this.ready.catch(() => { }); }
        else if (fresh) { let first; this.first = new Promise(r => { first = r; }); this.ready = (async () => { const loaded = this.loaded = {}; this.passes = st.passes; await this.#call('open'); for (const [i, pass] of netsOf(st.passes).entries()) { const t = performance.now(), buffer = await loadPack(pass.pack, { signal, onProgress: (p) => { if (!i) tell(.05 * p * .8, 'load'); } }); if (this.#worker !== w) throw abortError(); const packMs = Math.round(performance.now() - t); loaded[pass.pack] = { packMs, ...await this.#call('net', { pass, buffer }, [buffer]) }; first(); } })(); this.ready.catch(() => { }); }
        await Promise.race([this.first, this.ready]); const from = fresh ? .05 : 0; // the other nets go on loading while the first one is at work
        await sendAudio(channels.slice(0, 2), (m, move) => w.postMessage({ op: 'piece', arg: { ...m, sampleRate } }, move), signal);
        this.#progress = (p) => tell(from + (1 - from) * p * .97, p < 1 ? 'separate' : 'finish'); const [{ stems, packed, stats }] = await Promise.all([this.#call('run', { encode, passes: st.engine === 'wasm' ? [CPU_PASS] : this.passes }), this.ready]); this.stats = { ...stats, loaded: this.loaded }; tell(1, 'finish'); return { stems: { songId, ...stems }, packed };
      } catch (e) { if (signal?.aborted) throw abortError(); this.stop(); if (e.name !== 'DeviceLost' || attempt) throw e.name === 'DeviceLost' ? Object.assign(new Error('The graphics device stopped twice while taking the song apart.'), { name: 'DeviceLost' }) : e; this.#engine = null; await new Promise(r => setTimeout(r, 500)); } // a driver reset or a crashed GPU process: once more from the start
    } finally { signal?.removeEventListener('abort', stop); this.#progress = null; clearTimeout(this.#timer); this.#timer = setTimeout(() => this.stop(), REST); }
  }
  /** How hard to work: 'quiet' beside the menus, 'full' for a waiting player. Works in the middle of a song too. */
  pace(p) { this.#pace = p; this.#worker?.postMessage({ op: 'pace', arg: p }); }
  /** Hold everything within one batch (under 15 ms) and go on later, without losing what is done. The nets stay in GPU memory. */
  hold(on) { this.#held = !!on; this.#worker?.postMessage({ op: 'hold', arg: !!on }); }
  debugCrash() { this.#worker?.postMessage({ op: 'crash' }); } // tests: as if the driver had reset
  /** Ends the worker and gives all memory back. The device is destroyed first, so nothing waits for garbage collection. */
  stop() { clearTimeout(this.#timer); const w = this.#worker; if (!w) return; this.#worker = null; this.ready = null; const calls = this.#calls; w.postMessage({ op: 'stop' }); setTimeout(() => w.terminate(), 60); for (const c of calls.values()) c.rej(abortError()); calls.clear(); }
}
const aborted = (signal) => new Promise((_, rej) => { if (signal) signal.addEventListener('abort', () => rej(abortError()), { once: true }); });
