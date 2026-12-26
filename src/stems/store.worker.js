import { RATE, encodePart, decodeOpus, opusSupported } from './opus.js';
/**
 * Where separated songs live: IndexedDB, because a page on file:// has no OPFS. Two stores: `songs` (small records, read all at once for the
 * usage list and the eviction order) and `parts` (one record of Opus packets per instrument, so one instrument can be read alone).
 */
const DB = 'rogue-stems';
let dbp = null; const open = () => dbp ??= new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('songs', { keyPath: 'songId' }); r.result.createObjectStore('parts'); }; r.onsuccess = () => { r.result.onclose = r.result.onversionchange = () => { r.result.close(); dbp = null; }; res(r.result); }; r.onerror = () => { dbp = null; rej(r.error); }; });
const tx = async (mode, fn, durability = 'relaxed') => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(['songs', 'parts'], mode, { durability }); let out; t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out); t.onerror = t.onabort = () => rej(t.error || new Error('The browser refused to store the parts.')); out = fn(t.objectStore('songs'), t.objectStore('parts')); }); };
const songs = () => tx('readonly', (s) => s.getAll()), song = (id) => tx('readonly', (s) => s.get(id));
let limit = 12e9;

const ids = (rec) => Object.keys(rec.parts).filter(p => rec.parts[p]).map(p => rec.songId + '/' + p);
async function drop(songId) { const rec = await song(songId); if (rec) await tx('readwrite', (s, p) => { s.delete(songId); for (const k of ids(rec)) p.delete(k); }); }
/** Makes room for `need` more bytes. The least recently played songs go first; `keep` never does. */
async function evict(need, keep, cap = limit) { const all = (await songs()).filter(r => r.songId !== keep).sort((a, b) => a.lastPlayed - b.lastPlayed); let used = all.reduce((s, r) => s + r.bytes, 0); const gone = []; for (const r of all) { if (used + need <= cap) break; await drop(r.songId); used -= r.bytes; gone.push(r.songId); } return gone; }

/** encoded = {part: {bytes, sizes, preskip, channels, length} | null} */
async function commit({ songId, duration, separator, channels, info, encoded }) {
  const rec = { songId, sampleRate: RATE, duration, separator, channels, bytes: 0, lastPlayed: Date.now(), parts: {} }; for (const p in encoded) { const e = encoded[p]; rec.parts[p] = e ? { ...info[p], size: e.bytes.byteLength + e.sizes.byteLength } : null; rec.bytes += e ? rec.parts[p].size : 0; }
  if (rec.bytes > limit) throw Object.assign(new Error('One song is larger than the space allowed for parts.'), { name: 'QuotaExceededError' });
  await drop(songId); const gone = await evict(rec.bytes, songId);
  for (let k = 0; ; k++) try { await tx('readwrite', (s, p) => { s.put(rec); for (const n in encoded) if (encoded[n]) p.put(encoded[n], songId + '/' + n); }, 'strict'); break; } catch (e) { // the disk is fuller than the limit says: give up old songs, then give up
    const rest = (await songs()).reduce((s, r) => s + r.bytes, 0); if (e?.name !== 'QuotaExceededError' || k > 6 || !rest) throw e; gone.push(...await evict(rec.bytes, songId, Math.max(0, rest - rec.bytes))); }
  return { bytes: rec.bytes, evicted: gone };
}
async function get({ songId, parts, touch }) {
  const rec = await song(songId); if (!rec) return null; const want = Object.keys(rec.parts).filter(p => !parts || parts.includes(p)), out = {}, move = [];
  await Promise.all(want.map(async (p) => {
    if (!rec.parts[p]) { out[p] = null; return; } const e = await tx('readonly', (_, s) => s.get(songId + '/' + p)); if (!e) throw new Error('A stored part is missing.');
    const ch = await decodeOpus(e); while (ch.length < rec.channels) ch.push(ch[0].slice()); const { level, present } = rec.parts[p]; out[p] = { channels: ch, level, present }; move.push(...ch.map(c => c.buffer));
  }));
  if (touch) { rec.lastPlayed = Date.now(); await tx('readwrite', (s) => s.put(rec)); }
  return [{ songId, sampleRate: RATE, duration: rec.duration, separator: rec.separator ?? 0, parts: out }, move];
}
const incoming = new Map(); // songId/part → channels being copied over in pieces by the page
export const OPS = {
  has: async ({ songId }) => !!(await song(songId)),
  drop: ({ songId }) => drop(songId),
  usage: async () => { const all = await songs(); return { bytes: all.reduce((s, r) => s + r.bytes, 0), limit, songs: all.map(({ songId, bytes, lastPlayed, duration, separator = 0, parts }) => ({ songId, bytes, lastPlayed, duration, separator, parts: Object.keys(parts).filter(p => parts[p]) })).sort((a, b) => b.lastPlayed - a.lastPlayed) }; },
  limit: async ({ bytes }) => { limit = Math.max(0, bytes); const q = (await navigator.storage?.estimate?.().catch(() => null))?.quota; if (q) limit = Math.min(limit, q * .8); return { limit, evicted: await evict(0, null) }; },
  codec: opusSupported, commit, get,
  piece: ({ key, at, data, length }) => { let c = incoming.get(key); if (!c) incoming.set(key, c = data.map(() => new Float32Array(length))); data.forEach((d, i) => c[i].set(d, at)); },
  encode: async ({ key, part }) => { const c = incoming.get(key); incoming.delete(key); return encodePart(part, c); },
  forget: () => incoming.clear(),
};
if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = async ({ data: { id, op, arg } }) => {
  try { const r = await OPS[op](arg || {}), [ok, move] = op === 'get' && r ? r : [r, op === 'encode' ? [r.bytes.buffer, r.sizes.buffer] : []]; if (id) self.postMessage({ id, ok }, move); }
  catch (e) { if (id) self.postMessage({ id, err: e?.message || String(e), name: e?.name }); }
};
export default null;
