/**
 * Everything the game knows, in one file, for another computer: songs (the sound only of those dropped in one by one), charts, scores, unlocks, options. The music itself is not in it: a song is
 * recognised by folder, file name and size, so the same music folder on the other computer finds its charts again.
 *   packSuitcase({ onProgress }) → Blob            openSuitcase(blob, { onProgress }) → { songs, charts }, then reload the page
 * The file: 'RBSC1\n', then records, each a length (4 bytes) and that many bytes of gzipped JSON [store, key, value]. Read one at a time, so a big library does not fill the memory.
 */
import { db as realDb } from './db.js';
const MAGIC = 'RBSC1\n', STORES = ['meta', 'charts', 'files', 'kv'], OURS = /^(gv|rb)\./, STAYS = /^(gv\.tier|rb\.perf)/; // how fast a graphics card is does not travel
/** Options that belong to the machine, its screen, its cables and its microphones. */
export const LOCAL_SETTINGS = ['deviceMaps', 'audioOffsetMs', 'videoOffsetMs', 'drumOffsetMs', 'drumCamera', 'drumFit', 'drumCheck', 'micMemory', 'quality', 'renderScale'];
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, bytes = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const VIEWS = { Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array, Uint8ClampedArray };
export async function freeze(v) {
  if (typeof v === 'number' && !Number.isFinite(v)) return { $: 'n', v: String(v) }; if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v; if (v instanceof Blob) return { $: 'Blob', type: v.type, v: b64(new Uint8Array(await v.arrayBuffer())) };
  if (v instanceof ArrayBuffer) return { $: 'ArrayBuffer', v: b64(new Uint8Array(v)) }; if (ArrayBuffer.isView(v)) return { $: v.constructor.name, v: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) }; if (v instanceof Date) return { $: 'Date', v: +v }; if (v instanceof Map) return { $: 'Map', v: await freeze([...v]) }; if (v instanceof Set) return { $: 'Set', v: await freeze([...v]) };
  if (Array.isArray(v)) { const o = new Array(v.length); for (let i = 0; i < v.length; i++) o[i] = v[i] !== null && typeof v[i] === 'object' || typeof v[i] === 'number' ? await freezeIn(v[i]) : v[i]; return o; }
  if (typeof FileSystemHandle !== 'undefined' && v instanceof FileSystemHandle) return null; const o = {}; for (const k in v) o[k] = await freezeIn(v[k]); return '$' in v ? { $: 'esc', v: o } : o;
}
const freezeIn = (v) => typeof v === 'number' && Number.isFinite(v) || typeof v === 'string' || typeof v === 'boolean' || v == null ? v : freeze(v); // no promise for every single number of a chart
export function thaw(v) {
  if (v === null || typeof v !== 'object') return v; if (Array.isArray(v)) return v.map(thaw); const plain = (x) => { const o = {}; for (const k in x) o[k] = thaw(x[k]); return o; }; if (!('$' in v)) return plain(v);
  switch (v.$) { case 'n': return Number(v.v); case 'esc': return plain(v.v); case 'Blob': return new Blob([bytes(v.v)], { type: v.type }); case 'ArrayBuffer': return bytes(v.v).buffer; case 'Date': return new Date(v.v); case 'Map': return new Map(thaw(v.v)); case 'Set': return new Set(thaw(v.v)); }
  const T = VIEWS[v.$]; if (!T) throw new Error('This file was packed by a newer version of the game.'); return new T(bytes(v.v).buffer);
}
const squeeze = async (b, How, how) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new How(how))).arrayBuffer());
const record = async (r) => { const z = await squeeze(JSON.stringify(r), CompressionStream, 'gzip'), n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, z.length); return new Blob([n, z]); };

export async function packSuitcase({ db = realDb, local = globalThis.localStorage, onProgress = () => { }, sound = true } = {}) {
  const parts = [MAGIC], all = []; for (const s of STORES) for (const k of await db.keys(s)) if (sound || !(s === 'files' && String(k).startsWith('audio:'))) all.push([s, k]);
  for (const [i, [s, k]] of all.entries()) { parts.push(await record([s, k, await freeze(await db.get(s, k))])); if (i % 20 === 0) onProgress(i / all.length); }
  for (let i = 0; i < local.length; i++) { const k = local.key(i); if (OURS.test(k) && !STAYS.test(k)) parts.push(await record(['local', k, local.getItem(k)])); } parts.push(await record(['end', all.length, null])); onProgress(1); return new Blob(parts, { type: 'application/octet-stream' });
}
export async function openSuitcase(blob, { db = realDb, local = globalThis.localStorage, onProgress = () => { } } = {}) {
  if (await blob.slice(0, MAGIC.length).text() !== MAGIC) throw new Error('That is not a file this game has packed.'); const out = { songs: 0, charts: 0 }, late = [];
  const read = async (at) => { if (at + 4 > blob.size) throw new Error('The file is cut off. Copy it again.'); const n = new DataView(await blob.slice(at, at + 4).arrayBuffer()).getUint32(0); if (at + 4 + n > blob.size) throw new Error('The file is cut off. Copy it again.'); return [n, at + 4]; };
  let at = MAGIC.length, done = false; while (at < blob.size) { const [n, from] = await read(at); at = from + n; if (at === blob.size) done = JSON.parse(new TextDecoder().decode(await squeeze(blob.slice(from, at), DecompressionStream, 'gzip')))[0] === 'end'; } if (!done) throw new Error('The file is cut off. Copy it again.'); // looked at to the end before anything is changed
  for (at = MAGIC.length; at < blob.size;) {
    const [n, from] = await read(at), [s, k, v] = JSON.parse(new TextDecoder().decode(await squeeze(blob.slice(from, from + n), DecompressionStream, 'gzip'))); at = from + n; onProgress(at / blob.size);
    if (s === 'local') { late.push([k, v]); continue; } if (!STORES.includes(s)) continue; let x = thaw(v);
    if (s === 'kv' && k === 'library.roots') { const here = await db.get('kv', k) || []; x = [...here, ...(x || []).filter(r => !here.some(h => h.key === r.key))]; } await db.put(s, k, x); if (s === 'meta') out.songs++; if (s === 'charts') out.charts++;
  }
  if (late.some(([k]) => k.startsWith('gv.save.'))) for (const k of ['gv.save.a', 'gv.save.b']) local.removeItem(k); // the newest of the two counts, so an old one from here must not stay beside the new one
  for (const [k, v] of late) { let t = v; if (k === 'gv.settings') { let mine = {}, theirs = {}; try { mine = JSON.parse(local.getItem(k) || '{}'); theirs = JSON.parse(v); } catch { } for (const q of LOCAL_SETTINGS) { delete theirs[q]; if (q in mine) theirs[q] = mine[q]; } t = JSON.stringify(theirs); } local.setItem(k, t); } return out;
}
