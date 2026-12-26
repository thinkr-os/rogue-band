import { hash } from '../core/rng.js';
import { db } from '../core/db.js';

/**
 * Crash-safe save slots. Writes alternate between two localStorage slots, each with a revision and a checksum, so a tab that dies
 * half way through a write (or a damaged slot) costs at most the last change. The newest text is mirrored to IndexedDB, which
 * survives when localStorage is full or was cleared.
 */
const pack = (rev, body, at) => `${JSON.stringify({ rev, at, len: body.length, sum: hash(body) })}\n${body}`;
export function unpack(text) {
  if (typeof text !== 'string') return null; const i = text.indexOf('\n'); if (i < 0) return null;
  try { const h = JSON.parse(text.slice(0, i)), body = text.slice(i + 1); if (h.len !== body.length || h.sum !== hash(body)) return null; return { rev: h.rev, at: h.at, body, data: JSON.parse(body) }; } catch { return null; }
}
const localOrNull = () => { try { const s = globalThis.localStorage; return s && typeof s.getItem === 'function' ? s : null; } catch { return null; } };

/** In-memory stand-in with the localStorage API, for tests and for browsers that block storage. */
export function memoryStorage(limit = Infinity) {
  const m = new Map();
  return { getItem: k => m.has(k) ? m.get(k) : null, removeItem: k => { m.delete(k); }, setItem: (k, v) => { let n = String(v).length; for (const [q, x] of m) if (q !== k) n += x.length; if (n > limit) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } m.set(k, String(v)); }, get size() { let n = 0; for (const x of m.values()) n += x.length; return n; }, map: m };
}

export class SaveStore {
  constructor({ key = 'gv.save', local = localOrNull(), backup = globalThis.indexedDB ? db : null } = {}) { this.key = key; this.local = local; this.backup = backup; this.rev = 0; this.failed = false; }
  #slots() { return ['a', 'b'].map(s => { let raw = null; try { raw = this.local?.getItem(`${this.key}.${s}`) ?? null; } catch { } return { slot: s, raw, ok: unpack(raw) }; }); }
  /** Newest intact slot. `damaged` is true when something was there but could not be read. */
  read() {
    const s = this.#slots(), ok = s.filter(x => x.ok).sort((x, y) => y.ok.rev - x.ok.rev)[0], damaged = s.some(x => x.raw && !x.ok);
    if (ok) this.rev = ok.ok.rev; return { data: ok?.ok.data ?? null, rev: ok?.ok.rev ?? 0, at: ok?.ok.at ?? 0, damaged };
  }
  /** Revision another tab may have written since we last looked. */
  peekRev() { let r = 0; for (const s of this.#slots()) if (s.ok) r = Math.max(r, s.ok.rev); return r; }
  write(data) {
    const rev = Math.max(this.rev, this.peekRev()) + 1, text = pack(rev, JSON.stringify(data), Date.now()), slot = rev % 2 ? 'a' : 'b'; this.rev = rev; let ok = false;
    try { this.local?.setItem(`${this.key}.${slot}`, text); ok = !!this.local; } catch { // out of room: one slot plus the IndexedDB mirror beats no save
      try { this.local.removeItem(`${this.key}.${slot === 'a' ? 'b' : 'a'}`); this.local.setItem(`${this.key}.${slot}`, text); ok = true; } catch { ok = false; }
    }
    this.failed = !ok; this.pending = this.backup ? this.backup.put('kv', this.key, text).then(() => true, () => false) : Promise.resolve(false);
    return ok;
  }
  async readBackup() { try { return unpack(await this.backup?.get('kv', this.key)); } catch { return null; } }
  /** Keep a copy that is never overwritten by normal saves (before a reset, an import, or when a newer build wrote the save). */
  stash(name, data) { const text = pack(this.rev, JSON.stringify(data), Date.now()); try { this.local?.setItem(`${this.key}.${name}`, text); } catch { } return this.backup?.put('kv', `${this.key}.${name}`, text).catch(() => { }); }
  async readStash(name) { let t = null; try { t = unpack(this.local?.getItem(`${this.key}.${name}`)); } catch { } if (t) return t; try { return unpack(await this.backup?.get('kv', `${this.key}.${name}`)); } catch { return null; } }
  clear() { for (const s of ['a', 'b']) try { this.local?.removeItem(`${this.key}.${s}`); } catch { } return this.backup?.del('kv', this.key).catch(() => { }); }
}
