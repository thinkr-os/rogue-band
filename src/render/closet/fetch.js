/**
 * Whose clothes are sculpted next. Pure logic, so it can be tested without a window.
 *   want(job)     the newest wish. It is started at once while there is room; a wish that never got its turn is forgotten when the next one comes
 *   ahead(jobs)   what may be asked for next: one at a time, and only while nobody waits for anything and `calm()` says so
 * A job is { key, ... }. has(key): already there. load(job) → Promise. ready(job) is called for the newest wish only, bad(job, error) when that one failed.
 */
export class Fetch {
  constructor({ has, load, ready, bad = () => { }, most = 3, calm = () => true }) { Object.assign(this, { has, load, ready, bad, most, calm }); this.running = new Map(); this.wish = null; this.next = []; this.started = 0; }
  /** Is somebody waiting for something that is not there yet? */
  get waiting() { return this.wish !== null; }
  /** @returns true when it was there already */
  want(job) { this.wish = null; this.next = []; if (this.has(job.key)) { this.ready(job); return true; } this.wish = job; this.#pump(); return false; }
  ahead(jobs) { this.next = jobs.filter(j => !this.has(j.key)); }
  /** Call now and then (every frame will do). */
  tick() { if (this.wish || this.running.size || !this.next.length || !this.calm()) return; const j = this.next.shift(); if (!this.has(j.key)) this.#start(j); }
  stop() { this.wish = null; this.next = []; }
  #pump() { const w = this.wish; if (w && !this.running.has(w.key) && this.running.size < this.most) this.#start(w); }
  #start(job) {
    this.started++; const end = (error) => { this.running.delete(job.key); const w = this.wish; if (w && w.key === job.key) { this.wish = null; error ? this.bad(w, error) : this.ready(w); } this.#pump(); };
    const p = Promise.resolve().then(() => this.load(job)).then(() => end(null), end); this.running.set(job.key, p);
  }
}
