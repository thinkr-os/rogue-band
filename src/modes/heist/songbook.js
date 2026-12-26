/**
 * Which songs may turn up in a Heist. The choice is kept as { only, ids }: `only: false` means everything except `ids`, `only: true` means nothing but
 * `ids`. So "everything off, then these forty" also keeps out whatever is added to the library next week.
 *
 * It wraps the shared SongPool and answers the same questions, so nothing that picks songs needs to know about it.
 */
export const FEW = 12, LEAST = 3;
export class Songbook {
  #pool; #get; #sig = ''; #all = null; #list = null; #keys = null;
  /** @param {object} pool SongPool @param {() => {only:boolean, ids:string[]}} get the choice, from the save */
  constructor(pool, get) { this.#pool = pool; this.#get = get; }
  #fresh() {
    const c = this.#get(), all = this.#pool.all, sig = `${c.only}:${c.ids.length}:${c.ids[0]}:${c.ids.at(-1)}`; if (all === this.#all && sig === this.#sig) return; this.#all = all; this.#sig = sig;
    // Copies of a song share a key: switching one off switches the recording off.
    this.#keys = new Set(c.ids.map(id => this.#pool.get(id)?.key ?? id)); this.#list = null;
  }
  /** Forget what was worked out: call after changing the choice. */
  reset() { this.#sig = ''; }
  has(id) { return this.#pool.has(id); }
  get(id) { return this.#pool.get(id); }
  meta(id) { return this.#pool.meta(id); }
  card(id, d) { return this.#pool.card(id, d); }
  rating(id, d) { return this.#pool.rating(id, d); }
  /** Every song, once. */
  get all() { return this.#pool.all; }
  /** Songs in the library, switched on or not. */
  get total() { return this.#pool.size; }
  allows(id) { this.#fresh(); const k = this.#pool.get(id)?.key ?? id; return this.#keys.has(k) === !!this.#get().only; }
  get size() { this.#fresh(); const only = !!this.#get().only; let n = 0; for (const e of this.#all) if (this.#keys.has(e.key) === only) n++; return n; }
  /** Songs a stop may offer. Hand-picked songs all count, short ones and skits too; otherwise the pool's usual idea of a good gig applies. */
  gigs(min = FEW) {
    this.#fresh(); if (this.#list) return this.#list; const c = this.#get(), on = e => this.#keys.has(e.key) === !!c.only;
    return this.#list = c.only ? this.#all.filter(on) : c.ids.length ? this.#pool.gigs(Math.min(min, 6), on) : this.#pool.gigs(min);
  }
  /** Songs that are switched on but would only be used if there were too few others: skits, very short or very long ones, the house band. */
  spare(id) { const e = this.#pool.get(id); if (!e || !this.allows(id)) return false; const l = this.gigs(); if (this.#usual?.list !== l) this.#usual = { list: l, keys: new Set(l.map(x => x.key)) }; return !this.#usual.keys.has(e.key); }
  #usual = null;
}
