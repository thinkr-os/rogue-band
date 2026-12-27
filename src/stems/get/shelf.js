/**
 * Where fetched packs live: IndexedDB, because a page on file:// has neither a folder it may write to nor OPFS. `packs`: one small record each, written last, so a
 * pack is there completely or not at all. `data`: its bytes. `raw`: what has come down of an original, so a broken download goes on where it stopped. Workers and page.
 */
export const BLOCK = 4 << 20;
let dbp = null; const open = () => dbp ??= new Promise((res, rej) => { const r = indexedDB.open('rogue-packs', 1); r.onupgradeneeded = () => { for (const s of ['packs', 'data', 'raw']) r.result.createObjectStore(s); }; r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { r.result.close(); dbp = null; }; res(r.result); }; r.onerror = () => { dbp = null; rej(r.error); }; });
const run = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q?.result); t.onerror = t.onabort = () => rej(t.error || new DOMException('The browser stopped writing.', 'AbortError')); }); };
export const get = (store, key) => run(store, 'readonly', s => s.get(key));
export const put = (store, key, value) => run(store, 'readwrite', s => s.put(value, key));
/** Everything whose key begins with name + '/'. */
const all = (name) => IDBKeyRange.bound(name + '/', name + '0', false, true); // '0' is the character after '/'
export const drop = (store, name) => run(store, 'readwrite', s => s.delete(all(name)));
export const count = (store, name) => run(store, 'readonly', s => s.count(all(name)));
export const key = (name, i) => `${name}/${i}`;
/** {name: info} of every pack that is complete. */
export async function shelf() { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('packs', 'readonly'), s = t.objectStore('packs'), k = s.getAllKeys(), v = s.getAll(); t.oncomplete = () => res(Object.fromEntries(k.result.map((n, i) => [n, v.result[i]]))); t.onerror = () => rej(t.error); }); }
/** One pack as a single buffer. */
export async function readPack(name, { bytes, files }, onPart) { const out = new Uint8Array(bytes); let at = 0; for (let i = 0; i < files; i++) { const b = await get('data', key(name, i)); if (!b || at + b.byteLength > bytes) throw new Error('part ' + i + ' is missing'); out.set(new Uint8Array(b), at); at += b.byteLength; onPart?.((i + 1) / files); } if (at !== bytes) throw new Error('too short'); return out.buffer; }
/** The record goes first: from then on nobody opens it. */
export async function removePack(name) { await run('packs', 'readwrite', s => s.delete(name)); await drop('data', name); }
