import makeWorker from './library.worker.js?worker';
import { OPS } from './process.js';
const idle = () => new Promise(r => globalThis.requestIdleCallback ? requestIdleCallback(r, { timeout: 400 }) : setTimeout(r, 0));

/** One background worker plus a prioritised queue: visible songs first, everything stops while a song is playing. */
export class JobQueue {
  #w = null; #wait = new Map(); #n = 0; #q = new Map(); #running = 0; #paused = false; #prio = new Map(); #tick = 0;
  constructor({ parallel = 2, onIdle } = {}) { this.parallel = parallel; this.onIdle = onIdle; }
  get pending() { return this.#q.size + this.#running; }
  get paused() { return this.#paused; }
  /** Runs an op right away, outside the queue. Falls back to the main thread if the worker cannot start. */
  async run(op, job) {
    if (!makeWorker || this.dead) return OPS[op](job);
    if (!this.#w) { try { this.#w = makeWorker(); this.#w.onmessage = ({ data }) => { const p = this.#wait.get(data.n); this.#wait.delete(data.n); if (data.err) p?.rej(Object.assign(new Error(data.err.message), { name: data.err.name })); else p?.res(data.ok); }; this.#w.onerror = (e) => { e.preventDefault?.(); this.dead = true; const w = [...this.#wait.values()]; this.#wait.clear(); this.#w?.terminate(); this.#w = null; for (const p of w) OPS[p.op](p.job).then(p.res, p.rej); }; } catch { this.dead = true; return OPS[op](job); } }
    return new Promise((res, rej) => { const n = ++this.#n; this.#wait.set(n, { res, rej, op, job }); this.#w.postMessage({ n, op, job }); });
  }
  /** `make` runs when the job's turn comes, so nothing is opened early. Re-adding an id replaces it. */
  add(id, make) { this.#q.set(id, make); this.#pump(); }
  has(id) { return this.#q.has(id); }
  /** Moves these ids to the front, first one first. */
  prioritize(ids) { this.#tick++; ids.forEach((id, i) => this.#prio.set(id, this.#tick * 1e4 - i)); if (this.#prio.size > 4000) this.#prio.clear(); }
  pause(on = true) { this.#paused = on; if (!on) this.#pump(); }
  clear() { this.#q.clear(); }
  #next() { let best = null, bp = -Infinity; for (const id of this.#q.keys()) { const p = this.#prio.get(id) ?? 0; if (p > bp) { bp = p; best = id; if (!this.#prio.size) break; } } const make = this.#q.get(best); this.#q.delete(best); this.#prio.delete(best); return make; }
  #pump() { while (!this.#paused && this.#running < this.parallel && this.#q.size) { this.#running++; (async () => { await idle(); if (this.#paused || !this.#q.size) return; const make = this.#next(); try { await make(); } catch { } })().finally(() => { this.#running--; if (this.#q.size) this.#pump(); else if (!this.#running) this.onIdle?.(); }); } }
}
