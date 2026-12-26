export class Emitter {
  #m = new Map();
  on(type, fn) { let s = this.#m.get(type); if (!s) this.#m.set(type, s = new Set()); s.add(fn); return () => s.delete(fn); }
  once(type, fn) { const off = this.on(type, (e) => { off(); fn(e); }); return off; }
  off(type, fn) { this.#m.get(type)?.delete(fn); }
  /** Handlers registered under '*' receive (event, type). */
  emit(type, ev) { const s = this.#m.get(type); if (s) for (const f of [...s]) f(ev); const a = this.#m.get('*'); if (a) for (const f of [...a]) f(ev, type); }
  clear() { this.#m.clear(); }
}
