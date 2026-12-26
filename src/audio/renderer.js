import makeWorker from './synth/render.worker.js?worker';
import { SR } from './dsp/constants.js';
/** Renders synthesised audio in background workers and keeps the results. Needs no AudioContext, so it can start before the first click. */
export class Renderer {
  #jobs = new Map(); #queue = []; #cache = new Map(); #id = 0; #workers;
  constructor() { const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2)); this.#workers = Array.from({ length: n }, () => null); }
  /** @returns {Promise<AudioBuffer[]>} one buffer per variation. Lower `rank` renders earlier. */
  get(kind, arg, rank = 5) {
    const key = kind + ':' + (typeof arg === 'object' ? JSON.stringify(arg) : arg), hit = this.#cache.get(key); if (hit) { const j = this.#queue.find(q => q.key === key); if (j && rank < j.rank) { j.rank = rank; this.#queue.sort((a, b) => a.rank - b.rank); } return hit; }
    // crowd sounds share a bank of voices that lives in one worker
    const pinned = kind === 'sfx' && CROWD.has(arg) ? 0 : -1;
    const p = new Promise((res, rej) => { this.#queue.push({ key, id: ++this.#id, kind, arg, rank, pinned, res, rej }); this.#queue.sort((a, b) => a.rank - b.rank); }); this.#cache.set(key, p); queueMicrotask(() => this.#pump()); return p;
  }
  #pump() {
    for (let i = 0; i < this.#workers.length; i++) {
      if (this.#workers[i]?.busy) continue; const k = this.#queue.findIndex(q => q.pinned < 0 || q.pinned === i); if (k < 0) continue;
      const j = this.#queue.splice(k, 1)[0], w = this.#workers[i] ??= this.#spawn(); w.busy = true; this.#jobs.set(j.id, { ...j, w }); w.postMessage({ id: j.id, kind: j.kind, arg: j.arg });
    }
    // an idle worker still holds its heap; let go of the extras once everything is rendered
    if (!this.#queue.length && !this.#jobs.size) this.#workers.forEach((w, i) => { if (w) { w.terminate(); this.#workers[i] = null; } });
  }
  #spawn() {
    const w = makeWorker();
    w.onmessage = ({ data: { id, out, error } }) => { const j = this.#jobs.get(id); this.#jobs.delete(id); w.busy = false; if (error) { console.error('audio render', j.key, error); j.rej(new Error(error)); } else j.res(out.map(ch => { const b = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: SR }); ch.forEach((x, c) => b.copyToChannel(x, c)); return b; })); this.#pump(); };
    return w;
  }
}
const CROWD = new Set(['cheer', 'cheerSmall', 'boo', 'claps', 'hey', 'oh', 'gasp', 'whistle', 'shout', 'laugh']);
