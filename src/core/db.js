/** Tiny promise wrapper over IndexedDB. Stores: meta (SongMeta by id), charts (Chart by songId), handles (folder/file handles), files (imported ArrayBuffers), kv (anything). */
const STORES = ['meta', 'charts', 'handles', 'files', 'kv'];
let p;
const open = () => p ??= new Promise((res, rej) => { const r = indexedDB.open('guitar-villain', 1); r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }; r.onsuccess = () => res(r.result); r.onerror = () => { p = null; rej(r.error); }; });
const run = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode), rq = fn(t.objectStore(store)); t.oncomplete = () => res(rq?.result); t.onerror = t.onabort = () => rej(t.error); }); };
export const db = {
  /** True while the page is only waiting to be reloaded: what was just unpacked must not be written over by what is still in memory. */
  held: false,
  get: (store, key) => run(store, 'readonly', s => s.get(key)),
  put: async (store, key, val) => db.held ? undefined : run(store, 'readwrite', s => s.put(val, key)),
  del: (store, key) => run(store, 'readwrite', s => s.delete(key)),
  keys: (store) => run(store, 'readonly', s => s.getAllKeys()),
  all: (store) => run(store, 'readonly', s => s.getAll()),
  clear: (store) => run(store, 'readwrite', s => s.clear()),
};
