/**
 * Keeps track of rendered sound. The samples themselves live on the audio thread; this is the ledger: what is there, who still needs it,
 * and what to let go when the shelf is full. The player's part of a riff is kept for repeats, backings are made fresh every time.
 */
export class Studio {
  #n = 0; #shelf = new Map(); bytes = 0; peak = 0; ms = []; made = 0; hits = 0;
  /** @param {{run:(job)=>Promise<object>, drop:(ids:number[])=>void, budget?:number}} o */
  constructor({ run, drop, budget = 56e6 }) { this.run = run; this.dropIds = drop; this.budget = budget; }
  /** @returns {{ids:number[], done:Promise, info:object|null, refs:number}} the same entry for the same key */
  get(key, job, { keep = false, ids = 1 } = {}) {
    const old = this.#shelf.get(key); if (old && !old.failed) { this.hits++; old.at = ++this.#n; return old; }
    const e = { key, ids: Array.from({ length: ids }, () => ++this.#n + 1000), refs: 0, keep, at: this.#n, info: null, bytes: 0, gone: false, failed: false }; this.#shelf.set(key, e);
    e.done = this.run({ ...job, id: e.ids[0], leadId: e.ids[1] }).then((r) => { e.info = r; this.made++; if (r.ms) { this.ms.push(r.ms); if (this.ms.length > 40) this.ms.shift(); } if (e.gone) { this.dropIds(e.ids); return e; } e.bytes = r.bytes || 0; this.bytes += e.bytes; this.peak = Math.max(this.peak, this.bytes); this.#tidy(); return e; }, (err) => { e.failed = true; this.#shelf.delete(key); throw err; }); e.done.catch(() => { }); return e;
  }
  hold(e) { e.refs++; e.at = ++this.#n; return e; }
  free(e) { if (--e.refs > 0) return; e.refs = 0; if (!e.keep) this.#toss(e); else this.#tidy(); }
  #toss(e) { if (this.#shelf.get(e.key) === e) this.#shelf.delete(e.key); if (e.gone) return; e.gone = true; if (e.info) { this.bytes -= e.bytes; this.dropIds(e.ids); } }
  #tidy() { if (this.bytes <= this.budget) return; const idle = [...this.#shelf.values()].filter(e => e.info && !e.refs && e.keep).sort((a, b) => a.at - b.at); for (const e of idle) { if (this.bytes <= this.budget) break; this.#toss(e); } }
  /** Nothing is playing any more: keep only what fits the shelf. */
  clear() { for (const e of [...this.#shelf.values()]) { e.refs = 0; if (!e.keep) this.#toss(e); } this.#tidy(); }
  empty() { for (const e of [...this.#shelf.values()]) this.#toss(e); }
}
