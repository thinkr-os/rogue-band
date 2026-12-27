import { BLOCK, count, drop, get, key, put, removePack } from './shelf.js';
import { CONVERT } from './convert.js';
/** Fetches one pack: the originals block by block, checked as a whole, laid out, stored. Runs in get.worker.js. `on(event)` hears {got} in bytes and {phase: 'download'|'check'|'store'}. */
const TRIES = 6, STALL = 30000, SPARE = 200e6;
/** code: 'offline' | 'gone' (the page took it down) | 'busy' (the server, for now) | 'full' (the disk) | 'damaged' */
export class GetError extends Error { constructor(code, msg) { super(msg); this.name = 'GetError'; this.code = code; } }
const wait = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(done, ms); function done() { signal?.removeEventListener('abort', stop); res(); } function stop() { clearTimeout(t); rej(signal.reason); } signal?.addEventListener('abort', stop, { once: true }); });
const full = (e) => e?.name === 'QuotaExceededError' ? new GetError('full', 'The disk is full.') : e;
const blocks = (f) => Math.ceil(f.bytes / BLOCK);

/** One original into `raw`, from wherever it stopped the last time. */
async function download(f, { signal, gate, got, fetcher }) {
  let have = await count('raw', f.sha256), tries = 0; got(Math.min(f.bytes, have * BLOCK));
  while (have < blocks(f)) {
    const cut = new AbortController(), stop = () => cut.abort(signal.reason); signal.throwIfAborted(); signal.addEventListener('abort', stop, { once: true }); let timer = 0, reader = null; const watch = () => { clearTimeout(timer); timer = setTimeout(() => cut.abort(new Error('stalled')), STALL); };
    try {
      await gate(); watch(); const at = have * BLOCK, r = await fetcher(f.url, { signal: cut.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', ...(at && { headers: { Range: `bytes=${at}-` } }) });
      if ([401, 403, 404, 410, 451].includes(r.status)) throw new GetError('gone', `The file is no longer there (${r.status}).`); if (!r.ok) throw new GetError('busy', `The server answers ${r.status}.`);
      reader = r.body.getReader(); let skip = at && r.status !== 206 ? at : 0, block = new Uint8Array(Math.min(BLOCK, f.bytes - at)), n = 0; // a server that sends everything again: pass over what is here
      while (have < blocks(f)) {
        const { done, value } = await reader.read(); watch(); if (done) throw new Error('ended early'); let v = value; if (skip) { const s = Math.min(skip, v.length); skip -= s; v = v.subarray(s); }
        while (v.length && have < blocks(f)) { const m = Math.min(v.length, block.length - n); block.set(v.subarray(0, m), n); n += m; v = v.subarray(m); if (n < block.length) continue; clearTimeout(timer); await put('raw', key(f.sha256, have), block.buffer); have++; tries = 0; n = 0; got(Math.min(f.bytes, have * BLOCK)); block = new Uint8Array(Math.max(0, Math.min(BLOCK, f.bytes - have * BLOCK))); await gate(); signal.throwIfAborted(); watch(); }
        if (n) got(have * BLOCK + n);
      }
    } catch (e) {
      signal.throwIfAborted(); const err = full(e); if (err.code === 'gone' || err.code === 'full') throw err; if (++tries >= TRIES) throw err.code ? err : new GetError('offline', 'The connection went away.'); clearTimeout(timer); await wait(Math.min(15000, 700 * 2 ** tries), signal);
    } finally { clearTimeout(timer); signal.removeEventListener('abort', stop); reader?.cancel().catch(() => { }); }
  }
}
/** The whole original, checked. A damaged one is thrown away, so that the next try begins anew. */
async function whole(f, signal) {
  const out = new Uint8Array(f.bytes); let at = 0; for (let i = 0; i < blocks(f); i++) { const b = await get('raw', key(f.sha256, i)); if (!b || at + b.byteLength > f.bytes) { at = -1; break; } out.set(new Uint8Array(b), at); at += b.byteLength; signal.throwIfAborted(); }
  let ok = at === f.bytes; if (ok && globalThis.crypto?.subtle) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', out)); ok = [...h].map(x => x.toString(16).padStart(2, '0')).join('') === f.sha256; }
  if (!ok) { await drop('raw', f.sha256); throw new GetError('damaged', 'What came down is not the file it should be.'); } return out;
}
export async function getPack(name, pack, { signal, gate = async () => { }, on = () => { }, fetcher = (...a) => fetch(...a), space = async () => { try { const e = await navigator.storage.estimate(); return e.quota - e.usage; } catch { return Infinity; } } }) {
  const total = pack.files.reduce((n, f) => n + f.bytes, 0); let before = 0, had = 0; for (const f of pack.files) had += Math.min(f.bytes, await count('raw', f.sha256) * BLOCK);
  if (await space() < 2 * total - had + SPARE) throw new GetError('full', 'Not enough room on the disk.'); // for a moment the original and the pack are both here
  on({ phase: 'download' }); for (const f of pack.files) { await download(f, { signal, gate, fetcher, got: (n) => on({ got: before + n }) }); before += f.bytes; }
  await gate(); on({ phase: 'check' }); const files = []; for (const f of pack.files) files.push(await whole(f, signal)); await gate(); on({ phase: 'store' }); await removePack(name);
  const made = CONVERT[pack.kind](files), size = Math.min(BLOCK, made.bytes); let i = 0, n = 0, all = 0, block = new Uint8Array(size);
  const flush = async (b) => { await put('data', key(name, i++), b.buffer); all += b.length; await gate(); signal.throwIfAborted(); };
  try {
    for (let p of made.pieces()) while (p.length) { const m = Math.min(p.length, block.length - n); block.set(p.subarray(0, m), n); n += m; p = p.subarray(m); if (n === block.length) { await flush(block); n = 0; block = new Uint8Array(Math.min(BLOCK, Math.max(0, made.bytes - all))); } }
    if (n || all !== made.bytes) throw new GetError('damaged', 'The file could not be laid out.'); await put('packs', name, { bytes: made.bytes, files: i, version: pack.version, source: pack.page, licence: pack.licence, stored: true });
  } catch (e) { await drop('data', name).catch(() => { }); throw full(e); }
  for (const f of pack.files) await drop('raw', f.sha256);
}
/** How much of a pack's originals is here from an earlier try, in bytes. */
export async function started(pack) { let n = 0; for (const f of pack.files) n += Math.min(f.bytes, await count('raw', f.sha256) * BLOCK); return n; }
export async function forget(pack) { for (const f of pack.files) await drop('raw', f.sha256); }
