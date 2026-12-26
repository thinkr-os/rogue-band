import { db } from '../core/db.js';
/**
 * Persistence for the library. Same database as core/db.js, plus what a big library needs: many writes in one transaction and
 * key-range reads. Falls back to memory when IndexedDB is unavailable (private windows, Node tests).
 */
export function createStore() {
  if (!globalThis.indexedDB) return memoryStore();
  let conn = null;
  const open = () => conn ??= (async () => {
    await db.keys('kv'); // makes sure core/db.js has created the schema first
    return new Promise((res, rej) => { const r = indexedDB.open('guitar-villain'); r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); conn = null; }; r.result.onclose = () => { conn = null; }; res(r.result); }; r.onerror = () => { conn = null; rej(r.error); }; });
  })();
  const tx = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode, { durability: 'relaxed' }), out = fn(t.objectStore(store)); t.oncomplete = () => res(typeof out === 'function' ? out() : out?.result); t.onerror = t.onabort = () => rej(t.error || new Error('storage failed')); }); };
  const range = (p) => p ? IDBKeyRange.bound(p, p + '\uffff') : null;
  return {
    persistent: true,
    get: (s, k) => tx(s, 'readonly', o => o.get(k)), put: (s, k, v) => tx(s, 'readwrite', o => o.put(v, k)), del: (s, k) => tx(s, 'readwrite', o => o.delete(k)),
    putMany: (s, entries) => entries.length ? tx(s, 'readwrite', o => { for (const [k, v] of entries) o.put(v, k); }) : Promise.resolve(),
    delMany: (s, keys) => keys.length ? tx(s, 'readwrite', o => { for (const k of keys) o.delete(k); }) : Promise.resolve(),
    entries: (s, prefix) => tx(s, 'readonly', o => { const k = o.getAllKeys(range(prefix)), v = o.getAll(range(prefix)); return () => k.result.map((key, i) => [key, v.result[i]]); }),
    keys: (s, prefix) => tx(s, 'readonly', o => o.getAllKeys(range(prefix)))
  };
}
function memoryStore() {
  const m = new Map(), of = (s) => m.get(s) || m.set(s, new Map()).get(s), P = Promise.resolve.bind(Promise), sel = (s, p) => [...of(s)].filter(([k]) => !p || String(k).startsWith(p));
  return { persistent: false, get: (s, k) => P(of(s).get(k)), put: (s, k, v) => P(void of(s).set(k, v)), del: (s, k) => P(void of(s).delete(k)), putMany: (s, e) => P(e.forEach(([k, v]) => of(s).set(k, v))), delMany: (s, ks) => P(ks.forEach(k => of(s).delete(k))), entries: (s, p) => P(sel(s, p)), keys: (s, p) => P(sel(s, p).map(e => e[0])) };
}
